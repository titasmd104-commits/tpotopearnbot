import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { Check, Copy, UserPlus, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { db } from '../../lib/firebase.ts';
import { formatCoins, formatTimestamp } from '../../lib/format.ts';
import { useT } from '../../lib/i18n.ts';
import type { ReferralRecord, UserProfile } from '../../types/index.ts';

const REFERRAL_IMG = '/src/assets/images/referral_vault_card_1798085351137.jpg';

export const FriendsTab: React.FC = () => {
  const { profile, settings, language, notify, applyReferralCode } = useApp();
  const t = useT(language);

  const [copied, setCopied] = useState(false);
  const [inputCode, setInputCode] = useState('');
  const [applying, setApplying] = useState(false);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [topReferrers, setTopReferrers] = useState<UserProfile[]>([]);

  useEffect(() => {
    try {
      const pending = sessionStorage.getItem('voltcoin_pending_ref');
      if (pending && !inputCode) setInputCode(pending);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!profile) return;
    const rq = query(
      collection(db, 'referrals'),
      where('referrerId', '==', profile.uid),
      limit(50)
    );
    const unsubRefs = onSnapshot(
      rq,
      (snap) => {
        setReferrals(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReferralRecord, 'id'>) }))
        );
      },
      () => {}
    );

    const lq = query(
      collection(db, 'users'),
      where('isBanned', '==', false),
      orderBy('referralCount', 'desc'),
      limit(10)
    );
    const unsubTop = onSnapshot(
      lq,
      (snap) => {
        setTopReferrers(snap.docs.map((d) => d.data() as UserProfile));
      },
      () => {}
    );

    return () => {
      unsubRefs();
      unsubTop();
    };
  }, [profile?.uid]);

  if (!profile) return null;

  const referralUrl = `${window.location.origin}/?ref=${profile.referralCode}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopied(true);
      notify(t('copied'), 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('Copy failed. Please copy the link manually.', 'error');
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setApplying(true);
    const ok = await applyReferralCode(inputCode);
    if (ok) {
      setInputCode('');
      try {
        sessionStorage.removeItem('voltcoin_pending_ref');
      } catch {
        // ignore
      }
    }
    setApplying(false);
  };

  return (
    <div className="space-y-6">
      {/* Split Hero Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-2xl bg-[#121A21] border border-white/10 p-6 flex flex-col justify-between gap-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold font-display text-white">
              {t('inviteFriends')}
            </h1>
            <p className="text-sm text-slate-300 mt-1.5">
              Share your unique link or code. Anti-fraud rules block self-referrals and duplicate reward claims.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-b border-white/8 py-4">
            <div>
              <p className="text-xs text-slate-400">{t('level1Bonus')}</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[#34F38A] mt-0.5">
                +{formatCoins(settings.referralReward)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">{t('level2Bonus')}</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[#F5B942] mt-0.5">
                +{formatCoins(settings.referralLevel2Reward)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">{t('referrals')}</p>
              <p className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                {profile.referralCount || 0}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <label className="text-xs text-slate-400 block">{t('referralLink')}</label>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={referralUrl}
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-xs font-mono text-slate-200 truncate"
              />
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-xs font-semibold text-[#070B0E] transition-colors shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? t('copied') : t('copyLink')}
              </button>
            </div>
            <p className="text-xs text-slate-400">
              {t('referralCode')}:{' '}
              <span className="font-mono text-[#F5B942] font-semibold">{profile.referralCode}</span>
            </p>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-white/10 bg-[#0D1318] relative min-h-[240px]">
          <img
            src={REFERRAL_IMG}
            alt="Interlocked referral rings"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#070B0E]/90 via-transparent to-transparent flex items-end p-5">
            <div>
              <p className="text-xs text-slate-300">Referral Earnings</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#F5B942]">
                {formatCoins(profile.referralEarnings || 0)} {settings.tokenSymbol}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Apply Friend Code */}
      {!profile.referredBy && (
        <form
          onSubmit={handleApply}
          className="rounded-2xl bg-[#121A21] border border-white/10 p-5 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
        >
          <div className="flex-1">
            <label className="text-xs text-slate-300 font-medium block mb-1.5">
              {t('applyReferralCode')}
            </label>
            <input
              type="text"
              maxLength={24}
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value.toUpperCase())}
              placeholder="e.g. VLTABC123"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-[#34F38A]"
            />
          </div>
          <button
            type="submit"
            disabled={applying}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#F5B942] hover:bg-[#FCD37D] text-sm font-semibold text-[#070B0E] transition-colors shrink-0 cursor-pointer disabled:opacity-50"
          >
            <UserPlus className="w-4 h-4" />
            {applying ? 'Applying…' : t('applyCode')}
          </button>
        </form>
      )}

      {/* History + Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[#121A21] border border-white/10 p-5">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
            <Users className="w-4 h-4 text-[#34F38A]" />
            Your Invited Friends
          </h2>
          {referrals.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              No referrals yet. Share your link to start earning bonuses.
            </p>
          ) : (
            <div className="divide-y divide-white/8">
              {referrals.map((r) => (
                <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-white truncate">@{r.referredUsername}</p>
                    <p className="text-xs text-slate-400">
                      Tier {r.level} · {formatTimestamp(r.createdAt)}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#34F38A] shrink-0">
                    +{formatCoins(r.rewardAmount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[#121A21] border border-white/10 p-5">
          <h2 className="text-sm font-semibold text-white mb-3">{t('topReferrers')}</h2>
          {topReferrers.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No leaderboard entries yet.</p>
          ) : (
            <div className="divide-y divide-white/8">
              {topReferrers.map((u, idx) => (
                <div key={u.uid} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 font-mono text-xs text-slate-400 tabular-nums">
                      #{idx + 1}
                    </span>
                    <span className="text-sm text-white truncate">{u.displayName || u.username}</span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#F5B942] shrink-0">
                    {u.referralCount || 0} invites
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
