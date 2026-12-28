import React, { useRef, useState } from 'react';
import {
  Chess,
  FILES,
  Move,
  Piece,
  PromoPiece,
  cloneGame,
  getKingSquare,
  parseSq,
  sqName,
  toPieceCode,
} from '../engine/chess';
import { MATE_SCORE, MoveClassification } from '../engine/stockfishService';
import { ChessPieceSVG, CLASSIFICATION_META } from './Pieces';

export interface BoardArrow {
  from: string; // e.g. 'e2'
  to: string;   // e.g. 'e4'
  color: string; // hex or rgba
}

export interface BoardBadge {
  square: string; // e.g. 'e4'
  classification: MoveClassification;
}

interface ChessBoardProps {
  game: Chess;
  flipped?: boolean;
  interactive?: boolean;
  allowedColor?: 'w' | 'b' | 'both' | 'none';
  lastMove?: { from: string; to: string } | null;
  arrows?: BoardArrow[];
  badge?: BoardBadge | null;
  showEvalBar?: boolean;
  evalCp?: number;
  sizeClass?: string;
  onMove?: (mv: Move) => void;
}

export function formatEvalShort(cp: number): string {
  if (Math.abs(cp) >= MATE_SCORE - 500) {
    const plies = Math.max(1, MATE_SCORE - Math.abs(cp));
    return (cp > 0 ? '+M' : '-M') + Math.ceil(plies / 2);
  }
  const p = cp / 100;
  if (Math.abs(p) < 0.05) return '0.0';
  return (p > 0 ? '+' : '') + p.toFixed(1);
}

export function evalToWhiteFrac(cp: number): number {
  if (Math.abs(cp) >= MATE_SCORE - 500) return cp > 0 ? 0.96 : 0.04;
  const c = Math.max(-1200, Math.min(1200, cp));
  return Math.max(0.05, Math.min(0.95, 1 / (1 + Math.exp(-c / 290))));
}

