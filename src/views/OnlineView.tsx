import React, { useEffect, useRef, useState } from 'react';
import {
  Flag,
  Handshake,
  LineChart,
  Pause,
  Play,
  RotateCcw,
  Undo2,
  Users,
} from 'lucide-react';
import { ChessBoard } from '../components/ChessBoard';
import { ChessPieceSVG } from '../components/Pieces';
import {
  Chess,
  Move,
  PromoPiece,
  buildOfficialPGN,
  checkOfficialOutcome,
  cloneGame,
  createGame,
  getCapturedSummaryFromGame,
} from '../engine/chess';
import { audioFX } from '../engine/audio';
import {
  GameRecord,
  LocalProfile,
  TimeControl,
  parseTimeControlMs,
  saveLocalGame,
} from '../services/localStore';

interface OnlineViewProps {
  profile: LocalProfile;
  onGamesUpdated: (games: GameRecord[]) => void;
  onOpenReviewWithPgn: (pgn: string) => void;
}

const TIME_CONTROLS: { value: TimeControl; label: string; tag: string }[] = [
  { value: '1+0', label: '1+0', tag: 'Bullet' },
  { value: '3+2', label: '3+2', tag: 'Blitz' },
  { value: '5+0', label: '5+0', tag: 'Blitz' },
  { value: '10+0', label: '10+0', tag: 'Rapid' },
  { value: 'بدون مؤقت', label: '∞', tag: 'مفتوح' },
];

function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 10000 && safe > 0) {
    return '0:' + (safe / 1000).toFixed(1).padStart(4, '0');
  }
  const sec = Math.ceil(safe / 1000);
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

