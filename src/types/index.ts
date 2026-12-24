export type Language = 'en' | 'bn';

export type PlayerTab = 'home' | 'tasks' | 'friends' | 'boost' | 'wallet' | 'profile';

export type AdminRole = 'super_admin' | 'task_manager' | 'finance_manager';

export type AdminTab =
  | 'overview'
  | 'users'
  | 'tasks'
  | 'submissions'
  | 'withdrawals'
  | 'promos'
  | 'announcements'
  | 'settings'
  | 'security'
  | 'logs'
  | 'support';

export interface FirestoreTimestampLike {
  seconds?: number;
  nanoseconds?: number;
  toDate?: () => Date;
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  photoUrl?: string;
  telegramId?: string;
  referralCode: string;
  referredBy?: string;
  coins: number;
  totalEarned: number;
  totalTaps: number;
  dailyEarned: number;
  dailyDateKey: string;
  energy: number;
  maxEnergy: number;
  energyRegen: number;
  multitapLevel: number;
  energyLimitLevel: number;
  energyRegenLevel: number;
  multiplierLevel: number;
  dailyBoostersLeft: number;
  dailyBoosterDateKey: string;
  streakDay: number;
  lastCheckInDate: string;
  referralCount: number;
  referralEarnings: number;
  walletAddress: string;
  walletConnected: boolean;
  isBanned: boolean;
  language: Language;
  createdAt?: FirestoreTimestampLike | string;
  updatedAt?: FirestoreTimestampLike | string;
}

export interface AdminRecord {
  uid: string;
  email: string;
  role: AdminRole;
  totpEnabled?: boolean;
  active: boolean;
  createdAt?: FirestoreTimestampLike | string;
  updatedAt?: FirestoreTimestampLike | string;
}

export interface AdminLog {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt?: FirestoreTimestampLike | string;
}

export interface GameSettings {
  gameName: string;
  tokenSymbol: string;
  tapBaseReward: number;
  baseEnergyLimit: number;
  baseEnergyRegen: number;
  dailyEarnLimit: number;
  referralReward: number;
  referralLevel2Reward: number;
  minWithdrawal: number;
  withdrawalFeePercent: number;
  maintenanceMode: boolean;
  announcementText: string;
  dailyRewards: number[];
  updatedAt?: FirestoreTimestampLike | string;
}

export type TaskCategory = 'telegram' | 'youtube' | 'social' | 'custom';
export type TaskType = 'one_time' | 'daily';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  category: TaskCategory;
  taskType: TaskType;
  reward: number;
  url: string;
  verificationMethod: 'admin_review' | 'telegram_api';
  telegramChatId?: string;
  enabled: boolean;
  expiresAt?: string;
  createdBy: string;
  createdAt?: FirestoreTimestampLike | string;
  updatedAt?: FirestoreTimestampLike | string;
}

export interface TaskSubmission {
  id: string;
  userId: string;
  username: string;
  taskId: string;
  taskTitle: string;
  reward: number;
  proofText: string;
  status: 'pending' | 'approved' | 'rejected' | 'claimed';
  rejectionReason?: string;
  reviewedBy?: string;
  dateKey?: string;
  createdAt?: FirestoreTimestampLike | string;
  updatedAt?: FirestoreTimestampLike | string;
}

export interface ReferralRecord {
  id: string;
  referrerId: string;
  referredUserId: string;
  referredUsername: string;
  rewardAmount: number;
  level: 1 | 2;
  status: 'credited' | 'flagged';
  createdAt?: FirestoreTimestampLike | string;
}

export interface DailyClaim {
  id: string;
  userId: string;
  dateKey: string;
  dayNumber: number;
  rewardAmount: number;
  createdAt?: FirestoreTimestampLike | string;
}

export interface TransactionRecord {
  id: string;
  userId: string;
  type:
    | 'tap'
    | 'task'
    | 'referral'
    | 'daily_reward'
    | 'upgrade'
    | 'promo'
    | 'withdrawal'
    | 'deposit'
    | 'admin_adjust';
  amount: number;
  description: string;
  referenceId?: string;
  txHash?: string;
  status: 'completed' | 'pending' | 'failed';
  createdAt?: FirestoreTimestampLike | string;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  username: string;
  walletAddress: string;
  amount: number;
  fee: number;
  netAmount: number;
  txHash?: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  reviewedBy?: string;
  createdAt?: FirestoreTimestampLike | string;
  updatedAt?: FirestoreTimestampLike | string;
}

export interface PromoCode {
  id: string;
  code: string;
  reward: number;
  maxUses: number;
  usedCount: number;
  enabled: boolean;
  createdBy: string;
  createdAt?: FirestoreTimestampLike | string;
  updatedAt?: FirestoreTimestampLike | string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  type: 'info' | 'event' | 'maintenance' | 'competition';
  active: boolean;
  createdBy: string;
  createdAt?: FirestoreTimestampLike | string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  username: string;
  subject: string;
  message: string;
  status: 'open' | 'resolved';
  adminReply?: string;
  createdAt?: FirestoreTimestampLike | string;
  updatedAt?: FirestoreTimestampLike | string;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  gameName: 'VoltCoin',
  tokenSymbol: 'VLT',
  tapBaseReward: 1,
  baseEnergyLimit: 500,
  baseEnergyRegen: 2,
  dailyEarnLimit: 50000,
  referralReward: 2500,
  referralLevel2Reward: 500,
  minWithdrawal: 10000,
  withdrawalFeePercent: 5,
  maintenanceMode: false,
  announcementText: '',
  dailyRewards: [250, 500, 1000, 1750, 2500, 4000, 7500],
};
