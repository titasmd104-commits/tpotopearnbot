import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Send,
  XCircle,
  Youtube,
  Share2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { db } from '../../lib/firebase.ts';
import { formatCoins, getTodayKey, safeExternalUrl } from '../../lib/format.ts';
import { playRewardSound } from '../../lib/audio.ts';
import { useT } from '../../lib/i18n.ts';
import type { TaskCategory, TaskItem, TaskSubmission } from '../../types/index.ts';

const BANNER_IMG = '/src/assets/images/task_community_banner_1798085350747.jpg';

const CATEGORY_ICON: Record<TaskCategory, React.ReactNode> = {
  telegram: <Send className="w-4 h-4 text-[#34F38A]" />,
  youtube: <Youtube className="w-4 h-4 text-[#F5B942]" />,
  social: <Share2 className="w-4 h-4 text-sky-400" />,
  custom: <Globe className="w-4 h-4 text-slate-300" />,
};

export const TasksTab: React.FC = () => {
  const { profile, settings, language, soundEnabled, submitTaskProof, claimApprovedTask } = useApp();
  const t = useT(language);

  const [category, setCategory] = useState<'all' | TaskCategory>('all');
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [submissions, setSubmissions] = useState<Record<string, TaskSubmission>>({});
  const [proofInputs, setProofInputs] = useState<Record<string, string>>({});
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    const tq = query(collection(db, 'tasks'), where('enabled', '==', true), limit(50));
    const unsubTasks = onSnapshot(
      tq,
      (snap) => {
        setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaskItem, 'id'>) })));
      },
      () => {}
    );

    const sq = query(
      collection(db, 'taskSubmissions'),
      where('userId', '==', profile.uid),
      limit(100)
    );
    const unsubSubs = onSnapshot(
      sq,
      (snap) => {
        const today = getTodayKey();
        const map: Record<string, TaskSubmission> = {};
        snap.docs.forEach((d) => {
          const s = { id: d.id, ...(d.data() as Omit<TaskSubmission, 'id'>) };
          // Key by taskId; for daily tasks prefer today's submission
          if (!map[s.taskId] || s.dateKey === today) {
            map[s.taskId] = s;
          }
        });
        setSubmissions(map);
      },
      () => {}
    );

    return () => {
      unsubTasks();
      unsubSubs();
    };
  }, [profile?.uid]);

  if (!profile) return null;

  const filtered = tasks.filter((task) => {
    if (category !== 'all' && task.category !== category) return false;
    if (task.expiresAt && new Date(task.expiresAt).getTime() < Date.now()) return false;
    return true;
  });

  const handleSubmit = async (task: TaskItem) => {
    setBusyId(task.id);
    const ok = await submitTaskProof(task, proofInputs[task.id] || '');
    if (ok) {
      setProofInputs((prev) => ({ ...prev, [task.id]: '' }));
      setActiveTaskId(null);
    }
    setBusyId(null);
  };

  const handleClaim = async (sub: TaskSubmission) => {
    setBusyId(sub.taskId);
    const ok = await claimApprovedTask(sub);
    if (ok) playRewardSound(soundEnabled);
    setBusyId(null);
  };

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#0D1318] p-6 sm:p-8">
        <img
          src={BANNER_IMG}
          alt="Verified daily missions network"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-50 pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#070B0E]/90 via-[#070B0E]/70 to-transparent pointer-events-none" />
        <div className="relative z-10 max-w-xl">
          <h1 className="text-2xl sm:text-3xl font-bold font-display text-white">
            {t('tasks')} & Verified Missions
          </h1>
          <p className="text-sm text-slate-300 mt-1.5">
            Complete Telegram, YouTube, and community tasks. Rewards unlock only after verification or admin approval.
          </p>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#121A21] border border-white/10 overflow-x-auto">
        {(['all', 'telegram', 'youtube', 'social', 'custom'] as const).map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              category === cat
                ? 'bg-[#22C55E] text-[#070B0E] font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            {cat === 'all'
              ? t('allTasks')
              : cat === 'telegram'
                ? t('telegramTasks')
                : cat === 'youtube'
                  ? t('youtubeTasks')
                  : cat === 'social'
                    ? t('socialTasks')
                    : t('customTasks')}
          </button>
        ))}
      </div>

      {/* Task List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#121A21] border border-white/10 p-10 text-center space-y-2">
          <p className="text-sm font-medium text-white">{t('noTasksYet')}</p>
          <p className="text-xs text-slate-400">
            Administrators can publish Telegram, YouTube, and social missions from the Admin Panel.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((task) => {
            const sub = submissions[task.id];
            const isDailyAndOld =
              task.taskType === 'daily' && sub && sub.dateKey !== getTodayKey();
            const currentSub = isDailyAndOld ? undefined : sub;
            const validUrl = safeExternalUrl(task.url);

            return (
              <div
                key={task.id}
                className="rounded-2xl bg-[#121A21] border border-white/10 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                        {CATEGORY_ICON[task.category]}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-white truncate">{task.title}</h3>
                        <p className="text-xs text-slate-400 mt-0.5 capitalize">
                          {task.category} · {task.taskType === 'daily' ? 'Daily reset' : 'One-time'}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-mono font-bold tabular-nums text-[#F5B942] shrink-0">
                      +{formatCoins(task.reward)} {settings.tokenSymbol}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{task.description}</p>
                </div>

                {/* Submission Status / Actions */}
                <div className="space-y-3 pt-2 border-t border-white/8">
                  {!currentSub && (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        {validUrl && (
                          <a
                            href={validUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            {t('openTask')}
                          </a>
                        )}
                        <button
                          onClick={() =>
                            setActiveTaskId((prev) => (prev === task.id ? null : task.id))
                          }
                          className="px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-xs font-semibold text-[#070B0E] transition-colors cursor-pointer"
                        >
                          {t('submitProof')}
                        </button>
                      </div>
                      {activeTaskId === task.id && (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            maxLength={400}
                            value={proofInputs[task.id] || ''}
                            onChange={(e) =>
                              setProofInputs((prev) => ({ ...prev, [task.id]: e.target.value }))
                            }
                            placeholder={t('proofPlaceholder')}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#34F38A]"
                          />
                          <button
                            disabled={busyId === task.id}
                            onClick={() => handleSubmit(task)}
                            className="w-full py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-xs font-semibold text-[#070B0E] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {busyId === task.id ? 'Submitting…' : 'Confirm Submission'}
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {currentSub?.status === 'pending' && (
                    <div className="flex items-center gap-2 text-xs text-[#F5B942]">
                      <Clock className="w-4 h-4 shrink-0" />
                      <span>{t('pendingReview')}</span>
                    </div>
                  )}

                  {currentSub?.status === 'approved' && (
                    <button
                      disabled={busyId === task.id}
                      onClick={() => handleClaim(currentSub)}
                      className="w-full py-2.5 rounded-xl bg-[#F5B942] hover:bg-[#FCD37D] text-xs font-semibold text-[#070B0E] transition-colors cursor-pointer"
                    >
                      {t('approvedReady')} (+{formatCoins(currentSub.reward)})
                    </button>
                  )}

                  {currentSub?.status === 'claimed' && (
                    <div className="flex items-center gap-2 text-xs text-[#34F38A]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{t('completed')}</span>
                    </div>
                  )}

                  {currentSub?.status === 'rejected' && (
                    <div className="flex items-start gap-2 text-xs text-rose-400">
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {t('rejected')}
                        {currentSub.rejectionReason ? `: ${currentSub.rejectionReason}` : ''}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