export const OnlineView: React.FC<OnlineViewProps> = ({
  profile,
  onGamesUpdated,
  onOpenReviewWithPgn,
}) => {
  const [selectedTc, setSelectedTc] = useState<TimeControl>('5+0');
  const [whiteName, setWhiteName] = useState(profile.username || 'الأبيض');
  const [blackName, setBlackName] = useState('صديق');
  const [autoFlip, setAutoFlip] = useState(false);

  const [game, setGame] = useState<Chess>(() => createGame());
  const [started, setStarted] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [paused, setPaused] = useState(false);
  const [clocks, setClocks] = useState({ w: 300000, b: 300000 });
  const [outcome, setOutcome] = useState<{ title: string; reason: string; winner: 'w' | 'b' | 'draw' | 'none' } | null>(null);

  const lastTickRef = useRef<number>(Date.now());
  const savedRef = useRef(false);

  const { baseMs, incMs } = parseTimeControlMs(selectedTc);
  const isTimed = baseMs > 0;

  const startNewGame = (tc: TimeControl = selectedTc) => {
    setSelectedTc(tc);
    const { baseMs: nextBase } = parseTimeControlMs(tc);
    setGame(createGame());
    setClocks({ w: nextBase, b: nextBase });
    setPaused(false);
    setOutcome(null);
    setFlipped(false);
    setStarted(true);
    savedRef.current = false;
    lastTickRef.current = Date.now();
    audioFX.play('start');
  };

  const finalizeGame = (
    finalGame: Chess,
    winInfo: { title: string; reason: string; winner: 'w' | 'b' | 'draw' | 'none' }
  ) => {
    setOutcome(winInfo);
    audioFX.play('gameover');
    if (savedRef.current) return;
    savedRef.current = true;
    const resultStr =
      winInfo.winner === 'w' ? '1-0' : winInfo.winner === 'b' ? '0-1' : '1/2-1/2';
    const pgn = buildOfficialPGN(
      finalGame,
      { White: whiteName || 'الأبيض', Black: blackName || 'الأسود' },
      resultStr
    );
    const updated = saveLocalGame({
      opponentName: blackName || 'صديق',
      opponentType: 'local',
      opponentRating: 0,
      playerColor: 'w',
      result: winInfo.winner === 'draw' ? 'draw' : winInfo.winner === 'w' ? 'win' : 'loss',
      reason: winInfo.reason,
      timeControl: selectedTc,
      pgn,
      finalFen: finalGame.fen(),
      moveCount: Math.ceil(finalGame.history().length / 2),
    });
    onGamesUpdated(updated);
  };

  // Smooth countdown timer when game is active & timed
  useEffect(() => {
    if (!started || !isTimed || paused || outcome || game.history().length === 0) return;
    lastTickRef.current = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = now - lastTickRef.current;
      lastTickRef.current = now;
      const turn = game.turn();
      setClocks((prev) => {
        const nextVal = Math.max(0, prev[turn] - dt);
        if (nextVal <= 0) {
          const winner: 'w' | 'b' = turn === 'w' ? 'b' : 'w';
          setTimeout(() => {
            finalizeGame(game, {
              title: 'انتهى الوقت!',
              reason: `انتهى وقت ${turn === 'w' ? 'الأبيض' : 'الأسود'}`,
              winner,
            });
          }, 0);
        }
        return { ...prev, [turn]: nextVal };
      });
    }, 100);
    return () => clearInterval(id);
  }, [started, isTimed, paused, outcome, game]);

  const handleMove = (mv: Move) => {
    if (outcome || paused) return;
    const work = cloneGame(game);
    let executed: Move | null = null;
    try {
      executed = work.move({
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion as PromoPiece | undefined,
      });
    } catch {
      return;
    }
    if (!executed) return;

    const mover = executed.color;
    if (isTimed && work.history().length > 1 && incMs > 0) {
      setClocks((prev) => ({ ...prev, [mover]: prev[mover] + incMs }));
    }
    lastTickRef.current = Date.now();

    if (executed.promotion) audioFX.play('promote');
    else if (executed.flags.includes('k') || executed.flags.includes('q')) audioFX.play('castle');
    else if (work.isCheck()) audioFX.play('check');
    else if (executed.flags.includes('c') || executed.flags.includes('e')) audioFX.play('capture');
    else audioFX.play('move');

    setGame(work);
    if (autoFlip) setFlipped(work.turn() === 'b');

    const official = checkOfficialOutcome(work);
    if (official.ended) {
      finalizeGame(work, official);
    }
  };

  const handleUndo = () => {
    if (game.history().length === 0 || outcome) return;
    const work = cloneGame(game);
    work.undo();
    setGame(work);
    if (autoFlip) setFlipped(work.turn() === 'b');
  };

  const handleReviewCurrent = () => {
    const pgn = buildOfficialPGN(
      game,
      { White: whiteName || 'الأبيض', Black: blackName || 'الأسود' },
      outcome?.winner === 'w' ? '1-0' : outcome?.winner === 'b' ? '0-1' : outcome?.winner === 'draw' ? '1/2-1/2' : '*'
    );
    onOpenReviewWithPgn(pgn);
  };

  if (!started) {
    return (
      <div className="max-w-xl mx-auto px-4 py-10 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-xl bg-[#262421] border border-[#3c3a37] flex items-center justify-center">
            <Users className="w-7 h-7 text-[#81b64c]" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#f3f2ef]">مباراة محلية للاعبين</h1>
          <p className="text-xs text-[#aba8a2]">
            العب مع صديق على نفس الجهاز بمؤقت حقيقي وقوانين chess.js الكاملة — بدون سيرفر أو حساب سحابي.
          </p>
        </div>

        <div className="bg-[#262421] border border-[#3c3a37] rounded-lg p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#aba8a2] mb-1">اللاعب الأبيض</label>
              <input
                type="text"
                value={whiteName}
                onChange={(e) => setWhiteName(e.target.value)}
                maxLength={24}
                className="w-full px-3 py-2 rounded bg-[#21201d] border border-[#3c3a37] text-sm focus:outline-none focus:border-[#81b64c]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#aba8a2] mb-1">اللاعب الأسود</label>
              <input
                type="text"
                value={blackName}
                onChange={(e) => setBlackName(e.target.value)}
                maxLength={24}
                className="w-full px-3 py-2 rounded bg-[#21201d] border border-[#3c3a37] text-sm focus:outline-none focus:border-[#81b64c]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#aba8a2]">اختر المؤقت:</div>
            <div className="grid grid-cols-5 gap-2" dir="ltr">
              {TIME_CONTROLS.map((tc) => (
                <button
                  key={tc.value}
                  type="button"
                  onClick={() => setSelectedTc(tc.value)}
                  className={`py-2.5 rounded-md border text-center cursor-pointer ${
                    selectedTc === tc.value
                      ? 'bg-[#383531] border-[#81b64c] text-[#f3f2ef]'
                      : 'bg-[#21201d] border-[#33312e] text-[#aba8a2] hover:text-[#f3f2ef]'
                  }`}
                >
                  <div className="font-mono text-sm font-bold">{tc.label}</div>
                  <div className="text-[10px] opacity-80">{tc.tag}</div>
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#e6e4e0] cursor-pointer">
            <input
              type="checkbox"
              checked={autoFlip}
              onChange={(e) => setAutoFlip(e.target.checked)}
              className="accent-[#81b64c]"
            />
            <span>تدوير الرقعة تلقائياً بعد كل نقلة</span>
          </label>

          <button
            type="button"
            onClick={() => startNewGame(selectedTc)}
            className="chess-btn-primary w-full py-3 rounded-md text-base cursor-pointer"
          >
            ابدأ المباراة الآن
          </button>
        </div>
      </div>
    );
  }

  const topColor = flipped ? 'w' : 'b';
  const botColor = flipped ? 'b' : 'w';
  const cap = getCapturedSummaryFromGame(game);
  const verbose = game.history({ verbose: true });
  const lastMv = verbose.length > 0 ? verbose[verbose.length - 1] : null;
  const turn = game.turn();

  const playerBar = (color: 'w' | 'b') => {
    const name = color === 'w' ? whiteName || 'الأبيض' : blackName || 'الأسود';
    const pieces = color === 'w' ? cap.byWhite : cap.byBlack;
    const diff = color === 'w' ? cap.diffWhite : cap.diffBlack;
    const activeTurn = !outcome && !paused && turn === color;

    return (
      <div className="w-full max-w-[580px] flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-bold text-[#f3f2ef]">
            <span className="truncate">{name}</span>
          </div>
          <div className="flex items-center min-h-[16px]">
            {pieces.map((p, idx) => (
              <span key={idx} className="w-3.5 h-3.5 -mr-1"><ChessPieceSVG piece={p} /></span>
            ))}
            {diff > 0 && <span className="font-mono text-[11px] text-[#aba8a2] ml-2">+{diff}</span>}
          </div>
        </div>
        {isTimed && (
          <div
            className={`min-w-[88px] px-3 py-1.5 rounded font-mono text-lg font-bold tabular-nums text-right ${
              activeTurn
                ? color === 'w'
                  ? 'bg-[#f3f2ef] text-[#21201d]'
                  : 'bg-[#141311] text-[#f3f2ef] border border-[#4a4742]'
                : 'bg-[#21201d] text-[#8b8882]'
            }`}
          >
            {formatClock(clocks[color])}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-7 flex flex-col items-center gap-2" dir="ltr">
        {playerBar(topColor)}
        <ChessBoard
          game={game}
          flipped={flipped}
          interactive={!outcome && !paused}
          allowedColor="both"
          lastMove={lastMv ? { from: lastMv.from, to: lastMv.to } : null}
          onMove={handleMove}
          sizeClass="w-full max-w-[580px]"
        />
        {playerBar(botColor)}
      </div>

      <div className="lg:col-span-5 bg-[#262421] border border-[#3c3a37] rounded-lg overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-[#3c3a37] flex items-center justify-between">
          <div>
            <div className="text-sm font-bold text-[#f3f2ef]">
              {outcome
                ? `${outcome.title} · ${outcome.reason}`
                : paused
                ? 'المباراة متوقفة مؤقتاً'
                : `دور ${turn === 'w' ? whiteName || 'الأبيض' : blackName || 'الأسود'}`}
            </div>
            <div className="text-[11px] font-mono text-[#aba8a2]">{selectedTc}</div>
          </div>
          <button
            type="button"
            onClick={() => setStarted(false)}
            className="px-3 py-1.5 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-semibold cursor-pointer"
          >
            إعداد جديد
          </button>
        </div>

        {/* Moves */}
        <div className="max-h-[260px] min-h-[160px] overflow-y-auto chess-scrollbar bg-[#21201d] p-2" dir="ltr">
          {verbose.length === 0 ? (
            <div className="text-center text-xs text-[#7d7973] py-6" dir="rtl">
              ابدأ بتحريك أول قطعة
            </div>
          ) : (
            <div className="space-y-0.5 font-mono text-xs tabular-nums">
              {Array.from({ length: Math.ceil(verbose.length / 2) }).map((_, i) => (
                <div key={i} className="grid grid-cols-[34px_1fr_1fr] px-2 py-0.5">
                  <span className="text-[#7d7973]">{i + 1}.</span>
                  <span>{verbose[i * 2]?.san}</span>
                  <span>{verbose[i * 2 + 1]?.san || ''}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-3 border-t border-[#3c3a37] space-y-2">
          {outcome ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => startNewGame(selectedTc)}
                className="chess-btn-primary py-2.5 rounded text-xs cursor-pointer"
              >
                مباراة جديدة
              </button>
              <button
                type="button"
                onClick={handleReviewCurrent}
                className="py-2.5 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <LineChart className="w-3.5 h-3.5" />
                <span>تحليل المباراة</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {isTimed && (
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="py-2 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  <span>{paused ? 'استئناف' : 'إيقاف'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleUndo}
                disabled={verbose.length === 0}
                className="py-2 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>تراجع</span>
              </button>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="py-2 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>تدوير</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  finalizeGame(game, { title: 'تعادل', reason: 'تعادل بالاتفاق', winner: 'draw' })
                }
                className="py-2 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Handshake className="w-3.5 h-3.5" />
                <span>تعادل</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  finalizeGame(game, {
                    title: 'استسلام',
                    reason: `استسلم ${turn === 'w' ? 'الأبيض' : 'الأسود'}`,
                    winner: turn === 'w' ? 'b' : 'w',
                  })
                }
                className="py-2 rounded bg-[#ca3431]/25 hover:bg-[#ca3431]/40 text-[#ff9c99] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>استسلام</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
