import React, { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, RotateCcw, Trophy } from 'lucide-react';
import { CHESS_LESSONS, ENDGAME_SCENARIOS, EndgameScenario } from '../data/lessons';
import {
  Chess,
  Move,
  PromoPiece,
  checkOfficialOutcome,
  cloneGame,
  findLegalMoveByUci,
  moveToUci,
  safeLoadFen,
} from '../engine/chess';
import { stockfishService } from '../engine/stockfishService';
import { audioFX } from '../engine/audio';
import { BoardArrow, ChessBoard } from '../components/ChessBoard';

function loadScenarioGame(fen: string): Chess {
  return safeLoadFen(fen) || new Chess();
}

export const LearnView: React.FC = () => {
  const [section, setSection] = useState<'lessons' | 'endgames'>('endgames');

  // Lessons state
  const [lessonIdx, setLessonIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [lessonStatus, setLessonStatus] = useState<'playing' | 'correct' | 'wrong'>('playing');

  // Endgame interactive trainer state
  const [scenario, setScenario] = useState<EndgameScenario>(ENDGAME_SCENARIOS[0]);
  const [egGame, setEgGame] = useState<Chess>(() => loadScenarioGame(ENDGAME_SCENARIOS[0].fen));
  const [egLastMove, setEgLastMove] = useState<{ from: string; to: string } | null>(null);
  const [egThinking, setEgThinking] = useState(false);
  const [egResult, setEgResult] = useState<string>('');
  const [egError, setEgError] = useState<string>('');
  const [egMoves, setEgMoves] = useState(0);

  const lesson = CHESS_LESSONS[lessonIdx];
  const step = lesson.steps[stepIdx];
  const lessonGame = useMemo(() => loadScenarioGame(step.fen), [step.fen]);

  const handleLessonMove = (mv: Move) => {
    const work = cloneGame(lessonGame);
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
      setLessonStatus('wrong');
      setTimeout(() => setLessonStatus('playing'), 700);
      return;
    }

    const uci = moveToUci(executed).toLowerCase();
    const expected = step.expectedUci.trim().toLowerCase();
    if (uci === expected || executed.san.toLowerCase() === expected) {
      audioFX.play('correct');
      setLessonStatus('correct');
    } else {
      audioFX.play('wrong');
      setLessonStatus('wrong');
      setTimeout(() => setLessonStatus('playing'), 700);
    }
  };

  const startEndgame = (sc: EndgameScenario) => {
    setScenario(sc);
    setEgGame(loadScenarioGame(sc.fen));
    setEgLastMove(null);
    setEgResult('');
    setEgError('');
    setEgMoves(0);
    setEgThinking(false);
  };

  const handleEndgameMove = async (mv: Move) => {
    if (egThinking || egResult) return;
    setEgError('');

    const work = cloneGame(egGame);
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
    if (!executed) return;

    setEgGame(work);
    setEgLastMove({ from: executed.from, to: executed.to });
    setEgMoves((m) => m + 1);
    audioFX.play(
      executed.promotion
        ? 'promote'
        : executed.flags.includes('c') || executed.flags.includes('e')
        ? 'capture'
        : work.isCheck()
        ? 'check'
        : 'move'
    );

    const out = checkOfficialOutcome(work);
    if (out.ended) {
      setEgResult(`${out.title} · ${out.reason}`);
      audioFX.play('gameover');
      return;
    }

    setEgThinking(true);
    try {
      const botRes = await stockfishService.getBotMove(work.fen(), scenario.botElo);
      const w2 = cloneGame(work);
      const bm = findLegalMoveByUci(w2, botRes.uci);
      if (bm) {
        const botExec = w2.move({
          from: bm.from,
          to: bm.to,
          promotion: bm.promotion as PromoPiece | undefined,
        });
        if (botExec) {
          setEgGame(w2);
          setEgLastMove({ from: botExec.from, to: botExec.to });
          audioFX.play(w2.isCheck() ? 'check' : 'move');
          const out2 = checkOfficialOutcome(w2);
          if (out2.ended) {
            setEgResult(`${out2.title} · ${out2.reason}`);
            audioFX.play('gameover');
          }
        }
      }
    } catch (err) {
      setEgError(
        err instanceof Error
          ? err.message
          : 'تعذر الاتصال بمحرك Stockfish لحساب رد الكمبيوتر.'
      );
    } finally {
      setEgThinking(false);
    }
  };

  // Show arrow strictly only if confirmed legal by chess.js
  const lessonArrows: BoardArrow[] = [];
  if (step.arrowUci && lessonStatus !== 'correct') {
    const legalArrow = findLegalMoveByUci(lessonGame, step.arrowUci);
    if (legalArrow) {
      lessonArrows.push({ from: legalArrow.from, to: legalArrow.to, color: '#81b64c' });
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#f3f2ef]">التعليم وتدريب النهايات</h1>
          <p className="text-xs text-[#aba8a2]">
            دروس تفاعلية خطوة بخطوة وتدريب عملي على مواقف نهايات حقيقية ضد Stockfish وchess.js
          </p>
        </div>
        <div className="flex bg-[#21201d] p-1 rounded-lg border border-[#3c3a37]">
          <button
            type="button"
            onClick={() => setSection('endgames')}
            className={`px-4 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              section === 'endgames' ? 'bg-[#383531] text-[#f3f2ef]' : 'text-[#aba8a2]'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 text-[#f0ad58]" />
            <span>نهايات الشطرنج</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('lessons')}
            className={`px-4 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              section === 'lessons' ? 'bg-[#383531] text-[#f3f2ef]' : 'text-[#aba8a2]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#81b64c]" />
            <span>الدروس التفاعلية</span>
          </button>
        </div>
      </div>

      {section === 'endgames' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 flex justify-center">
            <ChessBoard
              game={egGame}
              flipped={scenario.playerColor === 'b'}
              interactive={!egThinking && !egResult}
              allowedColor={scenario.playerColor}
              lastMove={egLastMove}
              onMove={handleEndgameMove}
              sizeClass="w-full max-w-[580px]"
            />
          </div>
          <div className="lg:col-span-5 bg-[#262421] border border-[#3c3a37] rounded-lg p-5 space-y-4">
            <div className="space-y-1">
              <div className="text-xs font-bold text-[#81b64c]">
                {scenario.difficulty} · {egMoves} نقلة · Stockfish ({scenario.botElo})
              </div>
              <h2 className="text-xl font-extrabold text-[#f3f2ef]">{scenario.title}</h2>
              <p className="text-xs text-[#e6e4e0] leading-relaxed">{scenario.goal}</p>
            </div>

            <div className="p-3 rounded-md bg-[#21201d] border border-[#33312e] text-xs text-[#aba8a2] leading-relaxed">
              <span className="font-bold text-[#f0ad58]">نصيحة: </span>
              {scenario.tip}
            </div>

            {egThinking && (
              <div className="p-2.5 rounded-md bg-[#21201d] text-xs font-semibold text-[#81b64c]">
                يفكر Stockfish في أفضل رد...
              </div>
            )}

            {egError && (
              <div className="p-3 rounded-md bg-[#ca3431]/20 border border-[#ca3431]/50 text-xs text-[#ff9c99]">
                {egError}
              </div>
            )}

            {egResult && (
              <div className="p-3 rounded-md bg-[#81b64c]/20 border border-[#81b64c]/50 text-sm font-bold text-[#c7ed9e]">
                {egResult}
              </div>
            )}

            <button
              type="button"
              onClick={() => startEndgame(scenario)}
              className="w-full py-2.5 rounded-md bg-[#383531] hover:bg-[#46433e] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة الموقف</span>
            </button>

            <div className="pt-2 border-t border-[#33312e] space-y-1.5">
              <div className="text-xs font-bold text-[#aba8a2]">اختر سيناريو النهاية:</div>
              {ENDGAME_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => startEndgame(sc)}
                  className={`w-full p-2.5 rounded-md border text-right transition-colors cursor-pointer ${
                    scenario.id === sc.id
                      ? 'bg-[#383531] border-[#81b64c]'
                      : 'bg-[#21201d] border-[#33312e] hover:border-[#55524c]'
                  }`}
                >
                  <div className="text-sm font-bold text-[#f3f2ef]">{sc.title}</div>
                  <div className="text-[11px] text-[#aba8a2]">{sc.difficulty} · {sc.goal}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 flex justify-center">
            <ChessBoard
              game={lessonGame}
              flipped={lessonGame.turn() === 'b'}
              interactive={lessonStatus !== 'correct'}
              allowedColor={lessonGame.turn()}
              arrows={lessonArrows}
              onMove={handleLessonMove}
              sizeClass="w-full max-w-[580px]"
            />
          </div>
          <div className="lg:col-span-5 bg-[#262421] border border-[#3c3a37] rounded-lg p-5 space-y-4">
            <div className="space-y-1">
              <div className="text-xs font-bold text-[#81b64c]">
                {lesson.categoryLabel} · خطوة {stepIdx + 1} من {lesson.steps.length}
              </div>
              <h2 className="text-xl font-extrabold text-[#f3f2ef]">{lesson.title}</h2>
              <p className="text-xs text-[#aba8a2]">{lesson.subtitle}</p>
            </div>

            <div className="p-3.5 rounded-md bg-[#21201d] border border-[#33312e] text-sm text-[#f3f2ef] leading-relaxed">
              {step.instruction}
            </div>

            {lessonStatus === 'correct' && (
              <div className="p-3.5 rounded-md bg-[#81b64c]/20 border border-[#81b64c]/50 text-xs text-[#d6f5b5] space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>أحسنت!</span>
                </div>
                <p className="leading-relaxed">{step.explanation}</p>
                {stepIdx + 1 < lesson.steps.length ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStepIdx(stepIdx + 1);
                      setLessonStatus('playing');
                    }}
                    className="chess-btn-primary w-full py-2 rounded text-xs cursor-pointer"
                  >
                    الخطوة التالية
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setLessonIdx((lessonIdx + 1) % CHESS_LESSONS.length);
                      setStepIdx(0);
                      setLessonStatus('playing');
                    }}
                    className="chess-btn-primary w-full py-2 rounded text-xs cursor-pointer"
                  >
                    الدرس التالي
                  </button>
                )}
              </div>
            )}

            {lessonStatus === 'wrong' && (
              <div className="p-3 rounded bg-[#ca3431]/20 border border-[#ca3431]/50 text-xs font-bold text-[#ff9c99]">
                اتبع السهم الأخضر على الرقعة لتنفيذ النقلة التعليمية!
              </div>
            )}

            <div className="pt-2 border-t border-[#33312e] space-y-1.5">
              {CHESS_LESSONS.map((l, idx) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setLessonIdx(idx);
                    setStepIdx(0);
                    setLessonStatus('playing');
                  }}
                  className={`w-full p-2.5 rounded-md border text-right cursor-pointer ${
                    lessonIdx === idx
                      ? 'bg-[#383531] border-[#81b64c]'
                      : 'bg-[#21201d] border-[#33312e] hover:border-[#55524c]'
                  }`}
                >
                  <div className="text-sm font-bold text-[#f3f2ef]">{l.title}</div>
                  <div className="text-[11px] text-[#aba8a2]">{l.categoryLabel}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
