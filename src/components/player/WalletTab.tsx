import React, { useEffect, useState } from 'react';
import { TonConnectButton, useTonAddress } from '@tonconnect/ui-react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { ArrowDownLeft, ArrowUpRight, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { db } from '../../lib/firebase.ts';
import { formatCoins, formatTimestamp, shortenAddress } from '../../lib/format.ts';
import { useT } from '../../lib/i18n.ts';
import type { TransactionRecord, WithdrawalRequest } from '../../types/index.ts';

interface TonTxSummary {
  hash: string;
  utime: number;
  source: string;
  destination: string;
  valueTon: number;
}

export const WalletTab: React.FC = () => {
  const {
    profile,
    settings,
    language,
    localCoins,
    requestWithdrawal,
    syncWalletAddress,
    notify,
  } = useApp();
  const t = useT(language);
  const tonAddress = useTonAddress();

  const [manualAddress, setManualAddress] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [checkingTon, setCheckingTon] = useState(false);
  const [onChainTxs, setOnChainTxs] = useState<TonTxSummary[] | null>(null);

  // Sync TON Connect wallet state to user profile (never stores private keys/seeds)
  useEffect(() => {
    if (!profile) return;
    if (tonAddress) {
      void syncWalletAddress(tonAddress, true);
    }
  }, [tonAddress, profile?.uid]);

  useEffect(() => {
    if (!profile) return;
    const wq = query(
      collection(db, 'withdrawals'),
      where('userId', '==', profile.uid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsubW = onSnapshot(
      wq,
      (snap) => {
        setWithdrawals(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) }))
        );
      },
      () => {}
    );

    const txq = query(
      collection(db, 'transactions'),
      where('userId', '==', profile.uid),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const unsubT = onSnapshot(
      txq,
      (snap) => {
        setTransactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TransactionRecord, 'id'>) }))
        );
      },
      () => {}
    );

    return () => {
      unsubW();
      unsubT();
    };
  }, [profile?.uid]);

  if (!profile) return null;

  const activeAddress = tonAddress || profile.walletAddress || manualAddress;
  const parsedAmt = Math.max(0, Math.floor(Number(withdrawAmount) || 0));
  const estFee = Math.round((parsedAmt * settings.withdrawalFeePercent) / 100);
  const estNet = Math.max(0, parsedAmt - estFee);

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const ok = await requestWithdrawal(activeAddress, parsedAmt);
    if (ok) setWithdrawAmount('');
    setSubmitting(false);
  };

  const handleVerifyOnChain = async () => {
    if (!activeAddress || activeAddress.length < 20) {
      notify('Connect a TON wallet address first.', 'error');
      return;
    }
    setCheckingTon(true);
    try {
      const res = await fetch('/api/ton/verify-tx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress: activeAddress }),
      });
      const data = (await res.json()) as {
        verified?: boolean;
        transactions?: TonTxSummary[];
        error?: string;
      };
      if (data.verified && Array.isArray(data.transactions)) {
        setOnChainTxs(data.transactions);
        notify(`Loaded ${data.transactions.length} recent on-chain transactions.`, 'success');
      } else {
        notify(data.error || 'Could not retrieve on-chain history.', 'error');
      }
    } catch {
      notify('Network error contacting TON verifier.', 'error');
    } finally {
      setCheckingTon(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* TON Connect Card */}
      <div className="rounded-2xl bg-[#121A21] border border-white/10 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold font-display text-white flex items-center gap-2.5">
            <Wallet className="w-6 h-6 text-[#34F38A]" />
            TON Wallet & Withdrawals
          </h1>
          <p className="text-xs text-slate-300 max-w-xl">
            Connect via TON Connect (Tonkeeper, MyTonWallet, Telegram Wallet). VoltCoin never requests or stores seed phrases or private keys.
          </p>
          {activeAddress && (
            <p className="text-xs font-mono text-[#34F38A] pt-1">
              {t('connected')}: {shortenAddress(activeAddress)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <TonConnectButton />
          <button
            onClick={handleVerifyOnChain}
            disabled={checkingTon}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingTon ? 'animate-spin' : ''}`} />
            {t('verifyOnTon')}
          </button>
        </div>
      </div>

      {/* On-chain preview (if checked) */}
      {onChainTxs !== null && (
        <div className="rounded-2xl bg-[#0D1318] border border-white/10 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#34F38A]" />
            Recent On-Chain TON Transactions
          </h2>
          {onChainTxs.length === 0 ? (
            <p className="text-xs text-slate-400">No recent transactions found for this address.</p>
          ) : (
            <div className="divide-y divide-white/8 text-xs font-mono">
              {onChainTxs.map((tx) => (
                <div key={tx.hash} className="py-2 flex items-center justify-between gap-3">
                  <span className="text-slate-300 truncate">{tx.hash}</span>
                  <span className="text-[#F5B942] shrink-0">{tx.valueTon.toFixed(4)} TON</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Withdrawal Request Form */}
      <form
        onSubmit={handleWithdraw}
        className="rounded-2xl bg-[#121A21] border border-white/10 p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-white">{t('requestWithdrawal')}</h2>
          <p className="text-xs text-slate-400">
            {t('minWithdrawal')}:{' '}
            <span className="font-mono text-white">
              {formatCoins(settings.minWithdrawal)} {settings.tokenSymbol}
            </span>{' '}
            · Fee: <span className="font-mono text-white">{settings.withdrawalFeePercent}%</span>
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-slate-400 block mb-1.5">Destination TON Address</label>
            <input
              type="text"
              value={tonAddress || manualAddress || profile.walletAddress}
              onChange={(e) => setManualAddress(e.target.value)}
              readOnly={Boolean(tonAddress)}
              placeholder="EQ... or UQ... (or connect wallet above)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-[#34F38A]"
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1.5">
              {t('amount')} ({settings.tokenSymbol}) · Available: {formatCoins(localCoins)}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={settings.minWithdrawal}
                max={localCoins}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                placeholder={String(settings.minWithdrawal)}
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#070B0E] border border-white/15 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-[#34F38A]"
              />
              <button
                type="button"
                onClick={() => setWithdrawAmount(String(localCoins))}
                className="px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Max
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/8">
          <div className="flex items-center gap-6 text-xs">
            <span>
              {t('fee')}:{' '}
              <strong className="font-mono tabular-nums text-slate-200">
                {formatCoins(estFee)} {settings.tokenSymbol}
              </strong>
            </span>
            <span>
              {t('netAmount')}:{' '}
              <strong className="font-mono tabular-nums text-[#34F38A]">
                {formatCoins(estNet)} {settings.tokenSymbol}
              </strong>
            </span>
          </div>
          <button
            type="submit"
            disabled={submitting || parsedAmt < settings.minWithdrawal || parsedAmt > localCoins}
            className="px-6 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#34F38A] text-sm font-semibold text-[#070B0E] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? 'Submitting…' : t('requestWithdrawal')}
          </button>
        </div>
      </form>

      {/* Withdrawal Requests + Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[#121A21] border border-white/10 p-5">
          <h2 className="text-sm font-semibold text-white mb-3">{t('withdrawalHistory')}</h2>
          {withdrawals.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No withdrawal requests yet.</p>
          ) : (
            <div className="divide-y divide-white/8">
              {withdrawals.map((w) => (
                <div key={w.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-mono tabular-nums text-white">
                      {formatCoins(w.netAmount)} {settings.tokenSymbol}
                    </p>
                    <p className="text-xs text-slate-400 truncate">
                      {shortenAddress(w.walletAddress)} · {formatTimestamp(w.createdAt)}
                    </p>
                    {w.txHash && (
                      <p className="text-[11px] font-mono text-[#34F38A] truncate">Tx: {w.txHash}</p>
                    )}
                    {w.rejectionReason && (
                      <p className="text-[11px] text-rose-400">Reason: {w.rejectionReason}</p>
                    )}
                  </div>
                  <span
                    className={`text-xs font-medium capitalize shrink-0 ${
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
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[#121A21] border border-white/10 p-5">
          <h2 className="text-sm font-semibold text-white mb-3">{t('transactionHistory')}</h2>
          {transactions.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No transactions logged yet.</p>
          ) : (
            <div className="divide-y divide-white/8">
              {transactions.map((tx) => {
                const positive = tx.amount >= 0;
                return (
                  <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          positive
                            ? 'bg-[#22C55E]/15 text-[#34F38A]'
                            : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {positive ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-white truncate">{tx.description}</p>
                        <p className="text-[11px] text-slate-400">
                          {tx.type.replace('_', ' ')} · {formatTimestamp(tx.createdAt)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                        positive ? 'text-[#34F38A]' : 'text-rose-400'
                      }`}
                    >
                      {positive ? '+' : ''}
                      {formatCoins(tx.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
