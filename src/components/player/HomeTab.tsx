import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { CalendarCheck2, Flame, Trophy, Zap, ArrowRight, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { db } from '../../lib/firebase.ts';
import {
  formatCoins,
  formatCompact,
  getCountdownToUtcMidnight,
  getPerTapReward,
  getTodayKey,
} from '../../lib/format.ts';
import { playRewardSound, playTapSound } from '../../lib/audio.ts';
import { triggerHaptic } from '../../lib/telegram.ts';
import { useT } from '../../lib/i18n.ts';
import type { PlayerTab, UserProfile } from '../../types/index.ts';

interface FloatingTap {
  id: number;
  x: number;
  y: number;
  label: string;
}

const COIN_IMG = '/src/assets/images/voltcoin_emblem_1798085351522.jpg';
const ARENA_IMG = '/src/assets/images/arena_backdrop_1798085350325.jpg';

export const HomeTab: React.FC<{ onNavigate: (tab: PlayerTab) => void }> = ({ onNavigate }) => {
  const {
    profile,
    settings,
    language,
    soundEnabled,
    toggleSound,
    announcements,
    registerTap,
    syncingTaps,
    localCoins,
    localEnergy,
    localDailyEarned,
    claimDailyReward,
  } = useApp();
  const t = useT(language);

  const [floats, setFloats] = useState<FloatingTap[]>([]);
  const [tapping, setTapping] = useState(false);
  const [ringKey, setRingKey] = useState(0);
  const [countdown, setCountdown] = useState(getCountdownToUtcMidnight());
  const [claimingDay, setClaimingDay] = useState(false);
  const [topPlayers, setTopPlayers] = useState<UserProfile[]>([]);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setCountdown(getCountdownToUtcMidnight()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!profile) return;
    const q = query(
      collection(db, 'users'),
      where('isBanned', '==', false),
      orderBy('totalEarned', 'desc'),
      limit(5)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setTopPlayers(snap.docs.map((d) => d.data() as UserProfile));
      },
      () => {}
    );
    return unsub;
  }, [profile?.uid]);

  if (!profile) return null;

  const perTap = getPerTapReward(
    settings.tapBaseReward,
    profile.multitapLevel,
    profile.multiplierLevel
  );
  const energyPct = Math.min(100, Math.round((localEnergy / Math.max(1, profile.maxEnergy)) * 100));
  const dailyPct = Math.min(
    100,
    Math.round((localDailyEarned / Math.max(1, settings.dailyEarnLimit)) * 100)
  );
  const today = getTodayKey();
  const claimedToday = profile.lastCheckInDate === today;
  const activeDay = claimedToday
    ? profile.streakDay || 1
    : Math.min(7, (profile.streakDay % 7) + 1);

  const handleCoinPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const result = registerTap(1);
    if (result.earned > 0) {
      playTapSound(soundEnabled, profile.multiplierLevel);
      triggerHaptic('light');
      setTapping(true);
      setRingKey((k) => k + 1);
      window.setTimeout(() => setTapping(false), 120);

      const id = Date.now() + Math.random();
      setFloats((prev) => [
        ...prev.slice(-10),
        { id, x, y, label: `+${result.earned}` },
      ]);
      window.setTimeout(() => {
        setFloats((prev) => prev.filter((f) => f.id !== id));
      }, 700);
    } else if (result.noEnergy || result.capped) {
      triggerHaptic('error');
    }
  };

  const handleClaimDaily = async () => {
    setClaimingDay(true);
    const ok = await claimDailyReward();
    if (ok) {
      playRewardSound(soundEnabled);
      triggerHaptic('success');
    }
    setClaimingDay(false);
  };

  return (
    <div className="space-y-6">
      {/* Active Announcement Strip */}
      {announcements.length > 0 && (
        <div className="rounded-xl bg-[#121A21] border border-[#F5B942]/30 px-4 py-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#F5B942]">{announcements[0].title}</p>
            <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">{announcements[0].body}</p>
          </div>
          <span className="text-[11px] text-slate-400 shrink-0 whitespace-nowrap capitalize">
            {announcements[0].type}
          </span>
        </div>
      )}

      {/* Main Responsive Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left/Center Tap Arena */}
        <div className="lg:col-span-8 relative rounded-2xl overflow-hidden bg-[#0D1318] border border-white/10 p-5 sm:p-7 flex flex-col justify-between min-h-[510px]">
          {/* Subtle Architectural Backdrop */}
          <img
            src={ARENA_IMG}
            alt="Vault arena backdrop"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none select-none"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#070B0E]/60 via-[#070B0E]/45 to-[#070B0E]/90 pointer-events-none" />

          {/* Arena Top Stats */}
          <div className="relative z-10 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400 flex items-center gap-2">
                <span>{t('balance')}</span>
                {syncingTaps && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#34F38A]">{t('syncing')}</span>
                  </>
                )}
              </p>
              <div className="flex items-baseline gap-2.5 mt-1">
                <span className="text-4xl sm:text-5xl font-bold font-mono tabular-nums tracking-tight text-white">
                  {formatCoins(localCoins)}
                </span>
                <span className="text-base font-semibold text-[#F5B942]">
                  {settings.tokenSymbol}
                </span>
              </div>
            </div>

            <button
              onClick={toggleSound}
              aria-label={soundEnabled ? t('soundOff') : t('soundOn')}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          </div>

          {/* Interactive Tap Coin Center */}
          <div className="relative z-10 flex flex-col items-center justify-center my-6 select-none">
            <div className="relative">
              {ringKey > 0 && (
                <div
                  key={ringKey}
                  className="absolute inset-0 rounded-full border-2 border-[#34F38A]/60 animate-coin-ring pointer-events-none"
                />
              )}
              <button
                type="button"
                onPointerDown={handleCoinPointerDown}
                aria-label="Tap VoltCoin to earn"
                className={`relative w-56 h-56 sm:w-64 sm:h-64 rounded-full overflow-hidden focus:outline-none focus-visible:ring-4 focus-visible:ring-[#34F38A]/50 transition-transform cursor-pointer touch-manipulation ${
                  tapping ? 'scale-[0.94]' : 'hover:scale-[1.02]'
                }`}
                style={{
                  boxShadow:
                    '0 0 60px rgba(245, 185, 66, 0.22), 0 0 28px rgba(34, 197, 94, 0.16)',
                }}
              >
                {!imgError ? (
                  <img
                    src={COIN_IMG}
                    alt="VoltCoin Emblem"
                    referrerPolicy="no-referrer"
                    draggable={false}
                    onError={() => setImgError(true)}
                    className="w-full h-full object-cover pointer-events-none"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-gradient-to-br from-[#F5B942] via-[#C88A1E] to-[#121A21] flex items-center justify-center border-4 border-[#FCD37D]/70">
                    <Zap className="w-20 h-20 text-[#34F38A]" />
                  </div>
                )}

                {floats.map((f) => (
                  <span
                    key={f.id}
                    style={{ left: f.x - 16, top: f.y - 24 }}
                    className="animate-float-up absolute text-2xl sm:text-3xl font-bold font-mono text-[#34F38A] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] select-none"
                  >
                    {f.label}
                  </span>
                ))}
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-4">
              {t('tapHint')} · +{perTap} {settings.tokenSymbol} {t('perTap').toLowerCase()}
            </p>
          </div>

          {/* Energy & Daily Limit Bars */}
          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#121A21]/90 border border-white/10 p-3.5">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                  <Zap className="w-3.5 h-3.5 text-[#34F38A]" />
                  {t('energy')}
                </span>
                <span className="font-mono tabular-nums text-white font-semibold">
                  {Math.floor(localEnergy)} / {profile.maxEnergy}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#22C55E] to-[#34F38A] transition-transform duration-200 origin-left"
                  style={{ width: `${energyPct}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1.5">
                +{profile.energyRegen}/sec · {energyPct}%
              </p>
            </div>

            <div className="rounded-xl bg-[#121A21]/90 border border-white/10 p-3.5">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                  <Flame className="w-3.5 h-3.5 text-[#F5B942]" />
                  {t('dailyLimit')}
                </span>
                <span className="font-mono tabular-nums text-white font-semibold">
                  {formatCompact(localDailyEarned)} / {formatCompact(settings.dailyEarnLimit)}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#D99B26] to-[#F5B942] transition-transform duration-200 origin-left"
                  style={{ width: `${dailyPct}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1.5">
                {dailyPct}% used · resets in {countdown}
              </p>
            </div>
          </div>
        </div>

        {/* Right Panel: Metrics + Mini Leaderboard */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Quick Stat Rows */}
          <div className="rounded-2xl bg-[#121A21] border border-white/10 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Player Summary</h2>
            <div className="divide-y divide-white/8 text-sm">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-400">{t('totalEarned')}</span>
                <span className="font-mono tabular-nums text-white font-medium">
                  {formatCoins(profile.totalEarned)} {settings.tokenSymbol}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-400">Total Taps</span>
                <span className="font-mono tabular-nums text-white font-medium">
                  {formatCoins(profile.totalTaps)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-400">{t('referrals')}</span>
                <span className="font-mono tabular-nums text-[#34F38A] font-medium">
                  {profile.referralCount || 0}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-400">{t('streakDay')}</span>
                <span className="font-mono tabular-nums text-[#F5B942] font-medium">
                  {profile.streakDay || 0} / 7
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                onClick={() => onNavigate('boost')}
                className="px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                {t('boost')}
              </button>
              <button
                onClick={() => onNavigate('tasks')}
                className="px-3 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-xs font-semibold text-[#070B0E] transition-colors cursor-pointer"
              >
                {t('tasks')}
              </button>
            </div>
          </div>

          {/* Mini Leaderboard */}
          <div className="rounded-2xl bg-[#121A21] border border-white/10 p-5 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#F5B942]" />
                  {t('topPlayers')}
                </h2>
                <button
                  onClick={() => onNavigate('profile')}
                  className="text-xs text-[#34F38A] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  View all <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              {topPlayers.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  Start tapping to appear on the leaderboard.
                </p>
              ) : (
                <div className="divide-y divide-white/8">
                  {topPlayers.map((p, idx) => (
                    <div key={p.uid} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-6 text-xs font-mono font-bold tabular-nums ${
                            idx === 0
                              ? 'text-[#F5B942]'
                              : idx === 1
                                ? 'text-slate-200'
                                : idx === 2
                                  ? 'text-amber-600'
                                  : 'text-slate-500'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <span className="text-sm text-white truncate">
                          {p.displayName || p.username}
                        </span>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#34F38A] shrink-0">
                        {formatCompact(p.totalEarned)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 7-Day Consecutive Login Rewards */}
      <div className="rounded-2xl bg-[#121A21] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <CalendarCheck2 className="w-5 h-5 text-[#F5B942]" />
              {t('dailyCheckIn')}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {t('nextRewardIn')} <span className="font-mono tabular-nums text-slate-200">{countdown}</span>
            </p>
          </div>
          <button
            disabled={claimedToday || claimingDay}
            onClick={handleClaimDaily}
            className={`px-5 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              claimedToday
                ? 'bg-white/5 text-slate-400 border border-white/10 cursor-not-allowed'
                : 'bg-[#22C55E] hover:bg-[#34F38A] text-[#070B0E] cursor-pointer'
            }`}
          >
            {claimedToday
              ? t('claimedToday')
              : `${t('claimDay')} ${activeDay} (+${formatCoins(settings.dailyRewards[activeDay - 1] || 250)})`}
          </button>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2.5">
          {settings.dailyRewards.slice(0, 7).map((reward, idx) => {
            const day = idx + 1;
            const isPast = claimedToday ? day <= (profile.streakDay || 1) : day < activeDay;
            const isNext = !claimedToday && day === activeDay;
            return (
              <div
                key={day}
                className={`rounded-xl p-3 text-center border transition-colors ${
                  isNext
                    ? 'bg-[#22C55E]/15 border-[#34F38A]/50'
                    : isPast
                      ? 'bg-[#F5B942]/10 border-[#F5B942]/30'
                      : 'bg-[#0D1318] border-white/8'
                }`}
              >
                <p className="text-[11px] text-slate-400">Day {day}</p>
                <p className="text-sm font-bold font-mono tabular-nums text-white mt-1">
                  +{formatCompact(reward)}
                </p>
                <p className="text-[10px] mt-1 text-slate-400">
                  {isPast ? 'Done' : isNext ? 'Ready' : settings.tokenSymbol}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
