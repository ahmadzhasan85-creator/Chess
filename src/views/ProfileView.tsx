import React, { useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import {
  GameRecord,
  LocalProfile,
  clearLocalGames,
  updateLocalUsername,
} from '../services/localStore';

interface ProfileViewProps {
  profile: LocalProfile;
  games: GameRecord[];
  onProfileUpdated: (p: LocalProfile) => void;
  onGamesUpdated: (g: GameRecord[]) => void;
  onOpenReviewWithPgn: (pgn: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  games,
  onProfileUpdated,
  onGamesUpdated,
  onOpenReviewWithPgn,
}) => {
  const [nameInput, setNameInput] = useState(profile.username);
  const [savedNotice, setSavedNotice] = useState('');

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = updateLocalUsername(nameInput);
    onProfileUpdated(updated);
    setNameInput(updated.username);
    setSavedNotice('تم الحفظ محلياً');
    setTimeout(() => setSavedNotice(''), 2000);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="bg-[#262421] border border-[#3c3a37] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-lg bg-[#81b64c] text-white text-2xl font-extrabold flex items-center justify-center">
            {profile.username.slice(0, 1)}
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-[#f3f2ef]">{profile.username}</h1>
            <p className="text-xs text-[#aba8a2] mt-0.5">
              {profile.wins} فوز · {profile.losses} خسارة · {profile.draws} تعادل · محفوظ على متصفحك فقط
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveName} className="flex items-center gap-2">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            maxLength={30}
            placeholder="اسم اللاعب"
            className="px-3 py-2 rounded-md bg-[#21201d] border border-[#3c3a37] text-sm focus:outline-none focus:border-[#81b64c]"
          />
          <button
            type="submit"
            className="chess-btn-primary px-4 py-2 rounded-md text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ</span>
          </button>
          {savedNotice && <span className="text-xs text-[#81b64c]">{savedNotice}</span>}
        </form>
      </div>

      {/* Ratings Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'تصنيف الألغاز', val: profile.puzzleRating },
          { label: 'أفضل سباق ألغاز', val: profile.puzzleRushBest },
          { label: 'الانتصارات', val: profile.wins },
          { label: 'إجمالي المباريات', val: games.length },
        ].map((r) => (
          <div key={r.label} className="bg-[#262421] border border-[#3c3a37] rounded-lg p-4 text-center">
            <div className="text-xs text-[#aba8a2] mb-1">{r.label}</div>
            <div className="font-mono text-2xl font-extrabold text-[#f3f2ef] tabular-nums">{r.val}</div>
          </div>
        ))}
      </div>

      {/* Match History */}
      <section className="bg-[#262421] border border-[#3c3a37] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#3c3a37] flex items-center justify-between">
          <span className="font-bold text-sm">سجل المباريات المحفوظ على الجهاز ({games.length})</span>
          {games.length > 0 && (
            <button
              type="button"
              onClick={() => onGamesUpdated(clearLocalGames())}
              className="text-xs text-[#ff9c99] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>مسح السجل</span>
            </button>
          )}
        </div>
        {games.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#7d7973]">
            لا توجد مباريات محفوظة بعد.
          </div>
        ) : (
          <div className="divide-y divide-[#33312e]">
            {games.map((g) => (
              <div key={g.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#2c2a27]">
                <div>
                  <div className="text-sm font-bold text-[#f3f2ef]">
                    ضد {g.opponentName}
                  </div>
                  <div className="text-xs text-[#aba8a2] flex items-center gap-2 mt-0.5">
                    <span>{g.opponentType === 'local' ? 'محلي' : 'بوت'}</span>
                    <span>·</span>
                    <span>{g.timeControl}</span>
                    <span>·</span>
                    <span>{g.moveCount} نقلة</span>
                    <span>·</span>
                    <span
                      className={
                        g.result === 'win'
                          ? 'text-[#81b64c] font-bold'
                          : g.result === 'loss'
                          ? 'text-[#e86b68] font-bold'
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
                  className="px-3.5 py-1.5 rounded bg-[#383531] hover:bg-[#46433e] text-xs font-bold cursor-pointer"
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
