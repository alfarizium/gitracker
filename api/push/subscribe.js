import { metric } from '@vercel/functions';
import {
  isValidDeviceId,
  isValidSubscription,
  sanitizeSubscription,
} from '../../lib/validate.js';
import {
  isStorageConfigured,
  emptyDevice,
  readDevice,
  writeDevice,
  deleteDevice,
} from '../../lib/store.js';
import { json, readJsonBody } from '../../lib/http.js';

const MAX_SUBSCRIPTIONS = 5;

export async function POST(request) {
  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }

  const body = await readJsonBody(request);
  const deviceId = body?.deviceId;
  const subscription = body?.subscription;

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }
  if (!isValidSubscription(subscription)) {
    return json({ error: 'Invalid push subscription.' }, 400);
  }

  try {
    const doc = (await readDevice(deviceId)) || emptyDevice(deviceId);
    const clean = sanitizeSubscription(subscription);
    const existingIdx = doc.subscriptions.findIndex((s) => s.endpoint === clean.endpoint);

    if (existingIdx >= 0) {
      doc.subscriptions[existingIdx] = clean;
    } else {
      doc.subscriptions.push(clean);
      if (doc.subscriptions.length > MAX_SUBSCRIPTIONS) {
        doc.subscriptions = doc.subscriptions.slice(-MAX_SUBSCRIPTIONS);
      }
    }

    await writeDevice(deviceId, doc);
    metric('gitracker.push.subscribed', 1, { outcome: 'success' });

    return json({ ok: true, pushCount: doc.subscriptions.length });
  } catch (err) {
    metric('gitracker.push.subscribed', 1, { outcome: 'error' });
    console.error('POST /api/push/subscribe failed:', err);
    return json({ error: 'Failed to save push subscription.' }, 500);
  }
}

export async function DELETE(request) {
  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }

  const body = await readJsonBody(request);
  const deviceId = body?.deviceId;
  const endpoint = body?.endpoint;

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }
  if (typeof endpoint !== 'string' || !endpoint) {
    return json({ error: 'Missing endpoint.' }, 400);
  }

  try {
    const doc = await readDevice(deviceId);
    if (!doc) return json({ ok: true, pushCount: 0 });

    const before = doc.subscriptions.length;
    doc.subscriptions = doc.subscriptions.filter((s) => s.endpoint !== endpoint);

    if (doc.subscriptions.length !== before) {
      if (doc.repos.length === 0 && doc.subscriptions.length === 0 && !doc.telegram) {
        await deleteDevice(deviceId);
      } else {
        await writeDevice(deviceId, doc);
      }
    }

    return json({ ok: true, pushCount: doc.subscriptions.length });
  } catch (err) {
    console.error('DELETE /api/push/subscribe failed:', err);
    return json({ error: 'Failed to remove push subscription.' }, 500);
  }
}
