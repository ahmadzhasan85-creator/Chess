import React, { useState } from 'react';
import {
  GameRecord,
  LocalProfile,
  loadLocalGames,
  loadLocalProfile,
} from './services/localStore';
import { audioFX } from './engine/audio';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NavTab, SidebarNav } from './components/SidebarNav';
import { HomeView } from './views/HomeView';
import { OnlineView } from './views/OnlineView';
import { PlayBotsView } from './views/PlayBotsView';
import { ReviewView } from './views/ReviewView';
import { PuzzlesView } from './views/PuzzlesView';
import { LearnView } from './views/LearnView';
import { ProfileView } from './views/ProfileView';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [profile, setProfile] = useState<LocalProfile>(() => loadLocalProfile());
  const [recentGames, setRecentGames] = useState<GameRecord[]>(() => loadLocalGames());
  const [reviewPgn, setReviewPgn] = useState('');
  const [soundOn, setSoundOn] = useState(audioFX.isEnabled());

  const refreshLocalData = () => {
    setProfile(loadLocalProfile());
    setRecentGames(loadLocalGames());
  };

  const handleOpenReview = (pgn: string) => {
    setReviewPgn(pgn);
    setActiveTab('review');
  };

  const handleToggleSound = () => {
    setSoundOn(audioFX.toggle());
  };

  return (
    <ErrorBoundary>
      <div dir="rtl" className="min-h-screen bg-[#302e2b] text-[#f3f2ef] flex flex-col lg:flex-row">
        <SidebarNav
          activeTab={activeTab}
          onSelect={(t) => {
            setActiveTab(t);
            if (t === 'profile' || t === 'home') {
              refreshLocalData();
            }
          }}
          profile={profile}
          soundOn={soundOn}
          onToggleSound={handleToggleSound}
        />

        <main className="flex-1 min-w-0 pb-20 lg:pb-6">
          {activeTab === 'home' && (
            <HomeView
              onNavigate={setActiveTab}
              onOpenReviewWithPgn={handleOpenReview}
              profile={profile}
              recentGames={recentGames}
            />
          )}
          {activeTab === 'online' && (
            <OnlineView
              profile={profile}
              onGamesUpdated={setRecentGames}
              onOpenReviewWithPgn={handleOpenReview}
            />
          )}
          {activeTab === 'bots' && (
            <PlayBotsView
              profile={profile}
              onDataChanged={refreshLocalData}
              onOpenReviewWithPgn={handleOpenReview}
            />
          )}
          {activeTab === 'review' && <ReviewView initialPgn={reviewPgn} />}
          {activeTab === 'puzzles' && (
            <PuzzlesView profile={profile} onProfileUpdated={setProfile} />
          )}
          {activeTab === 'learn' && <LearnView />}
          {activeTab === 'profile' && (
            <ProfileView
              profile={profile}
              games={recentGames}
              onProfileUpdated={setProfile}
              onGamesUpdated={setRecentGames}
              onOpenReviewWithPgn={handleOpenReview}
            />
          )}
        </main>
      </div>
    </ErrorBoundary>
  );
}
