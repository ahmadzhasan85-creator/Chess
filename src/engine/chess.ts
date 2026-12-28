// Strict chess.js (v1.4.0) adapter — SOLE source of truth for ALL chess rules,
// legal moves, castling, en passant, promotion, check/checkmate, draws, FEN, SAN, and PGN.

import { Chess, Move, Square } from 'chess.js';

export { Chess };
export type { Move, Square };

export type Color = 'w' | 'b';
export type PieceType = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';
export type PromoPiece = 'q' | 'r' | 'b' | 'n';
export type Piece = `${Color}${PieceType}`;

export interface CapturedSummary {
  byWhite: Piece[];
  byBlack: Piece[];
  diffWhite: number;
  diffBlack: number;
}

export interface SimpleMoveInput {
  from: string;
  to: string;
  promotion?: PromoPiece;
}

export interface PlayedMoveRecord {
  from: string;
  to: string;
  promotion?: string;
  san: string;
  uci: string;
  mover: Color;
  fenAfter: string;
  flags: string;
}

export interface GameOutcome {
  ended: boolean;
  winner: 'w' | 'b' | 'draw' | 'none';
  title: string;
  reason: string;
}

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const MAT_VAL: Record<PieceType, number> = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };
export const MAT_DISPLAY: Record<PieceType, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const CAPTURE_ORDER: Exclude<PieceType, 'K'>[] = ['Q', 'R', 'B', 'N', 'P'];

export function sqName(r: number, c: number): Square {
  return (FILES[c] + (8 - r)) as Square;
}

export function parseSq(s: string): { r: number; c: number } {
  return { r: 8 - parseInt(s[1], 10), c: FILES.indexOf(s[0] as (typeof FILES)[number]) };
}

export function moveToUci(mv: { from: string; to: string; promotion?: string }): string {
  return `${mv.from}${mv.to}${mv.promotion ? mv.promotion.toLowerCase() : ''}`;
}

export function createGame(fen?: string): Chess {
  if (!fen) return new Chess();
  return new Chess(fen);
}

export function cloneGame(game: Chess): Chess {
  const g = new Chess();
  const pgn = game.pgn();
  if (pgn && pgn.trim().length > 0 && game.history().length > 0) {
    try {
      g.loadPgn(pgn);
      return g;
    } catch {
      // Fall back to exact FEN
    }
  }
  g.load(game.fen());
  return g;
}

export function safeLoadFen(fen: string): Chess | null {
  try {
    const g = new Chess();
    g.load(fen.trim());
    return g;
  } catch {
    return null;
  }
}

export function safeLoadPgn(pgnText: string): {
  game: Chess;
  headers: Record<string, string>;
  startFen: string;
  moves: PlayedMoveRecord[];
  error?: string;
} {
  const game = new Chess();
  try {
    game.loadPgn(pgnText);
  } catch (err) {
    return {
      game: new Chess(),
      headers: {},
      startFen: START_FEN,
      moves: [],
      error: err instanceof Error ? err.message : 'صيغة PGN غير صالحة',
    };
  }

  const rawHeaders = game.header();
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (typeof v === 'string') headers[k] = v;
  }

  const startFen = headers.FEN && safeLoadFen(headers.FEN) ? headers.FEN : START_FEN;
  const verbose = game.history({ verbose: true });

  // Replay through chess.js to collect exact FEN after each verified move
  const replay = new Chess(startFen);
  const moves: PlayedMoveRecord[] = [];
  for (const vm of verbose) {
    const executed = replay.move({
      from: vm.from,
      to: vm.to,
      promotion: vm.promotion as PromoPiece | undefined,
    });
    if (!executed) {
      return {
        game,
        headers,
        startFen,
        moves,
        error: `نقلة غير قانونية: ${vm.san}`,
      };
    }
    moves.push({
      from: executed.from,
      to: executed.to,
      promotion: executed.promotion,
      san: executed.san,
      uci: moveToUci(executed),
      mover: executed.color as Color,
      fenAfter: replay.fen(),
      flags: executed.flags,
    });
  }

  return { game, headers, startFen, moves };
}