function isValidSquareName(sq: string): boolean {
  if (!sq || sq.length !== 2) return false;
  const { r, c } = parseSq(sq);
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  game,
  flipped = false,
  interactive = true,
  allowedColor = 'both',
  lastMove = null,
  arrows = [],
  badge = null,
  showEvalBar = false,
  evalCp = 0,
  sizeClass = 'w-full max-w-[600px]',
  onMove,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const [selectedSq, setSelectedSq] = useState<string | null>(null);
  const [dragInfo, setDragInfo] = useState<{
    fromSq: string;
    piece: Piece;
    x: number;
    y: number;
    size: number;
    moved: boolean;
  } | null>(null);
  const [hoverSq, setHoverSq] = useState<string | null>(null);
  const [pendingPromo, setPendingPromo] = useState<Move[] | null>(null);
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const rightDragStart = useRef<string | null>(null);

  const turn = game.turn();
  const grid = game.board();

  const canSelectColor = (color: 'w' | 'b') => {
    if (!interactive) return false;
    if (allowedColor === 'none') return false;
    if (color !== turn) return false;
    return allowedColor === 'both' || allowedColor === color;
  };

  // All legal moves come strictly from chess.js
  const allLegal: Move[] = interactive ? game.moves({ verbose: true }) : [];
  const legalFromSelected = selectedSq
    ? allLegal.filter((m) => m.from === selectedSq)
    : [];

  const kingInCheckSq = game.isCheck() ? getKingSquare(game, turn) : null;

  const getSquareAtPoint = (clientX: number, clientY: number) => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return null;
    }
    const vc = Math.min(7, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8)));
    const vr = Math.min(7, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8)));
    const r = flipped ? 7 - vr : vr;
    const c = flipped ? 7 - vc : vc;
    return {
      r,
      c,
      sq: sqName(r, c),
      sqSize: rect.width / 8,
    };
  };

  const commitVerifiedMove = (candidate: Move) => {
    // Double-verify through a cloned chess.js instance before emitting
    const verifier = cloneGame(game);
    try {
      const executed = verifier.move({
        from: candidate.from,
        to: candidate.to,
        promotion: candidate.promotion as PromoPiece | undefined,
      });
      if (executed) {
        onMove?.(executed);
      }
    } catch {
      // Strictly reject any illegal move
    }
  };

  const tryCommitMove = (fromSq: string, toSq: string) => {
    const matches = allLegal.filter((m) => m.from === fromSq && m.to === toSq);
    if (matches.length === 0) return false;
    setSelectedSq(null);
    setUserArrows([]);
    if (matches.length > 1 && matches[0].promotion) {
      setPendingPromo(matches);
      return true;
    }
    commitVerifiedMove(matches[0]);
    return true;
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const hit = getSquareAtPoint(e.clientX, e.clientY);
    if (!hit) return;

    // Right click draws custom orange tactical arrows
    if (e.button === 2) {
      rightDragStart.current = hit.sq;
      return;
    }
    if (e.button !== 0) return;

    if (userArrows.length > 0) setUserArrows([]);
    if (!interactive) return;

    const cell = grid[hit.r][hit.c];
    const own = cell && canSelectColor(cell.color);

    if (selectedSq && !own) {
      const ok = tryCommitMove(selectedSq, hit.sq);
      if (!ok) setSelectedSq(null);
      return;
    }

    if (own && cell) {
      setSelectedSq(hit.sq);
      setDragInfo({
        fromSq: hit.sq,
        piece: toPieceCode(cell),
        x: e.clientX,
        y: e.clientY,
        size: hit.sqSize,
        moved: false,
      });
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } else {
      setSelectedSq(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragInfo) return;
    const dx = e.clientX - dragInfo.x;
    const dy = e.clientY - dragInfo.y;
    const moved = dragInfo.moved || Math.hypot(dx, dy) > 4;
    setDragInfo({ ...dragInfo, x: e.clientX, y: e.clientY, moved });
    if (moved) {
      const hit = getSquareAtPoint(e.clientX, e.clientY);
      setHoverSq(hit ? hit.sq : null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.button === 2 && rightDragStart.current) {
      const hit = getSquareAtPoint(e.clientX, e.clientY);
      const from = rightDragStart.current;
      rightDragStart.current = null;
      if (hit) {
        const to = hit.sq;
        if (from !== to) {
          setUserArrows((prev) => {
            const exists = prev.some((a) => a.from === from && a.to === to);
            if (exists) return prev.filter((a) => !(a.from === from && a.to === to));
            return [...prev, { from, to, color: '#f59e0b' }];
          });
        }
      }
      return;
    }

    if (!dragInfo) return;
    const info = dragInfo;
    setDragInfo(null);
    setHoverSq(null);

    if (info.moved) {
      const hit = getSquareAtPoint(e.clientX, e.clientY);
      if (hit && hit.sq !== info.fromSq) {
        const ok = tryCommitMove(info.fromSq, hit.sq);
        if (!ok) setSelectedSq(info.fromSq);
      }
    }
  };

  const renderArrows = () => {
    const combined = [...arrows, ...userArrows].filter(
      (a) => isValidSquareName(a.from) && isValidSquareName(a.to) && a.from !== a.to
    );
    if (combined.length === 0) return null;

    const toCenter = (sq: string) => {
      const { r, c } = parseSq(sq);
      const vr = flipped ? 7 - r : r;
      const vc = flipped ? 7 - c : c;
      return { x: vc * 12.5 + 6.25, y: vr * 12.5 + 6.25 };
    };

    return (
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-0 w-full h-full pointer-events-none z-10"
        aria-hidden="true"
      >
        <defs>
          {combined.map((a, idx) => (
            <marker
              key={`mk-${idx}`}
              id={`arrow-head-${idx}`}
              markerWidth="3.5"
              markerHeight="3.5"
              refX="2.1"
              refY="1.75"
              orient="auto"
            >
              <path d="M0,0 L3.5,1.75 L0,3.5 z" fill={a.color} fillOpacity="0.88" />
            </marker>
          ))}
        </defs>
        {combined.map((a, idx) => {
          const p1 = toCenter(a.from);
          const p2 = toCenter(a.to);
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const len = Math.hypot(dx, dy) || 1;
          const endX = p2.x - (dx / len) * 2.8;
          const endY = p2.y - (dy / len) * 2.8;
          const startX = p1.x + (dx / len) * 2.2;
          const startY = p1.y + (dy / len) * 2.2;
          return (
            <line
              key={`ln-${idx}`}
              x1={startX}
              y1={startY}
              x2={endX}
              y2={endY}
              stroke={a.color}
              strokeWidth="2.15"
              strokeLinecap="round"
              strokeOpacity="0.85"
              markerEnd={`url(#arrow-head-${idx})`}
            />
          );
        })}
      </svg>
    );
  };

  const whiteFrac = evalToWhiteFrac(evalCp);
  const evalLabel = formatEvalShort(evalCp);

  return (
    <div dir="ltr" className={`flex items-stretch gap-2.5 ${sizeClass}`}>
      {showEvalBar && (
        <div
          className="relative w-6 sm:w-7 shrink-0 rounded-[3px] overflow-hidden bg-[#2b2926] border border-[#1a1917] select-none"
          aria-label="شريط تقييم الموقف"
        >
          <div
            className="absolute inset-x-0 bottom-0 h-full bg-[#f0eee9] transition-transform duration-300 ease-out"
            style={{
              transformOrigin: flipped ? 'top center' : 'bottom center',
              transform: `scaleY(${whiteFrac.toFixed(4)})`,
            }}
          />
          <div className="absolute inset-x-0 top-1/2 h-px bg-neutral-500/40 pointer-events-none" />
          <span
            className={`absolute inset-x-0 text-center font-mono text-[9px] font-bold leading-none tabular-nums pointer-events-none z-10 ${
              evalCp >= 0
                ? flipped
                  ? 'top-1.5 text-[#21201d]'
                  : 'bottom-1.5 text-[#21201d]'
                : flipped
                ? 'bottom-1.5 text-[#f3f2ef]'
                : 'top-1.5 text-[#f3f2ef]'
            }`}
          >
            {evalLabel}
          </span>
        </div>
      )}

      <div className="relative flex-1 aspect-square select-none">
        <div
          ref={boardRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onContextMenu={(e) => e.preventDefault()}
          className="grid grid-cols-8 grid-rows-8 w-full h-full rounded-[4px] overflow-hidden shadow-[0_6px_26px_rgba(0,0,0,0.38)] touch-none"
          role="grid"
          aria-label="رقعة شطرنج 8×8"
        >
          {Array.from({ length: 8 }).map((_, vr) =>
            Array.from({ length: 8 }).map((__, vc) => {
              const r = flipped ? 7 - vr : vr;
              const c = flipped ? 7 - vc : vc;
              const name = sqName(r, c);
              const isLight = (r + c) % 2 === 0;
              const isLast = lastMove && (lastMove.from === name || lastMove.to === name);
              const isSel = selectedSq === name;
              const isCheckSq = kingInCheckSq === name;
              const cell = grid[r][c];
              const piece = cell ? toPieceCode(cell) : null;
              const legalMove = legalFromSelected.find((m) => m.to === name);
              const isDraggingThis = dragInfo?.moved && dragInfo.fromSq === name;
              const showBadge = badge && badge.square === name;

              let bgClass = isLight ? 'bg-[#ebecd0]' : 'bg-[#779556]';
              if (isLast) bgClass = isLight ? 'bg-[#f5f682]' : 'bg-[#baca44]';
              if (isSel) bgClass = isLight ? 'bg-[#f7f769]' : 'bg-[#baca2b]';

              const coordColor = isLast || isSel
                ? isLight ? 'text-[#6c7726]' : 'text-[#f3f5ca]'
                : isLight ? 'text-[#779556]' : 'text-[#ebecd0]';

              const isCaptureTarget = Boolean(
                cell || (legalMove && (legalMove.flags.includes('e') || legalMove.flags.includes('c')))
              );

              return (
                <div
                  key={name}
                  role="gridcell"
                  aria-label={name}
                  className={`relative flex items-center justify-center ${bgClass} ${
                    interactive ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  {isCheckSq && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'radial-gradient(circle at center, rgba(255,42,42,0.95) 0%, rgba(215,28,28,0.8) 40%, rgba(185,20,20,0) 76%)',
                      }}
                    />
                  )}

                  {hoverSq === name && dragInfo?.moved && (
                    <div className="absolute inset-0 shadow-[inset_0_0_0_4px_rgba(255,255,255,0.68)] pointer-events-none z-[4]" />
                  )}

                  {vc === 0 && (
                    <span
                      className={`absolute top-0.5 left-1 font-mono text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none ${coordColor}`}
                    >
                      {8 - r}
                    </span>
                  )}
                  {vr === 7 && (
                    <span
                      className={`absolute bottom-0.5 right-1 font-mono text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none ${coordColor}`}
                    >
                      {FILES[c]}
                    </span>
                  )}

                  {piece && (
                    <div
                      className={`relative w-[90%] h-[90%] flex items-center justify-center z-[2] pointer-events-none drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.22)] ${
                        isDraggingThis ? 'opacity-20' : ''
                      } ${lastMove?.to === name ? 'animate-piece-pop' : ''}`}
                    >
                      <ChessPieceSVG piece={piece} />
                    </div>
                  )}

                  {legalMove && (
                    <div
                      className={
                        isCaptureTarget
                          ? 'absolute inset-[6%] rounded-full border-[4px] sm:border-[5px] border-black/18 pointer-events-none z-[3]'
                          : 'absolute w-[31%] h-[31%] rounded-full bg-black/18 pointer-events-none z-[3]'
                      }
                    />
                  )}

                  {showBadge && (
                    <div
                      className={`absolute -top-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[10px] sm:text-[11px] font-mono font-bold text-white border-[1.5px] border-white/90 shadow-md z-20 pointer-events-none animate-badge-pop ${
                        CLASSIFICATION_META[badge.classification].bg
                      }`}
                    >
                      {CLASSIFICATION_META[badge.classification].symbol}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {renderArrows()}

        {pendingPromo && (
          <div className="absolute inset-0 bg-black/65 backdrop-blur-[1px] flex items-center justify-center z-30 p-4">
            <div dir="rtl" className="bg-[#262421] border border-[#47443f] rounded-lg p-5 w-full max-w-[300px] text-center shadow-2xl">
              <h3 className="text-base font-bold mb-1">ترقية البيدق</h3>
              <p className="text-xs text-[#aba8a2] mb-4">اختر القطعة للترقية</p>
              <div dir="ltr" className="grid grid-cols-4 gap-2 mb-3">
                {(['q', 'r', 'b', 'n'] as PromoPiece[]).map((pt) => {
                  const mv = pendingPromo.find((m) => m.promotion === pt);
                  if (!mv) return null;
                  return (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => {
                        setPendingPromo(null);
                        commitVerifiedMove(mv);
                      }}
                      className="aspect-square rounded-md bg-[#ebecd0] hover:bg-[#f5f682] border-2 border-transparent hover:border-[#81b64c] p-1 transition-transform hover:-translate-y-0.5 cursor-pointer"
                    >
                      <ChessPieceSVG piece={`${turn}${pt.toUpperCase()}` as Piece} />
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setPendingPromo(null)}
                className="w-full py-2 text-xs font-semibold rounded bg-[#383531] hover:bg-[#47443f] text-[#f3f2ef] cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}
      </div>

      {dragInfo?.moved && (
        <div
          className="fixed pointer-events-none z-[9999] -translate-x-1/2 -translate-y-[55%] scale-110 drop-shadow-[0_10px_16px_rgba(0,0,0,0.45)]"
          style={{
            left: dragInfo.x,
            top: dragInfo.y,
            width: dragInfo.size,
            height: dragInfo.size,
          }}
        >
          <ChessPieceSVG piece={dragInfo.piece} />
        </div>
      )}
    </div>
  );
};
