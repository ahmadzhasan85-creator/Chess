// Real Stockfish 19 Bot Presets
// Every bot is mapped explicitly to real UCI parameters (Skill Level, UCI_Elo, depth, movetime).
// Note: Stockfish 19 supports UCI_LimitStrength + UCI_Elo between 1320 and 3190.
// Below 1320 Elo, we use Skill Level (0–8) combined with shallow depth limits.
// At 3200 Elo, we run full Stockfish strength (UCI_LimitStrength false, Skill Level 20).

export type BotStrengthMode = 'skill' | 'uci_elo' | 'full';

export interface StockfishBotConfig {
  mode: BotStrengthMode;
  skillLevel: number; // 0–20
  uciElo: number | null; // 1320–3190 when mode === 'uci_elo'
  depth: number;
  movetime: number; // ms
  configLabel: string; // Transparent engine configuration summary
  eloNote: string; // Honest description of how strength is enforced
}

export interface ChessBot {
  id: string;
  name: string;
  elo: number;
  tier: 'مبتدئ' | 'متوسط' | 'متقدم' | 'أستاذ' | 'محرك';
  bio: string;
  color: string;
  initials: string;
  engine: StockfishBotConfig;
}

export const CHESS_BOTS: ChessBot[] = [
  {
    id: 'martin',
    name: 'مارتن',
    elo: 250,
    tier: 'مبتدئ',
    bio: 'يلعب بـ Skill Level 0 وعمق 1 — مثالي لتعلم الأساسيات.',
    color: '#6e8c57',
    initials: 'م',
    engine: {
      mode: 'skill',
      skillLevel: 0,
      uciElo: null,
      depth: 1,
      movetime: 200,
      configLabel: 'Skill 0 · Depth 1',
      eloNote: 'تقديري (~250) عبر Skill Level 0 وعمق 1',
    },
  },
  {
    id: 'elena',
    name: 'إلينا',
    elo: 450,
    tier: 'مبتدئ',
    bio: 'تضبط قوة المحرك على Skill Level 2 وعمق 1.',
    color: '#5c828f',
    initials: 'إ',
    engine: {
      mode: 'skill',
      skillLevel: 2,
      uciElo: null,
      depth: 1,
      movetime: 250,
      configLabel: 'Skill 2 · Depth 1',
      eloNote: 'تقديري (~450) عبر Skill Level 2 وعمق 1',
    },
  },
  {
    id: 'sami',
    name: 'سامي',
    elo: 700,
    tier: 'مبتدئ',
    bio: 'يضبط قوة المحرك على Skill Level 4 وعمق 2.',
    color: '#7c6a56',
    initials: 'س',
    engine: {
      mode: 'skill',
      skillLevel: 4,
      uciElo: null,
      depth: 2,
      movetime: 300,
      configLabel: 'Skill 4 · Depth 2',
      eloNote: 'تقديري (~700) عبر Skill Level 4 وعمق 2',
    },
  },
  {
    id: 'noor',
    name: 'نور',
    elo: 1000,
    tier: 'متوسط',
    bio: 'تلعب بـ Skill Level 6 وعمق 3 مع قتال جيد على المركز.',
    color: '#9c6e46',
    initials: 'ن',
    engine: {
      mode: 'skill',
      skillLevel: 6,
      uciElo: null,
      depth: 3,
      movetime: 350,
      configLabel: 'Skill 6 · Depth 3',
      eloNote: 'تقديري (~1000) عبر Skill Level 6 وعمق 3',
    },
  },
  {
    id: 'tariq',
    name: 'طارق',
    elo: 1320,
    tier: 'متوسط',
    bio: 'أول مستوى يفعّل UCI_LimitStrength الرسمي في Stockfish.',
    color: '#8f524c',
    initials: 'ط',
    engine: {
      mode: 'uci_elo',
      skillLevel: 20,
      uciElo: 1320,
      depth: 6,
      movetime: 450,
      configLabel: 'UCI_Elo 1320 · D6',
      eloNote: 'مضبوط رسمياً عبر UCI_Elo = 1320',
    },
  },
  {
    id: 'layla',
    name: 'ليلى',
    elo: 1600,
    tier: 'متقدم',
    bio: 'دفاعية صلبة مضبوطة رسمياً عبر UCI_Elo = 1600.',
    color: '#5f6f99',
    initials: 'ل',
    engine: {
      mode: 'uci_elo',
      skillLevel: 20,
      uciElo: 1600,
      depth: 8,
      movetime: 550,
      configLabel: 'UCI_Elo 1600 · D8',
      eloNote: 'مضبوط رسمياً عبر UCI_Elo = 1600',
    },
  },
  {
    id: 'karim',
    name: 'كريم',
    elo: 1900,
    tier: 'متقدم',
    bio: 'تكتيكي حاد مضبوط رسمياً عبر UCI_Elo = 1900.',
    color: '#4e7d6d',
    initials: 'ك',
    engine: {
      mode: 'uci_elo',
      skillLevel: 20,
      uciElo: 1900,
      depth: 10,
      movetime: 650,
      configLabel: 'UCI_Elo 1900 · D10',
      eloNote: 'مضبوط رسمياً عبر UCI_Elo = 1900',
    },
  },
  {
    id: 'nadia',
    name: 'ناديا',
    elo: 2200,
    tier: 'أستاذ',
    bio: 'أسلوب أستاذ دولي مضبوط رسمياً عبر UCI_Elo = 2200.',
    color: '#7a5a85',
    initials: 'نا',
    engine: {
      mode: 'uci_elo',
      skillLevel: 20,
      uciElo: 2200,
      depth: 11,
      movetime: 750,
      configLabel: 'UCI_Elo 2200 · D11',
      eloNote: 'مضبوط رسمياً عبر UCI_Elo = 2200',
    },
  },
  {
    id: 'victor',
    name: 'فيكتور',
    elo: 2600,
    tier: 'أستاذ',
    bio: 'مستوى أستاذ كبير مضبوط رسمياً عبر UCI_Elo = 2600.',
    color: '#4f4d48',
    initials: 'ف',
    engine: {
      mode: 'uci_elo',
      skillLevel: 20,
      uciElo: 2600,
      depth: 12,
      movetime: 900,
      configLabel: 'UCI_Elo 2600 · D12',
      eloNote: 'مضبوط رسمياً عبر UCI_Elo = 2600',
    },
  },
  {
    id: 'orion',
    name: 'أوريون',
    elo: 3200,
    tier: 'محرك',
    bio: 'أقصى قوة متاحة من Stockfish 19 بدون أي تحديد قوة.',
    color: '#2b2926',
    initials: 'أو',
    engine: {
      mode: 'full',
      skillLevel: 20,
      uciElo: null,
      depth: 14,
      movetime: 1300,
      configLabel: 'Full · Skill 20 · D14',
      eloNote: 'أقصى قوة متاحة في Stockfish 19 (بدون سقف Elo)',
    },
  },
];

