// Real Stockfish 19 Integration Module
// Primary: Stockfish 19 lite single-threaded WASM inside a Web Worker (CDN: unpkg.com)
// Secondary (online fallback if WASM Worker fails): Lichess Cloud Eval API & Stockfish Online API v2
// Zero manual/fake chess engine logic. Every move is strictly validated with chess.js.

import {
  Chess,
  Color,
  Move,
  PromoPiece,
  findLegalMoveByUci,
  moveToUci,
  safeLoadFen,
} from './chess';
import { StockfishBotConfig, resolveBotEngineConfig } from '../data/bots';

export const MATE_SCORE = 30000;

export const STOCKFISH_CDN_VERSION = '19.0.2';
export const STOCKFISH_JS_URL = `https://unpkg.com/stockfish@${STOCKFISH_CDN_VERSION}/bin/stockfish-19-lite-single.js`;
export const STOCKFISH_WASM_URL = `https://unpkg.com/stockfish@${STOCKFISH_CDN_VERSION}/bin/stockfish-19-lite-single.wasm`;
export const LICHESS_CLOUD_EVAL_URL = 'https://lichess.org/api/cloud-eval';
export const STOCKFISH_ONLINE_API_URL = 'https://stockfish.online/api/s/v2.php';

export type EngineSource = 'stockfish-19-wasm' | 'lichess-cloud-eval' | 'stockfish-online-api';

export type MoveClassification =
  | 'brilliant'
  | 'best'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface StockfishEvalResult {
  bestMoveUci: string;
  bestMoveSan: string;
  scoreWhiteCp: number; // White's perspective centipawns (or ±MATE_SCORE - plies)
  mateWhite: number | null; // Positive = White mates in N, Negative = Black mates in N
  depth: number;
  pvUci: string[];
  source: EngineSource;
}

export interface AnalyzedMove {
  index: number;
  san: string;
  uci: string;
  mover: Color;
  fenBefore: string;
  fenAfter: string;
  evalBeforeWhite: number;
  evalAfterWhite: number;
  mateAfterWhite: number | null;
  bestMoveUci: string;
  bestMoveSan: string;
  dropCp: number;
  classification: MoveClassification;
  comment: string;
  source: EngineSource;
  depth: number;
}

export interface GameReviewResult {
  moves: AnalyzedMove[];
  whiteAccuracy: number;
  blackAccuracy: number;
  engineLabel: string;
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
}

export interface BotMoveResult {
  uci: string;
  san: string;
  source: EngineSource;
  depth: number;
  evalWhiteCp: number;
  mateWhite: number | null;
  requestedConfigLabel: string;
  appliedConfigLabel: string;
  strengthApplied: boolean;
  strengthWarning?: string;
}

export interface CoachEvalResult {
  classification: MoveClassification;
  comment: string;
  bestMoveUci: string;
  bestMoveSan: string;
  dropCp: number;
  evalAfterWhite: number;
  mateAfterWhite: number | null;
  source: EngineSource;
  depth: number;
}

/**
 * Converts a UCI principal variation array into SAN moves verified step-by-step by chess.js.
 * Stops immediately if any move is illegal.
 */
export function formatPvAsSan(fen: string, pvUci: string[], maxPlies = 6): string[] {
  const g = safeLoadFen(fen);
  if (!g) return [];
  const sanList: string[] = [];
  for (let i = 0; i < Math.min(pvUci.length, maxPlies); i++) {
    const legal = findLegalMoveByUci(g, pvUci[i]);
    if (!legal) break;
    const executed = g.move({
      from: legal.from,
      to: legal.to,
      promotion: legal.promotion as PromoPiece | undefined,
    });
    if (!executed) break;
    sanList.push(executed.san);
  }
  return sanList;
}

const CLASSIC_BOOK_PREFIXES: Record<string, string[]> = {
  '': ['e2e4', 'd2d4', 'g1f3', 'c2c4'],
  'e2e4': ['e7e5', 'c7c5', 'e7e6', 'c7c6'],
  'e2e4 e7e5': ['g1f3', 'f1c4', 'b1c3'],
  'e2e4 e7e5 g1f3': ['b8c6', 'g8f6'],
  'e2e4 e7e5 g1f3 b8c6': ['f1b5', 'f1c4', 'd2d4'],
  'e2e4 c7c5': ['g1f3', 'b1c3'],
  'd2d4': ['d7d5', 'g8f6'],
  'd2d4 d7d5': ['c2c4', 'g1f3'],
};

