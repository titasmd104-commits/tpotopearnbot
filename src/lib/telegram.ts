interface TelegramWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
}

interface TelegramWebApp {
  initData?: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
    start_param?: string;
  };
  ready?: () => void;
  expand?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
  };
}

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { Telegram?: { WebApp?: TelegramWebApp } };
  return win.Telegram?.WebApp || null;
}

export function initTelegramMiniApp(): {
  isTelegram: boolean;
  user: TelegramWebAppUser | null;
  startParam: string | null;
  initData: string;
} {
  const tg = getTelegramWebApp();
  if (!tg || !tg.initData) {
    return { isTelegram: false, user: null, startParam: null, initData: '' };
  }
  try {
    tg.ready?.();
    tg.expand?.();
    tg.setHeaderColor?.('#070B0E');
    tg.setBackgroundColor?.('#070B0E');
  } catch {
    // Ignore unsupported host theme methods
  }
  return {
    isTelegram: true,
    user: tg.initDataUnsafe?.user || null,
    startParam: tg.initDataUnsafe?.start_param || null,
    initData: tg.initData,
  };
}

export function triggerHaptic(style: 'light' | 'medium' | 'success' | 'error' = 'light') {
  const tg = getTelegramWebApp();
  if (!tg?.HapticFeedback) return;
  try {
    if (style === 'success' || style === 'error') {
      tg.HapticFeedback.notificationOccurred?.(style);
    } else {
      tg.HapticFeedback.impactOccurred?.(style);
    }
  } catch {
    // Ignore on non-supported devices
  }
}
