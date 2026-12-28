export interface LessonStep {
  fen: string;
  instruction: string;
  expectedUci: string;
  explanation: string;
  arrowUci?: string;
}

export interface ChessLesson {
  id: string;
  category: 'basics' | 'openings' | 'tactics';
  categoryLabel: string;
  title: string;
  subtitle: string;
  steps: LessonStep[];
}

export interface EndgameScenario {
  id: string;
  title: string;
  difficulty: 'سهل' | 'متوسط' | 'متقدم';
  goal: string;
  tip: string;
  fen: string;
  playerColor: 'w' | 'b';
  botElo: number;
}

export const CHESS_LESSONS: ChessLesson[] = [
  {
    id: 'control-center',
    category: 'basics',
    categoryLabel: 'الأساسيات',
    title: 'السيطرة على المركز',
    subtitle: 'تعلم لماذا تبدأ معظم المباريات بتحريك بيدقي e4 أو d4.',
    steps: [
      {
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        instruction: 'افتح اللعب بتحريك بيدق الملك إلى e4 للسيطرة على المركز.',
        expectedUci: 'e2e4',
        explanation: 'أحسنت! البيدق في e4 يسيطر على المربعين d5 وf5 ويفتح الطريق للوزير والفيل.',
        arrowUci: 'e2e4',
      },
      {
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2',
        instruction: 'انشر الحصان نحو المركز لمهاجمة بيدق e5.',
        expectedUci: 'g1f3',
        explanation: 'ممتاز! الحصان في f3 يهاجم e5 ويهيئ للتبييت القصير بسرعة.',
        arrowUci: 'g1f3',
      },
      {
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
        instruction: 'انشر الفيل إلى مربع نشط يضغط على أضعف نقطة f7.',
        expectedUci: 'f1c4',
        explanation: 'هذا هو الافتتاح الإيطالي! الفيل يستهدف f7 ويجهز الملك للتبييت.',
        arrowUci: 'f1c4',
      },
    ],
  },
  {
    id: 'king-safety',
    category: 'basics',
    categoryLabel: 'الأساسيات',
    title: 'أمان الملك والتبييت',
    subtitle: 'تعلّم التبييت القصير لتأمين ملكك وتنشيط الرخ في نقلة واحدة.',
    steps: [
      {
        fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
        instruction: 'نفّذ التبييت القصير لحماية الملك وإخراج الرخ.',
        expectedUci: 'e1g1',
        explanation: 'رائع! التبييت ينقل الملك بعيداً عن المركز المفتوح ويشرك الرخ في القتال.',
        arrowUci: 'e1g1',
      },
    ],
  },
  {
    id: 'italian-opening',
    category: 'openings',
    categoryLabel: 'الافتتاحيات',
    title: 'الافتتاح الإيطالي الكلاسيكي',
    subtitle: 'أحد أشهر افتتاحيات الشطرنج للمبتدئين والأساتذة.',
    steps: [
      {
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
        instruction: 'دافع عن بيدق e5 بنشر حصان الوزير.',
        expectedUci: 'b8c6',
        explanation: 'دفاع كلاسيكي! الحصان يحمي e5 ويساعد في السيطرة على المركز.',
        arrowUci: 'b8c6',
      },
      {
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
        instruction: 'رد بنشر فيلك إلى c5 لمقابلة الضغط الأبيض.',
        expectedUci: 'f8c5',
        explanation: 'أكملت بنية الافتتاح الإيطالي (Giuoco Piano) بأسلوب متوازن وقوي.',
        arrowUci: 'f8c5',
      },
    ],
  },
  {
    id: 'defend-scholars',
    category: 'tactics',
    categoryLabel: 'التكتيكات',
    title: 'الدفاع ضد مات نابليون',
    subtitle: 'كيف تتصدى بذكاء لهجوم الوزير المبكر على f7.',
    steps: [
      {
        fen: 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2',
        instruction: 'احمِ بيدق e5 بنشر الحصان ولا تهاجم الوزير بـ g6 الآن!',
        expectedUci: 'b8c6',
        explanation: 'ذكي! لو لعبت g6 لكان Qxe5+ ضرب الملك والرخ معاً. الآن e5 محمي تماماً.',
        arrowUci: 'b8c6',
      },
      {
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
        instruction: 'الآن يهدد الأبيض مات على f7! أوقف المات بـ g6.',
        expectedUci: 'g7g6',
        explanation: 'أحسنت! أغلقت وتر الوزير وأجبرته على التراجع دون خسارة أي قطعة.',
        arrowUci: 'g7g6',
      },
    ],
  },
];

export const ENDGAME_SCENARIOS: EndgameScenario[] = [
  {
    id: 'kq-vs-k',
    title: 'ملك ووزير ضد ملك',
    difficulty: 'سهل',
    goal: 'احصر الملك الأسود عند حافة الرقعة ونفّذ كش مات.',
    tip: 'استخدم الوزير لتضييق المربع، ثم قرّب ملكك لدعم المات وتجنب الجمود (Stalemate)!',
    fen: '4k3/8/8/8/8/4Q3/8/4K3 w - - 0 1',
    playerColor: 'w',
    botElo: 1800,
  },
  {
    id: 'kr-vs-k',
    title: 'ملك ورخ ضد ملك',
    difficulty: 'متوسط',
    goal: 'ادفع ملك الخصم للحافة بالقطع والتعاون بين الملك والرخ.',
    tip: 'اقطع طريق الملك الأسود بالرخ، وعندما يتقابل الملكان وجهاً لوجه، أنزل الرخ لكش يجبره على التراجع.',
    fen: '4k3/8/8/8/8/3R4/8/4K3 w - - 0 1',
    playerColor: 'w',
    botElo: 2000,
  },
  {
    id: 'pawn-square',
    title: 'قاعدة المربع (الترقية)',
    difficulty: 'سهل',
    goal: 'ارْقِ بيدقك إلى وزير قبل أن يلحقه الملك الأسود!',
    tip: 'ارسم مربعاً ذهنياً من البيدق إلى صف الترقية. هل يستطيع الملك الأسود دخول المربع؟',
    fen: '8/8/8/P7/6k1/8/8/4K3 w - - 0 1',
    playerColor: 'w',
    botElo: 2200,
  },
  {
    id: 'opposition-pawn',
    title: 'المقابلة ونهاية البيدق',
    difficulty: 'متقدم',
    goal: 'حافظ على المقابلة وأوصل البيدق للترقية بأمان.',
    tip: 'ابقِ ملكك أمام البيدق لتحجز المربعات الأمامية وتُجبر ملك الخصم على التنحي جانباً.',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    playerColor: 'w',
    botElo: 2400,
  },
  {
    id: 'pawn-race',
    title: 'سباق البيادق',
    difficulty: 'متوسط',
    goal: 'ارْقِ بيدقك أولاً وتغلب على بيدق الخصم السريع.',
    tip: 'ادفع بيدقك المتقدم بأسرع ما يمكن وتحقق من مربع الترقية هل يمنحك كشاً!',
    fen: '8/1P6/8/8/8/8/6p1/4K2k w - - 0 1',
    playerColor: 'w',
    botElo: 2200,
  },
];
