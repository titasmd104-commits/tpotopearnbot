import type { FirestoreTimestampLike } from '../types/index.ts';

export function formatCoins(value: number | undefined | null): string {
  const safe = Number.isFinite(Number(value)) ? Math.floor(Number(value)) : 0;
  return safe.toLocaleString('en-US');
}

export function formatCompact(value: number | undefined | null): string {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(2)}M`;
  if (safe >= 10_000) return `${(safe / 1_000).toFixed(1)}K`;
  return Math.floor(safe).toLocaleString('en-US');
}

export function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getYesterdayKey(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function getCountdownToUtcMidnight(): string {
  const now = new Date();
  const midnight = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)
  );
  const diff = Math.max(0, midnight.getTime() - now.getTime());
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatTimestamp(ts?: FirestoreTimestampLike | string): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') {
    const parsed = new Date(ts);
    return Number.isNaN(parsed.getTime()) ? ts : parsed.toLocaleString();
  }
  if (typeof ts.toDate === 'function') {
    return ts.toDate().toLocaleString();
  }
  if (typeof ts.seconds === 'number') {
    return new Date(ts.seconds * 1000).toLocaleString();
  }
  return 'Just now';
}

export function generateReferralCode(uid: string): string {
  const cleaned = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = cleaned.slice(0, 6).padEnd(6, 'V');
  return `VLT${suffix}`;
}

export function safeExternalUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function shortenAddress(addr: string): string {
  if (!addr || addr.length < 14) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-5)}`;
}

// Economy & Upgrade Cost Formulas
export function getUpgradeCost(
  kind: 'multitap' | 'energyLimit' | 'energyRegen' | 'multiplier',
  currentLevel: number
): number {
  const baseMap = {
    multitap: 500,
    energyLimit: 600,
    energyRegen: 800,
    multiplier: 1500,
  };
  return Math.round(baseMap[kind] * Math.pow(1.85, Math.max(0, currentLevel - 1)));
}

export function getPerTapReward(
  tapBaseReward: number,
  multitapLevel: number,
  multiplierLevel: number
): number {
  return Math.max(
    1,
    Math.floor(tapBaseReward * multitapLevel * (1 + (multiplierLevel - 1) * 0.25))
  );
}

// Neutralize CSV formula injection (CWE-1236) and export RFC 4180 CSV
function csvEscapeCell(val: unknown): string {
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportToCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(csvEscapeCell).join(','),
    ...rows.map((row) => headers.map((h) => csvEscapeCell(row[h])).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
