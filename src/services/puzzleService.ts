// Real Online Daily Puzzles Service (Lichess Puzzles API)
// Fetches 20 real puzzles per day rated near ~2000 Elo and caches them in localStorage for today.
// Zero invented/hardcoded/mock puzzles. Every FEN and solution move is verified through chess.js.

import { Chess, PromoPiece, findLegalMoveByUci, moveToUci, safeLoadFen } from '../engine/chess';

export const LICHESS_PUZZLE_BATCH_URL = 'https://lichess.org/api/puzzle/batch/mix?nb=50&difficulty=harder';
export const LICHESS_DAILY_PUZZLE_URL = 'https://lichess.org/api/puzzle/daily';

export interface OnlinePuzzle {
  id: string;
  fen: string;
  solution: string[]; // Verified legal UCI moves in order
  rating: number;
  themes: string[];
  themeLabelsAr: string[];
  lastMoveUci?: string;
  gameId?: string;
  gameUrl?: string;
  source: 'Lichess';
  dateKey: string;
}

export interface DailyPuzzlesPayload {
  dateKey: string;
  fetchedAt: number;
  source: string;
  puzzles: OnlinePuzzle[];
}

const THEME_LABELS_AR: Record<string, string> = {
  fork: 'شوكة',
  pin: 'ربط',
  skewer: 'سيخ',
  discoveredAttack: 'هجوم مكشوف',
  doubleCheck: 'كش مزدوج',
  sacrifice: 'تضحية',
  attraction: 'استدراج',
  deflection: 'تشتيت',
  interference: 'تداخل',
  clearance: 'إخلاء مربع',
  xRayAttack: 'أشعة سينية',
  zugzwang: 'تزقزوانغ',
  trappedPiece: 'قطعة محاصرة',
  hangingPiece: 'قطعة معلقة',
  mate: 'كش مات',
  mateIn1: 'كش مات في 1',
  mateIn2: 'كش مات في 2',
  mateIn3: 'كش مات في 3',
  mateIn4: 'كش مات في 4',
  backRankMate: 'مات الصف الأخير',
  smotheredMate: 'مات مخنوق',
  arabianMate: 'المات العربي',
  endgame: 'نهاية لعب',
  middlegame: 'وسط اللعب',
  opening: 'افتتاح',
  advantage: 'أفضلية حاسمة',
  crushing: 'هجوم ساحق',
  quietMove: 'نقلة هادئة',
  defensiveMove: 'دفاع دقيق',
  promotion: 'ترقية',
  underPromotion: 'ترقية فرعية',
  exposedKing: 'ملك مكشوف',
  kingsideAttack: 'هجوم على جناح الملك',
  queensideAttack: 'هجوم على جناح الوزير',
  short: 'تكتيك قصير',
  long: 'تكتيك طويل',
  veryLong: 'تكتيك عميق',
  oneMove: 'نقلة واحدة',
  equality: 'تعادل',
  intermezzo: 'نقلة بينية',
};

export function translateThemesAr(themes: string[]): string[] {
  const mapped = themes
    .map((t) => THEME_LABELS_AR[t])
    .filter((v): v is string => Boolean(v));
  return mapped.length > 0 ? mapped.slice(0, 3) : ['تكتيك حقيقي'];
}

export function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

function getCacheKey(dateKey: string): string {
  return `classic_chess_daily_puzzles_v2_${dateKey}`;
}

interface RawLichessPuzzleItem {
  game?: {
    id?: string;
    pgn?: string;
  };
  puzzle?: {
    id?: string;
    fen?: string;
    solution?: string[];
    rating?: number;
    themes?: string[];
    lastMove?: string;
    initialPly?: number;
  };
}

function deriveFenFromLichessItem(item: RawLichessPuzzleItem): string | null {
  const p = item.puzzle;
  if (!p) return null;

  // Prefer official pre-computed puzzle FEN directly when provided
  if (p.fen && safeLoadFen(p.fen)) {
    return p.fen;
  }

  // Fallback: replay game.pgn up to initialPly using chess.js strictly
  const pgnText = item.game?.pgn;
  if (!pgnText || typeof p.initialPly !== 'number') return null;

  try {
    const g = new Chess();
    const tokens = pgnText
      .replace(/\{[^}]*\}/g, '')
      .replace(/\d+\.(\.\.)?/g, '')
      .trim()
      .split(/\s+/)
      .filter((t) => t && t !== '*' && t !== '1-0' && t !== '0-1' && t !== '1/2-1/2');

    // Lichess initialPly is 0-indexed ply right before the blunder move (so replay initialPly + 1 plies)
    const count = Math.min(tokens.length, p.initialPly + 1);
    for (let i = 0; i < count; i++) {
      g.move(tokens[i]);
    }
    return g.fen();
  } catch {
    return null;
  }
}

