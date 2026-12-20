import { isStorageConfigured } from '../lib/store.js';
import { isPushConfigured } from '../lib/push.js';
import { isSharedTelegramConfigured, getSharedBotUsername } from '../lib/telegram.js';
import { json } from '../lib/http.js';

export async function GET() {
  return json({
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
    pushReady: isPushConfigured(),
    storageReady: isStorageConfigured(),
    telegramSharedReady: isSharedTelegramConfigured(),
    telegramBotUsername: getSharedBotUsername(),
    intervalMinutes: 15,
  });
}
