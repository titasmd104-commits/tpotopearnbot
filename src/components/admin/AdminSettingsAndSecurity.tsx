import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { KeyRound, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase.ts';
import type { AdminRecord, AdminRole, GameSettings } from '../../types/index.ts';

interface Props {
  logAction: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
}

export const AdminSettingsPanel: React.FC<Props> = ({ logAction }) => {
  const { settings, isSuperAdmin, notify } = useApp();
  const [form, setForm] = useState<GameSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      notify('Only Super Admins can update global game settings.', 'error');
      return;
    }
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'global'), {
        gameName: form.gameName.trim().slice(0, 64) || 'VoltCoin',
        tokenSymbol: form.tokenSymbol.trim().toUpperCase().slice(0, 12) || 'VLT',
        tapBaseReward: Math.max(1, Number(form.tapBaseReward) || 1),
        baseEnergyLimit: Math.max(50, Number(form.baseEnergyLimit) || 500),
        baseEnergyRegen: Math.max(1, Number(form.baseEnergyRegen) || 2),
        dailyEarnLimit: Math.max(100, Number(form.dailyEarnLimit) || 50000),
        referralReward: Math.max(0, Number(form.referralReward) || 0),
        referralLevel2Reward: Math.max(0, Number(form.referralLevel2Reward) || 0),
        minWithdrawal: Math.max(1, Number(form.minWithdrawal) || 10000),
        withdrawalFeePercent: Math.min(50, Math.max(0, Number(form.withdrawalFeePercent) || 0)),
        maintenanceMode: Boolean(form.maintenanceMode),
        announcementText: (form.announcementText || '').slice(0, 400),
        dailyRewards: form.dailyRewards.slice(0, 7).map((n) => Math.max(1, Math.floor(Number(n) || 100))),
        updatedAt: serverTimestamp(),
      });
      await logAction('update_settings', 'settings', 'global', `Updated settings (${form.gameName}, maintenance=${form.maintenanceMode})`);
      notify('Global game settings saved.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/global');
    } finally {
      setSaving(false);
    }
  };

  const updateDailyReward = (idx: number, val: string) => {
    setForm((prev) => {
      const next = [...prev.dailyRewards];
      next[idx] = Math.max(1, Number(val) || 0);
      return { ...prev, dailyRewards: next };
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold font-display text-white">Global Game & Economy Settings</h2>
            <p className="text-xs text-slate-400">Changes apply immediately for all players.</p>
          </div>
          <label className="inline-flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.maintenanceMode}
              onChange={(e) => setForm({ ...form, maintenanceMode: e.target.checked })}
              className="accent-[#F5B942] w-4 h-4"
            />
            Maintenance Mode
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            ['gameName', 'Game Name', 'text'],
            ['tokenSymbol', 'Token Symbol', 'text'],
            ['tapBaseReward', 'Base Tap Reward', 'number'],
            ['baseEnergyLimit', 'Base Energy Limit', 'number'],
            ['baseEnergyRegen', 'Base Energy Regen (/s)', 'number'],
            ['dailyEarnLimit', 'Daily Earn Limit', 'number'],
            ['referralReward', 'Referral Reward (Tier 1)', 'number'],
            ['referralLevel2Reward', 'Referral Reward (Tier 2)', 'number'],
            ['minWithdrawal', 'Minimum Withdrawal', 'number'],
            ['withdrawalFeePercent', 'Withdrawal Fee (%)', 'number'],
          ].map(([key, label, type]) => (
            <div key={key}>
              <label className="text-xs text-slate-400 block mb-1.5">{label}</label>
              <input
                type={type}
                value={String(form[key as keyof GameSettings] ?? '')}
                onChange={(e) =>
                  setForm({
                    ...form,
                    [key]: type === 'number' ? Number(e.target.value) : e.target.value,
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-sm text-white font-mono focus:outline-none focus:border-[#34F38A]"
              />
            </div>
          ))}
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-2">7-Day Consecutive Login Rewards</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {form.dailyRewards.slice(0, 7).map((amt, idx) => (
              <div key={idx}>
                <span className="text-[11px] text-slate-400 block mb-1">Day {idx + 1}</span>
                <input
                  type="number"
                  min={1}
                  value={amt}
                  onChange={(e) => updateDailyReward(idx, e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#070B0E] border border-white/15 text-xs font-mono text-white"
                />
              </div>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || !isSuperAdmin}
          className="px-6 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-sm font-semibold text-[#070B0E] transition-colors cursor-pointer disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save Settings'}
        </button>
      </div>
    </form>
  );
};

export const AdminSecurityPanel: React.FC<Props> = ({ logAction }) => {
  const { fbUser, isSuperAdmin, notify } = useApp();
  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [newUid, setNewUid] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('task_manager');

  const [totpSecret, setTotpSecret] = useState('');
  const [otpauthUrl, setOtpauthUrl] = useState('');
  const [totpToken, setTotpToken] = useState('');
  const [totpVerified, setTotpVerified] = useState(false);

  useEffect(() => {
    if (!isSuperAdmin) return;
    const unsub = onSnapshot(
      collection(db, 'admins'),
      (snap) => setAdmins(snap.docs.map((d) => d.data() as AdminRecord)),
      () => {}
    );
    return unsub;
  }, [isSuperAdmin]);

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    const uid = newUid.trim().replace(/[^a-zA-Z0-9_\-]/g, '');
    const email = newEmail.trim();
    if (!uid || !email) {
      notify('Enter valid Firebase UID and email.', 'error');
      return;
    }
    try {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email,
        role: newRole,
        totpEnabled: false,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAction('add_admin', 'admins', uid, `Granted ${newRole} to ${email}`);
      setNewUid('');
      setNewEmail('');
      notify('Admin role granted.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    }
  };

  const handleRemoveAdmin = async (uid: string, email: string) => {
    if (!isSuperAdmin) return;
    await deleteDoc(doc(db, 'admins', uid));
    await logAction('remove_admin', 'admins', uid, `Revoked admin access from ${email}`);
    notify('Admin removed.', 'info');
  };

  const handleSetupTotp = async () => {
    const res = await fetch('/api/admin/totp/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: fbUser?.email || 'admin' }),
    });
    const data = (await res.json()) as { secret: string; otpauthUrl: string };
    setTotpSecret(data.secret);
    setOtpauthUrl(data.otpauthUrl);
    setTotpVerified(false);
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/totp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: totpSecret, token: totpToken.trim() }),
    });
    const data = (await res.json()) as { valid: boolean };
    if (data.valid) {
      setTotpVerified(true);
      await logAction('verify_2fa', 'admins', fbUser?.uid || 'self', 'Verified TOTP 2FA authenticator setup');
      if (fbUser?.uid && admins.some((a) => a.uid === fbUser.uid)) {
        await updateDoc(doc(db, 'admins', fbUser.uid), {
          totpEnabled: true,
          updatedAt: serverTimestamp(),
        });
      }
      notify('2FA authenticator code verified!', 'success');
    } else {
      notify('Invalid 6-digit authenticator code.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* RBAC Role Management */}
      <div className="rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-4">
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#34F38A]" />
          Role-Based Admin Access
        </h2>
        <p className="text-xs text-slate-400">
          Super Admin can assign Task Manager (tasks & submissions) or Finance Manager (withdrawals & balances) permissions.
        </p>

        {isSuperAdmin && (
          <form onSubmit={handleAddAdmin} className="space-y-3 pt-2 border-t border-white/8">
            <input
              type="text"
              placeholder="User Firebase UID"
              value={newUid}
              onChange={(e) => setNewUid(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs font-mono text-white"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="email"
                placeholder="Admin Email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as AdminRole)}
                className="px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
              >
                <option value="task_manager">Task Manager</option>
                <option value="finance_manager">Finance Manager</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-xs font-semibold text-[#070B0E] cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Grant Role
            </button>
          </form>
        )}

        <div className="divide-y divide-white/8 pt-2">
          {admins.map((a) => (
            <div key={a.uid} className="py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="text-white font-medium truncate">{a.email}</p>
                <p className="text-slate-400 font-mono">
                  {a.role} · 2FA {a.totpEnabled ? 'on' : 'optional'}
                </p>
              </div>
              {isSuperAdmin && (
                <button
                  onClick={() => void handleRemoveAdmin(a.uid, a.email)}
                  className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  aria-label="Remove admin"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
          {admins.length === 0 && (
            <p className="text-xs text-slate-400 py-4">
              Primary Super Admin is active via verified email authentication.
            </p>
          )}
        </div>
      </div>

      {/* RFC 6238 TOTP 2FA Panel */}
      <div className="rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-4">
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-[#F5B942]" />
          Two-Factor Authentication (TOTP)
        </h2>
        <p className="text-xs text-slate-400">
          Generate a standards-compliant TOTP secret for Google Authenticator or Authy and verify a live 6-digit code via the backend.
        </p>

        {!totpSecret ? (
          <button
            onClick={handleSetupTotp}
            className="px-5 py-2.5 rounded-xl bg-[#F5B942] hover:bg-[#FCD37D] text-xs font-semibold text-[#070B0E] cursor-pointer"
          >
            Generate Authenticator Key
          </button>
        ) : (
          <form onSubmit={handleVerifyTotp} className="space-y-3">
            <div className="rounded-xl bg-[#070B0E] border border-white/15 p-3 space-y-1.5">
              <p className="text-[11px] text-slate-400">Manual Setup Key (Base32)</p>
              <p className="text-xs font-mono text-[#F5B942] break-all select-all">{totpSecret}</p>
              <p className="text-[10px] font-mono text-slate-500 break-all">{otpauthUrl}</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={6}
                placeholder="6-digit code"
                value={totpToken}
                onChange={(e) => setTotpToken(e.target.value.replace(/\D/g, ''))}
                className="flex-1 px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-sm font-mono text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-xs font-semibold text-[#070B0E] cursor-pointer"
              >
                Verify
              </button>
            </div>
            {totpVerified && (
              <p className="text-xs text-[#34F38A]">
                Authenticator verified successfully.
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