export function findLegalMoveByUci(game: Chess, uci: string): Move | null {
  const target = uci.trim().toLowerCase();
  const legal = game.moves({ verbose: true });
  return legal.find((m) => moveToUci(m) === target) || null;
}

export function checkOfficialOutcome(game: Chess): GameOutcome {
  if (game.isCheckmate()) {
    const winner: Color = game.turn() === 'w' ? 'b' : 'w';
    return {
      ended: true,
      winner,
      title: 'كش مات!',
      reason: `فاز ${winner === 'w' ? 'الأبيض' : 'الأسود'} بكش مات`,
    };
  }
  if (game.isStalemate()) {
    return {
      ended: true,
      winner: 'draw',
      title: 'تعادل',
      reason: 'جمود الملك (Stalemate)',
    };
  }
  if (game.isThreefoldRepetition()) {
    return {
      ended: true,
      winner: 'draw',
      title: 'تعادل',
      reason: 'تكرار الموقف 3 مرات (Threefold Repetition)',
    };
  }
  if (game.isDrawByFiftyMoves()) {
    return {
      ended: true,
      winner: 'draw',
      title: 'تعادل',
      reason: 'قاعدة الـ 50 نقلة (50-Move Rule)',
    };
  }
  if (game.isInsufficientMaterial()) {
    return {
      ended: true,
      winner: 'draw',
      title: 'تعادل',
      reason: 'عدم كفاية القطع (Insufficient Material)',
    };
  }
  if (game.isDraw()) {
    return {
      ended: true,
      winner: 'draw',
      title: 'تعادل',
      reason: 'انتهت المباراة بالتعادل الرسمي',
    };
  }
  return { ended: false, winner: 'none', title: '', reason: '' };
}

export function getCapturedSummaryFromGame(game: Chess): CapturedSummary {
  const startCounts: Record<Exclude<PieceType, 'K'>, number> = { Q: 1, R: 2, B: 2, N: 2, P: 8 };
  const curW: Record<Exclude<PieceType, 'K'>, number> = { Q: 0, R: 0, B: 0, N: 0, P: 0 };
  const curB: Record<Exclude<PieceType, 'K'>, number> = { Q: 0, R: 0, B: 0, N: 0, P: 0 };
  let matW = 0;
  let matB = 0;

  const grid = game.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = grid[r][c];
      if (!cell) continue;
      const t = cell.type.toUpperCase() as PieceType;
      if (t === 'K') continue;
      if (cell.color === 'w') {
        curW[t]++;
        matW += MAT_DISPLAY[t];
      } else {
        curB[t]++;
        matB += MAT_DISPLAY[t];
      }
    }
  }

  const byWhite: Piece[] = [];
  const byBlack: Piece[] = [];
  for (const t of CAPTURE_ORDER) {
    const missB = Math.max(0, startCounts[t] - curB[t]);
    const missW = Math.max(0, startCounts[t] - curW[t]);
    for (let i = 0; i < missB; i++) byWhite.push(('b' + t) as Piece);
    for (let i = 0; i < missW; i++) byBlack.push(('w' + t) as Piece);
  }

  return {
    byWhite,
    byBlack,
    diffWhite: matW - matB,
    diffBlack: matB - matW,
  };
}

export function getKingSquare(game: Chess, color: Color): string | null {
  const grid = game.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = grid[r][c];
      if (cell && cell.color === color && cell.type === 'k') {
        return cell.square;
      }
    }
  }
  return null;
}

export function buildOfficialPGN(
  game: Chess,
  headers: Record<string, string> = {},
  result = '*'
): string {
  const copy = cloneGame(game);
  const existing = copy.header();
  const merged: Record<string, string> = {
    Event: 'شطرنج كلاسيكي',
    Site: 'Classic Chess Online',
    Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
    ...Object.fromEntries(Object.entries(existing).filter(([, v]) => typeof v === 'string') as [string, string][]),
    ...headers,
    Result: result,
  };
  for (const [k, v] of Object.entries(merged)) {
    copy.setHeader(k, v);
  }
  return copy.pgn();
}

export function toPieceCode(cell: { type: string; color: 'w' | 'b' }): Piece {
  return `${cell.color}${cell.type.toUpperCase()}` as Piece;
}