function mateToCpWhite(mateWhite: number): number {
  if (mateWhite > 0) return MATE_SCORE - Math.min(99, mateWhite) * 10;
  if (mateWhite < 0) return -MATE_SCORE + Math.min(99, Math.abs(mateWhite)) * 10;
  return 0;
}

function cpToAccuracy(dropCp: number): number {
  const d = Math.max(0, Math.min(1000, dropCp));
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.004354 * d) - 3.1669));
}

function verifyMoveOnFen(fen: string, rawUci: string | null | undefined): Move | null {
  if (!rawUci || rawUci === '(none)') return null;
  const g = safeLoadFen(fen);
  if (!g) return null;
  return findLegalMoveByUci(g, rawUci);
}

function parseBestMoveToken(line: string): string | null {
  // Supports "bestmove e2e4 ponder e7e5" or plain "e2e4"
  const m = line.match(/bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/i);
  if (m) return m[1].toLowerCase();
  const plain = line.trim().match(/^([a-h][1-8][a-h][1-8][qrbn]?)$/i);
  return plain ? plain[1].toLowerCase() : null;
}

export function buildCoachExplanation(
  mv: Move,
  classification: MoveClassification,
  dropCp: number,
  bestSan: string
): string {
  const drop = (dropCp / 100).toFixed(1);
  if (classification === 'brilliant') {
    return `نقلة رائعة (${mv.san})! تضحية أو مناورة تكتيكية دقيقة تحافظ على أفضلية عالية وفق تحليل Stockfish.`;
  }
  if (classification === 'book') {
    return `نقلة افتتاحية معتمدة (${mv.san}) تلتزم بمبادئ السيطرة على المركز والانتشار السريع.`;
  }
  if (classification === 'best') {
    if (mv.san.includes('#')) return 'كش مات حاسم! أنهيت المباراة بأدق نقلة.';
    if (mv.isKingsideCastle() || mv.isQueensideCastle()) {
      return `تبييت ممتاز (${mv.san}) يؤمّن الملك وينشّط الرخ نحو المركز.`;
    }
    if (mv.captured) return `أسر دقيق (${mv.san}) يؤكد تقييم Stockfish الأعلى في الموقف.`;
    if (mv.san.includes('+')) return `كش قوي (${mv.san}) يضغط على ملك الخصم ويقيد حركته.`;
    return `أفضل نقلة حسب Stockfish (${mv.san})!`;
  }
  if (classification === 'good') {
    return `نقلة جيدة (${mv.san}).${bestSan && bestSan !== mv.san ? ` البديل الأقوى قليلاً كان ${bestSan}.` : ''}`;
  }
  if (classification === 'inaccuracy') {
    return `عدم دقة بسيط (${mv.san}) — فقدت ${drop} نقطة. الأفضل وفق Stockfish كان ${bestSan}.`;
  }
  if (classification === 'mistake') {
    return `خطأ (${mv.san}) أفقدك ${drop} نقطة! الأفضل كان ${bestSan} للحفاظ على الموقف.`;
  }
  if (dropCp >= 10000) {
    return `خطأ فادح (${mv.san})! يسمح بكش مات قسري أو يضيع ماتاً محققاً. الأفضل كان ${bestSan}.`;
  }
  return `خطأ فادح (${mv.san}) — خسرت ${drop} نقطة من تقييم Stockfish! كانت ${bestSan} تحمي الموقف.`;
}

