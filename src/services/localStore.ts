// Pure browser localStorage persistence — zero cloud backend, zero login, 100% free static web app.

export type TimeControl = '1+0' | '3+2' | '5+0' | '10+0' | 'بدون مؤقت';

export interface LocalProfile {
  username: string;
  puzzleRating: number;
  puzzleRushBest: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface GameRecord {
  id: string;
  opponentName: string;
  opponentType: 'bot' | 'local';
  opponentRating: number;
  playerColor: 'w' | 'b';
  result: 'win' | 'loss' | 'draw';
  reason: string;
  timeControl: string;
  pgn: string;
  finalFen: string;
  moveCount: number;
  createdAt: number;
}

const PROFILE_KEY = 'classic_chess_local_profile_v1';
const GAMES_KEY = 'classic_chess_local_games_v1';
const MAX_GAMES = 60;

const DEFAULT_PROFILE: LocalProfile = {
  username: 'لاعب',
  puzzleRating: 1200,
  puzzleRushBest: 0,
  wins: 0,
  losses: 0,
  draws: 0,
};

export function loadLocalProfile(): LocalProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw) as Partial<LocalProfile>;
    return {
      username: typeof parsed.username === 'string' && parsed.username.trim() ? parsed.username.trim() : DEFAULT_PROFILE.username,
      puzzleRating: typeof parsed.puzzleRating === 'number' ? parsed.puzzleRating : DEFAULT_PROFILE.puzzleRating,
      puzzleRushBest: typeof parsed.puzzleRushBest === 'number' ? parsed.puzzleRushBest : DEFAULT_PROFILE.puzzleRushBest,
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      losses: typeof parsed.losses === 'number' ? parsed.losses : 0,
      draws: typeof parsed.draws === 'number' ? parsed.draws : 0,
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveLocalProfile(profile: LocalProfile): LocalProfile {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
  return profile;
}

export function updateLocalUsername(username: string): LocalProfile {
  const clean = username.trim().slice(0, 30) || DEFAULT_PROFILE.username;
  const current = loadLocalProfile();
  return saveLocalProfile({ ...current, username: clean });
}

export function updateLocalPuzzleStats(puzzleRating: number, rushBest?: number): LocalProfile {
  const current = loadLocalProfile();
  return saveLocalProfile({
    ...current,
    puzzleRating: Math.round(puzzleRating),
    puzzleRushBest: typeof rushBest === 'number' ? Math.max(current.puzzleRushBest, rushBest) : current.puzzleRushBest,
  });
}

export function applyLocalMatchResult(result: 'win' | 'loss' | 'draw'): LocalProfile {
  const current = loadLocalProfile();
  return saveLocalProfile({
    ...current,
    wins: current.wins + (result === 'win' ? 1 : 0),
    losses: current.losses + (result === 'loss' ? 1 : 0),
    draws: current.draws + (result === 'draw' ? 1 : 0),
  });
}

export function loadLocalGames(): GameRecord[] {
  try {
    const raw = localStorage.getItem(GAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GameRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalGame(record: Omit<GameRecord, 'id' | 'createdAt'>): GameRecord[] {
  const existing = loadLocalGames();
  const next: GameRecord = {
    ...record,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  };
  const updated = [next, ...existing].slice(0, MAX_GAMES);
  try {
    localStorage.setItem(GAMES_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
  return updated;
}

export function clearLocalGames(): GameRecord[] {
  try {
    localStorage.removeItem(GAMES_KEY);
  } catch {
    // ignore
  }
  return [];
}

export function parseTimeControlMs(tc: string): { baseMs: number; incMs: number } {
  if (!tc.includes('+')) return { baseMs: 0, incMs: 0 };
  const [m, inc] = tc.split('+').map(Number);
  return {
    baseMs: Math.max(1, m || 5) * 60 * 1000,
    incMs: Math.max(0, inc || 0) * 1000,
  };
}
