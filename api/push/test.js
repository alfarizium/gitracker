import { metric } from '@vercel/functions';
import { isValidDeviceId, isValidSubscription, sanitizeSubscription } from '../../lib/validate.js';
import { isStorageConfigured, readDevice, writeDevice } from '../../lib/store.js';
import { isPushConfigured, sendPushNotification } from '../../lib/push.js';
import { json, readJsonBody } from '../../lib/http.js';

export async function POST(request) {
  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }
  if (!isPushConfigured()) {
    return json({ error: 'Web Push is not configured on the server.' }, 503);
  }

  const body = await readJsonBody(request);
  const deviceId = body?.deviceId;
  const endpoint = body?.endpoint;

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }

  try {
    const doc = await readDevice(deviceId);
    let target = null;

    if (doc && typeof endpoint === 'string' && endpoint) {
      target = doc.subscriptions.find((s) => s.endpoint === endpoint) || null;
    } else if (doc && doc.subscriptions.length > 0 && !endpoint) {
      target = doc.subscriptions[doc.subscriptions.length - 1];
    } else if (body?.subscription && isValidSubscription(body.subscription)) {
      target = sanitizeSubscription(body.subscription);
    }

    if (!target) {
      return json({ error: 'No active push subscription found for this browser.' }, 404);
    }

    const result = await sendPushNotification(target, {
      title: 'Gitracker alerts active',
      body: 'Background checks run every 15 minutes and notify you on new releases.',
      url: '/',
      tag: 'gitracker-test',
    });

    if (!result.ok) {
      if (result.expired && doc) {
        doc.subscriptions = doc.subscriptions.filter((s) => s.endpoint !== target.endpoint);
        await writeDevice(deviceId, doc);
      }
      metric('gitracker.push.test', 1, { outcome: result.expired ? 'expired' : 'error' });
      return json(
        { error: result.expired ? 'Subscription expired. Re-enable alerts.' : 'Push delivery failed.' },
        result.expired ? 410 : 502
      );
    }

    metric('gitracker.push.test', 1, { outcome: 'success' });
    return json({ ok: true });
  } catch (err) {
    metric('gitracker.push.test', 1, { outcome: 'error' });
    console.error('POST /api/push/test failed:', err);
    return json({ error: 'Failed to send test notification.' }, 500);
  }
}
