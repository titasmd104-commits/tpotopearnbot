import express from 'express';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// In-memory session signing secret fallback (CSPRNG; never hardcoded)
const SESSION_SECRET =
  process.env.SESSION_SIGNING_SECRET && process.env.SESSION_SIGNING_SECRET.length >= 16
    ? process.env.SESSION_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

// Track idempotent tap batches in memory with bounded TTL cleanup
const processedBatches = new Map<string, number>();
setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [k, ts] of processedBatches.entries()) {
    if (ts < cutoff) processedBatches.delete(k);
  }
}, 60 * 1000).unref();

// Minimal RFC 6238 TOTP helper (no extra dependency needed)
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function generateBase32Secret(byteLen = 20): string {
  const buf = crypto.randomBytes(byteLen);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeTotp(secretBase32: string, stepOffset = 0): string {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

function verifyTotp(secretBase32: string, token: string): boolean {
  if (!/^\d{6}$/.test(token)) return false;
  for (let offset = -1; offset <= 1; offset++) {
    const expected = computeTotp(secretBase32, offset);
    if (
      expected.length === token.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token))
    ) {
      return true;
    }
  }
  return false;
}

// Validate Telegram WebApp initData signature per official Telegram docs
function verifyTelegramInitData(initData: string, botToken: string) {
  const params = new URLSearchParams(initData);
  const receivedHash = params.get('hash');
  if (!receivedHash) {
    return { valid: false, reason: 'Missing hash parameter' };
  }
  params.delete('hash');
  const pairs: string[] = [];
  for (const [k, v] of Array.from(params.entries()).sort(([a], [b]) => a.localeCompare(b))) {
    pairs.push(`${k}=${v}`);
  }
  const dataCheckString = pairs.join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const a = Buffer.from(computedHash, 'hex');
  const b = Buffer.from(receivedHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Invalid HMAC signature' };
  }

  const authDate = Number(params.get('auth_date') || '0');
  const maxAgeSeconds = 24 * 60 * 60;
  if (!authDate || Math.floor(Date.now() / 1000) - authDate > maxAgeSeconds) {
    return { valid: false, reason: 'initData expired' };
  }

  let user: Record<string, unknown> | null = null;
  const rawUser = params.get('user');
  if (rawUser) {
    try {
      user = JSON.parse(rawUser);
    } catch {
      return { valid: false, reason: 'Malformed user payload' };
    }
  }

  return {
    valid: true,
    user,
    startParam: params.get('start_param') || null,
    authDate,
  };
}

// Strict TON address sanity check (friendly base64url or raw workchain:hex)
function isValidTonAddress(addr: string): boolean {
  const trimmed = addr.trim();
  const rawPattern = /^-?\d+:[a-fA-F0-9]{64}$/;
  const friendlyPattern = /^[A-Za-z0-9+/_-]{48}$/;
  return rawPattern.test(trimmed) || friendlyPattern.test(trimmed);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Rate limiters
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});

const tapLimiter = rateLimit({
  windowMs: 10 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Tap rate limit exceeded. Wait a moment.' },
});

app.use('/api', apiLimiter);

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    integrations: {
      telegramBotConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      tonCenterConfigured: Boolean(process.env.TONCENTER_API_KEY),
    },
  });
});

// Dynamic TON Connect manifest
function sendTonManifest(req: express.Request, res: express.Response) {
  const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${proto}://${host}`;
  res.json({
    url: baseUrl,
    name: 'VoltCoin Mini App',
    iconUrl: `${baseUrl}/src/assets/images/voltcoin_emblem_1798085351522.jpg`,
    termsOfUseUrl: `${baseUrl}/?view=terms`,
    privacyPolicyUrl: `${baseUrl}/?view=privacy`,
  });
}

app.get('/tonconnect-manifest.json', sendTonManifest);
app.get('/api/tonconnect-manifest.json', sendTonManifest);

// 1. Verify Telegram WebApp initData (HMAC-SHA256)
const initDataSchema = z.object({
  initData: z.string().min(10).max(4096),
});

app.post('/api/telegram/verify', (req, res) => {
  const parsed = initDataSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ valid: false, error: 'Invalid initData payload.' });
  }
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    return res.status(503).json({
      valid: false,
      configured: false,
      error: 'Telegram Bot Token is not configured on the server yet.',
    });
  }
  const result = verifyTelegramInitData(parsed.data.initData, botToken);
  if (!result.valid) {
    return res.status(401).json({ valid: false, error: result.reason });
  }
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(JSON.stringify(result.user || {}))
    .digest('hex');
  return res.json({
    valid: true,
    user: result.user,
    startParam: result.startParam,
    sessionProof: sig,
  });
});