function classifyByEngineScore(
  fenBefore: string,
  mv: Move,
  bestMoveUci: string,
  bestScoreMoverCp: number,
  playedScoreMoverCp: number,
  bestMateWhite: number | null,
  playedMateWhite: number | null,
  mover: Color,
  moveIndex: number,
  uciPrefix: string
): MoveClassification {
  const playedUci = moveToUci(mv).toLowerCase();
  if (moveIndex < 6 && CLASSIC_BOOK_PREFIXES[uciPrefix]?.includes(playedUci)) {
    return 'book';
  }

  const dropCp = Math.max(0, bestScoreMoverCp - playedScoreMoverCp);
  const bothCrushing = bestScoreMoverCp > 850 && playedScoreMoverCp > 600;
  const moverHadMate = bestMateWhite !== null && (mover === 'w' ? bestMateWhite > 0 : bestMateWhite < 0);
  const moverStillMates = playedMateWhite !== null && (mover === 'w' ? playedMateWhite > 0 : playedMateWhite < 0);
  const missedMate = moverHadMate && !moverStillMates;

  if (playedUci === bestMoveUci.toLowerCase()) {
    const isNonPawnPiece = mv.piece !== 'p' && mv.piece !== 'k';
    if (isNonPawnPiece && playedScoreMoverCp >= 180 && !mv.captured) {
      const g = safeLoadFen(fenBefore);
      if (g) {
        g.move({ from: mv.from, to: mv.to, promotion: mv.promotion as PromoPiece | undefined });
        const canRecapture = g.moves({ verbose: true }).some((om) => om.to === mv.to);
        if (canRecapture) return 'brilliant';
      }
    }
    return 'best';
  }

  if ((dropCp >= 250 || missedMate) && !bothCrushing) return 'blunder';
  if (dropCp >= 135 && !bothCrushing) return 'mistake';
  if (dropCp >= 65 && !bothCrushing) return 'inaccuracy';
  if (dropCp <= 25) return 'best';
  return 'good';
}

// =========================================================================
// Stockfish 19 WASM Web Worker Manager (Single-Threaded Lite Build)
// =========================================================================

