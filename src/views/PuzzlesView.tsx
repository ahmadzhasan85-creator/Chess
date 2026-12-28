import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  Flame,
  Lightbulb,
  Loader2,
  RefreshCw,
  SkipForward,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  Chess,
  Move,
  PromoPiece,
  cloneGame,
  findLegalMoveByUci,
  moveToUci,
  safeLoadFen,
} from '../engine/chess';
import {
  OnlinePuzzle,
  fetchDailyPuzzles,
  getTodayKey,
} from '../services/puzzleService';
import { audioFX } from '../engine/audio';
import { BoardArrow, ChessBoard } from '../components/ChessBoard';
import { LocalProfile, updateLocalPuzzleStats } from '../services/localStore';

interface PuzzlesViewProps {
  profile: LocalProfile;
  onProfileUpdated: (p: LocalProfile) => void;
}

export const PuzzlesView: React.FC<PuzzlesViewProps> = ({ profile, onProfileUpdated }) => {
  const [puzzles, setPuzzles] = useState<OnlinePuzzle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dateKey, setDateKey] = useState(getTodayKey());

  const [mode, setMode] = useState<'normal' | 'rush'>('normal');
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [game, setGame] = useState<Chess>(() => new Chess());
  const [status, setStatus] = useState<'playing' | 'solved' | 'wrong'>('playing');
  const [showHint, setShowHint] = useState(false);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [solvedIds, setSolvedIds] = useState<string[]>([]);

  const [rating, setRating] = useState<number>(profile.puzzleRating);
  const [streak, setStreak] = useState(0);

  // Puzzle Rush state
  const [rushActive, setRushActive] = useState(false);
  const [rushScore, setRushScore] = useState(0);
  const [rushStrikes, setRushStrikes] = useState(0);
  const [rushTimeSec, setRushTimeSec] = useState(180);
  const [rushBest, setRushBest] = useState<number>(profile.puzzleRushBest);

  const applyPuzzleToBoard = (item: OnlinePuzzle, idx: number) => {
    const loaded = safeLoadFen(item.fen);
    if (!loaded) {
      setLoadError('تعذر تحميل وضعية اللغز عبر chess.js.');
      return;
    }
    setPuzzleIdx(idx);
    setStepIdx(0);
    setGame(loaded);
    setStatus('playing');
    setShowHint(false);
    setLastMove(
      item.lastMoveUci && item.lastMoveUci.length >= 4
        ? { from: item.lastMoveUci.slice(0, 2), to: item.lastMoveUci.slice(2, 4) }
        : null
    );
  };

  const loadDailyFromInternet = async (forceRefresh = false) => {
    setLoading(true);
    setLoadError('');
    try {
      const payload = await fetchDailyPuzzles(forceRefresh);
      setPuzzles(payload.puzzles);
      setDateKey(payload.dateKey);
      if (payload.puzzles.length > 0) {
        applyPuzzleToBoard(payload.puzzles[0], 0);
      }
    } catch (err) {
      setPuzzles([]);
      setLoadError(
        err instanceof Error
          ? err.message
          : 'تعذر جلب الألغاز اليومية من الإنترنت. لا توجد ألغاز وهمية بديلة.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDailyFromInternet(false);
  }, []);

  useEffect(() => {
    setRating(profile.puzzleRating);
    setRushBest((prev) => Math.max(prev, profile.puzzleRushBest));
  }, [profile.puzzleRating, profile.puzzleRushBest]);

  useEffect(() => {
    if (mode !== 'rush' || !rushActive) return;
    const id = setInterval(() => {
      setRushTimeSec((t) => {
        if (t <= 1) {
          setRushActive(false);
          audioFX.play('gameover');
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [mode, rushActive]);

  const puzzle = puzzles.length > 0 ? puzzles[puzzleIdx % puzzles.length] : null;
  const playerColor = puzzle ? (safeLoadFen(puzzle.fen)?.turn() ?? 'w') : 'w';

  const loadPuzzle = (idx: number) => {
    if (puzzles.length === 0) return;
    const nextIdx = idx % puzzles.length;
    applyPuzzleToBoard(puzzles[nextIdx], nextIdx);
  };

  const persistRating = (nextRating: number, nextRushBest?: number) => {
    setRating(nextRating);
    if (typeof nextRushBest === 'number') setRushBest(nextRushBest);
    const updated = updateLocalPuzzleStats(nextRating, nextRushBest);
    onProfileUpdated(updated);
  };

  const handleMove = (mv: Move) => {
    if (!puzzle || status === 'solved') return;
    if (mode === 'rush' && !rushActive) return;

    const preMoveFen = game.fen();
    const expected = (puzzle.solution[stepIdx] || '').trim().toLowerCase();

    // Validate strictly through chess.js
    const work = cloneGame(game);
    let executed: Move | null = null;
    try {
      executed = work.move({
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion as PromoPiece | undefined,
      });
    } catch {
      executed = null;
    }

    if (!executed) {
      audioFX.play('wrong');
      setStatus('wrong');
      setGame(safeLoadFen(preMoveFen) || new Chess());
      setTimeout(() => setStatus('playing'), 650);
      return;
    }

    const uci = moveToUci(executed).toLowerCase();
    const matchesSolution = uci === expected || executed.san.toLowerCase() === expected;

    if (matchesSolution) {
      setGame(work);
      setLastMove({ from: executed.from, to: executed.to });
      setShowHint(false);
      if (work.isCheckmate() || work.isCheck()) audioFX.play('check');
      else if (executed.flags.includes('c') || executed.flags.includes('e')) audioFX.play('capture');
      else audioFX.play('move');

      // Continue with opponent's verified legal reply from the Lichess solution
      if (stepIdx + 1 < puzzle.solution.length) {
        const oppExpected = puzzle.solution[stepIdx + 1];
        setTimeout(() => {
          const w2 = cloneGame(work);
          const oppLegal = findLegalMoveByUci(w2, oppExpected);
          if (oppLegal) {
            const oppExec = w2.move({
              from: oppLegal.from,
              to: oppLegal.to,
              promotion: oppLegal.promotion as PromoPiece | undefined,
            });
            if (oppExec) {
              setGame(w2);
              setLastMove({ from: oppExec.from, to: oppExec.to });
              setStepIdx(stepIdx + 2);
            }
          }
        }, 320);
      } else {
        setStatus('solved');
        audioFX.play('correct');
        setSolvedIds((prev) => (prev.includes(puzzle.id) ? prev : [...prev, puzzle.id]));
        if (mode === 'rush') {
          const nextScore = rushScore + 1;
          setRushScore(nextScore);
          const best = Math.max(rushBest, nextScore);
          persistRating(rating + 5, best);
          setTimeout(() => loadPuzzle(puzzleIdx + 1), 450);
        } else {
          setStreak((s) => s + 1);
          const gain = Math.max(8, Math.min(28, Math.round((puzzle.rating - rating) / 25 + 15)));
          persistRating(rating + gain);
        }
      }
    } else {
      // Strictly reject wrong move and restore exact pre-move FEN via chess.js
      audioFX.play('wrong');
      setStatus('wrong');
      setGame(safeLoadFen(preMoveFen) || new Chess());
      if (mode === 'rush') {
        const nextStrikes = rushStrikes + 1;
        setRushStrikes(nextStrikes);
        if (nextStrikes >= 3) {
          setRushActive(false);
          audioFX.play('gameover');
        } else {
          setTimeout(() => setStatus('playing'), 550);
        }
      } else {
        setStreak(0);
        persistRating(Math.max(400, rating - 10));
        setTimeout(() => setStatus('playing'), 650);
      }
    }
  };

  const handleRevealSolution = () => {
    if (!puzzle) return;
    const expected = puzzle.solution[stepIdx];
    if (!expected) return;
    const legal = findLegalMoveByUci(game, expected);
    if (!legal) return;
    setShowHint(true);
    setStatus('playing');
  };

  const startRush = () => {
    setMode('rush');
    setRushActive(true);
    setRushScore(0);
    setRushStrikes(0);
    setRushTimeSec(180);
    loadPuzzle(0);
    audioFX.play('start');
  };

  // Explicit Loading State
  if (loading) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <Loader2 className="w-10 h-10 mx-auto text-[#81b64c] animate-spin" />
        <h2 className="text-xl font-extrabold text-[#f3f2ef]">جاري جلب 20 لغزاً يومياً حقيقياً من Lichess...</h2>
        <p className="text-xs text-[#aba8a2]">
          يتم التحقق من كل وضعية FEN وكل نقلة حل عبر chess.js وحفظها لليوم ({dateKey}) في متصفحك.
        </p>
      </div>
    );
  }

  // Explicit Error State — NO Fake/Mock Puzzles!
  if (loadError || !puzzle) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-5">
        <div className="w-14 h-14 mx-auto rounded-xl bg-[#ca3431]/20 border border-[#ca3431]/50 flex items-center justify-center">
          <AlertTriangle className="w-7 h-7 text-[#ff9c99]" />
        </div>
        <h2 className="text-xl font-extrabold text-[#f3f2ef]">تعذر تحميل الألغاز اليومية من الإنترنت</h2>
        <p className="text-sm text-[#e6e4e0] leading-relaxed">{loadError}</p>
        <p className="text-xs text-[#aba8a2]">
          التزاماً بالدقة التامة، لا تعرض المنصة أي ألغاز وهمية أو مولّدة محلياً عند انقطاع المصدر الحقيقي (Lichess Puzzles API).
        </p>
        <button
          type="button"
          onClick={() => loadDailyFromInternet(true)}
          className="chess-btn-primary px-6 py-2.5 rounded-lg inline-flex items-center gap-2 text-sm cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          <span>إعادة المحاولة</span>
        </button>
      </div>
    );
  }

  // Draw hint arrow strictly only if confirmed legal by chess.js
  const arrows: BoardArrow[] = [];
  if (showHint && puzzle.solution[stepIdx]) {
    const legalHint = findLegalMoveByUci(game, puzzle.solution[stepIdx]);
    if (legalHint) {
      arrows.push({ from: legalHint.from, to: legalHint.to, color: '#1baca6' });
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-7 flex flex-col items-center gap-3">
        <ChessBoard
          game={game}
          flipped={playerColor === 'b'}
          interactive={status !== 'solved' && (mode === 'normal' || rushActive)}
          allowedColor={playerColor}
          lastMove={lastMove}
          arrows={arrows}
          onMove={handleMove}
          sizeClass="w-full max-w-[580px]"
        />
        <div className="w-full max-w-[580px] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#aba8a2] px-1">
          <span>المصدر: {puzzle.source} · تاريخ الدفعة: <span className="font-mono">{dateKey}</span></span>
          <span>تم حل <span className="font-mono text-[#81b64c] font-bold">{solvedIds.length}/{puzzles.length}</span> اليوم</span>
        </div>
      </div>

      <div className="lg:col-span-5 bg-[#262421] border border-[#3c3a37] rounded-lg p-5 space-y-4">
        <div className="flex bg-[#21201d] p-1 rounded-lg border border-[#33312e]">
          <button
            type="button"
            onClick={() => {
              setMode('normal');
              setRushActive(false);
            }}
            className={`flex-1 py-2 rounded-md text-xs font-bold cursor-pointer ${
              mode === 'normal' ? 'bg-[#383531] text-[#f3f2ef]' : 'text-[#aba8a2]'
            }`}
          >
            الألغاز اليومية ({puzzles.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('rush')}
            className={`flex-1 py-2 rounded-md text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
              mode === 'rush' ? 'bg-[#383531] text-[#f3f2ef]' : 'text-[#aba8a2]'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-[#f0ad58]" />
            <span>سباق الألغاز</span>
          </button>
        </div>

        {/* Rating & Stats */}
        <div className="grid grid-cols-3 gap-2 text-center bg-[#21201d] rounded-md p-3 border border-[#33312e]">
          <div>
            <div className="text-[11px] text-[#aba8a2]">تصنيف الألغاز</div>
            <div className="font-mono text-lg font-extrabold text-[#f0ad58] tabular-nums">{rating}</div>
          </div>
          {mode === 'normal' ? (
            <>
              <div>
                <div className="text-[11px] text-[#aba8a2]">السلسلة</div>
                <div className="font-mono text-lg font-extrabold text-[#81b64c] tabular-nums">{streak}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#aba8a2]">تقييم اللغز</div>
                <div className="font-mono text-lg font-extrabold text-[#f3f2ef] tabular-nums">{puzzle.rating}</div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="text-[11px] text-[#aba8a2]">النقاط</div>
                <div className="font-mono text-lg font-extrabold text-[#81b64c] tabular-nums">
                  {rushScore}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#aba8a2]">الوقت</div>
                <div className="font-mono text-lg font-extrabold text-[#f3f2ef] tabular-nums">
                  {Math.floor(rushTimeSec / 60)}:{String(rushTimeSec % 60).padStart(2, '0')}
                </div>
              </div>
            </>
          )}
        </div>

        {mode === 'rush' && (
          <div className="flex items-center justify-between px-3 py-2 rounded bg-[#21201d] text-xs">
            <span className="flex items-center gap-1.5 text-[#aba8a2]">
              <Trophy className="w-4 h-4 text-[#f0ad58]" />
              أفضل نتيجة: <span className="font-mono font-bold text-[#f3f2ef]">{rushBest}</span>
            </span>
            <span className="flex items-center gap-1">
              {[0, 1, 2].map((i) => (
                <XCircle
                  key={i}
                  className={`w-4 h-4 ${i < rushStrikes ? 'text-[#ca3431]' : 'text-[#4a4742]'}`}
                />
              ))}
            </span>
          </div>
        )}

        {mode === 'rush' && !rushActive ? (
          <div className="space-y-3 text-center py-3">
            {rushScore > 0 || rushStrikes >= 3 || rushTimeSec === 0 ? (
              <div className="text-sm font-bold text-[#f3f2ef]">
                انتهى السباق! حللت {rushScore} لغز بنجاح.
              </div>
            ) : (
              <p className="text-xs text-[#aba8a2]">
                لديك 3 دقائق و3 محاولات خاطئة على ألغاز Lichess اليومية الحقيقية (~2000 Elo).
              </p>
            )}
            <button
              type="button"
              onClick={startRush}
              className="chess-btn-primary w-full py-3 rounded-md text-sm cursor-pointer"
            >
              ابدأ سباق الألغاز الآن
            </button>
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#81b64c]">
                لغز #{(puzzleIdx % puzzles.length) + 1} · دور {playerColor === 'w' ? 'الأبيض' : 'الأسود'} · {puzzle.themeLabelsAr.join('، ')}
              </div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-[#f3f2ef] font-mono">
                  #{puzzle.id}
                </h2>
                {puzzle.gameUrl && (
                  <a
                    href={puzzle.gameUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-[#1baca6] hover:underline flex items-center gap-1"
                  >
                    <span>المباراة الأصلية</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            {status === 'solved' && (
              <div className="p-3 rounded bg-[#81b64c]/20 border border-[#81b64c]/50 text-xs font-bold text-[#b8e08d]">
                ممتاز! حل صحيح مطابق لمصدر Lichess 🎉
              </div>
            )}
            {status === 'wrong' && (
              <div className="p-3 rounded bg-[#ca3431]/20 border border-[#ca3431]/50 text-xs font-bold text-[#ff9c99]">
                ليست هذه النقلة الصحيحة — تم استرجاع الوضعية، حاول مجدداً!
              </div>
            )}
            {showHint && (
              <div className="p-3 rounded bg-[#1baca6]/15 border border-[#1baca6]/40 text-xs text-[#b5f2ef] leading-relaxed">
                أفضل نقلة مرسومة بالسهم الفيروزي على الرقعة (متحقق منها عبر chess.js).
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 pt-2">
              <button
                type="button"
                onClick={handleRevealSolution}
                className="py-2 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Lightbulb className="w-3.5 h-3.5 text-[#f0ad58]" />
                <span>تلميح</span>
              </button>
              <button
                type="button"
                onClick={handleRevealSolution}
                className="py-2 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-[#1baca6]" />
                <span>إظهار</span>
              </button>
              <button
                type="button"
                onClick={() => loadPuzzle(puzzleIdx + 1)}
                className="chess-btn-primary py-2 rounded text-xs flex items-center justify-center gap-1 cursor-pointer"
              >
                <span>التالي</span>
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => loadDailyFromInternet(true)}
              className="w-full py-2 rounded bg-[#21201d] hover:bg-[#2d2b27] border border-[#33312e] text-[11px] font-semibold text-[#aba8a2] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تحديث الألغاز من Lichess</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