function validateLichessPuzzle(item: RawLichessPuzzleItem, dateKey: string): OnlinePuzzle | null {
  const p = item.puzzle;
  if (!p?.id || !Array.isArray(p.solution) || p.solution.length === 0) return null;

  const fen = deriveFenFromLichessItem(item);
  if (!fen) return null;

  // Verify every single move in the solution is 100% legal on chess.js
  const verifier = safeLoadFen(fen);
  if (!verifier) return null;

  const verifiedSolution: string[] = [];
  for (const rawUci of p.solution) {
    const legal = findLegalMoveByUci(verifier, rawUci);
    if (!legal) return null;
    const executed = verifier.move({
      from: legal.from,
      to: legal.to,
      promotion: legal.promotion as PromoPiece | undefined,
    });
    if (!executed) return null;
    verifiedSolution.push(moveToUci(executed));
  }

  const themes = Array.isArray(p.themes) ? p.themes : [];
  const gameId = item.game?.id;
  return {
    id: p.id,
    fen,
    solution: verifiedSolution,
    rating: typeof p.rating === 'number' ? p.rating : 2000,
    themes,
    themeLabelsAr: translateThemesAr(themes),
    lastMoveUci: p.lastMove,
    gameId,
    gameUrl: gameId ? `https://lichess.org/${gameId}` : undefined,
    source: 'Lichess',
    dateKey,
  };
}

export function readCachedDailyPuzzles(dateKey = getTodayKey()): DailyPuzzlesPayload | null {
  try {
    const raw = localStorage.getItem(getCacheKey(dateKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DailyPuzzlesPayload;
    if (
      parsed.dateKey === dateKey &&
      Array.isArray(parsed.puzzles) &&
      parsed.puzzles.length > 0
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearCachedDailyPuzzles(dateKey = getTodayKey()): void {
  try {
    localStorage.removeItem(getCacheKey(dateKey));
  } catch {
    // ignore storage errors
  }
}

export async function fetchDailyPuzzles(forceRefresh = false): Promise<DailyPuzzlesPayload> {
  const dateKey = getTodayKey();
  if (!forceRefresh) {
    const cached = readCachedDailyPuzzles(dateKey);
    if (cached && cached.puzzles.length >= 1) {
      return cached;
    }
  }

  // Single polite request to Lichess Batch API (prevents 429 rate-limiting)
  let resp: Response;
  try {
    resp = await fetch(LICHESS_PUZZLE_BATCH_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    throw new Error(
      `تعذر الاتصال بخادم ألغاز Lichess (${msg || 'خطأ شبكة أو حجب CORS'}). تحقق من اتصالك بالإنترنت ثم أعد المحاولة.`
    );
  }

  if (resp.status === 429) {
    throw new Error(
      'خادم Lichess يفرض حداً مؤقتاً للطلبات (HTTP 429). يرجى الانتظار دقيقة واحدة ثم الضغط على إعادة المحاولة.'
    );
  }

  if (!resp.ok) {
    throw new Error(`فشل جلب الألغاز اليومية من Lichess (رمز الحالة: HTTP ${resp.status}).`);
  }

  let data: { puzzles?: RawLichessPuzzleItem[] };
  try {
    data = (await resp.json()) as { puzzles?: RawLichessPuzzleItem[] };
  } catch {
    throw new Error('استجابة غير صالحة من خادم ألغاز Lichess.');
  }

  const rawItems = Array.isArray(data.puzzles) ? data.puzzles : [];
  const valid: OnlinePuzzle[] = [];
  const seen = new Set<string>();

  for (const item of rawItems) {
    const parsed = validateLichessPuzzle(item, dateKey);
    if (parsed && !seen.has(parsed.id)) {
      seen.add(parsed.id);
      valid.push(parsed);
    }
  }

  if (valid.length === 0) {
    throw new Error('لم تُرجع Lichess أي ألغاز صالحة للتحقق عبر chess.js.');
  }

  // Select the 20 real puzzles closest to rating 2000
  valid.sort((a, b) => Math.abs(a.rating - 2000) - Math.abs(b.rating - 2000));
  const selected = valid.slice(0, 20);

  const payload: DailyPuzzlesPayload = {
    dateKey,
    fetchedAt: Date.now(),
    source: 'Lichess Puzzles API',
    puzzles: selected,
  };

  try {
    localStorage.setItem(getCacheKey(dateKey), JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }

  return payload;
}

export async function fetchSingleDailySpotlight(): Promise<OnlinePuzzle | null> {
  try {
    const resp = await fetch(LICHESS_DAILY_PUZZLE_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) return null;
    const item = (await resp.json()) as RawLichessPuzzleItem;
    return validateLichessPuzzle(item, getTodayKey());
  } catch {
    return null;
  }
}
