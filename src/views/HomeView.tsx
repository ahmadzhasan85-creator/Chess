import React from 'react';
import { Bot, BookOpen, LineChart, Puzzle, ArrowLeft, Users } from 'lucide-react';
import { createGame } from '../engine/chess';
import { ChessBoard } from '../components/ChessBoard';
import { NavTab } from '../components/SidebarNav';
import { GameRecord, LocalProfile } from '../services/localStore';

interface HomeViewProps {
  onNavigate: (tab: NavTab) => void;
  onOpenReviewWithPgn: (pgn: string) => void;
  profile: LocalProfile;
  recentGames: GameRecord[];
}

const initialGame = createGame();

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  onOpenReviewWithPgn,
  profile,
  recentGames,
}) => {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Hero Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-5 space-y-5 order-2 lg:order-1">
          <div className="space-y-3">
            <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight text-[#f3f2ef] text-balance">
              العب شطرنج مجاناً مباشرة في المتصفح بلا قيود
            </h1>
            <p className="text-sm sm:text-base text-[#aba8a2] leading-relaxed">
              لعب ضد صديق على نفس الجهاز، عشرة بوتات مضبوطة عبر Stockfish 19، تحليل تفاعلي
              غير محدود مع استكشاف بدائل، و20 لغزاً يومياً حقيقياً من Lichess — دون تسجيل دخول أو سيرفر مدفوع.
            </p>
          </div>

          <div className="space-y-3 max-w-sm">
            <button
              type="button"
              onClick={() => onNavigate('bots')}
              className="chess-btn-primary w-full py-3.5 px-5 rounded-lg flex items-center justify-between text-base cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Bot className="w-6 h-6" />
                <span>البوتات ووضع المدرب</span>
              </span>
              <ArrowLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('online')}
              className="w-full py-3.5 px-5 rounded-lg bg-[#383531] hover:bg-[#46433e] text-[#f3f2ef] font-bold flex items-center justify-between text-base transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Users className="w-6 h-6 text-[#81b64c]" />
                <span>لعب لاعبين (مع مؤقت)</span>
              </span>
              <ArrowLeft className="w-5 h-5 text-[#aba8a2]" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 flex justify-center order-1 lg:order-2">
          <ChessBoard
            game={initialGame}
            interactive={false}
            sizeClass="w-full max-w-[440px]"
          />
        </div>
      </div>

      {/* Mode Tiles */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('review')}
          className="p-5 rounded-lg bg-[#262421] hover:bg-[#2d2b27] border border-[#3c3a37] text-right transition-colors space-y-2 cursor-pointer"
        >
          <LineChart className="w-6 h-6 text-[#1baca6]" />
          <h2 className="text-base font-bold text-[#f3f2ef]">تحليل واستكشاف تفاعلي</h2>
          <p className="text-xs text-[#aba8a2] leading-relaxed">
            مراجعة آلية عبر Stockfish مع تجربة تفرعات حرة واستيراد PGN/FEN.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('puzzles')}
          className="p-5 rounded-lg bg-[#262421] hover:bg-[#2d2b27] border border-[#3c3a37] text-right transition-colors space-y-2 cursor-pointer"
        >
          <Puzzle className="w-6 h-6 text-[#f0ad58]" />
          <h2 className="text-base font-bold text-[#f3f2ef]">الألغاز اليومية</h2>
          <p className="text-xs text-[#aba8a2] leading-relaxed">
            20 لغزاً يومياً حقيقياً (~2000 Elo) من Lichess مع سباق الألغاز الزمني.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('learn')}
          className="p-5 rounded-lg bg-[#262421] hover:bg-[#2d2b27] border border-[#3c3a37] text-right transition-colors space-y-2 cursor-pointer"
        >
          <BookOpen className="w-6 h-6 text-[#81b64c]" />
          <h2 className="text-base font-bold text-[#f3f2ef]">الدروس والنهايات</h2>
          <p className="text-xs text-[#aba8a2] leading-relaxed">
            تعلّم الافتتاحيات ودرّب ملك ووزير وملك ورخ وقاعدة المربع ضد Stockfish.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('profile')}
          className="p-5 rounded-lg bg-[#262421] hover:bg-[#2d2b27] border border-[#3c3a37] text-right transition-colors space-y-2 cursor-pointer"
        >
          <div className="font-mono text-xl font-bold text-[#f3f2ef] tabular-nums">
            {profile.puzzleRating}
          </div>
          <h2 className="text-base font-bold text-[#f3f2ef]">السجل المحلي والإحصائيات</h2>
          <p className="text-xs text-[#aba8a2] leading-relaxed">
            {profile.wins} فوز · {profile.losses} خسارة · {profile.draws} تعادل (محفوظ في المتصفح).
          </p>
        </button>
      </section>

      {/* Recent Local Games */}
      <section className="bg-[#262421] border border-[#3c3a37] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#3c3a37] flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#f3f2ef]">آخر المباريات المحفوظة على جهازك</h2>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="text-xs font-semibold text-[#81b64c] hover:underline cursor-pointer"
          >
            عرض الكل
          </button>
        </div>
        {recentGames.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-[#7d7973]">
            لم تلعب أي مباراة بعد. ابدأ مواجهة ضد البوتات أو مع صديق على نفس الجهاز!
          </div>
        ) : (
          <div className="divide-y divide-[#33312e]">
            {recentGames.slice(0, 5).map((g) => (
              <div
                key={g.id}
                className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-[#2c2a27]"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#f3f2ef] truncate">
                    ضد {g.opponentName}
                  </div>
                  <div className="text-xs text-[#aba8a2] flex items-center gap-2">
                    <span>{g.timeControl}</span>
                    <span>·</span>
                    <span>{g.moveCount} نقلة</span>
                    <span>·</span>
                    <span
                      className={
                        g.result === 'win'
                          ? 'text-[#81b64c] font-semibold'
                          : g.result === 'loss'
                          ? 'text-[#e86b68] font-semibold'
                          : 'text-[#d8d5ce]'
                      }
                    >
                      {g.result === 'win' ? 'فوز' : g.result === 'loss' ? 'خسارة' : 'تعادل'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenReviewWithPgn(g.pgn)}
                  className="px-3 py-1.5 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-semibold text-[#f3f2ef] whitespace-nowrap cursor-pointer"
                >
                  تحليل المباراة
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
