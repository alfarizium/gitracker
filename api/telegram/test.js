import { metric } from '@vercel/functions';
import { isValidDeviceId } from '../../lib/validate.js';
import { resolveTelegramToken, sendTelegramMessage } from '../../lib/telegram.js';
import { isStorageConfigured, readDevice } from '../../lib/store.js';
import { json, readJsonBody } from '../../lib/http.js';

export async function POST(request) {
  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }

  const body = await readJsonBody(request);
  const deviceId = body?.deviceId;

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }

  try {
    const doc = await readDevice(deviceId);
    if (!doc?.telegram?.chatId) {
      return json({ error: 'Telegram is not connected for this list.' }, 404);
    }

    const token = resolveTelegramToken(doc.telegram);
    if (!token) {
      return json({ error: 'Telegram bot token is no longer available. Reconnect Telegram.' }, 400);
    }

    const res = await sendTelegramMessage(
      token,
      doc.telegram.chatId,
      '<b>Gitracker test alert</b>\nTelegram release notifications are working.'
    );

    if (!res.ok) {
      metric('gitracker.telegram.test', 1, { outcome: 'error' });
      return json({ error: res.error || 'Failed to send Telegram test alert.' }, res.revoked ? 401 : 502);
    }

    metric('gitracker.telegram.test', 1, { outcome: 'success' });
    return json({ ok: true });
  } catch (err) {
    metric('gitracker.telegram.test', 1, { outcome: 'error' });
    console.error('POST /api/telegram/test failed:', err);
    return json({ error: 'Failed to send Telegram test alert.' }, 500);
  }
}
