import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cpu,
  Flag,
  GraduationCap,
  Lightbulb,
  LineChart,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { CHESS_BOTS, ChessBot } from '../data/bots';
import {
  Chess,
  Move,
  PromoPiece,
  buildOfficialPGN,
  checkOfficialOutcome,
  cloneGame,
  createGame,
  findLegalMoveByUci,
  getCapturedSummaryFromGame,
  moveToUci,
  safeLoadFen,
} from '../engine/chess';
import {
  BotMoveResult,
  MoveClassification,
  stockfishService,
} from '../engine/stockfishService';
import { audioFX } from '../engine/audio';
import { BoardArrow, BoardBadge, ChessBoard, formatEvalShort } from '../components/ChessBoard';
import { ChessPieceSVG, CLASSIFICATION_META } from '../components/Pieces';
import { LocalProfile, applyLocalMatchResult, saveLocalGame } from '../services/localStore';

interface PlayBotsViewProps {
  profile: LocalProfile;
  onDataChanged: () => void;
  onOpenReviewWithPgn: (pgn: string) => void;
}

export const PlayBotsView: React.FC<PlayBotsViewProps> = ({ profile, onDataChanged, onOpenReviewWithPgn }) => {
  const [selectedBot, setSelectedBot] = useState<ChessBot>(CHESS_BOTS[4]); // Tariq 1320 (first UCI_Elo)
  const [coachMode, setCoachMode] = useState(true);
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [flipped, setFlipped] = useState(false);

  // Live chess.js instance preserves full history for threefold repetition & 50-move rule
  const [game, setGame] = useState<Chess>(() => createGame());
  const [thinking, setThinking] = useState(false);
  const [engineError, setEngineError] = useState('');
  const [lastBotReply, setLastBotReply] = useState<BotMoveResult | null>(null);
  const [evalCp, setEvalCp] = useState(0);
  const [gameOver, setGameOver] = useState<{ title: string; reason: string; winner: 'w' | 'b' | 'draw' | 'none' } | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [hintSan, setHintSan] = useState('');
  const [coachBubble, setCoachBubble] = useState<{
    text: string;
    classification?: MoveClassification;
    bestSan?: string;
    bestUci?: string;
  }>({ text: 'مرحباً! اختر البوت لترى إعدادات Stockfish الفعلية وابدأ اللعب.' });
  const [lastBadge, setLastBadge] = useState<BoardBadge | null>(null);
  const [bestArrow, setBestArrow] = useState<BoardArrow | null>(null);

  const sessionRef = useRef(0);

  const startMatch = (bot = selectedBot, color = playerColor) => {
    sessionRef.current++;
    setSelectedBot(bot);
    setPlayerColor(color);
    setFlipped(color === 'b');
    const initial = createGame();
    setGame(initial);
    setThinking(false);
    setEngineError('');
    setLastBotReply(null);
    setEvalCp(0);
    setGameOver(null);
    setHintArrow(null);
    setHintSan('');
    setBestArrow(null);
    setLastBadge(null);
    setCoachBubble({
      text: `مواجهة ضد ${bot.name} — إعدادات المحرك المطلوبة: ${bot.engine.configLabel} (${bot.engine.eloNote}).`,
    });
    audioFX.play('start');

    if (color === 'b') {
      requestBotMove(initial, bot, sessionRef.current);
    }
  };

  const requestBotMove = async (
    currentGame: Chess,
    bot: ChessBot,
    sessionId: number
  ) => {
    setThinking(true);
    setEngineError('');
    try {
      const res = await stockfishService.getBotMove(currentGame.fen(), bot.elo, bot.engine);
      if (sessionId !== sessionRef.current) return;
      setLastBotReply(res);
      setEvalCp(res.evalWhiteCp);
      const work = cloneGame(currentGame);
      const mv = findLegalMoveByUci(work, res.uci);
      if (mv) {
        commitMove(work, mv, bot, false, sessionId);
      }
    } catch (err) {
      if (sessionId === sessionRef.current) {
        setEngineError(
          err instanceof Error
            ? err.message
            : 'تعذر الاتصال بمحرك Stockfish 19 لحساب نقلة البوت.'
        );
      }
    } finally {
      if (sessionId === sessionRef.current) setThinking(false);
    }
  };

  const commitMove = (
    curGame: Chess,
    mv: Move,
    bot: ChessBot,
    isHuman: boolean,
    sessionId: number
  ) => {
    const fenBefore = curGame.fen();
    const prevVerbose = curGame.history({ verbose: true });
    const uciPrefix = prevVerbose.map(moveToUci).join(' ');
    const moveIndex = prevVerbose.length;

    const work = cloneGame(curGame);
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

    const uci = moveToUci(executed);

    if (executed.promotion) audioFX.play('promote');
    else if (executed.flags.includes('k') || executed.flags.includes('q')) audioFX.play('castle');
    else if (work.isCheck()) audioFX.play('check');
    else if (executed.flags.includes('c') || executed.flags.includes('e')) audioFX.play('capture');
    else audioFX.play('move');

    setHintArrow(null);
    setHintSan('');
    setBestArrow(null);
    setLastBadge(null);
    setGame(work);

    const outcome = checkOfficialOutcome(work);
    if (outcome.ended) {
      setGameOver({ title: outcome.title, reason: outcome.reason, winner: outcome.winner });
      audioFX.play('gameover');
      saveCompletedBotGame(work, bot, outcome.winner, outcome.reason);
    }

    if (isHuman && coachMode) {
      stockfishService
        .evaluateMoveForCoach(fenBefore, uci, moveIndex, uciPrefix)
        .then((res) => {
          if (sessionId !== sessionRef.current) return;
          setEvalCp(res.evalAfterWhite);
          setCoachBubble({
            text: res.comment,
            classification: res.classification,
            bestSan: res.bestMoveSan,
            bestUci: res.bestMoveUci,
          });
          setLastBadge({ square: executed!.to, classification: res.classification });
          if (
            res.bestMoveUci &&
            res.bestMoveUci !== uci &&
            (res.classification === 'blunder' || res.classification === 'mistake' || res.classification === 'inaccuracy')
          ) {
            const checkGame = safeLoadFen(fenBefore);
            const verifiedBest = checkGame ? findLegalMoveByUci(checkGame, res.bestMoveUci) : null;
            if (verifiedBest) {
              setBestArrow({
                from: verifiedBest.from,
                to: verifiedBest.to,
                color: '#81b64c',
              });
            }
          }
          if (res.classification === 'blunder') audioFX.play('blunder');
        })
        .catch(() => {});
    }

    if (!outcome.ended && isHuman) {
      requestBotMove(work, bot, sessionId);
    }
  };

  const saveCompletedBotGame = (
    finalGame: Chess,
    bot: ChessBot,
    winner: 'w' | 'b' | 'draw' | 'none',
    reason: string
  ) => {
    const pgn = buildOfficialPGN(
      finalGame,
      {
        White: playerColor === 'w' ? profile.username : bot.name,
        Black: playerColor === 'b' ? profile.username : bot.name,
      },
      winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2'
    );
    const result = winner === 'draw' ? 'draw' : winner === playerColor ? 'win' : 'loss';
    saveLocalGame({
      opponentName: `${bot.name} (${bot.engine.configLabel})`,
      opponentType: 'bot',
      opponentRating: bot.elo,
      playerColor,
      result,
      reason,
      timeControl: 'بدون مؤقت',
      pgn,
      finalFen: finalGame.fen(),
      moveCount: Math.ceil(finalGame.history().length / 2),
    });
    applyLocalMatchResult(result);
    onDataChanged();
  };

  const handleHumanMove = (mv: Move) => {
    if (gameOver || thinking || game.turn() !== playerColor) return;
    commitMove(game, mv, selectedBot, true, sessionRef.current);
  };

  const handleTakeback = () => {
    const histLen = game.history().length;
    if (histLen === 0 || thinking) return;
    sessionRef.current++;
    const plies = histLen >= 2 && game.turn() === playerColor ? 2 : 1;
    const work = cloneGame(game);
    for (let i = 0; i < plies; i++) {
      work.undo();
    }
    setGame(work);
    setGameOver(null);
    setHintArrow(null);
    setBestArrow(null);
    setLastBadge(null);
    setCoachBubble({ text: 'تم التراجع عن النقلة — جرّب خطة جديدة!' });
  };

  const handleHint = async () => {
    if (gameOver || thinking || game.turn() !== playerColor) return;
    setEngineError('');
    try {
      const res = await stockfishService.getHint(game.fen(), 12);
      if (res.uci) {
        const legal = findLegalMoveByUci(game, res.uci);
        if (legal) {
          setHintArrow({ from: legal.from, to: legal.to, color: '#1baca6' });
          setHintSan(legal.san);
          setEvalCp(res.evalWhite);
          setCoachBubble({
            text: `تلميح Stockfish (عمق ${res.depth}): النقلة المقترحة هي ${legal.san}.`,
          });
        }
      }
    } catch (err) {
      setEngineError(
        err instanceof Error ? err.message : 'تعذر جلب التلميح من Stockfish.'
      );
    }
  };

  const handleReviewCurrent = () => {
    const pgn = buildOfficialPGN(
      game,
      {
        White: playerColor === 'w' ? profile.username : selectedBot.name,
        Black: playerColor === 'b' ? profile.username : selectedBot.name,
      },
      gameOver?.winner === 'w' ? '1-0' : gameOver?.winner === 'b' ? '0-1' : gameOver?.winner === 'draw' ? '1/2-1/2' : '*'
    );
    onOpenReviewWithPgn(pgn);
  };

  useEffect(() => {
    return () => {
      sessionRef.current++;
    };
  }, []);

  const verboseHistory = game.history({ verbose: true });
  const lastMv = verboseHistory.length > 0 ? verboseHistory[verboseHistory.length - 1] : null;
  const cap = getCapturedSummaryFromGame(game);
  const topColor = flipped ? 'w' : 'b';
  const botColor = flipped ? 'b' : 'w';
  const arrows: BoardArrow[] = [];
  if (hintArrow) arrows.push(hintArrow);
  if (bestArrow) arrows.push(bestArrow);

  const botSubtitle = lastBotReply && !lastBotReply.strengthApplied
    ? `${lastBotReply.appliedConfigLabel}`
    : `${selectedBot.engine.configLabel}`;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Board Column */}
      <div className="lg:col-span-7 flex flex-col items-center gap-2" dir="ltr">
        {/* Top Player */}
        <div className="w-full max-w-[600px] flex items-center justify-between px-1">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded flex items-center justify-center text-white font-bold text-sm shrink-0"
              style={{ backgroundColor: topColor === playerColor ? '#81b64c' : selectedBot.color }}
            >
              {topColor === playerColor ? 'أ' : selectedBot.initials}
            </div>
            <div>
              <div className="text-sm font-bold text-[#f3f2ef] flex items-center gap-1.5">
                <span>{topColor === playerColor ? profile.username : selectedBot.name}</span>
                {topColor !== playerColor && (
                  <span className="font-mono text-[11px] text-[#aba8a2]">({botSubtitle})</span>
                )}
              </div>
              <div className="flex items-center min-h-[16px]">
                {(topColor === 'w' ? cap.byWhite : cap.byBlack).map((p, i) => (
                  <span key={i} className="w-3.5 h-3.5 -mr-1"><ChessPieceSVG piece={p} /></span>
                ))}
                {(topColor === 'w' ? cap.diffWhite : cap.diffBlack) > 0 && (
                  <span className="font-mono text-[11px] text-[#aba8a2] ml-2">
                    +{topColor === 'w' ? cap.diffWhite : cap.diffBlack}
                  </span>
                )}
              </div>
            </div>
          </div>
          {thinking && topColor !== playerColor && (
            <span className="text-xs font-semibold text-[#81b64c]">Stockfish يحسب...</span>
          )}
        </div>

        <ChessBoard
          game={game}
          flipped={flipped}
          interactive={!gameOver && !thinking}
          allowedColor={playerColor}
          lastMove={lastMv ? { from: lastMv.from, to: lastMv.to } : null}
          arrows={arrows}
          badge={coachMode ? lastBadge : null}
          showEvalBar={coachMode}
          evalCp={evalCp}
          onMove={handleHumanMove}
          sizeClass="w-full max-w-[600px]"
        />

        {/* Bottom Player */}
        <div className="w-full max-w-[600px] flex items-center justify-between px-1">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded flex items-center justify-center text-white font-bold text-sm shrink-0"
              style={{ backgroundColor: botColor === playerColor ? '#81b64c' : selectedBot.color }}
            >
              {botColor === playerColor ? 'أ' : selectedBot.initials}
            </div>
            <div>
              <div className="text-sm font-bold text-[#f3f2ef] flex items-center gap-1.5">
                <span>{botColor === playerColor ? profile.username : selectedBot.name}</span>
                {botColor !== playerColor && (
                  <span className="font-mono text-[11px] text-[#aba8a2]">({botSubtitle})</span>
                )}
              </div>
              <div className="flex items-center min-h-[16px]">
                {(botColor === 'w' ? cap.byWhite : cap.byBlack).map((p, i) => (
                  <span key={i} className="w-3.5 h-3.5 -mr-1"><ChessPieceSVG piece={p} /></span>
                ))}
                {(botColor === 'w' ? cap.diffWhite : cap.diffBlack) > 0 && (
                  <span className="font-mono text-[11px] text-[#aba8a2] ml-2">
                    +{botColor === 'w' ? cap.diffWhite : cap.diffBlack}
                  </span>
                )}
              </div>
            </div>
          </div>
          {hintSan && (
            <span className="text-xs font-mono font-bold text-[#1baca6]">تلميح: {hintSan}</span>
          )}
        </div>
      </div>

      {/* Right Control Panel */}
      <div className="lg:col-span-5 bg-[#262421] border border-[#3c3a37] rounded-lg overflow-hidden flex flex-col">
        {/* Coach Toggle & Live Bubble */}
        <div className="p-4 border-b border-[#3c3a37] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-sm text-[#f3f2ef]">
              <GraduationCap className="w-5 h-5 text-[#81b64c]" />
              <span>وضع المدرب (Stockfish)</span>
            </div>
            <button
              type="button"
              onClick={() => setCoachMode((v) => !v)}
              className={`px-3 py-1 rounded text-xs font-bold cursor-pointer ${
                coachMode ? 'bg-[#81b64c] text-white' : 'bg-[#383531] text-[#aba8a2]'
              }`}
            >
              {coachMode ? 'مفعّل' : 'مغلق'}
            </button>
          </div>

          {/* Transparent Stockfish Engine Card for Active Bot */}
          <div className="p-3 rounded-lg bg-[#21201d] border border-[#3c3a37] space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold text-[#f3f2ef]">
                <Cpu className="w-4 h-4 text-[#81b64c]" />
                <span>إعدادات المحرك: {selectedBot.name}</span>
              </span>
              <span className="font-mono text-[11px] text-[#81b64c]" dir="ltr">
                {selectedBot.engine.configLabel}
              </span>
            </div>
            <div className="text-[11px] text-[#aba8a2]">{selectedBot.engine.eloNote}</div>
            {lastBotReply && (
              <div className="pt-1.5 border-t border-[#33312e] grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums" dir="ltr">
                <div>
                  <span className="text-[#7d7973] block text-[9.5px]">Last Move</span>
                  <span className="text-[#f3f2ef] font-bold">{lastBotReply.san}</span>
                </div>
                <div>
                  <span className="text-[#7d7973] block text-[9.5px]">Depth / Eval</span>
                  <span className="text-[#f3f2ef] font-bold">
                    D{lastBotReply.depth} ({formatEvalShort(lastBotReply.evalWhiteCp)})
                  </span>
                </div>
                <div>
                  <span className="text-[#7d7973] block text-[9.5px]">Backend</span>
                  <span className="text-[#1baca6] font-bold truncate block">
                    {lastBotReply.source === 'stockfish-19-wasm' ? 'SF19 WASM' : 'Online API'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Explicit honesty warning when cloud API cannot enforce UCI_Elo / Skill Level */}
          {lastBotReply?.strengthWarning && (
            <div className="p-2.5 rounded-lg bg-[#e6912c]/15 border border-[#e6912c]/50 text-[11px] text-[#ffd196] flex items-start gap-2 leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#f0ad58]" />
              <span>{lastBotReply.strengthWarning}</span>
            </div>
          )}

          {coachMode && (
            <div className="p-3 rounded-lg bg-[#21201d] border border-[#3c3a37] text-xs leading-relaxed flex items-start gap-2.5">
              {coachBubble.classification && (
                <span
                  className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center font-mono text-[11px] font-bold text-white ${
                    CLASSIFICATION_META[coachBubble.classification].bg
                  }`}
                >
                  {CLASSIFICATION_META[coachBubble.classification].symbol}
                </span>
              )}
              <div className="text-[#e6e4e0]">{coachBubble.text}</div>
            </div>
          )}

          {engineError && (
            <div className="p-2.5 rounded-lg bg-[#ca3431]/20 border border-[#ca3431]/50 text-xs text-[#ff9c99]">
              {engineError}
            </div>
          )}

          {gameOver && (
            <div className="p-3 rounded-lg bg-[#81b64c]/15 border border-[#81b64c]/40 space-y-2">
              <div className="text-sm font-extrabold text-[#f3f2ef]">
                {gameOver.title} · {gameOver.reason}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => startMatch(selectedBot, playerColor)}
                  className="chess-btn-primary flex-1 py-2 rounded text-xs cursor-pointer"
                >
                  العب مجدداً
                </button>
                <button
                  type="button"
                  onClick={handleReviewCurrent}
                  className="flex-1 py-2 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <LineChart className="w-3.5 h-3.5" />
                  <span>تحليل المباراة</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bot Selector Roster with Transparent Engine Parameters */}
        <div className="p-3 border-b border-[#3c3a37] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#aba8a2]">
            <span className="font-bold">اختر إعدادات Stockfish للبوت</span>
            <div className="flex gap-1">
              {(['w', 'b'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => startMatch(selectedBot, c)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                    playerColor === c ? 'bg-[#81b64c] text-white' : 'bg-[#21201d] text-[#aba8a2]'
                  }`}
                >
                  {c === 'w' ? 'أبيض' : 'أسود'}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {CHESS_BOTS.map((bot) => {
              const active = selectedBot.id === bot.id;
              return (
                <button
                  key={bot.id}
                  type="button"
                  onClick={() => startMatch(bot, playerColor)}
                  title={bot.engine.eloNote}
                  className={`p-1.5 rounded-md border text-center transition-colors cursor-pointer ${
                    active ? 'bg-[#383531] border-[#81b64c]' : 'bg-[#21201d] border-[#33312e] hover:border-[#55524c]'
                  }`}
                >
                  <div
                    className="w-7 h-7 mx-auto rounded flex items-center justify-center text-white text-xs font-bold mb-1"
                    style={{ backgroundColor: bot.color }}
                  >
                    {bot.initials}
                  </div>
                  <div className="text-[10.5px] font-bold text-[#f3f2ef] truncate">{bot.name}</div>
                  <div className="text-[9px] font-mono text-[#aba8a2] tabular-nums leading-tight">
                    {bot.engine.mode === 'uci_elo'
                      ? `Elo ${bot.engine.uciElo}`
                      : bot.engine.mode === 'skill'
                      ? `S${bot.engine.skillLevel}·D${bot.engine.depth}`
                      : `Full·D${bot.engine.depth}`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Moves */}
        <div className="max-h-[140px] overflow-y-auto chess-scrollbar bg-[#21201d] p-2" dir="ltr">
          {verboseHistory.length === 0 ? (
            <div className="text-center text-xs text-[#7d7973] py-3" dir="rtl">
              ابدأ بتحريك أول قطعة
            </div>
          ) : (
            <div className="space-y-0.5 font-mono text-xs tabular-nums">
              {Array.from({ length: Math.ceil(verboseHistory.length / 2) }).map((_, i) => (
                <div key={i} className="grid grid-cols-[34px_1fr_1fr] px-2 py-0.5">
                  <span className="text-[#7d7973]">{i + 1}.</span>
                  <span>{verboseHistory[i * 2]?.san}</span>
                  <span>{verboseHistory[i * 2 + 1]?.san || ''}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Action Toolbar */}
        <div className="p-3 border-t border-[#3c3a37] grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={handleHint}
            disabled={!!gameOver || thinking || game.turn() !== playerColor}
            className="py-2 rounded bg-[#1baca6]/25 hover:bg-[#1baca6]/40 text-[#5ce1db] text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>تلميح</span>
          </button>
          <button
            type="button"
            onClick={handleTakeback}
            disabled={verboseHistory.length === 0 || thinking}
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
            onClick={() => {
              if (!gameOver && verboseHistory.length > 0) {
                const winner = playerColor === 'w' ? 'b' : 'w';
                setGameOver({ title: 'استسلام', reason: 'فاز ' + selectedBot.name, winner });
                audioFX.play('gameover');
                saveCompletedBotGame(game, selectedBot, winner, 'استسلام');
              } else {
                startMatch(selectedBot, playerColor);
              }
            }}
            className="py-2 rounded bg-[#ca3431]/25 hover:bg-[#ca3431]/40 text-[#ff9c99] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" />
            <span>{gameOver ? 'جديد' : 'استسلام'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
