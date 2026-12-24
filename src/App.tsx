import React, { useMemo, useState } from 'react';
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import {
  CheckSquare,
  Home,
  Shield,
  User,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { HomeTab } from './components/player/HomeTab.tsx';
import { TasksTab } from './components/player/TasksTab.tsx';
import { FriendsTab } from './components/player/FriendsTab.tsx';
import { BoostTab } from './components/player/BoostTab.tsx';
import { WalletTab } from './components/player/WalletTab.tsx';
import { ProfileTab } from './components/player/ProfileTab.tsx';
import { AdminDashboard } from './components/admin/AdminDashboard.tsx';
import { formatCompact } from './lib/format.ts';
import { useT } from './lib/i18n.ts';
import type { PlayerTab } from './types/index.ts';

const COIN_IMG = '/src/assets/images/voltcoin_emblem_1798085351522.jpg';

const AppShell: React.FC = () => {
  const {
    authReady,
    fbUser,
    profile,
    settings,
    isAdmin,
    language,
    setLanguage,
    localCoins,
    signIn,
    toast,
  } = useApp();
  const t = useT(language);

  const [activeTab, setActiveTab] = useState<PlayerTab>('home');
  const [adminMode, setAdminMode] = useState(false);

  const tabs: Array<{ id: PlayerTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t('home'), icon: <Home className="w-[18px] h-[18px]" /> },
    { id: 'tasks', label: t('tasks'), icon: <CheckSquare className="w-[18px] h-[18px]" /> },
    { id: 'friends', label: t('friends'), icon: <Users className="w-[18px] h-[18px]" /> },
    { id: 'boost', label: t('boost'), icon: <Zap className="w-[18px] h-[18px]" /> },
    { id: 'wallet', label: t('wallet'), icon: <Wallet className="w-[18px] h-[18px]" /> },
    { id: 'profile', label: t('profile'), icon: <User className="w-[18px] h-[18px]" /> },
  ];

  // Toast overlay
  const toastNode = toast ? (
    <div
      role="status"
      className={`fixed top-16 right-4 z-50 px-4 py-2.5 rounded-xl text-xs font-medium border shadow-xl max-w-xs ${
        toast.tone === 'success'
          ? 'bg-[#0D1318] border-[#22C55E]/50 text-[#34F38A]'
          : toast.tone === 'error'
            ? 'bg-[#0D1318] border-rose-500/50 text-rose-300'
            : 'bg-[#0D1318] border-[#F5B942]/40 text-[#FCD37D]'
      }`}
    >
      {toast.text}
    </div>
  ) : null;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#070B0E] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-full border-2 border-white/10 border-t-[#34F38A] animate-spin" />
          <p className="text-xs text-slate-400">Loading {settings.gameName}…</p>
        </div>
      </div>
    );
  }

  // Signed-out Welcome / Entry Screen
  if (!fbUser || !profile) {
    return (
      <div className="min-h-screen bg-[#070B0E] text-[#F1F5F9] flex flex-col justify-between">
        {toastNode}
        <header className="w-full max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="text-lg font-bold font-display tracking-tight text-white whitespace-nowrap shrink-0">
            {settings.gameName}
          </span>
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#121A21] border border-white/10">
            <button
              onClick={() => void setLanguage('en')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                language === 'en' ? 'bg-[#22C55E] text-[#070B0E]' : 'text-slate-400'
              }`}
            >
              EN
            </button>
            <button
              onClick={() => void setLanguage('bn')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                language === 'bn' ? 'bg-[#22C55E] text-[#070B0E]' : 'text-slate-400'
              }`}
            >
              বাংলা
            </button>
          </div>
        </header>

        <main className="w-full max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <h1 className="text-4xl sm:text-6xl font-bold font-display leading-[1.08] tracking-tight text-white">
              Tap, verify missions, and earn{' '}
              <span className="text-[#F5B942]">{settings.tokenSymbol}</span> on TON.
            </h1>
            <p className="text-base text-slate-300 max-w-xl leading-relaxed">
              {t('tagline')}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                onClick={signIn}
                className="px-7 py-3.5 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-[#070B0E] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                {t('signInWithGoogle')}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/10 max-w-lg text-xs">
              <div>
                <p className="text-slate-400">Wallet</p>
                <p className="text-white font-semibold mt-0.5">TON Connect</p>
              </div>
              <div>
                <p className="text-slate-400">Verification</p>
                <p className="text-white font-semibold mt-0.5">Server + Admin</p>
              </div>
              <div>
                <p className="text-slate-400">Languages</p>
                <p className="text-white font-semibold mt-0.5">EN & বাংলা</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex items-center justify-center">
            <div
              className="w-64 h-64 sm:w-80 sm:h-80 rounded-full overflow-hidden border border-[#F5B942]/30"
              style={{
                boxShadow:
                  '0 0 80px rgba(245, 185, 66, 0.18), 0 0 36px rgba(34, 197, 94, 0.14)',
              }}
            >
              <img
                src={COIN_IMG}
                alt="VoltCoin token emblem"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </main>

        <footer className="w-full max-w-6xl mx-auto px-6 py-5 border-t border-white/8 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>© {new Date().getFullYear()} {settings.gameName}</span>
          <span>Secured by server-side validation & TON Connect</span>
        </footer>
      </div>
    );
  }

  // Maintenance gate for non-admin players
  if (settings.maintenanceMode && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#070B0E] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#121A21] border border-[#F5B942]/30 p-7 text-center space-y-3">
          <h1 className="text-2xl font-bold font-display text-[#F5B942]">{t('maintenanceTitle')}</h1>
          <p className="text-sm text-slate-300">{t('maintenanceBody')}</p>
        </div>
      </div>
    );
  }

  // Banned account gate
  if (profile.isBanned && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#070B0E] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#121A21] border border-rose-500/40 p-7 text-center space-y-3">
          <h1 className="text-2xl font-bold font-display text-rose-400">{t('bannedTitle')}</h1>
          <p className="text-sm text-slate-300">{t('bannedBody')}</p>
        </div>
      </div>
    );
  }

  // Desktop Admin Dashboard View
  if (adminMode && isAdmin) {
    return (
      <>
        {toastNode}
        <AdminDashboard onBackToPlayer={() => setAdminMode(false)} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#070B0E] text-[#F1F5F9] flex flex-col">
      {toastNode}

      {/* Compact Sticky Top Bar (<= 56px, 3-zone contract) */}
      <header className="sticky top-0 z-30 h-14 bg-[#070B0E]/90 backdrop-blur-md border-b border-white/8 px-4 sm:px-6 flex items-center justify-between gap-6">
        <span className="text-lg font-bold font-display tracking-tight text-white whitespace-nowrap shrink-0">
          {settings.gameName}
        </span>

        {/* Desktop Nav Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
          {tabs.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === item.id
                  ? 'text-white border-[#34F38A]'
                  : 'border-transparent hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Primary Right Action */}
        <div className="flex items-center gap-3 shrink-0">
          {isAdmin ? (
            <button
              onClick={() => setAdminMode(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F5B942] hover:bg-[#FCD37D] text-[#070B0E] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              {t('adminPanel')}
            </button>
          ) : (
            <span className="font-mono text-xs tabular-nums text-[#F5B942] whitespace-nowrap shrink-0">
              {formatCompact(localCoins)} {settings.tokenSymbol}
            </span>
          )}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 pb-24 md:pb-10">
        {activeTab === 'home' && <HomeTab onNavigate={setActiveTab} />}
        {activeTab === 'tasks' && <TasksTab />}
        {activeTab === 'friends' && <FriendsTab />}
        {activeTab === 'boost' && <BoostTab />}
        {activeTab === 'wallet' && <WalletTab />}
        {activeTab === 'profile' && <ProfileTab onOpenAdmin={() => setAdminMode(true)} />}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (6 tabs, compact height <= 60px) */}
      <nav
        aria-label="Primary mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] bg-[#0D1318]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-6 items-center px-1"
      >
        {tabs.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                active ? 'text-[#34F38A]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-full px-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

export default function App() {
  const manifestUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://localhost:3000/tonconnect-manifest.json';
    return `${window.location.origin}/tonconnect-manifest.json`;
  }, []);

  return (
    <ErrorBoundary>
      <TonConnectUIProvider manifestUrl={manifestUrl}>
        <AppProvider>
          <AppShell />
        </AppProvider>
      </TonConnectUIProvider>
    </ErrorBoundary>
  );
}
