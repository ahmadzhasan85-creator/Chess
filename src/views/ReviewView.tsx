import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Cpu,
  Download,
  GitBranch,
  Play,
  RotateCcw,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  Chess,
  Move,
  PlayedMoveRecord,
  PromoPiece,
  START_FEN,
  buildOfficialPGN,
  checkOfficialOutcome,
  cloneGame,
  findLegalMoveByUci,
  moveToUci,
  safeLoadFen,
  safeLoadPgn,
} from '../engine/chess';
import {
  GameReviewResult,
  MATE_SCORE,
  MoveClassification,
  StockfishEvalResult,
  formatPvAsSan,
  stockfishService,
} from '../engine/stockfishService';
import { audioFX } from '../engine/audio';
import { BoardArrow, BoardBadge, ChessBoard, formatEvalShort } from '../components/ChessBoard';
import { CLASSIFICATION_META } from '../components/Pieces';

interface ReviewViewProps {
  initialPgn?: string;
}

const SAMPLE_OPERA_PGN = `[Event "مباراة الأوبرا الشهيرة"]
[White "Paul Morphy"]
[Black "Duke of Brunswick"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

export const ReviewView: React.FC<ReviewViewProps> = ({ initialPgn = '' }) => {
  const [pgnInput, setPgnInput] = useState(initialPgn || SAMPLE_OPERA_PGN);
  const [fenInput, setFenInput] = useState('');
  const [startFen, setStartFen] = useState(START_FEN);
  const [loadedGame, setLoadedGame] = useState<Chess>(() => new Chess());
  const [moves, setMoves] = useState<PlayedMoveRecord[]>([]);
  const [viewIdx, setViewIdx] = useState(-1); // -1 = start, 0..moves.length-1
  const [flipped, setFlipped] = useState(false);

  // Interactive Exploratory Branch state
  const [exploreMoves, setExploreMoves] = useState<PlayedMoveRecord[]>([]);
  const [autoReply, setAutoReply] = useState(false);
  const [liveEval, setLiveEval] = useState<StockfishEvalResult | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState('');
  const liveReqRef = useRef(0);

  // Full game review state
  const [review, setReview] = useState<GameReviewResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [importError, setImportError] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState('');

  const isExploring = exploreMoves.length > 0;
  const anchorFen = viewIdx >= 0 && moves[viewIdx] ? moves[viewIdx].fenAfter : startFen;
  const currentFen = isExploring ? exploreMoves[exploreMoves.length - 1].fenAfter : anchorFen;

  const currentGame = useMemo(() => safeLoadFen(currentFen) || new Chess(), [currentFen]);
  const officialOutcome = useMemo(() => checkOfficialOutcome(currentGame), [currentGame]);

  const loadPgn = (text: string, autoAnalyze = false) => {
    setImportError('');
    const parsed = safeLoadPgn(text);
    if (parsed.error) {
      setImportError(parsed.error);
      return;
    }
    setLoadedGame(parsed.game);
    setStartFen(parsed.startFen);
    setMoves(parsed.moves);
    setViewIdx(parsed.moves.length > 0 ? 0 : -1);
    setExploreMoves([]);
    setReview(null);
    setShowImport(false);
    if (autoAnalyze && parsed.moves.length > 0) {
      runReview(parsed.startFen, parsed.moves);
    }
  };

  useEffect(() => {
    if (initialPgn && initialPgn.trim()) {
      setPgnInput(initialPgn);
      loadPgn(initialPgn, true);
    } else {
      loadPgn(SAMPLE_OPERA_PGN, false);
    }
  }, [initialPgn]);

  // Trigger real-time Stockfish evaluation whenever currentFen changes
  useEffect(() => {
    if (analyzing) return;
    const reqId = ++liveReqRef.current;
    setLiveError('');

    const g = safeLoadFen(currentFen);
    if (!g) return;
    if (g.isGameOver()) {
      setLiveLoading(false);
      setLiveEval({
        bestMoveUci: '',
        bestMoveSan: '',
        scoreWhiteCp: g.isCheckmate() ? (g.turn() === 'w' ? -MATE_SCORE : MATE_SCORE) : 0,
        mateWhite: g.isCheckmate() ? (g.turn() === 'w' ? -1 : 1) : null,
        depth: 0,
        pvUci: [],
        source: 'stockfish-19-wasm',
      });
      return;
    }

    setLiveLoading(true);
    const timer = setTimeout(() => {
      stockfishService
        .evaluatePosition(currentFen, { depth: 11, movetime: 650 })
        .then((res) => {
          if (reqId !== liveReqRef.current) return;
          setLiveEval(res);
        })
        .catch((err) => {
          if (reqId !== liveReqRef.current) return;
          setLiveError(
            err instanceof Error ? err.message : 'تعذر جلب التقييم المباشر من Stockfish.'
          );
        })
        .finally(() => {
          if (reqId === liveReqRef.current) setLiveLoading(false);
        });
    }, 180);

    return () => clearTimeout(timer);
  }, [currentFen, analyzing]);

  const runReview = async (sFen = startFen, mvList = moves) => {
    if (mvList.length === 0 || analyzing) return;
    setImportError('');
    setExploreMoves([]);
    setAnalyzing(true);
    setProgress({ done: 0, total: mvList.length });
    try {
      const result = await stockfishService.reviewGame(
        sFen,
        mvList.map((m) => ({ uci: m.uci, san: m.san })),
        (done, total) => setProgress({ done, total })
      );
      setReview(result);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'تعذر الاتصال بمحرك Stockfish لتحليل المباراة.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleLoadFen = () => {
    const g = safeLoadFen(fenInput);
    if (!g) {
      setImportError('صيغة FEN غير صالحة وفق قوانين الشطرنج (chess.js).');
      return;
    }
    setImportError('');
    setLoadedGame(g);
    setStartFen(g.fen());
    setMoves([]);
    setViewIdx(-1);
    setExploreMoves([]);
    setReview(null);
    setShowImport(false);
  };

  const handleExportPgn = () => {
    const headers: Record<string, string> = {};
    if (startFen !== START_FEN) headers.FEN = startFen;
    const clean = buildOfficialPGN(loadedGame, headers);
    const blob = new Blob([clean], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'game-review.pgn';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyFen = () => {
    navigator.clipboard?.writeText(currentGame.fen()).catch(() => {});
    setCopiedMsg('تم نسخ FEN');
    setTimeout(() => setCopiedMsg(''), 1800);
  };

  // Interactive Move Exploration strictly validated by chess.js
  const handleExploreMove = async (mv: Move) => {
    const work = cloneGame(currentGame);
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

    if (executed.promotion) audioFX.play('promote');
    else if (executed.flags.includes('k') || executed.flags.includes('q')) audioFX.play('castle');
    else if (work.isCheck()) audioFX.play('check');
    else if (executed.flags.includes('c') || executed.flags.includes('e')) audioFX.play('capture');
    else audioFX.play('move');

    const record: PlayedMoveRecord = {
      from: executed.from,
      to: executed.to,
      promotion: executed.promotion,
      san: executed.san,
      uci: moveToUci(executed),
      mover: executed.color,
      fenAfter: work.fen(),
      flags: executed.flags,
    };

    const nextBranch = [...exploreMoves, record];
    setExploreMoves(nextBranch);

    // Optional Auto-Reply from Stockfish to test continuations interactively
    if (autoReply && !work.isGameOver()) {
      const reqSnap = liveReqRef.current + 1;
      setLiveLoading(true);
      setLiveError('');
      try {
        const res = await stockfishService.evaluatePosition(work.fen(), { depth: 11, movetime: 650 });
        if (res.bestMoveUci) {
          const replyGame = safeLoadFen(work.fen());
          const verifiedReply = replyGame ? findLegalMoveByUci(replyGame, res.bestMoveUci) : null;
          if (verifiedReply && replyGame) {
            const replyExec = replyGame.move({
              from: verifiedReply.from,
              to: verifiedReply.to,
              promotion: verifiedReply.promotion as PromoPiece | undefined,
            });
            if (replyExec) {
              setExploreMoves((prev) => {
                // Only append if user hasn't cleared/navigated away
                if (prev.length !== nextBranch.length) return prev;
                audioFX.play(replyGame.isCheck() ? 'check' : 'move');
                return [
                  ...prev,
                  {
                    from: replyExec.from,
                    to: replyExec.to,
                    promotion: replyExec.promotion,
                    san: replyExec.san,
                    uci: moveToUci(replyExec),
                    mover: replyExec.color,
                    fenAfter: replyGame.fen(),
                    flags: replyExec.flags,
                  },
                ];
              });
            }
          }
        }
      } catch (err) {
        if (liveReqRef.current <= reqSnap) {
          setLiveError(err instanceof Error ? err.message : 'تعذر حساب الرد التلقائي من Stockfish.');
        }
      } finally {
        setLiveLoading(false);
      }
    }
  };

  const stepMainLine = (nextIdx: number) => {
    setExploreMoves([]);
    setViewIdx(nextIdx);
  };

  const activeAnalyzed = !isExploring && review && viewIdx >= 0 ? review.moves[viewIdx] : null;
  const lastMove = isExploring
    ? { from: exploreMoves[exploreMoves.length - 1].from, to: exploreMoves[exploreMoves.length - 1].to }
    : viewIdx >= 0 && moves[viewIdx]
    ? { from: moves[viewIdx].from, to: moves[viewIdx].to }
    : null;

  // Arrows verified strictly by chess.js
  const arrows: BoardArrow[] = useMemo(() => {
    const out: BoardArrow[] = [];

    if (isExploring) {
      // Show live Stockfish best move arrow for current explored position
      if (liveEval?.bestMoveUci) {
        const verified = findLegalMoveByUci(currentGame, liveEval.bestMoveUci);
        if (verified) {
          out.push({ from: verified.from, to: verified.to, color: '#81b64c' });
        }
      }
      return out;
    }

    if (activeAnalyzed) {
      const beforeGame = safeLoadFen(activeAnalyzed.fenBefore);
      if (beforeGame) {
        const verifiedBest = activeAnalyzed.bestMoveUci
          ? findLegalMoveByUci(beforeGame, activeAnalyzed.bestMoveUci)
          : null;
        const verifiedPlayed = activeAnalyzed.uci
          ? findLegalMoveByUci(beforeGame, activeAnalyzed.uci)
          : null;

        if (verifiedBest && activeAnalyzed.bestMoveUci !== activeAnalyzed.uci) {
          out.push({ from: verifiedBest.from, to: verifiedBest.to, color: '#81b64c' });
          if (
            verifiedPlayed &&
            (activeAnalyzed.classification === 'blunder' ||
              activeAnalyzed.classification === 'mistake' ||
              activeAnalyzed.classification === 'inaccuracy')
          ) {
            out.push({
              from: verifiedPlayed.from,
              to: verifiedPlayed.to,
              color: activeAnalyzed.classification === 'blunder' ? '#ca3431' : '#e6912c',
            });
          }
        }
      }
    } else if (liveEval?.bestMoveUci) {
      const verified = findLegalMoveByUci(currentGame, liveEval.bestMoveUci);
      if (verified) {
        out.push({ from: verified.from, to: verified.to, color: '#81b64c' });
      }
    }

    return out;
  }, [isExploring, activeAnalyzed, liveEval, currentGame]);

  const badge: BoardBadge | null = activeAnalyzed && moves[viewIdx]
    ? { square: moves[viewIdx].to, classification: activeAnalyzed.classification }
    : null;

  const evalCp = isExploring
    ? liveEval?.scoreWhiteCp ?? 0
    : activeAnalyzed
    ? activeAnalyzed.evalAfterWhite
    : liveEval?.scoreWhiteCp ?? 0;

  const pvSanList = useMemo(() => {
    if (!liveEval?.pvUci?.length) return [];
    return formatPvAsSan(currentFen, liveEval.pvUci, 6);
  }, [currentFen, liveEval?.pvUci]);

  const renderEvalGraph = () => {
    if (!review || review.moves.length === 0) return null;
    const pts = review.moves.map((m, i) => {
      const clamped =
        Math.abs(m.evalAfterWhite) >= MATE_SCORE - 500
          ? m.evalAfterWhite > 0
            ? 800
            : -800
          : Math.max(-800, Math.min(800, m.evalAfterWhite));
      const x = (i / Math.max(1, review.moves.length - 1)) * 100;
      const y = 50 - (clamped / 800) * 44;
      return { x, y, i };
    });
    const pathD =
      `M 0 50 ` + pts.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ` L 100 50 Z`;
    const activeX = viewIdx >= 0 ? pts[viewIdx]?.x ?? 0 : 0;

    return (
      <div className="bg-[#21201d] rounded-md border border-[#33312e] p-2">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-14 cursor-pointer"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = (e.clientX - rect.left) / rect.width;
            const idx = Math.min(review.moves.length - 1, Math.max(0, Math.round(frac * (review.moves.length - 1))));
            stepMainLine(idx);
          }}
        >
          <rect x="0" y="0" width="100" height="100" fill="#2c2a27" />
          <path d={pathD} fill="#f0eee9" fillOpacity="0.9" />
          <line x1="0" y1="50" x2="100" y2="50" stroke="#888" strokeWidth="0.6" strokeDasharray="2 2" />
          <line x1={activeX} y1="0" x2={activeX} y2="100" stroke="#81b64c" strokeWidth="1.2" />
        </svg>
      </div>
    );
  };

  const ORDER_CLASSES: MoveClassification[] = [
    'brilliant',
    'best',
    'good',
    'book',
    'inaccuracy',
    'mistake',
    'blunder',
  ];

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Board */}
      <div className="lg:col-span-7 flex flex-col items-center gap-3">
        {/* Clear Mode Banner: Original Line vs Exploratory Branch */}
        <div
          className={`w-full max-w-[600px] px-3.5 py-2 rounded-md border flex flex-wrap items-center justify-between gap-2 text-xs ${
            isExploring
              ? 'bg-[#e6912c]/15 border-[#e6912c]/50 text-[#ffd7a3]'
              : 'bg-[#262421] border-[#3c3a37] text-[#e6e4e0]'
          }`}
        >
          <span className="flex items-center gap-2 font-bold">
            <GitBranch className="w-4 h-4 shrink-0" />
            {isExploring
              ? `التفرع التجريبي (+${exploreMoves.length} نقلة بديلة عن النقلة ${Math.max(0, viewIdx + 1)})`
              : 'الخط الأصلي للمباراة — حرّك أي قطعة لتجربة بديل'}
          </span>
          <button
            type="button"
            onClick={() => setAutoReply((v) => !v)}
            className={`px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
              autoReply ? 'bg-[#81b64c] text-white' : 'bg-[#383531] text-[#aba8a2]'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>الرد التلقائي: {autoReply ? 'مفعّل' : 'مغلق'}</span>
          </button>
        </div>

        <ChessBoard
          game={currentGame}
          flipped={flipped}
          interactive={!officialOutcome.ended && !analyzing}
          allowedColor="both"
          lastMove={lastMove}
          arrows={arrows}
          badge={badge}
          showEvalBar={true}
          evalCp={evalCp}
          onMove={handleExploreMove}
          sizeClass="w-full max-w-[600px]"
        />

        {/* Branch Control Buttons */}
        {isExploring && (
          <div className="w-full max-w-[600px] grid grid-cols-3 gap-2 text-xs">
            <button
              type="button"
              onClick={() => setExploreMoves((prev) => prev.slice(0, -1))}
              className="py-2 rounded bg-[#383531] hover:bg-[#46433e] font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>رجوع نقلة</span>
            </button>
            <button
              type="button"
              onClick={() => setExploreMoves([])}
              className="py-2 rounded bg-[#1baca6]/25 hover:bg-[#1baca6]/40 text-[#72ebe5] font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>العودة للمباراة</span>
            </button>
            <button
              type="button"
              onClick={() => setExploreMoves([])}
              className="py-2 rounded bg-[#ca3431]/25 hover:bg-[#ca3431]/40 text-[#ff9c99] font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>مسح التفرع</span>
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="px-3 py-1.5 rounded bg-[#262421] border border-[#3c3a37] hover:bg-[#383531] flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>تدوير الرقعة</span>
          </button>
          <button
            type="button"
            onClick={handleCopyFen}
            className="px-3 py-1.5 rounded bg-[#262421] border border-[#3c3a37] hover:bg-[#383531] flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{copiedMsg || 'نسخ FEN'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportPgn}
            disabled={moves.length === 0}
            className="px-3 py-1.5 rounded bg-[#262421] border border-[#3c3a37] hover:bg-[#383531] flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير PGN</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="px-3 py-1.5 rounded bg-[#262421] border border-[#3c3a37] hover:bg-[#383531] flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>استيراد PGN / FEN</span>
          </button>
        </div>
      </div>

      {/* Review Panel */}
      <div className="lg:col-span-5 bg-[#262421] border border-[#3c3a37] rounded-lg overflow-hidden flex flex-col">
        <div className="p-4 border-b border-[#3c3a37] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-lg font-extrabold text-[#f3f2ef]">تحليل واستكشاف تفاعلي</h1>
              <p className="text-xs text-[#aba8a2]">
                {review?.engineLabel || 'Stockfish 19 + استكشاف حر عبر chess.js'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => runReview()}
              disabled={analyzing || moves.length === 0}
              className="chess-btn-primary px-4 py-2 rounded-md text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{analyzing ? `${progress.done}/${progress.total}` : 'تحليل كامل'}</span>
            </button>
          </div>

          {analyzing && (
            <div className="w-full h-2 rounded-full bg-[#21201d] overflow-hidden">
              <div
                className="h-full bg-[#81b64c] transition-all duration-150"
                style={{
                  width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                }}
              />
            </div>
          )}

          {/* Live Stockfish Readout Box */}
          <div className="p-3 rounded-md bg-[#21201d] border border-[#33312e] space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold text-[#f3f2ef]">
                <Cpu className="w-3.5 h-3.5 text-[#81b64c]" />
                <span>التقييم الحي ({liveLoading ? 'يحسب...' : formatEvalShort(evalCp)})</span>
              </span>
              {liveEval && (
                <span className="font-mono text-[10.5px] text-[#1baca6]" dir="ltr">
                  {liveEval.source === 'stockfish-19-wasm'
                    ? 'SF19 WASM'
                    : liveEval.source === 'lichess-cloud-eval'
                    ? 'Cloud Eval'
                    : 'SF Online'}{' '}
                  · D{liveEval.depth}
                </span>
              )}
            </div>
            {officialOutcome.ended ? (
              <div className="text-[#81b64c] font-bold">
                {officialOutcome.title} · {officialOutcome.reason}
              </div>
            ) : liveError ? (
              <div className="text-[#ff9c99] text-[11px]">{liveError}</div>
            ) : liveEval?.bestMoveSan ? (
              <div className="text-[11px] text-[#aba8a2] flex flex-wrap items-center gap-1.5" dir="ltr">
                <span className="text-[#81b64c] font-bold font-mono">Best: {liveEval.bestMoveSan}</span>
                {pvSanList.length > 0 && (
                  <span className="font-mono text-[#c5c2bc] truncate">
                    ({pvSanList.join(' ')})
                  </span>
                )}
              </div>
            ) : null}
          </div>

          {importError && !showImport && (
            <div className="p-2.5 rounded-md bg-[#ca3431]/20 border border-[#ca3431]/50 text-xs text-[#ff9c99]">
              {importError}
            </div>
          )}

          {showImport && (
            <div className="p-3 rounded-md bg-[#21201d] border border-[#3c3a37] space-y-2">
              <textarea
                value={pgnInput}
                onChange={(e) => setPgnInput(e.target.value)}
                rows={4}
                dir="ltr"
                placeholder="الصق نص PGN هنا..."
                className="w-full p-2 rounded bg-[#2b2926] border border-[#3c3a37] font-mono text-[11px] text-[#f3f2ef]"
              />
              <button
                type="button"
                onClick={() => loadPgn(pgnInput, true)}
                className="chess-btn-primary w-full py-1.5 rounded text-xs cursor-pointer"
              >
                استيراد وتحليل PGN
              </button>
              <div className="pt-2 border-t border-[#33312e] flex gap-1.5">
                <input
                  type="text"
                  value={fenInput}
                  onChange={(e) => setFenInput(e.target.value)}
                  dir="ltr"
                  placeholder="أو الصق FEN هنا..."
                  className="flex-1 px-2 py-1.5 rounded bg-[#2b2926] border border-[#3c3a37] font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={handleLoadFen}
                  className="px-3 py-1.5 rounded bg-[#383531] text-xs font-bold cursor-pointer"
                >
                  تحميل
                </button>
              </div>
              {importError && <div className="text-xs text-[#ff9c99]">{importError}</div>}
            </div>
          )}

          {/* Accuracy % & Eval Graph */}
          {review && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="p-2 rounded-md bg-[#f0eee9] text-[#21201d]">
                  <div className="text-[10.5px] font-bold">دقة الأبيض</div>
                  <div className="font-mono text-xl font-extrabold tabular-nums">
                    {review.whiteAccuracy}%
                  </div>
                </div>
                <div className="p-2 rounded-md bg-[#181715] border border-[#3c3a37] text-[#f3f2ef]">
                  <div className="text-[10.5px] font-bold text-[#aba8a2]">دقة الأسود</div>
                  <div className="font-mono text-xl font-extrabold tabular-nums">
                    {review.blackAccuracy}%
                  </div>
                </div>
              </div>

              {renderEvalGraph()}

              <div className="grid grid-cols-7 gap-1 text-center text-[10px]">
                {ORDER_CLASSES.map((cls) => (
                  <div key={cls} className="bg-[#21201d] rounded py-1 border border-[#2f2d29]">
                    <div className="font-mono font-bold text-xs" style={{ color: CLASSIFICATION_META[cls].color }}>
                      {CLASSIFICATION_META[cls].symbol}
                    </div>
                    <div className="font-mono tabular-nums text-[#f3f2ef]">
                      {review.counts.w[cls]}/{review.counts.b[cls]}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Exploratory Branch Moves Strip */}
          {isExploring && (
            <div className="p-2.5 rounded-md bg-[#e6912c]/12 border border-[#e6912c]/40 space-y-1">
              <div className="text-[11px] font-bold text-[#ffd7a3]">سلسلة التفرع التجريبي:</div>
              <div className="font-mono text-xs text-[#f3f2ef] flex flex-wrap gap-1.5" dir="ltr">
                {exploreMoves.map((em, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setExploreMoves((prev) => prev.slice(0, idx + 1))}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      idx === exploreMoves.length - 1
                        ? 'bg-[#e6912c] text-[#21201d] font-bold'
                        : 'bg-[#21201d] hover:bg-[#383531]'
                    }`}
                  >
                    {em.san}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Current Move Coach Explanation (original game) */}
          {activeAnalyzed && (
            <div className="p-3 rounded-md bg-[#21201d] border border-[#3c3a37] flex items-start gap-2.5">
              <span
                className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center font-mono text-xs font-bold text-white ${
                  CLASSIFICATION_META[activeAnalyzed.classification].bg
                }`}
              >
                {CLASSIFICATION_META[activeAnalyzed.classification].symbol}
              </span>
              <div className="text-xs leading-relaxed">
                <div className="font-bold mb-0.5" style={{ color: CLASSIFICATION_META[activeAnalyzed.classification].color }}>
                  {CLASSIFICATION_META[activeAnalyzed.classification].label} ·{' '}
                  <span className="font-mono text-[#f3f2ef]" dir="ltr">{activeAnalyzed.san}</span>
                </div>
                <p className="text-[#e6e4e0]">{activeAnalyzed.comment}</p>
              </div>
            </div>
          )}
        </div>

        {/* Clickable Original Moves List */}
        <div className="max-h-[180px] overflow-y-auto chess-scrollbar bg-[#21201d] p-1" dir="ltr">
          {moves.length === 0 ? (
            <div className="text-center text-xs text-[#7d7973] py-6" dir="rtl">
              لا توجد نقلات محملة — يمكنك تحريك القطع مباشرة لاستكشاف الموقف.
            </div>
          ) : (
            Array.from({ length: Math.ceil(moves.length / 2) }).map((_, i) => {
              const wi = i * 2;
              const bi = i * 2 + 1;
              const wm = moves[wi];
              const bm = moves[bi];
              const wa = review?.moves[wi];
              const ba = review?.moves[bi];
              return (
                <div key={i} className="grid grid-cols-[36px_1fr_1fr] items-center font-mono text-xs tabular-nums">
                  <span className="text-[#7d7973] text-right pr-2">{i + 1}.</span>
                  <button
                    type="button"
                    onClick={() => stepMainLine(wi)}
                    className={`px-2 py-1 rounded text-left flex items-center justify-between cursor-pointer ${
                      !isExploring && viewIdx === wi ? 'bg-white/18 text-white font-bold' : 'hover:bg-white/8 text-[#f3f2ef]'
                    }`}
                  >
                    <span>{wm.san}</span>
                    {wa && (
                      <span style={{ color: CLASSIFICATION_META[wa.classification].color }}>
                        {CLASSIFICATION_META[wa.classification].symbol}
                      </span>
                    )}
                  </button>
                  {bm ? (
                    <button
                      type="button"
                      onClick={() => stepMainLine(bi)}
                      className={`px-2 py-1 rounded text-left flex items-center justify-between cursor-pointer ${
                        !isExploring && viewIdx === bi ? 'bg-white/18 text-white font-bold' : 'hover:bg-white/8 text-[#f3f2ef]'
                      }`}
                    >
                      <span>{bm.san}</span>
                      {ba && (
                        <span style={{ color: CLASSIFICATION_META[ba.classification].color }}>
                          {CLASSIFICATION_META[ba.classification].symbol}
                        </span>
                      )}
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Navigation Bar */}
        <div dir="ltr" className="grid grid-cols-4 gap-1 p-2 border-t border-[#3c3a37] bg-[#23211e]">
          <button
            type="button"
            onClick={() => stepMainLine(-1)}
            disabled={viewIdx < 0 && !isExploring}
            className="py-1.5 rounded hover:bg-[#383531] disabled:opacity-30 flex justify-center cursor-pointer"
          >
            <ChevronsLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (isExploring) setExploreMoves((prev) => prev.slice(0, -1));
              else stepMainLine(Math.max(-1, viewIdx - 1));
            }}
            disabled={viewIdx < 0 && !isExploring}
            className="py-1.5 rounded hover:bg-[#383531] disabled:opacity-30 flex justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => stepMainLine(Math.min(moves.length - 1, viewIdx + 1))}
            disabled={viewIdx >= moves.length - 1}
            className="py-1.5 rounded hover:bg-[#383531] disabled:opacity-30 flex justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => stepMainLine(moves.length - 1)}
            disabled={viewIdx >= moves.length - 1}
            className="py-1.5 rounded hover:bg-[#383531] disabled:opacity-30 flex justify-center cursor-pointer"
          >
            <ChevronsRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
