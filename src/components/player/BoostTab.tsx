import React, { useState } from 'react';
import { BatteryCharging, Gauge, Gift, Hand, Sparkles, Zap } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { formatCoins, getTodayKey, getUpgradeCost } from '../../lib/format.ts';
import { playRewardSound, playUpgradeSound } from '../../lib/audio.ts';
import { useT } from '../../lib/i18n.ts';

export const BoostTab: React.FC = () => {
  const {
    profile,
    settings,
    language,
    soundEnabled,
    localCoins,
    buyUpgrade,
    activateFullEnergy,
    redeemPromoCode,
  } = useApp();
  const t = useT(language);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);

  if (!profile) return null;

  const today = getTodayKey();
  const boostersLeft =
    profile.dailyBoosterDateKey === today ? profile.dailyBoostersLeft ?? 3 : 3;

  const upgrades = [
    {
      key: 'multitap' as const,
      title: t('multitap'),
      desc: t('multitapDesc'),
      level: profile.multitapLevel,
      effect: `+${profile.multitapLevel} → +${profile.multitapLevel + 1} base/tap`,
      icon: <Hand className="w-5 h-5 text-[#34F38A]" />,
    },
    {
      key: 'energyLimit' as const,
      title: t('energyLimit'),
      desc: t('energyLimitDesc'),
      level: profile.energyLimitLevel,
      effect: `${profile.maxEnergy} → ${profile.maxEnergy + 250} max energy`,
      icon: <BatteryCharging className="w-5 h-5 text-[#F5B942]" />,
    },
    {
      key: 'energyRegen' as const,
      title: t('energyRegen'),
      desc: t('energyRegenDesc'),
      level: profile.energyRegenLevel,
      effect: `+${profile.energyRegen}/s → +${profile.energyRegen + 1}/s`,
      icon: <Gauge className="w-5 h-5 text-sky-400" />,
    },
    {
      key: 'multiplier' as const,
      title: t('coinMultiplier'),
      desc: t('coinMultiplierDesc'),
      level: profile.multiplierLevel,
      effect: `${(1 + (profile.multiplierLevel - 1) * 0.25).toFixed(2)}× → ${(
        1 + profile.multiplierLevel * 0.25
      ).toFixed(2)}× multiplier`,
      icon: <Sparkles className="w-5 h-5 text-[#F5B942]" />,
    },
  ];

  const handleUpgrade = async (key: 'multitap' | 'energyLimit' | 'energyRegen' | 'multiplier') => {
    setBusyKey(key);
    const ok = await buyUpgrade(key);
    if (ok) playUpgradeSound(soundEnabled);
    setBusyKey(null);
  };

  const handleBooster = async () => {
    setBusyKey('full_energy');
    const ok = await activateFullEnergy();
    if (ok) playRewardSound(soundEnabled);
    setBusyKey(null);
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoBusy(true);
    const ok = await redeemPromoCode(promoInput);
    if (ok) {
      playRewardSound(soundEnabled);
      setPromoInput('');
    }
    setPromoBusy(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold font-display text-white">
            {t('upgrades')}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Spend earned {settings.tokenSymbol} to scale tap output, tank size, and recharge rate.
          </p>
        </div>
        <div className="rounded-xl bg-[#121A21] border border-white/10 px-4 py-2.5 text-right">
          <p className="text-[11px] text-slate-400">{t('balance')}</p>
          <p className="text-lg font-bold font-mono tabular-nums text-[#F5B942]">
            {formatCoins(localCoins)} {settings.tokenSymbol}
          </p>
        </div>
      </div>

      {/* Free Daily Booster */}
      <div className="rounded-2xl bg-[#121A21] border border-[#22C55E]/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#22C55E]/15 text-[#34F38A] flex items-center justify-center shrink-0">
            <Zap className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">{t('fullEnergyBooster')}</h2>
            <p className="text-xs text-slate-300 mt-0.5">{t('fullEnergyDesc')}</p>
            <p className="text-xs font-mono text-[#34F38A] mt-1">{boostersLeft} / 3 available today</p>
          </div>
        </div>
        <button
          disabled={boostersLeft <= 0 || busyKey === 'full_energy'}
          onClick={handleBooster}
          className="px-5 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-sm font-semibold text-[#070B0E] transition-colors shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {busyKey === 'full_energy' ? 'Refilling…' : t('activate')}
        </button>
      </div>

      {/* Permanent Upgrades Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {upgrades.map((u) => {
          const cost = getUpgradeCost(u.key, u.level);
          const canAfford = localCoins >= cost;
          return (
            <div
              key={u.key}
              className="rounded-2xl bg-[#121A21] border border-white/10 p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                  {u.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-white">{u.title}</h3>
                    <span className="text-xs font-mono text-slate-400">
                      {t('level')} {u.level}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{u.desc}</p>
                  <p className="text-xs font-mono text-[#34F38A] mt-2">{u.effect}</p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-white/8">
                <span className="text-sm font-bold font-mono tabular-nums text-[#F5B942]">
                  {formatCoins(cost)} {settings.tokenSymbol}
                </span>
                <button
                  disabled={!canAfford || busyKey === u.key}
                  onClick={() => handleUpgrade(u.key)}
                  className={`px-5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    canAfford
                      ? 'bg-[#22C55E] hover:bg-[#34F38A] text-[#070B0E]'
                      : 'bg-white/5 text-slate-500 border border-white/10 cursor-not-allowed'
                  }`}
                >
                  {busyKey === u.key ? 'Upgrading…' : t('upgrade')}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Promo Code Redemption */}
      <form
        onSubmit={handleRedeem}
        className="rounded-2xl bg-[#121A21] border border-white/10 p-5 flex flex-col sm:flex-row sm:items-end gap-3"
      >
        <div className="flex-1">
          <label className="text-sm font-semibold text-white flex items-center gap-2 mb-2">
            <Gift className="w-4 h-4 text-[#F5B942]" />
            {t('promoCode')}
          </label>
          <input
            type="text"
            maxLength={32}
            value={promoInput}
            onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
            placeholder="Enter promo code (e.g. LAUNCH2026)"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F5B942]"
          />
        </div>
        <button
          type="submit"
          disabled={promoBusy || !promoInput.trim()}
          className="px-6 py-2.5 rounded-xl bg-[#F5B942] hover:bg-[#FCD37D] text-sm font-semibold text-[#070B0E] transition-colors shrink-0 cursor-pointer disabled:opacity-50"
        >
          {promoBusy ? 'Checking…' : t('redeem')}
        </button>
      </form>
    </div>
  );
};
