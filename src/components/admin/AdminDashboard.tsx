import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  increment,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Ban,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Download,
  Gift,
  History,
  KeyRound,
  Megaphone,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext.tsx';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase.ts';
import { exportToCsv, formatCoins, formatCompact, formatTimestamp, shortenAddress } from '../../lib/format.ts';
import { AdminSecurityPanel, AdminSettingsPanel } from './AdminSettingsAndSecurity.tsx';
import type {
  AdminLog,
  AdminTab,
  AnnouncementItem,
  PromoCode,
  SupportTicket,
  TaskCategory,
  TaskItem,
  TaskSubmission,
  TaskType,
  UserProfile,
  WithdrawalRequest,
} from '../../types/index.ts';

export const AdminDashboard: React.FC<{ onBackToPlayer: () => void }> = ({ onBackToPlayer }) => {
  const {
    fbUser,
    adminRole,
    isAdmin,
    isSuperAdmin,
    isTaskManager,
    isFinanceManager,
    settings,
    notify,
  } = useApp();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [promos, setPromos] = useState<PromoCode[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  const [userSearch, setUserSearch] = useState('');
  const [adjustAmounts, setAdjustAmounts] = useState<Record<string, string>>({});
  const [txHashes, setTxHashes] = useState<Record<string, string>>({});
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  // Task creation form
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    category: 'telegram' as TaskCategory,
    taskType: 'one_time' as TaskType,
    reward: 1000,
    url: '',
    verificationMethod: 'admin_review' as 'admin_review' | 'telegram_api',
    telegramChatId: '',
  });

  // Promo form
  const [promoForm, setPromoForm] = useState({ code: '', reward: 500, maxUses: 100 });
  // Announcement form
  const [annForm, setAnnForm] = useState({
    title: '',
    body: '',
    type: 'info' as AnnouncementItem['type'],
  });

  useEffect(() => {
    if (!isAdmin) return;
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'users'), limit(150)),
        (s) => setUsers(s.docs.map((d) => d.data() as UserProfile)),
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'tasks'), limit(100)),
        (s) => setTasks(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaskItem, 'id'>) }))),
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'taskSubmissions'), orderBy('createdAt', 'desc'), limit(120)),
        (s) =>
          setSubmissions(
            s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaskSubmission, 'id'>) }))
          ),
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'withdrawals'), orderBy('createdAt', 'desc'), limit(120)),
        (s) =>
          setWithdrawals(
            s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) }))
          ),
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'promoCodes'), limit(100)),
        (s) => setPromos(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PromoCode, 'id'>) }))),
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(50)),
        (s) =>
          setAnnouncements(
            s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementItem, 'id'>) }))
          ),
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'adminLogs'), orderBy('createdAt', 'desc'), limit(80)),
        (s) => setLogs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminLog, 'id'>) }))),
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'supportTickets'), orderBy('createdAt', 'desc'), limit(80)),
        (s) =>
          setTickets(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) }))),
        () => {}
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [isAdmin]);

  const logAction = async (
    action: string,
    targetType: string,
    targetId: string,
    details: string
  ) => {
    if (!fbUser) return;
    try {
      const ref = doc(collection(db, 'adminLogs'));
      await setDoc(ref, {
        adminUid: fbUser.uid,
        adminEmail: fbUser.email || 'admin',
        action: action.slice(0, 80),
        targetType: targetType.slice(0, 64),
        targetId: targetId.slice(0, 128),
        details: details.slice(0, 600),
        createdAt: serverTimestamp(),
      });
    } catch {
      // ignore non-fatal log failure
    }
  };

  const metrics = useMemo(() => {
    const totalTaps = users.reduce((s, u) => s + (u.totalTaps || 0), 0);
    const totalDistributed = users.reduce((s, u) => s + (u.totalEarned || 0), 0);
    const totalReferrals = users.reduce((s, u) => s + (u.referralCount || 0), 0);
    const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending').length;
    const pendingSubs = submissions.filter((s) => s.status === 'pending').length;
    const completedSubs = submissions.filter((s) => s.status === 'claimed' || s.status === 'approved').length;
    return {
      totalUsers: users.length,
      totalTaps,
      totalDistributed,
      totalReferrals,
      pendingWithdrawals,
      pendingSubs,
      completedSubs,
    };
  }, [users, withdrawals, submissions]);

  const chartData = useMemo(() => {
    return users
      .slice()
      .sort((a, b) => (b.totalEarned || 0) - (a.totalEarned || 0))
      .slice(0, 6)
      .map((u) => ({
        name: u.username.slice(0, 10),
        earned: Math.round(u.totalEarned || 0),
      }));
  }, [users]);

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#070B0E] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#121A21] border border-white/10 p-6 text-center space-y-4">
          <h1 className="text-xl font-bold font-display text-white">Access Restricted</h1>
          <p className="text-sm text-slate-400">
            Your account does not have administrator permissions.
          </p>
          <button
            onClick={onBackToPlayer}
            className="px-5 py-2.5 rounded-xl bg-[#22C55E] text-[#070B0E] text-sm font-semibold cursor-pointer"
          >
            Back to Player App
          </button>
        </div>
      </div>
    );
  }

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q)
    );
  });

  // Admin handlers
  const handleAdjustCoins = async (u: UserProfile) => {
    const raw = Number(adjustAmounts[u.uid] || 0);
    if (!Number.isFinite(raw) || raw === 0) return;
    const nextCoins = Math.max(0, u.coins + Math.floor(raw));
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', u.uid), {
        coins: nextCoins,
        totalEarned: raw > 0 ? u.totalEarned + Math.floor(raw) : u.totalEarned,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(collection(db, 'transactions')), {
        userId: u.uid,
        type: 'admin_adjust',
        amount: Math.floor(raw),
        description: `Admin adjustment by ${fbUser?.email || 'admin'}`,
        status: 'completed',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAction('adjust_balance', 'users', u.uid, `Adjusted @${u.username} by ${Math.floor(raw)}`);
      setAdjustAmounts((p) => ({ ...p, [u.uid]: '' }));
      notify(`Updated @${u.username} balance.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${u.uid}`);
    }
  };

  const handleToggleBan = async (u: UserProfile) => {
    if (!isSuperAdmin) {
      notify('Only Super Admin can ban or unban accounts.', 'error');
      return;
    }
    await updateDoc(doc(db, 'users', u.uid), {
      isBanned: !u.isBanned,
      updatedAt: serverTimestamp(),
    });
    await logAction(u.isBanned ? 'unban_user' : 'ban_user', 'users', u.uid, `@${u.username}`);
    notify(u.isBanned ? 'User unbanned.' : 'User banned.', 'info');
  };

  const handleResetProgress = async (u: UserProfile) => {
    if (!isSuperAdmin) return;
    await updateDoc(doc(db, 'users', u.uid), {
      coins: 0,
      totalEarned: 0,
      totalTaps: 0,
      dailyEarned: 0,
      multitapLevel: 1,
      energyLimitLevel: 1,
      energyRegenLevel: 1,
      multiplierLevel: 1,
      updatedAt: serverTimestamp(),
    });
    await logAction('reset_user', 'users', u.uid, `Reset progress for @${u.username}`);
    notify(`Reset @${u.username} progress.`, 'info');
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTaskManager || !fbUser) return;
    if (!taskForm.title.trim()) {
      notify('Enter a task title.', 'error');
      return;
    }
    const ref = doc(collection(db, 'tasks'));
    await setDoc(ref, {
      title: taskForm.title.trim().slice(0, 120),
      description: taskForm.description.trim().slice(0, 400),
      category: taskForm.category,
      taskType: taskForm.taskType,
      reward: Math.max(1, Math.floor(Number(taskForm.reward) || 100)),
      url: taskForm.url.trim().slice(0, 512),
      verificationMethod: taskForm.verificationMethod,
      telegramChatId: taskForm.telegramChatId.trim().slice(0, 128),
      enabled: true,
      createdBy: fbUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAction('create_task', 'tasks', ref.id, taskForm.title);
    setTaskForm({
      title: '',
      description: '',
      category: 'telegram',
      taskType: 'one_time',
      reward: 1000,
      url: '',
      verificationMethod: 'admin_review',
      telegramChatId: '',
    });
    notify('Task published.', 'success');
  };

  const handleToggleTask = async (tItem: TaskItem) => {
    if (!isTaskManager) return;
    await updateDoc(doc(db, 'tasks', tItem.id), {
      enabled: !tItem.enabled,
      updatedAt: serverTimestamp(),
    });
    await logAction('toggle_task', 'tasks', tItem.id, `${tItem.title} enabled=${!tItem.enabled}`);
  };

  const handleDeleteTask = async (tItem: TaskItem) => {
    if (!isTaskManager) return;
    await deleteDoc(doc(db, 'tasks', tItem.id));
    await logAction('delete_task', 'tasks', tItem.id, tItem.title);
    notify('Task deleted.', 'info');
  };

  const handleReviewSubmission = async (sub: TaskSubmission, decision: 'approved' | 'rejected') => {
    if (!isTaskManager || !fbUser) return;
    await updateDoc(doc(db, 'taskSubmissions', sub.id), {
      status: decision,
      rejectionReason: decision === 'rejected' ? (rejectReasons[sub.id] || 'Proof could not be verified').slice(0, 300) : '',
      reviewedBy: fbUser.uid,
      updatedAt: serverTimestamp(),
    });
    await logAction(`submission_${decision}`, 'taskSubmissions', sub.id, `${sub.username} - ${sub.taskTitle}`);
    notify(`Submission ${decision}.`, decision === 'approved' ? 'success' : 'info');
  };

  const handleReviewWithdrawal = async (w: WithdrawalRequest, decision: 'approved' | 'rejected') => {
    if (!isFinanceManager || !fbUser) return;
    const batch = writeBatch(db);
    batch.update(doc(db, 'withdrawals', w.id), {
      status: decision,
      txHash: decision === 'approved' ? (txHashes[w.id] || '').trim().slice(0, 128) : '',
      rejectionReason: decision === 'rejected' ? (rejectReasons[w.id] || 'Rejected by finance review').slice(0, 300) : '',
      reviewedBy: fbUser.uid,
      updatedAt: serverTimestamp(),
    });
    if (decision === 'rejected') {
      batch.update(doc(db, 'users', w.userId), {
        coins: increment(w.amount),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(collection(db, 'transactions')), {
        userId: w.userId,
        type: 'admin_adjust',
        amount: w.amount,
        description: `Refund for rejected withdrawal (${w.id.slice(0, 8)})`,
        referenceId: w.id,
        status: 'completed',
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await logAction(`withdrawal_${decision}`, 'withdrawals', w.id, `${w.username}: ${w.amount} ${settings.tokenSymbol}`);
    notify(`Withdrawal ${decision}.`, decision === 'approved' ? 'success' : 'info');
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !fbUser) return;
    const code = promoForm.code.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
    if (!code) return;
    await setDoc(doc(db, 'promoCodes', code), {
      code,
      reward: Math.max(1, Math.floor(promoForm.reward)),
      maxUses: Math.max(1, Math.floor(promoForm.maxUses)),
      usedCount: 0,
      enabled: true,
      createdBy: fbUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAction('create_promo', 'promoCodes', code, `${promoForm.reward} x ${promoForm.maxUses}`);
    setPromoForm({ code: '', reward: 500, maxUses: 100 });
    notify(`Promo ${code} created.`, 'success');
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbUser || !annForm.title.trim() || !annForm.body.trim()) return;
    const ref = doc(collection(db, 'announcements'));
    await setDoc(ref, {
      title: annForm.title.trim().slice(0, 120),
      body: annForm.body.trim().slice(0, 600),
      type: annForm.type,
      active: true,
      createdBy: fbUser.uid,
      createdAt: serverTimestamp(),
    });
    await logAction('create_announcement', 'announcements', ref.id, annForm.title);
    setAnnForm({ title: '', body: '', type: 'info' });
    notify('Announcement published.', 'success');
  };

  const handleReplyTicket = async (tk: SupportTicket) => {
    const reply = (ticketReplies[tk.id] || '').trim().slice(0, 600);
    if (!reply) return;
    await updateDoc(doc(db, 'supportTickets', tk.id), {
      status: 'resolved',
      adminReply: reply,
      updatedAt: serverTimestamp(),
    });
    await logAction('resolve_ticket', 'supportTickets', tk.id, `Replied to @${tk.username}`);
    setTicketReplies((p) => ({ ...p, [tk.id]: '' }));
    notify('Ticket resolved.', 'success');
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'users', label: 'Users', icon: <Users className="w-4 h-4" /> },
    { id: 'tasks', label: 'Tasks', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'submissions', label: `Submissions (${metrics.pendingSubs})`, icon: <CheckCircle2 className="w-4 h-4" /> },
    { id: 'withdrawals', label: `Withdrawals (${metrics.pendingWithdrawals})`, icon: <Wallet className="w-4 h-4" /> },
    { id: 'promos', label: 'Promo Codes', icon: <Gift className="w-4 h-4" /> },
    { id: 'announcements', label: 'Announcements', icon: <Megaphone className="w-4 h-4" /> },
    { id: 'support', label: 'Support', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'settings', label: 'Game Settings', icon: <Settings className="w-4 h-4" /> },
    { id: 'security', label: 'Security & 2FA', icon: <KeyRound className="w-4 h-4" /> },
    { id: 'logs', label: 'Audit Logs', icon: <History className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#070B0E] text-[#F1F5F9] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="lg:w-64 bg-[#0D1318] border-b lg:border-b-0 lg:border-r border-white/10 p-4 flex flex-col justify-between gap-4 shrink-0">
        <div className="space-y-4">
          <div className="flex items-center justify-between px-2">
            <div>
              <h1 className="text-lg font-bold font-display text-white">{settings.gameName} Admin</h1>
              <p className="text-[11px] text-[#34F38A] capitalize">{adminRole?.replace('_', ' ')}</p>
            </div>
          </div>
          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#22C55E] text-[#070B0E] font-semibold'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <button
          onClick={onBackToPlayer}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Player View
        </button>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-5 sm:p-8 space-y-6 overflow-x-hidden">
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold font-display text-white">Overview</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    exportToCsv(
                      'voltcoin_users.csv',
                      users.map((u) => ({
                        uid: u.uid,
                        username: u.username,
                        coins: u.coins,
                        totalEarned: u.totalEarned,
                        totalTaps: u.totalTaps,
                        referrals: u.referralCount,
                        wallet: u.walletAddress,
                        banned: u.isBanned,
                      }))
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-white cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Users CSV
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                ['Total Users', formatCoins(metrics.totalUsers), 'text-white'],
                ['Total Taps', formatCompact(metrics.totalTaps), 'text-[#34F38A]'],
                ['Distributed', `${formatCompact(metrics.totalDistributed)} ${settings.tokenSymbol}`, 'text-[#F5B942]'],
                ['Pending Withdrawals', String(metrics.pendingWithdrawals), 'text-rose-400'],
                ['Total Referrals', formatCoins(metrics.totalReferrals), 'text-[#34F38A]'],
                ['Pending Tasks', String(metrics.pendingSubs), 'text-[#F5B942]'],
                ['Approved Tasks', String(metrics.completedSubs), 'text-white'],
                ['Active Tasks', String(tasks.filter((t) => t.enabled).length), 'text-white'],
              ].map(([label, val, color]) => (
                <div key={label} className="rounded-2xl bg-[#121A21] border border-white/10 p-4">
                  <p className="text-xs text-slate-400">{label}</p>
                  <p className={`text-2xl font-bold font-mono tabular-nums mt-1 ${color}`}>{val}</p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-[#121A21] border border-white/10 p-5">
              <h3 className="text-sm font-semibold text-white mb-4">Top Earners Distribution</h3>
              <div className="h-64 w-full">
                {chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} tickLine={false} />
                      <YAxis stroke="#94A3B8" fontSize={12} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0D1318',
                          borderColor: 'rgba(255,255,255,0.12)',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="earned" fill="#22C55E" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    Player earning data will appear as players start tapping.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold font-display text-white">User Management</h2>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search username or UID..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#121A21] border border-white/15 text-xs text-white"
                />
              </div>
            </div>
            <div className="rounded-2xl bg-[#121A21] border border-white/10 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-400 border-b border-white/10">
                    <th className="px-4 py-3">Player</th>
                    <th className="px-4 py-3">Balance</th>
                    <th className="px-4 py-3">Taps</th>
                    <th className="px-4 py-3">Refs</th>
                    <th className="px-4 py-3">Adjust Coins</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {filteredUsers.map((u) => (
                    <tr key={u.uid} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <p className="text-white font-medium">{u.displayName}</p>
                        <p className="text-slate-400 font-mono">
                          @{u.username} {u.isBanned ? '· BANNED' : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#F5B942]">
                        {formatCoins(u.coins)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-200">
                        {formatCoins(u.totalTaps)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#34F38A]">
                        {u.referralCount || 0}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            placeholder="+500 / -200"
                            value={adjustAmounts[u.uid] || ''}
                            onChange={(e) =>
                              setAdjustAmounts((p) => ({ ...p, [u.uid]: e.target.value }))
                            }
                            className="w-24 px-2 py-1.5 rounded-lg bg-[#070B0E] border border-white/15 font-mono text-white"
                          />
                          <button
                            onClick={() => void handleAdjustCoins(u)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#22C55E] text-[#070B0E] font-semibold cursor-pointer"
                          >
                            Apply
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                        <button
                          onClick={() => void handleToggleBan(u)}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                          title={u.isBanned ? 'Unban' : 'Ban'}
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => void handleResetProgress(u)}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-amber-500/20 text-[#F5B942] cursor-pointer"
                          title="Reset progress"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'tasks' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold font-display text-white">Task Management</h2>
            <form
              onSubmit={handleCreateTask}
              className="rounded-2xl bg-[#121A21] border border-white/10 p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold text-white">Create New Task</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Task title"
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  className="px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
                />
                <select
                  value={taskForm.category}
                  onChange={(e) =>
                    setTaskForm({ ...taskForm, category: e.target.value as TaskCategory })
                  }
                  className="px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
                >
                  <option value="telegram">Telegram</option>
                  <option value="youtube">YouTube</option>
                  <option value="social">Social Media</option>
                  <option value="custom">Custom</option>
                </select>
                <select
                  value={taskForm.taskType}
                  onChange={(e) =>
                    setTaskForm({ ...taskForm, taskType: e.target.value as TaskType })
                  }
                  className="px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
                >
                  <option value="one_time">One-time</option>
                  <option value="daily">Daily Reset</option>
                </select>
                <input
                  type="number"
                  min={1}
                  placeholder="Reward VLT"
                  value={taskForm.reward}
                  onChange={(e) => setTaskForm({ ...taskForm, reward: Number(e.target.value) })}
                  className="px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs font-mono text-white"
                />
                <input
                  placeholder="Task URL (https://...)"
                  value={taskForm.url}
                  onChange={(e) => setTaskForm({ ...taskForm, url: e.target.value })}
                  className="px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
                />
                <select
                  value={taskForm.verificationMethod}
                  onChange={(e) =>
                    setTaskForm({
                      ...taskForm,
                      verificationMethod: e.target.value as 'admin_review' | 'telegram_api',
                    })
                  }
                  className="px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
                >
                  <option value="admin_review">Admin Review</option>
                  <option value="telegram_api">Telegram Bot API Check</option>
                </select>
              </div>
              <textarea
                rows={2}
                placeholder="Task description & verification instructions..."
                value={taskForm.description}
                onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-xs font-semibold text-[#070B0E] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Publish Task
              </button>
            </form>

            <div className="rounded-2xl bg-[#121A21] border border-white/10 divide-y divide-white/8">
              {tasks.map((tItem) => (
                <div key={tItem.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {tItem.title}{' '}
                      <span className="text-xs font-mono text-[#F5B942]">
                        +{formatCoins(tItem.reward)}
                      </span>
                    </p>
                    <p className="text-xs text-slate-400">
                      {tItem.category} · {tItem.taskType} · {tItem.enabled ? 'Active' : 'Disabled'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void handleToggleTask(tItem)}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-white cursor-pointer"
                    >
                      {tItem.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      onClick={() => void handleDeleteTask(tItem)}
                      className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {tasks.length === 0 && (
                <p className="p-6 text-xs text-slate-400 text-center">No tasks created yet.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'submissions' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold font-display text-white">Task Submissions</h2>
            <div className="rounded-2xl bg-[#121A21] border border-white/10 divide-y divide-white/8">
              {submissions.map((sub) => (
                <div key={sub.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-white">
                      {sub.taskTitle} · <span className="text-[#34F38A]">@{sub.username}</span>
                    </p>
                    <p className="text-xs text-slate-300">Proof: {sub.proofText}</p>
                    <p className="text-xs text-slate-400">
                      Reward: {formatCoins(sub.reward)} · Status:{' '}
                      <span className="capitalize text-[#F5B942]">{sub.status}</span> ·{' '}
                      {formatTimestamp(sub.createdAt)}
                    </p>
                  </div>
                  {sub.status === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        placeholder="Rejection reason (optional)"
                        value={rejectReasons[sub.id] || ''}
                        onChange={(e) =>
                          setRejectReasons((p) => ({ ...p, [sub.id]: e.target.value }))
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#070B0E] border border-white/15 text-xs text-white"
                      />
                      <button
                        onClick={() => void handleReviewSubmission(sub, 'approved')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#22C55E] text-[#070B0E] text-xs font-semibold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        onClick={() => void handleReviewSubmission(sub, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 text-xs font-semibold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {submissions.length === 0 && (
                <p className="p-8 text-xs text-slate-400 text-center">No task submissions yet.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'withdrawals' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold font-display text-white">Withdrawal Requests</h2>
              <button
                onClick={() =>
                  exportToCsv(
                    'voltcoin_withdrawals.csv',
                    withdrawals.map((w) => ({
                      id: w.id,
                      username: w.username,
                      wallet: w.walletAddress,
                      amount: w.amount,
                      fee: w.fee,
                      netAmount: w.netAmount,
                      status: w.status,
                      txHash: w.txHash || '',
                    }))
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
            <div className="rounded-2xl bg-[#121A21] border border-white/10 divide-y divide-white/8">
              {withdrawals.map((w) => (
                <div key={w.id} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white">
                        @{w.username} ·{' '}
                        <span className="font-mono text-[#F5B942]">
                          {formatCoins(w.netAmount)} {settings.tokenSymbol}
                        </span>{' '}
                        <span className="text-xs text-slate-400">
                          (Gross {formatCoins(w.amount)} / Fee {formatCoins(w.fee)})
                        </span>
                      </p>
                      <p className="text-xs font-mono text-slate-400">
                        {shortenAddress(w.walletAddress)} · {formatTimestamp(w.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold capitalize ${
                        w.status === 'approved'
                          ? 'text-[#34F38A]'
                          : w.status === 'rejected'
                            ? 'text-rose-400'
                            : 'text-[#F5B942]'
                      }`}
                    >
                      {w.status}
                    </span>
                  </div>
                  {w.status === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        placeholder="TON Tx Hash (for approval)"
                        value={txHashes[w.id] || ''}
                        onChange={(e) => setTxHashes((p) => ({ ...p, [w.id]: e.target.value }))}
                        className="px-3 py-1.5 rounded-lg bg-[#070B0E] border border-white/15 text-xs font-mono text-white"
                      />
                      <input
                        placeholder="Rejection reason"
                        value={rejectReasons[w.id] || ''}
                        onChange={(e) =>
                          setRejectReasons((p) => ({ ...p, [w.id]: e.target.value }))
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#070B0E] border border-white/15 text-xs text-white"
                      />
                      <button
                        onClick={() => void handleReviewWithdrawal(w, 'approved')}
                        className="px-3.5 py-1.5 rounded-lg bg-[#22C55E] text-[#070B0E] text-xs font-semibold cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => void handleReviewWithdrawal(w, 'rejected')}
                        className="px-3.5 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 text-xs font-semibold cursor-pointer"
                      >
                        Reject & Refund
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {withdrawals.length === 0 && (
                <p className="p-8 text-xs text-slate-400 text-center">No withdrawal requests yet.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'promos' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold font-display text-white">Promo Codes</h2>
            <form
              onSubmit={handleCreatePromo}
              className="rounded-2xl bg-[#121A21] border border-white/10 p-5 flex flex-wrap items-end gap-3"
            >
              <div>
                <label className="text-xs text-slate-400 block mb-1">Code</label>
                <input
                  required
                  value={promoForm.code}
                  onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })}
                  placeholder="LAUNCH2026"
                  className="px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Reward</label>
                <input
                  type="number"
                  min={1}
                  value={promoForm.reward}
                  onChange={(e) => setPromoForm({ ...promoForm, reward: Number(e.target.value) })}
                  className="w-28 px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Max Uses</label>
                <input
                  type="number"
                  min={1}
                  value={promoForm.maxUses}
                  onChange={(e) => setPromoForm({ ...promoForm, maxUses: Number(e.target.value) })}
                  className="w-28 px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs font-mono text-white"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#22C55E] text-[#070B0E] text-xs font-semibold cursor-pointer"
              >
                Create Code
              </button>
            </form>
            <div className="rounded-2xl bg-[#121A21] border border-white/10 divide-y divide-white/8">
              {promos.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-mono font-bold text-[#F5B942]">{p.code}</p>
                    <p className="text-slate-400">
                      Reward: {formatCoins(p.reward)} · Used {p.usedCount} / {p.maxUses}
                    </p>
                  </div>
                  <button
                    onClick={() => void deleteDoc(doc(db, 'promoCodes', p.id))}
                    className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {promos.length === 0 && (
                <p className="p-6 text-xs text-slate-400 text-center">No promo codes created yet.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'announcements' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold font-display text-white">Announcements & Events</h2>
            <form
              onSubmit={handleCreateAnnouncement}
              className="rounded-2xl bg-[#121A21] border border-white/10 p-5 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Headline"
                  value={annForm.title}
                  onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
                  className="sm:col-span-2 px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
                />
                <select
                  value={annForm.type}
                  onChange={(e) =>
                    setAnnForm({ ...annForm, type: e.target.value as AnnouncementItem['type'] })
                  }
                  className="px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
                >
                  <option value="info">Info</option>
                  <option value="event">Special Event</option>
                  <option value="competition">Referral Competition</option>
                  <option value="maintenance">Maintenance</option>
                </select>
              </div>
              <textarea
                required
                rows={2}
                placeholder="Announcement message shown to all players..."
                value={annForm.body}
                onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white"
              />
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#22C55E] text-[#070B0E] text-xs font-semibold cursor-pointer"
              >
                Publish Announcement
              </button>
            </form>
            <div className="rounded-2xl bg-[#121A21] border border-white/10 divide-y divide-white/8">
              {announcements.map((a) => (
                <div key={a.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {a.title} <span className="text-xs text-[#F5B942] capitalize">· {a.type}</span>
                    </p>
                    <p className="text-xs text-slate-400">{a.body}</p>
                  </div>
                  <button
                    onClick={() => void deleteDoc(doc(db, 'announcements', a.id))}
                    className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'support' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold font-display text-white">Support Tickets</h2>
            <div className="rounded-2xl bg-[#121A21] border border-white/10 divide-y divide-white/8">
              {tickets.map((tk) => (
                <div key={tk.id} className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-white">
                      {tk.subject} · <span className="text-[#34F38A]">@{tk.username}</span>
                    </p>
                    <span className={`text-xs capitalize ${tk.status === 'resolved' ? 'text-[#34F38A]' : 'text-[#F5B942]'}`}>
                      {tk.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{tk.message}</p>
                  {tk.status === 'open' && (
                    <div className="flex items-center gap-2">
                      <input
                        placeholder="Write reply to resolve..."
                        value={ticketReplies[tk.id] || ''}
                        onChange={(e) =>
                          setTicketReplies((p) => ({ ...p, [tk.id]: e.target.value }))
                        }
                        className="flex-1 px-3 py-1.5 rounded-lg bg-[#070B0E] border border-white/15 text-xs text-white"
                      />
                      <button
                        onClick={() => void handleReplyTicket(tk)}
                        className="px-4 py-1.5 rounded-lg bg-[#22C55E] text-[#070B0E] text-xs font-semibold cursor-pointer"
                      >
                        Reply & Resolve
                      </button>
                    </div>
                  )}
                  {tk.adminReply && (
                    <p className="text-xs text-[#34F38A]">Reply: {tk.adminReply}</p>
                  )}
                </div>
              ))}
              {tickets.length === 0 && (
                <p className="p-8 text-xs text-slate-400 text-center">No support tickets.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'settings' && <AdminSettingsPanel logAction={logAction} />}
        {tab === 'security' && <AdminSecurityPanel logAction={logAction} />}

        {tab === 'logs' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold font-display text-white">Admin Audit Logs</h2>
            <div className="rounded-2xl bg-[#121A21] border border-white/10 divide-y divide-white/8 text-xs">
              {logs.map((l) => (
                <div key={l.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[#34F38A]">{l.action}</span>{' '}
                    <span className="text-white">{l.details}</span>
                    <p className="text-[11px] text-slate-400">
                      by {l.adminEmail} · {l.targetType}/{l.targetId}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    {formatTimestamp(l.createdAt)}
                  </span>
                </div>
              ))}
              {logs.length === 0 && (
                <p className="p-8 text-center text-slate-400">No admin actions logged yet.</p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