class Stockfish19Worker {
  private worker: Worker | null = null;
  private initPromise: Promise<boolean> | null = null;
  private wasmUnavailable = false;
  private lineHandler: ((line: string) => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private lastStrengthKey = '';

  public isAvailable(): boolean {
    return !this.wasmUnavailable && typeof Worker !== 'undefined';
  }

  public async ensureReady(): Promise<boolean> {
    if (this.wasmUnavailable || typeof Worker === 'undefined') return false;
    if (this.worker && this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        // Fetch 28 KB loader script so we can inject exact CDN WASM URL safely
        // (avoids blob: URL hash stripping issues across browsers and iframes)
        const resp = await fetch(STOCKFISH_JS_URL, { signal: AbortSignal.timeout(10000) });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const jsText = await resp.text();
        const patched = jsText.includes('self.location.hash.substr(1).split(",")')
          ? jsText.replace(
              'self.location.hash.substr(1).split(",")',
              JSON.stringify([STOCKFISH_WASM_URL])
            )
          : jsText;

        const blob = new Blob([patched], { type: 'application/javascript' });
        const blobUrl = `${URL.createObjectURL(blob)}#${encodeURIComponent(STOCKFISH_WASM_URL)}`;
        const worker = new Worker(blobUrl);

        const ready = await new Promise<boolean>((resolve) => {
          let settled = false;
          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(ok);
          };
          const timer = setTimeout(() => finish(false), 18000);

          worker.onerror = () => finish(false);
          worker.onmessage = (e) => {
            const line = typeof e.data === 'string' ? e.data : String(e.data ?? '');
            if (line === 'uciok') {
              worker.postMessage('isready');
            } else if (line === 'readyok') {
              finish(true);
            }
            this.lineHandler?.(line);
          };

          worker.postMessage('uci');
        });

        if (!ready) {
          worker.terminate();
          this.wasmUnavailable = true;
          return false;
        }

        this.worker = worker;
        return true;
      } catch {
        this.wasmUnavailable = true;
        return false;
      }
    })();

    return this.initPromise;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => {});
    return run;
  }

  public analyzeFen(
    fen: string,
    opts: { depth?: number; movetime?: number; elo?: number | null; skillLevel?: number | null }
  ): Promise<StockfishEvalResult> {
    return this.enqueue(async () => {
      const ok = await this.ensureReady();
      if (!ok || !this.worker) {
        throw new Error('Stockfish 19 WASM worker unavailable');
      }
      const w = this.worker;
      const g = safeLoadFen(fen);
      if (!g) throw new Error('صيغة FEN غير صالحة');
      if (g.isGameOver()) {
        const mateVal = g.isCheckmate() ? (g.turn() === 'w' ? -1 : 1) : null;
        return {
          bestMoveUci: '',
          bestMoveSan: '',
          scoreWhiteCp: g.isCheckmate() ? (g.turn() === 'w' ? -MATE_SCORE : MATE_SCORE) : 0,
          mateWhite: mateVal,
          depth: 0,
          pvUci: [],
          source: 'stockfish-19-wasm',
        };
      }

      const turnSign = g.turn() === 'w' ? 1 : -1;

      // Configure engine strength cleanly only when changed
      const strengthKey = `${opts.elo ?? 'full'}:${opts.skillLevel ?? 'full'}`;
      if (strengthKey !== this.lastStrengthKey) {
        if (typeof opts.elo === 'number' && opts.elo >= 1320 && opts.elo <= 3190) {
          w.postMessage('setoption name UCI_LimitStrength value true');
          w.postMessage(`setoption name UCI_Elo value ${Math.round(opts.elo)}`);
          w.postMessage('setoption name Skill Level value 20');
        } else if (typeof opts.skillLevel === 'number') {
          w.postMessage('setoption name UCI_LimitStrength value false');
          w.postMessage(`setoption name Skill Level value ${Math.max(0, Math.min(20, Math.round(opts.skillLevel)))}`);
        } else {
          w.postMessage('setoption name UCI_LimitStrength value false');
          w.postMessage('setoption name Skill Level value 20');
        }
        this.lastStrengthKey = strengthKey;
      }

      return new Promise<StockfishEvalResult>((resolve, reject) => {
        let bestUci = '';
        let bestDepth = 0;
        let lastScoreWhiteCp = 0;
        let lastMateWhite: number | null = null;
        let pvUci: string[] = [];
        let done = false;

        const maxWait = (opts.movetime ?? 1800) + 6000;
        const timer = setTimeout(() => {
          if (done) return;
          done = true;
          this.lineHandler = null;
          w.postMessage('stop');
          reject(new Error('انتهت مهلة حساب Stockfish 19'));
        }, maxWait);

        this.lineHandler = (line: string) => {
          if (done) return;
          if (line.startsWith('info ')) {
            const dMatch = line.match(/\bdepth\s+(\d+)/);
            const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
            const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
            const pvMatch = line.match(/\bpv\s+(.+)$/);

            const d = dMatch ? parseInt(dMatch[1], 10) : 0;
            if (d >= bestDepth) {
              if (d > bestDepth) bestDepth = d;
              if (mateMatch) {
                const rawMate = parseInt(mateMatch[1], 10);
                // Convert side-to-move perspective to White perspective
                lastMateWhite = rawMate === 0 ? 0 : rawMate * turnSign;
                lastScoreWhiteCp = mateToCpWhite(lastMateWhite);
              } else if (cpMatch) {
                lastMateWhite = null;
                lastScoreWhiteCp = parseInt(cpMatch[1], 10) * turnSign;
              }
              if (pvMatch) {
                pvUci = pvMatch[1].trim().split(/\s+/).filter(Boolean);
                if (!bestUci && pvUci[0]) bestUci = pvUci[0];
              }
            }
          } else if (line.startsWith('bestmove')) {
            done = true;
            clearTimeout(timer);
            this.lineHandler = null;
            const bm = parseBestMoveToken(line) || bestUci;
            const verified = verifyMoveOnFen(fen, bm);
            if (!verified) {
              reject(new Error(`رد المحرك بنقلة غير قانونية: ${bm}`));
              return;
            }
            resolve({
              bestMoveUci: moveToUci(verified),
              bestMoveSan: verified.san,
              scoreWhiteCp: lastScoreWhiteCp,
              mateWhite: lastMateWhite,
              depth: bestDepth || opts.depth || 1,
              pvUci: pvUci.length ? pvUci : [moveToUci(verified)],
              source: 'stockfish-19-wasm',
            });
          }
        };

        w.postMessage(`position fen ${fen}`);
        if (opts.depth && opts.movetime) {
          w.postMessage(`go depth ${opts.depth} movetime ${opts.movetime}`);
        } else if (opts.movetime) {
          w.postMessage(`go movetime ${opts.movetime}`);
        } else {
          w.postMessage(`go depth ${opts.depth ?? 10}`);
        }
      });
    });
  }

  public terminate(): void {
    this.worker?.terminate();
    this.worker = null;
    this.initPromise = null;
  }
}

