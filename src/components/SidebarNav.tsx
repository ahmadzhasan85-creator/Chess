import React from 'react';
import {
  Bot,
  BookOpen,
  Home,
  LineChart,
  Puzzle,
  User as UserIcon,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LocalProfile } from '../services/localStore';

export type NavTab = 'home' | 'online' | 'bots' | 'review' | 'puzzles' | 'learn' | 'profile';

interface SidebarNavProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  profile: LocalProfile;
  soundOn: boolean;
  onToggleSound: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'الرئيسية', icon: Home },
  { id: 'online', label: 'لاعبان', icon: Users },
  { id: 'bots', label: 'البوتات', icon: Bot },
  { id: 'review', label: 'التحليل', icon: LineChart },
  { id: 'puzzles', label: 'الألغاز', icon: Puzzle },
  { id: 'learn', label: 'التعليم', icon: BookOpen },
  { id: 'profile', label: 'السجل', icon: UserIcon },
];

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeTab,
  onSelect,
  profile,
  soundOn,
  onToggleSound,
}) => {
  return (
    <>
      {/* Desktop Chess.com-style Right Rail (RTL) */}
      <aside className="hidden lg:flex flex-col w-[212px] shrink-0 bg-[#1f1e1b] border-l border-[#33312e] min-h-screen sticky top-0 h-screen select-none">
        <button
          type="button"
          onClick={() => onSelect('home')}
          className="px-4 py-5 flex items-center gap-2.5 border-b border-[#2e2c28] text-right cursor-pointer"
        >
          <span className="w-8 h-8 rounded bg-[#81b64c] text-white flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
              <path d="M19 22H5v-2h14v2M17.16 8.26A2 2 0 0 0 18 6.66c0-.89-.6-1.66-1.45-1.9L15 4.3V3h-2v1.3l-.55.14a2 2 0 0 0-1.15.72L9.5 7.5 6 10l2.5 2.5L7 15.5V18h10v-2.5l-1.5-2.5 2.16-4.74z" />
            </svg>
          </span>
          <span className="text-lg font-extrabold tracking-tight text-[#f3f2ef] whitespace-nowrap">
            شطرنج كلاسيكي
          </span>
        </button>

        <nav className="flex-1 py-3 px-2 space-y-1 overflow-y-auto chess-scrollbar">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelect(id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#302e2b] text-[#f3f2ef]'
                    : 'text-[#aba8a2] hover:bg-[#2a2825] hover:text-[#f3f2ef]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[#81b64c]' : ''}`} />
                  <span>{label}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#2e2c28] space-y-2">
          <button
            type="button"
            onClick={onToggleSound}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-semibold text-[#aba8a2] hover:bg-[#2a2825] hover:text-[#f3f2ef] cursor-pointer"
          >
            {soundOn ? <Volume2 className="w-4 h-4 text-[#81b64c]" /> : <VolumeX className="w-4 h-4" />}
            <span>{soundOn ? 'الصوت: مفعّل' : 'الصوت: صامت'}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelect('profile')}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md bg-[#262421] hover:bg-[#2e2c28] text-right cursor-pointer"
          >
            <div className="w-7 h-7 rounded bg-[#81b64c] text-white font-bold text-xs flex items-center justify-center shrink-0">
              {profile.username.slice(0, 1)}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#f3f2ef] truncate">{profile.username}</div>
              <div className="text-[11px] font-mono text-[#aba8a2] tabular-nums">
                الألغاز {profile.puzzleRating}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#1f1e1b] border-t border-[#33312e] grid grid-cols-6 px-1 py-1.5">
        {NAV_ITEMS.filter((i) => i.id !== 'profile').map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1 rounded text-[10px] font-bold cursor-pointer ${
                active ? 'text-[#81b64c]' : 'text-[#9e9a94]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-full">{label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