// 2. Server-side Tap Batch Validation (anti-cheat & idempotency)
const tapBatchSchema = z.object({
  uid: z.string().min(1).max(128),
  batchId: z.string().min(8).max(96),
  tapCount: z.number().int().min(1).max(60),
  energyAvailable: z.number().min(0).max(100000),
  tapBaseReward: z.number().positive().max(100),
  multitapLevel: z.number().int().min(1).max(50),
  multiplierLevel: z.number().int().min(1).max(50),
  dailyEarned: z.number().min(0),
  dailyEarnLimit: z.number().positive(),
});

app.post('/api/taps/validate', tapLimiter, (req, res) => {
  const parsed = tapBatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Invalid tap batch parameters.' });
  }
  const data = parsed.data;
  const key = `${data.uid}:${data.batchId}`;
  if (processedBatches.has(key)) {
    return res.status(409).json({ ok: false, duplicate: true, error: 'Duplicate tap batch ignored.' });
  }

  const perTapReward =
    data.tapBaseReward * data.multitapLevel * (1 + (data.multiplierLevel - 1) * 0.25);
  const energyCostPerTap = Math.max(1, data.multitapLevel);
  const maxByEnergy = Math.floor(data.energyAvailable / energyCostPerTap);
  const acceptedTaps = Math.max(0, Math.min(data.tapCount, maxByEnergy));

  const rawCoins = Math.floor(acceptedTaps * perTapReward);
  const remainingDaily = Math.max(0, data.dailyEarnLimit - data.dailyEarned);
  const creditedCoins = Math.min(rawCoins, remainingDaily);
  const energyUsed = acceptedTaps * energyCostPerTap;

  processedBatches.set(key, Date.now());

  const receipt = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${key}:${creditedCoins}:${energyUsed}`)
    .digest('hex')
    .slice(0, 24);

  return res.json({
    ok: true,
    acceptedTaps,
    creditedCoins,
    energyUsed,
    perTapReward,
    dailyCapReached: rawCoins > remainingDaily,
    receipt,
  });
});

// 3. Legitimate Task Verification (Telegram Bot API getChatMember OR flag pending for admin review)
const taskVerifySchema = z.object({
  taskId: z.string().min(1).max(128),
  category: z.enum(['telegram', 'youtube', 'social', 'custom']),
  verificationMethod: z.enum(['admin_review', 'telegram_api']),
  telegramChatId: z.string().max(128).optional(),
  telegramUserId: z.string().max(64).optional(),
});

app.post('/api/tasks/verify', async (req, res) => {
  const parsed = taskVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ verified: false, error: 'Invalid verification request.' });
  }
  const { category, verificationMethod, telegramChatId, telegramUserId } = parsed.data;

  // Never blindly auto-approve on click!
  if (
    category === 'telegram' &&
    verificationMethod === 'telegram_api' &&
    telegramChatId &&
    telegramUserId &&
    process.env.TELEGRAM_BOT_TOKEN
  ) {
    try {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      const url = new URL(`https://api.telegram.org/bot${botToken}/getChatMember`);
      url.searchParams.set('chat_id', telegramChatId);
      url.searchParams.set('user_id', telegramUserId);
      const tgRes = await fetch(url.toString(), { method: 'GET' });
      const tgData = (await tgRes.json()) as {
        ok?: boolean;
        result?: { status?: string };
        description?: string;
      };
      const status = tgData.result?.status;
      if (tgData.ok && (status === 'member' || status === 'administrator' || status === 'creator')) {
        return res.json({
          verified: true,
          mode: 'telegram_api',
          status: 'approved',
          message: 'Membership verified via Telegram Bot API.',
        });
      }
      return res.json({
        verified: false,
        mode: 'telegram_api',
        status: 'pending',
        message: tgData.description || 'User is not yet a member of this channel/group.',
      });
    } catch {
      return res.json({
        verified: false,
        mode: 'admin_review',
        status: 'pending',
        message: 'Queued for admin review.',
      });
    }
  }

  return res.json({
    verified: false,
    mode: 'admin_review',
    status: 'pending',
    message: 'Submission recorded for admin review. Rewards are issued after verification.',
  });
});

// 4. TON Blockchain Transaction Verification via TON Center API
const tonVerifySchema = z.object({
  walletAddress: z.string().min(10).max(128),
  txHash: z.string().min(8).max(128).optional(),
});

