import { metric } from '@vercel/functions';
import { isValidDeviceId } from '../../lib/validate.js';
import { isSharedTelegramConfigured, sendTelegramMessage } from '../../lib/telegram.js';
import { isStorageConfigured, emptyDevice, readDevice, writeDevice } from '../../lib/store.js';
import { json, readJsonBody } from '../../lib/http.js';

export async function POST(request) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (expectedSecret) {
    const provided = request.headers.get('x-telegram-bot-api-secret-token');
    if (provided !== expectedSecret) {
      return json({ error: 'Unauthorized' }, 401);
    }
  }

  if (!isStorageConfigured() || !isSharedTelegramConfigured()) {
    return json({ ok: true });
  }

  const body = await readJsonBody(request);
  const text = typeof body?.message?.text === 'string' ? body.message.text.trim() : '';
  const chatId = body?.message?.chat?.id;

  const match = text.match(/^\/start\s+([a-zA-Z0-9_-]{16,64})$/);
  if (!match || chatId === undefined || chatId === null) {
    return json({ ok: true });
  }

  const deviceId = match[1];
  if (!isValidDeviceId(deviceId)) {
    return json({ ok: true });
  }

  const chatIdStr = String(chatId);

  try {
    const doc = (await readDevice(deviceId)) || emptyDevice(deviceId);
    doc.telegram = {
      chatId: chatIdStr,
      mode: 'shared',
      connectedAt: new Date().toISOString(),
    };
    await writeDevice(deviceId, doc);

    await sendTelegramMessage(
      process.env.TELEGRAM_BOT_TOKEN,
      chatIdStr,
      "<b>Gitracker connected</b>\nYou'll get notified every 15 minutes when tracked GitHub repositories publish a new release."
    );
    metric('gitracker.telegram.connected', 1, { outcome: 'success' });
  } catch (err) {
    metric('gitracker.telegram.connected', 1, { outcome: 'error' });
    console.error('POST /api/telegram/webhook failed:', err);
  }

  return json({ ok: true });
}