export function resolveBotEngineConfig(elo: number): StockfishBotConfig {
  const exact = CHESS_BOTS.find((b) => b.elo === elo);
  if (exact) return exact.engine;
  if (elo < 1320) {
    const skill = Math.max(0, Math.min(8, Math.round(((elo - 250) / 1070) * 8)));
    const depth = elo <= 450 ? 1 : elo <= 750 ? 2 : elo <= 1050 ? 3 : 4;
    return {
      mode: 'skill',
      skillLevel: skill,
      uciElo: null,
      depth,
      movetime: 350,
      configLabel: `Skill ${skill} · Depth ${depth}`,
      eloNote: `تقديري (~${elo}) عبر Skill Level ${skill} وعمق ${depth}`,
    };
  }
  if (elo <= 3190) {
    const clamped = Math.round(elo);
    const depth = clamped >= 2400 ? 12 : clamped >= 1900 ? 10 : 8;
    return {
      mode: 'uci_elo',
      skillLevel: 20,
      uciElo: clamped,
      depth,
      movetime: clamped >= 2400 ? 900 : 650,
      configLabel: `UCI_Elo ${clamped} · D${depth}`,
      eloNote: `مضبوط رسمياً عبر UCI_Elo = ${clamped}`,
    };
  }
  return {
    mode: 'full',
    skillLevel: 20,
    uciElo: null,
    depth: 14,
    movetime: 1300,
    configLabel: 'Full · Skill 20 · D14',
    eloNote: 'أقصى قوة متاحة في Stockfish 19',
  };
}
