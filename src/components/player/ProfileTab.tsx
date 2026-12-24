import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import {
  Globe,
  HelpCircle,
  LogOut,
  MessageSquare,
  Shield,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { db } from '../../lib/firebase.ts';
import { formatCoins, formatCompact, formatTimestamp } from '../../lib/format.ts';
import { useT } from '../../lib/i18n.ts';
import type { SupportTicket, UserProfile } from '../../types/index.ts';

type SubView = 'overview' | 'leaderboard' | 'support' | 'faq' | 'terms' | 'privacy';

export const ProfileTab: React.FC<{ onOpenAdmin: () => void }> = ({ onOpenAdmin }) => {
  const {
    profile,
    settings,
    isAdmin,
    language,
    setLanguage,
    soundEnabled,
    toggleSound,
    signOut,
    updateProfileInfo,
    submitSupportTicket,
  } = useApp();
  const t = useT(language);

  const [subView, setSubView] = useState<SubView>('overview');
  const [lbMode, setLbMode] = useState<'players' | 'referrers'>('players');
  const [leaderboard, setLeaderboard] = useState<UserProfile[]>([]);
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [saving, setSaving] = useState(false);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sendingTicket, setSendingTicket] = useState(false);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setUsername(profile.username);
    }
  }, [profile?.displayName, profile?.username]);

  useEffect(() => {
    if (!profile || subView !== 'leaderboard') return;
    const field = lbMode === 'players' ? 'totalEarned' : 'referralCount';
    const q = query(
      collection(db, 'users'),
      where('isBanned', '==', false),
      orderBy(field, 'desc'),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => setLeaderboard(snap.docs.map((d) => d.data() as UserProfile)),
      () => {}
    );
    return unsub;
  }, [profile?.uid, subView, lbMode]);

  useEffect(() => {
    if (!profile || subView !== 'support') return;
    const q = query(
      collection(db, 'supportTickets'),
      where('userId', '==', profile.uid),
      orderBy('createdAt', 'desc'),
      limit(20)
    );
    const unsub = onSnapshot(
      q,
      (snap) =>
        setTickets(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) }))),
      () => {}
    );
    return unsub;
  }, [profile?.uid, subView]);

  if (!profile) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    await updateProfileInfo(displayName, username);
    setSaving(false);
  };

  const handleSendTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingTicket(true);
    const ok = await submitSupportTicket(subject, message);
    if (ok) {
      setSubject('');
      setMessage('');
    }
    setSendingTicket(false);
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#121A21] border border-white/10 overflow-x-auto">
        {(
          [
            ['overview', t('profile')],
            ['leaderboard', t('leaderboard')],
            ['support', t('support')],
            ['faq', t('faq')],
            ['terms', t('terms')],
            ['privacy', t('privacy')],
          ] as [SubView, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSubView(id)}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subView === id
                ? 'bg-[#22C55E] text-[#070B0E] font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subView === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-5"
          >
            <div className="flex items-center gap-4">
              {profile.photoUrl ? (
                <img
                  src={profile.photoUrl}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-2xl object-cover border border-white/10"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-[#22C55E]/15 text-[#34F38A] flex items-center justify-center">
                  <User className="w-7 h-7" />
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-xl font-bold font-display text-white truncate">
                  {profile.displayName}
                </h1>
                <p className="text-xs text-slate-400">
                  @{profile.username} · Code:{' '}
                  <span className="font-mono text-[#F5B942]">{profile.referralCode}</span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-slate-400 block mb-1.5">Display Name</label>
                <input
                  type="text"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-sm text-white focus:outline-none focus:border-[#34F38A]"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1.5">Username</label>
                <input
                  type="text"
                  maxLength={64}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-sm text-white focus:outline-none focus:border-[#34F38A]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-sm font-semibold text-[#070B0E] transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </form>

          <div className="lg:col-span-5 rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-5">
            <h2 className="text-base font-semibold text-white">Preferences & Account</h2>
            <div className="divide-y divide-white/8 text-sm">
              <div className="py-3 flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-300">
                  <Globe className="w-4 h-4 text-[#34F38A]" />
                  {t('language')}
                </span>
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#070B0E] border border-white/10">
                  <button
                    onClick={() => void setLanguage('en')}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      language === 'en' ? 'bg-[#22C55E] text-[#070B0E]' : 'text-slate-400'
                    }`}
                  >
                    English
                  </button>
                  <button
                    onClick={() => void setLanguage('bn')}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      language === 'bn' ? 'bg-[#22C55E] text-[#070B0E]' : 'text-slate-400'
                    }`}
                  >
                    বাংলা
                  </button>
                </div>
              </div>

              <div className="py-3 flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-300">
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-[#F5B942]" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-500" />
                  )}
                  Sound Effects
                </span>
                <button
                  onClick={toggleSound}
                  className="px-3.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white cursor-pointer"
                >
                  {soundEnabled ? t('soundOn') : t('soundOff')}
                </button>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              {isAdmin && (
                <button
                  onClick={onOpenAdmin}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F5B942] hover:bg-[#FCD37D] text-sm font-semibold text-[#070B0E] transition-colors cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                  Open {t('adminPanel')}
                </button>
              )}
              <button
                onClick={signOut}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {t('signOut')}
              </button>
            </div>
          </div>
        </div>
      )}

      {subView === 'leaderboard' && (
        <div className="rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold font-display text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#F5B942]" />
              {t('leaderboard')}
            </h2>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#070B0E] border border-white/10">
              <button
                onClick={() => setLbMode('players')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  lbMode === 'players' ? 'bg-[#22C55E] text-[#070B0E] font-semibold' : 'text-slate-400'
                }`}
              >
                {t('topPlayers')}
              </button>
              <button
                onClick={() => setLbMode('referrers')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  lbMode === 'referrers'
                    ? 'bg-[#22C55E] text-[#070B0E] font-semibold'
                    : 'text-slate-400'
                }`}
              >
                {t('topReferrers')}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 border-b border-white/10">
                  <th className="py-2.5 pr-4">Rank</th>
                  <th className="py-2.5 pr-4">Player</th>
                  <th className="py-2.5 text-right">
                    {lbMode === 'players' ? `Total ${settings.tokenSymbol}` : 'Referrals'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {leaderboard.map((u, idx) => (
                  <tr key={u.uid} className={u.uid === profile.uid ? 'bg-[#22C55E]/10' : ''}>
                    <td className="py-3 pr-4 font-mono tabular-nums text-[#F5B942]">#{idx + 1}</td>
                    <td className="py-3 pr-4 text-white">
                      {u.displayName}{' '}
                      <span className="text-xs text-slate-400">@{u.username}</span>
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-[#34F38A]">
                      {lbMode === 'players'
                        ? formatCoins(u.totalEarned)
                        : formatCompact(u.referralCount || 0)}
                    </td>
                  </tr>
                ))}
                {leaderboard.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-xs text-slate-400">
                      No ranked players yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subView === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSendTicket}
            className="rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#34F38A]" />
              Contact Support
            </h2>
            <div>
              <label className="text-xs text-slate-400 block mb-1.5">{t('subject')}</label>
              <input
                type="text"
                maxLength={120}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Withdrawal or task question"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-sm text-white focus:outline-none focus:border-[#34F38A]"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1.5">{t('message')}</label>
              <textarea
                rows={4}
                maxLength={800}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe your issue clearly..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-sm text-white focus:outline-none focus:border-[#34F38A]"
              />
            </div>
            <button
              type="submit"
              disabled={sendingTicket}
              className="px-5 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-sm font-semibold text-[#070B0E] cursor-pointer disabled:opacity-50"
            >
              {sendingTicket ? 'Sending…' : t('sendTicket')}
            </button>
          </form>

          <div className="rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-3">
            <h2 className="text-base font-semibold text-white">Your Tickets</h2>
            {tickets.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">No support tickets submitted.</p>
            ) : (
              <div className="divide-y divide-white/8">
                {tickets.map((tk) => (
                  <div key={tk.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white truncate">{tk.subject}</p>
                      <span
                        className={`text-xs capitalize ${
                          tk.status === 'resolved' ? 'text-[#34F38A]' : 'text-[#F5B942]'
                        }`}
                      >
                        {tk.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{tk.message}</p>
                    {tk.adminReply && (
                      <p className="text-xs text-[#34F38A] pt-1">Admin: {tk.adminReply}</p>
                    )}
                    <p className="text-[11px] text-slate-500">{formatTimestamp(tk.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subView === 'faq' && (
        <div className="rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-4">
          <h2 className="text-lg font-bold font-display text-white flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-[#F5B942]" />
            Frequently Asked Questions
          </h2>
          <div className="divide-y divide-white/8 text-sm">
            {[
              [
                'How are tap rewards verified?',
                'Taps are batched and sent to the backend validation endpoint (/api/taps/validate), which enforces energy limits, multitap math, daily caps, and idempotency keys before updating your balance.',
              ],
              [
                'Why do tasks stay pending after I submit proof?',
                'VoltCoin never awards rewards blindly on click. Telegram tasks can be checked via the Bot API, and YouTube or social missions are reviewed by Task Managers before claiming unlocks.',
              ],
              [
                'Is my TON wallet safe?',
                'Yes. VoltCoin connects strictly through TON Connect. We never ask for, receive, or store wallet seed phrases or private keys.',
              ],
              [
                'How do withdrawals work?',
                'Once your balance meets the configured minimum withdrawal, you submit a request to your connected TON address. Finance Managers verify and approve payouts with an on-chain transaction hash.',
              ],
            ].map(([q, a]) => (
              <div key={q} className="py-4 space-y-1">
                <p className="font-semibold text-white">{q}</p>
                <p className="text-xs text-slate-300 leading-relaxed">{a}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {subView === 'terms' && (
        <div className="rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-3 text-sm text-slate-300 leading-relaxed">
          <h2 className="text-lg font-bold font-display text-white">Terms of Service</h2>
          <p>
            By accessing VoltCoin, you agree not to automate taps, exploit bugs, create duplicate accounts for referral farming, or submit fraudulent task proofs. Accounts violating anti-cheat rules may be suspended without reward payout.
          </p>
          <p>
            In-app {settings.tokenSymbol} rewards, withdrawal minimums, fees, and daily limits may be adjusted by administrators to preserve game economy stability.
          </p>
        </div>
      )}

      {subView === 'privacy' && (
        <div className="rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-3 text-sm text-slate-300 leading-relaxed">
          <h2 className="text-lg font-bold font-display text-white">Privacy Policy</h2>
          <p>
            Account emails are stored in an isolated private collection accessible only to the account owner and verified administrators. Public leaderboard views display only your chosen display name, username, and game metrics.
          </p>
          <p>
            We never collect or store TON wallet seed phrases or private keys. Only public wallet addresses and transaction hashes are recorded for payout verification.
          </p>
        </div>
      )}
    </div>
  );
};
