import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  increment,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  BOOTSTRAPPED_ADMIN_EMAIL,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import {
  DEFAULT_GAME_SETTINGS,
  type AdminRecord,
  type AdminRole,
  type AnnouncementItem,
  type GameSettings,
  type Language,
  type TaskItem,
  type TaskSubmission,
  type UserProfile,
} from '../types/index.ts';
import {
  generateReferralCode,
  getPerTapReward,
  getTodayKey,
  getUpgradeCost,
  getYesterdayKey,
} from '../lib/format.ts';
import { initTelegramMiniApp } from '../lib/telegram.ts';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

interface AppContextValue {
  authReady: boolean;
  fbUser: User | null;
  profile: UserProfile | null;
  settings: GameSettings;
  adminRole: AdminRole | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isTaskManager: boolean;
  isFinanceManager: boolean;
  language: Language;
  setLanguage: (lang: Language) => Promise<void>;
  soundEnabled: boolean;
  toggleSound: () => void;
  announcements: AnnouncementItem[];
  telegramVerified: boolean;
  toast: ToastMessage | null;
  notify: (text: string, tone?: 'success' | 'error' | 'info') => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  registerTap: (taps?: number) => { earned: number; capped: boolean; noEnergy: boolean };
  syncingTaps: boolean;
  flushTapsNow: () => Promise<void>;
  localEnergy: number;
  localCoins: number;
  localDailyEarned: number;
  buyUpgrade: (kind: 'multitap' | 'energyLimit' | 'energyRegen' | 'multiplier') => Promise<boolean>;
  activateFullEnergy: () => Promise<boolean>;
  claimDailyReward: () => Promise<boolean>;
  submitTaskProof: (task: TaskItem, proofText: string) => Promise<boolean>;
  claimApprovedTask: (submission: TaskSubmission) => Promise<boolean>;
  applyReferralCode: (code: string) => Promise<boolean>;
  redeemPromoCode: (rawCode: string) => Promise<boolean>;
  requestWithdrawal: (walletAddress: string, amount: number) => Promise<boolean>;
  syncWalletAddress: (address: string, connected: boolean) => Promise<void>;
  updateProfileInfo: (displayName: string, username: string) => Promise<boolean>;
  submitSupportTicket: (subject: string, message: string) => Promise<boolean>;
  refreshProfile: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_GAME_SETTINGS);
  const [adminRecord, setAdminRecord] = useState<AdminRecord | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [language, setLangState] = useState<Language>(() => {
    try {
      return localStorage.getItem('voltcoin_lang') === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('voltcoin_sound') !== 'off';
    } catch {
      return true;
    }
  });
  const [telegramVerified, setTelegramVerified] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [syncingTaps, setSyncingTaps] = useState(false);

  // Local responsive counters for zero-latency tapping
  const [localCoins, setLocalCoins] = useState(0);
  const [localEnergy, setLocalEnergy] = useState(500);
  const [localDailyEarned, setLocalDailyEarned] = useState(0);
  const pendingTapsRef = useRef(0);
  const pendingEnergyUsedRef = useRef(0);
  const pendingCoinsRef = useRef(0);
  const flushTimerRef = useRef<number | null>(null);
  const profileRef = useRef<UserProfile | null>(null);
  const settingsRef = useRef<GameSettings>(DEFAULT_GAME_SETTINGS);
  const isFlushingRef = useRef(false);

  profileRef.current = profile;
  settingsRef.current = settings;

  const notify = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

  // Telegram Mini App initialization & optional HMAC verification
  useEffect(() => {
    const tg = initTelegramMiniApp();
    if (tg.startParam) {
      try {
        sessionStorage.setItem('voltcoin_pending_ref', tg.startParam.toUpperCase());
      } catch {
        // ignore storage errors
      }
    }
    const urlRef = new URLSearchParams(window.location.search).get('ref');
    if (urlRef) {
      try {
        sessionStorage.setItem('voltcoin_pending_ref', urlRef.toUpperCase());
      } catch {
        // ignore storage errors
      }
    }
    if (tg.isTelegram && tg.initData) {
      fetch('/api/telegram/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: tg.initData }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (d?.valid) setTelegramVerified(true);
        })
        .catch(() => {});
    }
  }, []);

  // Live global settings listener
  useEffect(() => {
    const settingsRefDoc = doc(db, 'settings', 'global');
    const unsub = onSnapshot(
      settingsRefDoc,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as GameSettings;
          setSettings({
            ...DEFAULT_GAME_SETTINGS,
            ...data,
            dailyRewards:
              Array.isArray(data.dailyRewards) && data.dailyRewards.length === 7
                ? data.dailyRewards
                : DEFAULT_GAME_SETTINGS.dailyRewards,
          });
        }
      },
      () => {
        // Fallback to default settings if unreadable
      }
    );
    return unsub;
  }, []);

  // Live active announcements listener
  useEffect(() => {
    const q = query(collection(db, 'announcements'), where('active', '==', true), limit(5));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAnnouncements(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementItem, 'id'>) }))
        );
      },
      () => {}
    );
    return unsub;
  }, []);

  // Compute RBAC roles
  const isBootstrappedSuper =
    Boolean(fbUser?.emailVerified) && fbUser?.email === BOOTSTRAPPED_ADMIN_EMAIL;
  const adminRole: AdminRole | null = isBootstrappedSuper
    ? 'super_admin'
    : adminRecord?.active
      ? adminRecord.role
      : null;
  const isAdmin = adminRole !== null;
  const isSuperAdmin = adminRole === 'super_admin';
  const isTaskManager = adminRole === 'super_admin' || adminRole === 'task_manager';
  const isFinanceManager = adminRole === 'super_admin' || adminRole === 'finance_manager';

  // Ensure user profile exists in Firestore after sign-in
  const ensureUserProfile = useCallback(
    async (user: User) => {
      const userDocRef = doc(db, 'users', user.uid);
      const privDocRef = doc(db, 'usersPrivate', user.uid);
      const today = getTodayKey();
      const tg = initTelegramMiniApp();

      try {
        const snap = await getDoc(userDocRef);
        if (!snap.exists()) {
          const rawName =
            tg.user?.first_name ||
            user.displayName ||
            (user.email ? user.email.split('@')[0] : 'Player');
          const cleanUsername =
            (tg.user?.username ||
              rawName
                .toLowerCase()
                .replace(/[^a-z0-9_]/g, '')
                .slice(0, 20)) ||
            `player_${user.uid.slice(0, 5)}`;

          const newProfile = {
            uid: user.uid,
            username: cleanUsername.slice(0, 64),
            displayName: rawName.slice(0, 80),
            photoUrl: (user.photoURL || tg.user?.photo_url || '').slice(0, 512),
            telegramId: tg.user?.id ? String(tg.user.id) : '',
            referralCode: generateReferralCode(user.uid),
            coins: 0,
            totalEarned: 0,
            totalTaps: 0,
            dailyEarned: 0,
            dailyDateKey: today,
            energy: settingsRef.current.baseEnergyLimit,
            maxEnergy: settingsRef.current.baseEnergyLimit,
            energyRegen: settingsRef.current.baseEnergyRegen,
            multitapLevel: 1,
            energyLimitLevel: 1,
            energyRegenLevel: 1,
            multiplierLevel: 1,
            dailyBoostersLeft: 3,
            dailyBoosterDateKey: today,
            streakDay: 0,
            lastCheckInDate: '',
            referralCount: 0,
            referralEarnings: 0,
            walletAddress: '',
            walletConnected: false,
            isBanned: false,
            language,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          const batch = writeBatch(db);
          batch.set(userDocRef, newProfile);
          batch.set(privDocRef, {
            uid: user.uid,
            email: (user.email || '').slice(0, 200),
            telegramUsername: (tg.user?.username || '').slice(0, 64),
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    },
    [language]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (user) {
        await ensureUserProfile(user);
      } else {
        setProfile(null);
        setAdminRecord(null);
        setLocalCoins(0);
        setLocalEnergy(settingsRef.current.baseEnergyLimit);
        setLocalDailyEarned(0);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [ensureUserProfile]);

  // Listen to authenticated user's profile doc & admin doc
  useEffect(() => {
    if (!authReady || !fbUser?.uid) return;
    const uid = fbUser.uid;
    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          if (pendingTapsRef.current === 0) {
            setLocalCoins(data.coins);
            setLocalEnergy(Math.min(data.maxEnergy, data.energy));
            setLocalDailyEarned(data.dailyDateKey === getTodayKey() ? data.dailyEarned || 0 : 0);
          }
          if (data.language === 'en' || data.language === 'bn') {
            setLangState(data.language);
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubAdmin = onSnapshot(
      doc(db, 'admins', uid),
      (snap) => {
        setAdminRecord(snap.exists() ? (snap.data() as AdminRecord) : null);
      },
      () => setAdminRecord(null)
    );

    return () => {
      unsubProfile();
      unsubAdmin();
    };
  }, [authReady, fbUser?.uid]);

  // Automatic client-side energy regeneration tick
  useEffect(() => {
    if (!profile) return;
    const timer = window.setInterval(() => {
      setLocalEnergy((prev) => {
        if (prev >= profile.maxEnergy) return profile.maxEnergy;
        return Math.min(profile.maxEnergy, prev + profile.energyRegen);
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [profile?.maxEnergy, profile?.energyRegen]);

  // Flush batched taps via server-side validation then atomic Firestore update
  const flushTapsNow = useCallback(async () => {
    if (isFlushingRef.current) return;
    const tapsToFlush = pendingTapsRef.current;
    const curProfile = profileRef.current;
    if (!curProfile || tapsToFlush <= 0) return;

    isFlushingRef.current = true;
    setSyncingTaps(true);

    const batchId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const today = getTodayKey();
    const currentDaily =
      curProfile.dailyDateKey === today ? curProfile.dailyEarned || 0 : 0;
    const energyAvailableSnapshot = curProfile.energy;
    const localEnergySnapshot = Math.max(0, localEnergy);

    pendingTapsRef.current = 0;
    pendingCoinsRef.current = 0;
    pendingEnergyUsedRef.current = 0;

    try {
      const validateRes = await fetch('/api/taps/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: curProfile.uid,
          batchId,
          tapCount: Math.min(tapsToFlush, 60),
          energyAvailable: Math.max(energyAvailableSnapshot, localEnergySnapshot + tapsToFlush * curProfile.multitapLevel),
          tapBaseReward: settingsRef.current.tapBaseReward,
          multitapLevel: curProfile.multitapLevel,
          multiplierLevel: curProfile.multiplierLevel,
          dailyEarned: currentDaily,
          dailyEarnLimit: settingsRef.current.dailyEarnLimit,
        }),
      });

      const validation = (await validateRes.json()) as {
        ok?: boolean;
        creditedCoins?: number;
        acceptedTaps?: number;
      };

      const credited = validation.ok ? validation.creditedCoins || 0 : 0;
      const accepted = validation.ok ? validation.acceptedTaps || 0 : 0;

      if (credited > 0 && accepted > 0) {
        const nextDaily = curProfile.dailyDateKey === today ? currentDaily + credited : credited;
        const nextEnergy = Math.max(0, Math.min(curProfile.maxEnergy, Math.floor(localEnergySnapshot)));
        await updateDoc(doc(db, 'users', curProfile.uid), {
          coins: increment(credited),
          totalEarned: increment(credited),
          totalTaps: increment(accepted),
          dailyEarned: nextDaily,
          dailyDateKey: today,
          energy: nextEnergy,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.error('Tap sync failed:', err);
    } finally {
      isFlushingRef.current = false;
      setSyncingTaps(false);
    }
  }, [localEnergy]);

  const registerTap = useCallback(
    (taps = 1) => {
      const curProfile = profileRef.current;
      if (!curProfile || curProfile.isBanned || settingsRef.current.maintenanceMode) {
        return { earned: 0, capped: false, noEnergy: true };
      }
      const perTap = getPerTapReward(
        settingsRef.current.tapBaseReward,
        curProfile.multitapLevel,
        curProfile.multiplierLevel
      );
      const energyCost = Math.max(1, curProfile.multitapLevel) * taps;
      if (localEnergy < energyCost) {
        return { earned: 0, capped: false, noEnergy: true };
      }
      const remainingDaily = Math.max(0, settingsRef.current.dailyEarnLimit - localDailyEarned);
      if (remainingDaily <= 0) {
        return { earned: 0, capped: true, noEnergy: false };
      }

      const earned = Math.min(perTap * taps, remainingDaily);
      setLocalCoins((prev) => prev + earned);
      setLocalEnergy((prev) => Math.max(0, prev - energyCost));
      setLocalDailyEarned((prev) => prev + earned);

      pendingTapsRef.current += taps;
      pendingCoinsRef.current += earned;
      pendingEnergyUsedRef.current += energyCost;

      if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
      if (pendingTapsRef.current >= 25) {
        void flushTapsNow();
      } else {
        flushTimerRef.current = window.setTimeout(() => {
          void flushTapsNow();
        }, 1400);
      }

      return { earned, capped: earned < perTap * taps, noEnergy: false };
    },
    [localEnergy, localDailyEarned, flushTapsNow]
  );

  // Flush before tab close
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && pendingTapsRef.current > 0) {
        void flushTapsNow();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [flushTapsNow]);

  const signIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Signed in successfully.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      notify(msg, 'error');
    }
  };

  const signOut = async () => {
    if (pendingTapsRef.current > 0) await flushTapsNow();
    await fbSignOut(auth);
    notify('Signed out.', 'info');
  };

  const setLanguage = async (lang: Language) => {
    setLangState(lang);
    try {
      localStorage.setItem('voltcoin_lang', lang);
    } catch {
      // ignore
    }
    if (profile) {
      try {
        await updateDoc(doc(db, 'users', profile.uid), {
          language: lang,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
      }
    }
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('voltcoin_sound', next ? 'on' : 'off');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const buyUpgrade = async (
    kind: 'multitap' | 'energyLimit' | 'energyRegen' | 'multiplier'
  ): Promise<boolean> => {
    if (!profile) return false;
    await flushTapsNow();
    const levelMap = {
      multitap: profile.multitapLevel,
      energyLimit: profile.energyLimitLevel,
      energyRegen: profile.energyRegenLevel,
      multiplier: profile.multiplierLevel,
    };
    const currentLevel = levelMap[kind];
    const cost = getUpgradeCost(kind, currentLevel);
    if (profile.coins < cost) {
      notify('Insufficient VLT balance for this upgrade.', 'error');
      return false;
    }

    const patch: Record<string, unknown> = {
      coins: profile.coins - cost,
      updatedAt: serverTimestamp(),
    };
    if (kind === 'multitap') patch.multitapLevel = currentLevel + 1;
    if (kind === 'energyLimit') {
      patch.energyLimitLevel = currentLevel + 1;
      patch.maxEnergy = profile.maxEnergy + 250;
      patch.energy = Math.min(profile.maxEnergy + 250, profile.energy + 250);
    }
    if (kind === 'energyRegen') {
      patch.energyRegenLevel = currentLevel + 1;
      patch.energyRegen = profile.energyRegen + 1;
    }
    if (kind === 'multiplier') patch.multiplierLevel = currentLevel + 1;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', profile.uid), patch);
      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        userId: profile.uid,
        type: 'upgrade',
        amount: -cost,
        description: `Upgraded ${kind} to Level ${currentLevel + 1}`,
        referenceId: kind,
        status: 'completed',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      notify(`Upgraded to Level ${currentLevel + 1}!`, 'success');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${profile.uid}`);
      return false;
    }
  };

  const activateFullEnergy = async (): Promise<boolean> => {
    if (!profile) return false;
    const today = getTodayKey();
    const left =
      profile.dailyBoosterDateKey === today ? profile.dailyBoostersLeft ?? 3 : 3;
    if (left <= 0) {
      notify('No daily full-energy boosters remaining today.', 'error');
      return false;
    }
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        energy: profile.maxEnergy,
        dailyBoostersLeft: left - 1,
        dailyBoosterDateKey: today,
        updatedAt: serverTimestamp(),
      });
      setLocalEnergy(profile.maxEnergy);
      notify('Energy tank refilled to 100%.', 'success');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
      return false;
    }
  };

  const claimDailyReward = async (): Promise<boolean> => {
    if (!profile) return false;
    const today = getTodayKey();
    if (profile.lastCheckInDate === today) {
      notify('You already claimed today’s reward.', 'info');
      return false;
    }
    const yesterday = getYesterdayKey();
    const nextStreak =
      profile.lastCheckInDate === yesterday ? Math.min(7, (profile.streakDay % 7) + 1) : 1;
    const rewardAmount = settings.dailyRewards[nextStreak - 1] || 250;
    const claimId = `${profile.uid}_${today}`;

    try {
      const claimSnap = await getDoc(doc(db, 'dailyClaims', claimId));
      if (claimSnap.exists()) {
        notify('Already claimed for today.', 'info');
        return false;
      }
      const batch = writeBatch(db);
      batch.set(doc(db, 'dailyClaims', claimId), {
        userId: profile.uid,
        dateKey: today,
        dayNumber: nextStreak,
        rewardAmount,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', profile.uid), {
        coins: increment(rewardAmount),
        totalEarned: increment(rewardAmount),
        streakDay: nextStreak,
        lastCheckInDate: today,
        updatedAt: serverTimestamp(),
      });
      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        userId: profile.uid,
        type: 'daily_reward',
        amount: rewardAmount,
        description: `Day ${nextStreak} consecutive login reward`,
        referenceId: claimId,
        status: 'completed',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      notify(`Day ${nextStreak} claimed: +${rewardAmount.toLocaleString()} ${settings.tokenSymbol}`, 'success');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `dailyClaims/${claimId}`);
      return false;
    }
  };

  const submitTaskProof = async (task: TaskItem, proofText: string): Promise<boolean> => {
    if (!profile) return false;
    const cleaned = proofText.trim().slice(0, 400);
    if (!cleaned) {
      notify('Please enter your handle or verification proof before submitting.', 'error');
      return false;
    }
    const today = getTodayKey();
    const submissionId =
      task.taskType === 'daily'
        ? `${profile.uid}_${task.id}_${today}`
        : `${profile.uid}_${task.id}`;

    try {
      const existingSnap = await getDoc(doc(db, 'taskSubmissions', submissionId));
      if (existingSnap.exists()) {
        notify('You have already submitted proof for this task.', 'info');
        return false;
      }

      // Server-side verification check (Telegram API if configured, otherwise queues for admin review)
      await fetch('/api/tasks/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: task.id,
          category: task.category,
          verificationMethod: task.verificationMethod,
          telegramChatId: task.telegramChatId,
          telegramUserId: profile.telegramId,
        }),
      }).catch(() => {});

      await setDoc(doc(db, 'taskSubmissions', submissionId), {
        userId: profile.uid,
        username: profile.username,
        taskId: task.id,
        taskTitle: task.title.slice(0, 120),
        reward: task.reward,
        proofText: cleaned,
        status: 'pending',
        dateKey: today,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      notify('Submitted for verification. Reward unlocks after approval.', 'success');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `taskSubmissions/${submissionId}`);
      return false;
    }
  };

  const claimApprovedTask = async (submission: TaskSubmission): Promise<boolean> => {
    if (!profile || submission.status !== 'approved') return false;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'taskSubmissions', submission.id), {
        status: 'claimed',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', profile.uid), {
        coins: increment(submission.reward),
        totalEarned: increment(submission.reward),
        updatedAt: serverTimestamp(),
      });
      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        userId: profile.uid,
        type: 'task',
        amount: submission.reward,
        description: `Task reward: ${submission.taskTitle}`,
        referenceId: submission.id,
        status: 'completed',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      notify(`Claimed +${submission.reward.toLocaleString()} ${settings.tokenSymbol}!`, 'success');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `taskSubmissions/${submission.id}`);
      return false;
    }
  };

  const applyReferralCode = async (rawCode: string): Promise<boolean> => {
    if (!profile) return false;
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) {
      notify('Enter a valid referral code.', 'error');
      return false;
    }
    if (code === profile.referralCode) {
      notify('You cannot use your own referral code.', 'error');
      return false;
    }
    if (profile.referredBy) {
      notify('A referral code has already been applied to your account.', 'info');
      return false;
    }

    try {
      const existingRefSnap = await getDoc(doc(db, 'referrals', profile.uid));
      if (existingRefSnap.exists()) {
        notify('Referral bonus already recorded for this account.', 'info');
        return false;
      }
      const q = query(
        collection(db, 'users'),
        where('referralCode', '==', code),
        where('isBanned', '==', false),
        limit(1)
      );
      const snap = await getDocs(q);
      if (snap.empty) {
        notify('No active player found with that referral code.', 'error');
        return false;
      }
      const referrerDoc = snap.docs[0];
      const referrer = referrerDoc.data() as UserProfile;
      if (referrer.uid === profile.uid) {
        notify('Self-referrals are not permitted.', 'error');
        return false;
      }

      const bonus = settings.referralReward;
      const batch = writeBatch(db);
      batch.set(doc(db, 'referrals', profile.uid), {
        referrerId: referrer.uid,
        referredUserId: profile.uid,
        referredUsername: profile.username,
        rewardAmount: bonus,
        level: 1,
        status: 'credited',
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', profile.uid), {
        referredBy: referrer.uid,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', referrer.uid), {
        referralCount: (referrer.referralCount || 0) + 1,
        referralEarnings: (referrer.referralEarnings || 0) + bonus,
        coins: (referrer.coins || 0) + bonus,
        totalEarned: (referrer.totalEarned || 0) + bonus,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      notify(`Referral linked! @${referrer.username} earned +${bonus.toLocaleString()} ${settings.tokenSymbol}.`, 'success');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `referrals/${profile.uid}`);
      return false;
    }
  };

  const redeemPromoCode = async (rawCode: string): Promise<boolean> => {
    if (!profile) return false;
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
    if (!code) {
      notify('Enter a valid promo code.', 'error');
      return false;
    }
    try {
      const codeRef = doc(db, 'promoCodes', code);
      const codeSnap = await getDoc(codeRef);
      if (!codeSnap.exists()) {
        notify('Promo code not found.', 'error');
        return false;
      }
      const promo = codeSnap.data() as {
        code: string;
        reward: number;
        maxUses: number;
        usedCount: number;
        enabled: boolean;
      };
      if (!promo.enabled || promo.usedCount >= promo.maxUses) {
        notify('Promo code is expired or fully redeemed.', 'error');
        return false;
      }
      const redemptionId = `${profile.uid}_${code}`;
      const redSnap = await getDoc(doc(db, 'promoRedemptions', redemptionId));
      if (redSnap.exists()) {
        notify('You have already redeemed this promo code.', 'info');
        return false;
      }

      const batch = writeBatch(db);
      batch.set(doc(db, 'promoRedemptions', redemptionId), {
        userId: profile.uid,
        code,
        reward: promo.reward,
        createdAt: serverTimestamp(),
      });
      batch.update(codeRef, {
        usedCount: promo.usedCount + 1,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', profile.uid), {
        coins: increment(promo.reward),
        totalEarned: increment(promo.reward),
        updatedAt: serverTimestamp(),
      });
      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        userId: profile.uid,
        type: 'promo',
        amount: promo.reward,
        description: `Promo code redeemed: ${code}`,
        referenceId: code,
        status: 'completed',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      notify(`Promo redeemed: +${promo.reward.toLocaleString()} ${settings.tokenSymbol}!`, 'success');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `promoCodes/${code}`);
      return false;
    }
  };

  const requestWithdrawal = async (walletAddress: string, amount: number): Promise<boolean> => {
    if (!profile) return false;
    await flushTapsNow();
    const trimmedAddr = walletAddress.trim();
    if (trimmedAddr.length < 20) {
      notify('Connect a valid TON wallet address first.', 'error');
      return false;
    }
    const cleanAmt = Math.floor(Number(amount));
    if (cleanAmt < settings.minWithdrawal) {
      notify(
        `Minimum withdrawal is ${settings.minWithdrawal.toLocaleString()} ${settings.tokenSymbol}.`,
        'error'
      );
      return false;
    }
    if (cleanAmt > profile.coins) {
      notify('Insufficient balance.', 'error');
      return false;
    }
    const fee = Math.round((cleanAmt * settings.withdrawalFeePercent) / 100);
    const netAmount = Math.max(1, cleanAmt - fee);

    try {
      const batch = writeBatch(db);
      const wdRef = doc(collection(db, 'withdrawals'));
      batch.set(wdRef, {
        userId: profile.uid,
        username: profile.username,
        walletAddress: trimmedAddr.slice(0, 128),
        amount: cleanAmt,
        fee,
        netAmount,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', profile.uid), {
        coins: profile.coins - cleanAmt,
        updatedAt: serverTimestamp(),
      });
      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        userId: profile.uid,
        type: 'withdrawal',
        amount: -cleanAmt,
        description: `Withdrawal request to ${trimmedAddr.slice(0, 10)}…`,
        referenceId: wdRef.id,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      notify('Withdrawal request submitted for admin approval.', 'success');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'withdrawals');
      return false;
    }
  };

  const syncWalletAddress = async (address: string, connected: boolean) => {
    if (!profile) return;
    if (profile.walletAddress === address && profile.walletConnected === connected) return;
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        walletAddress: address.slice(0, 128),
        walletConnected: connected,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
    }
  };

  const updateProfileInfo = async (displayName: string, username: string): Promise<boolean> => {
    if (!profile) return false;
    const cleanDisplay = displayName.trim().slice(0, 80);
    const cleanUser = username.trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 64);
    if (!cleanDisplay || !cleanUser) {
      notify('Display name and username cannot be empty.', 'error');
      return false;
    }
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        displayName: cleanDisplay,
        username: cleanUser,
        updatedAt: serverTimestamp(),
      });
      notify('Profile updated.', 'success');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
      return false;
    }
  };

  const submitSupportTicket = async (subject: string, message: string): Promise<boolean> => {
    if (!profile) return false;
    const s = subject.trim().slice(0, 120);
    const m = message.trim().slice(0, 800);
    if (!s || !m) {
      notify('Please fill out both subject and message.', 'error');
      return false;
    }
    try {
      const ref = doc(collection(db, 'supportTickets'));
      await setDoc(ref, {
        userId: profile.uid,
        username: profile.username,
        subject: s,
        message: m,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      notify('Support ticket submitted.', 'success');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'supportTickets');
      return false;
    }
  };

  const refreshProfile = async () => {
    if (!fbUser?.uid) return;
    const snap = await getDoc(doc(db, 'users', fbUser.uid));
    if (snap.exists()) {
      setProfile(snap.data() as UserProfile);
    }
  };

  return (
    <AppContext.Provider
      value={{
        authReady,
        fbUser,
        profile,
        settings,
        adminRole,
        isAdmin,
        isSuperAdmin,
        isTaskManager,
        isFinanceManager,
        language,
        setLanguage,
        soundEnabled,
        toggleSound,
        announcements,
        telegramVerified,
        toast,
        notify,
        signIn,
        signOut,
        registerTap,
        syncingTaps,
        flushTapsNow,
        localEnergy,
        localCoins,
        localDailyEarned,
        buyUpgrade,
        activateFullEnergy,
        claimDailyReward,
        submitTaskProof,
        claimApprovedTask,
        applyReferralCode,
        redeemPromoCode,
        requestWithdrawal,
        syncWalletAddress,
        updateProfileInfo,
        submitSupportTicket,
        refreshProfile,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