// =========================================================================
// Real Online Stockfish API Fallbacks (Lichess Cloud Eval + Stockfish Online v2)
// =========================================================================

async function queryLichessCloudEval(fen: string): Promise<StockfishEvalResult | null> {
  try {
    const url = `${LICHESS_CLOUD_EVAL_URL}?fen=${encodeURIComponent(fen)}&multiPv=1`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      depth?: number;
      pvs?: { moves?: string; cp?: number; mate?: number }[];
    };
    const pv = data.pvs?.[0];
    if (!pv?.moves) return null;
    const pvList = pv.moves.trim().split(/\s+/);
    const verified = verifyMoveOnFen(fen, pvList[0]);
    if (!verified) return null;
    const mateWhite = typeof pv.mate === 'number' ? pv.mate : null;
    const scoreWhiteCp = mateWhite !== null ? mateToCpWhite(mateWhite) : (pv.cp ?? 0);
    return {
      bestMoveUci: moveToUci(verified),
      bestMoveSan: verified.san,
      scoreWhiteCp,
      mateWhite,
      depth: data.depth ?? 30,
      pvUci: pvList,
      source: 'lichess-cloud-eval',
    };
  } catch {
    return null;
  }
}

async function queryStockfishOnlineApi(fen: string, depth = 10): Promise<StockfishEvalResult> {
  const safeDepth = Math.max(5, Math.min(15, Math.round(depth)));
  const url = `${STOCKFISH_ONLINE_API_URL}?fen=${encodeURIComponent(fen)}&depth=${safeDepth}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!resp.ok) {
    throw new Error(`فشل الاتصال بـ Stockfish Online API (HTTP ${resp.status})`);
  }
  const data = (await resp.json()) as {
    success?: boolean;
    evaluation?: number | null;
    mate?: number | string | null;
    bestmove?: string;
    continuation?: string | null;
  };
  if (!data.success) {
    throw new Error('لم يتمكن Stockfish Online API من تقييم الموقف');
  }
  const bm = data.bestmove ? parseBestMoveToken(data.bestmove) : null;
  const verified = verifyMoveOnFen(fen, bm);
  if (!verified) {
    throw new Error('أعاد Stockfish Online API نقلة غير قانونية أو لا توجد نقلة');
  }
  const mateRaw =
    data.mate !== null && data.mate !== undefined && data.mate !== ''
      ? Number(data.mate)
      : null;
  const mateWhite = mateRaw !== null && Number.isFinite(mateRaw) ? mateRaw : null;
  const scoreWhiteCp =
    mateWhite !== null
      ? mateToCpWhite(mateWhite)
      : typeof data.evaluation === 'number'
      ? Math.round(data.evaluation * 100)
      : 0;
  const pvUci = data.continuation ? data.continuation.trim().split(/\s+/) : [moveToUci(verified)];
  return {
    bestMoveUci: moveToUci(verified),
    bestMoveSan: verified.san,
    scoreWhiteCp,
    mateWhite,
    depth: safeDepth,
    pvUci,
    source: 'stockfish-online-api',
  };
}

// =========================================================================
// Public Unified Stockfish Service
// =========================================================================

class StockfishService {
  private wasm = new Stockfish19Worker();
  private activeSource: EngineSource = 'stockfish-19-wasm';
  private cache = new Map<string, StockfishEvalResult>();

  public getActiveSourceLabel(): string {
    if (this.activeSource === 'stockfish-19-wasm') return 'Stockfish 19 (WASM)';
    if (this.activeSource === 'lichess-cloud-eval') return 'Lichess Cloud Eval (Stockfish)';
    return 'Stockfish Online API v2';
  }

  public async evaluatePosition(
    fen: string,
    opts: { depth?: number; movetime?: number; elo?: number | null; skillLevel?: number | null; skipCloud?: boolean } = {}
  ): Promise<StockfishEvalResult> {
    const g = safeLoadFen(fen);
    if (!g) throw new Error('صيغة FEN غير صالحة وفق قوانين chess.js');
    if (g.isGameOver()) {
      const mateWhite = g.isCheckmate() ? (g.turn() === 'w' ? -1 : 1) : null;
      return {
        bestMoveUci: '',
        bestMoveSan: '',
        scoreWhiteCp: g.isCheckmate() ? (g.turn() === 'w' ? -MATE_SCORE : MATE_SCORE) : 0,
        mateWhite,
        depth: 0,
        pvUci: [],
        source: this.activeSource,
      };
    }

    const isStrengthLimited = typeof opts.elo === 'number' || typeof opts.skillLevel === 'number';
    const cacheKey = isStrengthLimited ? '' : `${fen}|d${opts.depth ?? 10}`;
    if (cacheKey && this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    // 1. Prefer Lichess Cloud Eval for unlimited opening/analysis positions (instant depth 40+)
    if (!isStrengthLimited && !opts.skipCloud) {
      const cloud = await queryLichessCloudEval(fen);
      if (cloud) {
        this.activeSource = cloud.source;
        if (cacheKey) this.cache.set(cacheKey, cloud);
        return cloud;
      }
    }

    // 2. Primary real engine: Stockfish 19 WASM inside Web Worker
    if (this.wasm.isAvailable()) {
      try {
        const res = await this.wasm.analyzeFen(fen, opts);
        this.activeSource = res.source;
        if (cacheKey) this.cache.set(cacheKey, res);
        return res;
      } catch {
        // Fall through to real online Stockfish API
      }
    }

    // 3. Secondary real online engine: Stockfish Online API v2
    const online = await queryStockfishOnlineApi(fen, opts.depth ?? 10);
    this.activeSource = online.source;
    if (cacheKey) this.cache.set(cacheKey, online);
    return online;
  }

  public async getBotMove(
    fen: string,
    elo: number,
    explicitConfig?: StockfishBotConfig
  ): Promise<BotMoveResult> {
    const g = safeLoadFen(fen);
    if (!g || g.isGameOver()) {
      throw new Error('لا توجد نقلات قانونية في هذا الموقف');
    }

    const cfg = explicitConfig ?? resolveBotEngineConfig(elo);
    const opts =
      cfg.mode === 'uci_elo' && cfg.uciElo !== null
        ? {
            elo: cfg.uciElo,
            depth: cfg.depth,
            movetime: cfg.movetime,
            skipCloud: true,
          }
        : cfg.mode === 'skill'
        ? {
            skillLevel: cfg.skillLevel,
            depth: cfg.depth,
            movetime: cfg.movetime,
            skipCloud: true,
          }
        : {
            skillLevel: 20,
            depth: cfg.depth,
            movetime: cfg.movetime,
            skipCloud: true,
          };

    const res = await this.evaluatePosition(fen, opts);
    const verified = verifyMoveOnFen(fen, res.bestMoveUci);
    if (!verified) {
      throw new Error('فشل التحقق من قانونية نقلة Stockfish عبر chess.js');
    }

    const isWasm = res.source === 'stockfish-19-wasm';
    // Be 100% honest: Stockfish Online REST API only accepts depth, NOT UCI_Elo or Skill Level
    const strengthApplied = isWasm || cfg.mode === 'full';
    const appliedConfigLabel = isWasm
      ? cfg.configLabel
      : `Depth ${res.depth} (API السحابي بدون تحديد Elo)`;
    const strengthWarning =
      !strengthApplied
        ? `تنبيه صريح: تعذّر تشغيل Stockfish 19 WASM محلياً، واستجاب Stockfish Online API الذي يضبط العمق فقط (${res.depth}) ولا يدعم UCI_Elo أو Skill Level — لذا لا يمثّل هذا الرد التصنيف (${elo}) بدقة.`
        : undefined;

    return {
      uci: moveToUci(verified),
      san: verified.san,
      source: res.source,
      depth: res.depth,
      evalWhiteCp: res.scoreWhiteCp,
      mateWhite: res.mateWhite,
      requestedConfigLabel: cfg.configLabel,
      appliedConfigLabel,
      strengthApplied,
      strengthWarning,
    };
  }

  public async getHint(
    fen: string,
    depth = 12
  ): Promise<{ uci: string; san: string; evalWhite: number; mateWhite: number | null; source: EngineSource; depth: number }> {
    const res = await this.evaluatePosition(fen, { depth, movetime: 900 });
    return {
      uci: res.bestMoveUci,
      san: res.bestMoveSan,
      evalWhite: res.scoreWhiteCp,
      mateWhite: res.mateWhite,
      source: res.source,
      depth: res.depth,
    };
  }

  public async evaluateMoveForCoach(
    fenBefore: string,
    moveUci: string,
    moveIndex: number,
    uciPrefix: string,
    depth = 10
  ): Promise<CoachEvalResult> {
    const gBefore = safeLoadFen(fenBefore);
    if (!gBefore) throw new Error('FEN غير صالح');
    const mv = findLegalMoveByUci(gBefore, moveUci);
    if (!mv) throw new Error('النقلة غير قانونية وفق chess.js');

    const mover = gBefore.turn() as Color;
    const colorSign = mover === 'w' ? 1 : -1;

    const beforeEval = await this.evaluatePosition(fenBefore, { depth, movetime: 480 });
    const gAfter = new Chess(fenBefore);
    gAfter.move({ from: mv.from, to: mv.to, promotion: mv.promotion as PromoPiece | undefined });

    let afterEval: StockfishEvalResult;
    if (moveToUci(mv).toLowerCase() === beforeEval.bestMoveUci.toLowerCase()) {
      afterEval = beforeEval;
    } else if (gAfter.isGameOver()) {
      const mateW = gAfter.isCheckmate() ? (gAfter.turn() === 'w' ? -1 : 1) : null;
      afterEval = {
        bestMoveUci: '',
        bestMoveSan: '',
        scoreWhiteCp: gAfter.isCheckmate() ? (gAfter.turn() === 'w' ? -MATE_SCORE : MATE_SCORE) : 0,
        mateWhite: mateW,
        depth: 0,
        pvUci: [],
        source: beforeEval.source,
      };
    } else {
      afterEval = await this.evaluatePosition(gAfter.fen(), {
        depth: Math.max(8, depth - 1),
        movetime: 360,
      });
    }

    const bestScoreMover = colorSign * beforeEval.scoreWhiteCp;
    const playedScoreMover = colorSign * afterEval.scoreWhiteCp;
    const dropCp = Math.max(0, bestScoreMover - playedScoreMover);
    const classification = classifyByEngineScore(
      fenBefore,
      mv,
      beforeEval.bestMoveUci,
      bestScoreMover,
      playedScoreMover,
      beforeEval.mateWhite,
      afterEval.mateWhite,
      mover,
      moveIndex,
      uciPrefix
    );

    return {
      classification,
      comment: buildCoachExplanation(mv, classification, dropCp, beforeEval.bestMoveSan),
      bestMoveUci: beforeEval.bestMoveUci,
      bestMoveSan: beforeEval.bestMoveSan,
      dropCp,
      evalAfterWhite: afterEval.scoreWhiteCp,
      mateAfterWhite: afterEval.mateWhite,
      source: beforeEval.source,
      depth: beforeEval.depth,
    };
  }

  public async reviewGame(
    startFen: string,
    moves: { uci: string; san: string }[],
    onProgress?: (done: number, total: number) => void
  ): Promise<GameReviewResult> {
    const game = safeLoadFen(startFen);
    if (!game) throw new Error('صيغة FEN الابتدائية غير صالحة');

    const analyzed: AnalyzedMove[] = [];
    const uciHistory: string[] = [];
    const emptyCounts = (): Record<MoveClassification, number> => ({
      brilliant: 0,
      best: 0,
      good: 0,
      book: 0,
      inaccuracy: 0,
      mistake: 0,
      blunder: 0,
    });
    const counts = { w: emptyCounts(), b: emptyCounts() };
    let wAccSum = 0;
    let wMoves = 0;
    let bAccSum = 0;
    let bMoves = 0;

    // Pre-cache previous "after" eval to avoid redundant Stockfish searches on consecutive moves
    let cachedBeforeEval: StockfishEvalResult | null = null;
    let lastSource: EngineSource = this.activeSource;

    for (let i = 0; i < moves.length; i++) {
      const mInfo = moves[i];
      const fenBefore = game.fen();
      const mover = game.turn() as Color;
      const colorSign = mover === 'w' ? 1 : -1;
      const prefix = uciHistory.join(' ');

      const mv = findLegalMoveByUci(game, mInfo.uci);
      if (!mv) break;

      const beforeEval =
        cachedBeforeEval ?? (await this.evaluatePosition(fenBefore, { depth: 10, movetime: 320 }));
      lastSource = beforeEval.source;

      game.move({
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion as PromoPiece | undefined,
      });
      const fenAfter = game.fen();

      let afterEval: StockfishEvalResult;
      if (moveToUci(mv).toLowerCase() === beforeEval.bestMoveUci.toLowerCase()) {
        afterEval = {
          ...beforeEval,
          bestMoveUci: '',
          bestMoveSan: '',
        };
        cachedBeforeEval = null;
      } else if (game.isGameOver()) {
        const mateW = game.isCheckmate() ? (game.turn() === 'w' ? -1 : 1) : null;
        afterEval = {
          bestMoveUci: '',
          bestMoveSan: '',
          scoreWhiteCp: game.isCheckmate() ? (game.turn() === 'w' ? -MATE_SCORE : MATE_SCORE) : 0,
          mateWhite: mateW,
          depth: 0,
          pvUci: [],
          source: beforeEval.source,
        };
        cachedBeforeEval = afterEval;
      } else {
        afterEval = await this.evaluatePosition(fenAfter, { depth: 10, movetime: 280 });
        cachedBeforeEval = afterEval;
      }

      const bestScoreMover = colorSign * beforeEval.scoreWhiteCp;
      const playedScoreMover = colorSign * afterEval.scoreWhiteCp;
      const dropCp = Math.max(0, bestScoreMover - playedScoreMover);
      const classification = classifyByEngineScore(
        fenBefore,
        mv,
        beforeEval.bestMoveUci,
        bestScoreMover,
        playedScoreMover,
        beforeEval.mateWhite,
        afterEval.mateWhite,
        mover,
        i,
        prefix
      );

      counts[mover][classification]++;
      const acc = classification === 'book' ? 100 : cpToAccuracy(dropCp);
      if (mover === 'w') {
        wAccSum += acc;
        wMoves++;
      } else {
        bAccSum += acc;
        bMoves++;
      }

      uciHistory.push(moveToUci(mv));
      analyzed.push({
        index: i,
        san: mv.san,
        uci: moveToUci(mv),
        mover,
        fenBefore,
        fenAfter,
        evalBeforeWhite: beforeEval.scoreWhiteCp,
        evalAfterWhite: afterEval.scoreWhiteCp,
        mateAfterWhite: afterEval.mateWhite,
        bestMoveUci: beforeEval.bestMoveUci,
        bestMoveSan: beforeEval.bestMoveSan,
        dropCp,
        classification,
        comment: buildCoachExplanation(mv, classification, dropCp, beforeEval.bestMoveSan),
        source: lastSource,
        depth: beforeEval.depth,
      });

      onProgress?.(i + 1, moves.length);
    }

    const engineLabel =
      lastSource === 'stockfish-19-wasm'
        ? 'Stockfish 19 (WASM)'
        : lastSource === 'lichess-cloud-eval'
        ? 'Lichess Cloud Eval (Stockfish)'
        : 'Stockfish Online API v2';

    return {
      moves: analyzed,
      whiteAccuracy: wMoves ? Math.round((wAccSum / wMoves) * 10) / 10 : 100,
      blackAccuracy: bMoves ? Math.round((bAccSum / bMoves) * 10) / 10 : 100,
      engineLabel,
      counts,
    };
  }
}

export const stockfishService = new StockfishService();
