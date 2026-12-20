import { metric } from '@vercel/functions';
import {
  isValidDeviceId,
  isValidTelegramChatId,
  isValidTelegramBotToken,
  maskChatId,
} from '../../lib/validate.js';
import {
  isSharedTelegramConfigured,
  sendTelegramMessage,
} from '../../lib/telegram.js';
import {
  isStorageConfigured,
  emptyDevice,
  readDevice,
  writeDevice,
  deleteDevice,
} from '../../lib/store.js';
import { json, readJsonBody } from '../../lib/http.js';

function friendlyTelegramError(res) {
  const desc = String(res.error || '');
  if (/chat not found/i.test(desc)) {
    return 'Chat not found — open your bot in Telegram and send /start first.';
  }
  if (/bot was blocked/i.test(desc)) {
    return 'Bot is blocked by that chat — unblock it in Telegram and try again.';
  }
  if (res.statusCode === 401 || /unauthorized/i.test(desc)) {
    return 'Invalid bot token — double-check the token from @BotFather.';
  }
  return desc || 'Could not send Telegram verification message.';
}

export async function POST(request) {
  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }

  const body = await readJsonBody(request);
  const deviceId = body?.deviceId;
  const chatId = typeof body?.chatId === 'string' ? body.chatId.trim() : '';
  const botToken = typeof body?.botToken === 'string' ? body.botToken.trim() : '';

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }
  if (!isValidTelegramChatId(chatId)) {
    return json({ error: 'Enter a valid Telegram Chat ID (numeric ID or @username).' }, 400);
  }

  let tokenToUse = '';
  let mode = 'custom';

  if (botToken) {
    if (!isValidTelegramBotToken(botToken)) {
      return json({ error: 'Enter a valid bot token from @BotFather.' }, 400);
    }
    tokenToUse = botToken;
    mode = 'custom';
  } else if (isSharedTelegramConfigured()) {
    tokenToUse = process.env.TELEGRAM_BOT_TOKEN;
    mode = 'shared';
  } else {
    return json({ error: 'Enter a bot token from @BotFather.' }, 400);
  }

  const verify = await sendTelegramMessage(
    tokenToUse,
    chatId,
    "<b>Gitracker connected</b>\nYou'll get notified every 15 minutes when tracked GitHub repositories publish a new release."
  );

  if (!verify.ok) {
    metric('gitracker.telegram.connected', 1, { outcome: 'error' });
    return json({ error: friendlyTelegramError(verify) }, verify.revoked ? 401 : 400);
  }

  try {
    const doc = (await readDevice(deviceId)) || emptyDevice(deviceId);
    doc.telegram = {
      chatId,
      ...(mode === 'custom' ? { botToken } : {}),
      mode,
      connectedAt: new Date().toISOString(),
    };
    await writeDevice(deviceId, doc);
    metric('gitracker.telegram.connected', 1, { outcome: 'success' });

    return json({
      ok: true,
      telegram: {
        connected: true,
        mode,
        chatLabel: maskChatId(chatId),
      },
    });
  } catch (err) {
    metric('gitracker.telegram.connected', 1, { outcome: 'error' });
    console.error('POST /api/telegram/connect failed:', err);
    return json({ error: 'Failed to save Telegram settings.' }, 500);
  }
}

export async function DELETE(request) {
  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }

  const url = new URL(request.url);
  let deviceId = url.searchParams.get('deviceId') || '';
  if (!deviceId) {
    const body = await readJsonBody(request);
    deviceId = body?.deviceId || '';
  }

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }

  try {
    const doc = await readDevice(deviceId);
    if (!doc) {
      return json({ ok: true, telegram: { connected: false } });
    }

    if (doc.telegram) {
      doc.telegram = null;
      if (doc.repos.length === 0 && doc.subscriptions.length === 0) {
        await deleteDevice(deviceId);
      } else {
        await writeDevice(deviceId, doc);
      }
    }

    return json({ ok: true, telegram: { connected: false } });
  } catch (err) {
    console.error('DELETE /api/telegram/connect failed:', err);
    return json({ error: 'Failed to disconnect Telegram.' }, 500);
  }
}
