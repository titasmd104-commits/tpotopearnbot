/**
 * VoltCoin Telegram Bot Worker
 * Run separately with: npx tsx bot/telegram-bot.ts
 * Requires TELEGRAM_BOT_TOKEN and TELEGRAM_WEBAPP_URL in environment.
 */
import dotenv from 'dotenv';
dotenv.config();

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const WEBAPP_URL = process.env.TELEGRAM_WEBAPP_URL || process.env.APP_URL || 'http://localhost:3000';

if (!BOT_TOKEN) {
  console.error('Missing TELEGRAM_BOT_TOKEN in environment.');
  process.exit(1);
}

const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

async function tgCall<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${API_BASE}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.json()) as T;
}

interface TgUpdate {
  update_id: number;
  message?: {
    chat: { id: number };
    from?: { id: number; first_name?: string; username?: string };
    text?: string;
  };
}

async function handleUpdate(update: TgUpdate) {
  const msg = update.message;
  if (!msg?.text) return;

  const chatId = msg.chat.id;
  const text = msg.text.trim();
  const firstName = msg.from?.first_name || 'Player';

  if (text.startsWith('/start')) {
    const parts = text.split(' ');
    const refCode = parts[1] ? parts[1].replace(/[^A-Za-z0-9]/g, '').toUpperCase() : '';
    const launchUrl = refCode ? `${WEBAPP_URL}/?ref=${refCode}` : WEBAPP_URL;

    await tgCall('sendMessage', {
      chat_id: chatId,
      text:
        `Welcome to VoltCoin, ${firstName}.\n\n` +
        `Tap to earn VLT tokens, complete verified missions, invite friends, and withdraw directly to your TON wallet.` +
        (refCode ? `\n\nReferral code attached: ${refCode}` : ''),
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: 'Play VoltCoin',
              web_app: { url: launchUrl },
            },
          ],
          [
            {
              text: 'Verify Daily Tasks',
              web_app: { url: `${WEBAPP_URL}/?tab=tasks` },
            },
          ],
        ],
      },
    });
    return;
  }

  if (text === '/help') {
    await tgCall('sendMessage', {
      chat_id: chatId,
      text: 'Commands:\n/start — Open VoltCoin Mini App\n/help — Show commands',
    });
  }
}

async function poll() {
  let offset = 0;
  console.log('VoltCoin Telegram Bot polling started.');
  while (true) {
    try {
      const res = await tgCall<{ ok: boolean; result?: TgUpdate[] }>('getUpdates', {
        offset,
        timeout: 25,
      });
      if (res.ok && Array.isArray(res.result)) {
        for (const update of res.result) {
          offset = update.update_id + 1;
          await handleUpdate(update);
        }
      }
    } catch (err) {
      console.error('Bot polling error:', err);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

void poll();