app.post('/api/ton/verify-tx', async (req, res) => {
  const parsed = tonVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ verified: false, error: 'Invalid wallet or hash payload.' });
  }
  const { walletAddress, txHash } = parsed.data;
  if (!isValidTonAddress(walletAddress)) {
    return res.status(400).json({ verified: false, error: 'Invalid TON wallet address format.' });
  }

  const tonApiBase = (process.env.TONCENTER_API_URL || 'https://toncenter.com/api/v2').replace(
    /\/$/,
    ''
  );
  // Strict allowlist against SSRF
  const parsedBase = new URL(tonApiBase);
  if (
    parsedBase.protocol !== 'https:' ||
    (!parsedBase.hostname.endsWith('toncenter.com') &&
      !parsedBase.hostname.endsWith('tonapi.io'))
  ) {
    return res.status(500).json({ verified: false, error: 'Invalid TON RPC endpoint configuration.' });
  }

  const headers: Record<string, string> = {};
  if (process.env.TONCENTER_API_KEY) {
    headers['X-API-Key'] = process.env.TONCENTER_API_KEY;
  }

  try {
    const queryUrl = new URL(`${tonApiBase}/getTransactions`);
    queryUrl.searchParams.set('address', walletAddress);
    queryUrl.searchParams.set('limit', '10');
    const rpcRes = await fetch(queryUrl.toString(), { headers });
    const payload = (await rpcRes.json()) as {
      ok?: boolean;
      result?: Array<{
        transaction_id?: { hash?: string; lt?: string };
        utime?: number;
        in_msg?: { source?: string; destination?: string; value?: string };
      }>;
    };

    if (!payload.ok || !Array.isArray(payload.result)) {
      return res.status(502).json({
        verified: false,
        error: 'Unable to fetch transactions from TON Center right now.',
      });
    }

    if (txHash) {
      const match = payload.result.find((tx) => tx.transaction_id?.hash === txHash);
      return res.json({
        verified: Boolean(match),
        tx: match || null,
        message: match
          ? 'Transaction hash confirmed on TON blockchain.'
          : 'Transaction hash not found among recent wallet transactions.',
      });
    }

    return res.json({
      verified: true,
      recentCount: payload.result.length,
      transactions: payload.result.slice(0, 5).map((tx) => ({
        hash: tx.transaction_id?.hash || '',
        utime: tx.utime || 0,
        source: tx.in_msg?.source || '',
        destination: tx.in_msg?.destination || '',
        valueTon: tx.in_msg?.value ? Number(tx.in_msg.value) / 1e9 : 0,
      })),
    });
  } catch {
    return res.status(502).json({
      verified: false,
      error: 'TON blockchain verification service temporarily unreachable.',
    });
  }
});

// 5. Admin TOTP 2FA Setup & Verification (RFC 6238)
app.post('/api/admin/totp/setup', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 120) : 'admin';
  const secret = generateBase32Secret(20);
  const issuer = 'VoltCoin Admin';
  const otpauthUrl = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(
    email
  )}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
  res.json({ secret, otpauthUrl });
});

const totpVerifySchema = z.object({
  secret: z.string().min(16).max(128),
  token: z.string().regex(/^\d{6}$/),
});

app.post('/api/admin/totp/verify', (req, res) => {
  const parsed = totpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ valid: false, error: 'Enter a valid 6-digit authenticator code.' });
  }
  const valid = verifyTotp(parsed.data.secret, parsed.data.token);
  res.json({ valid });
});

// 6. Telegram Bot Notification Dispatcher
const notifySchema = z.object({
  telegramUserId: z.string().min(1).max(64),
  message: z.string().min(1).max(1000),
});

app.post('/api/notifications/telegram', async (req, res) => {
  const parsed = notifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ sent: false, error: 'Invalid notification payload.' });
  }
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    return res.status(202).json({
      sent: false,
      configured: false,
      message: 'Notification queued. Add TELEGRAM_BOT_TOKEN in Secrets to dispatch live Telegram messages.',
    });
  }
  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: parsed.data.telegramUserId,
        text: parsed.data.message,
      }),
    });
    const tgJson = (await tgRes.json()) as { ok?: boolean; description?: string };
    return res.json({
      sent: Boolean(tgJson.ok),
      message: tgJson.ok ? 'Telegram notification sent.' : tgJson.description || 'Failed to deliver.',
    });
  } catch {
    return res.status(502).json({ sent: false, error: 'Failed to contact Telegram Bot API.' });
  }
});

// Vite dev middleware or static dist serving
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VoltCoin server running on http://localhost:${PORT}`);
  });
}

startServer();
