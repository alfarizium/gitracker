import { isValidDeviceId } from '../lib/validate.js';
import { isStorageConfigured, readDevice } from '../lib/store.js';
import { json } from '../lib/http.js';

export async function GET(request) {
  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }

  const url = new URL(request.url);
  const deviceId = url.searchParams.get('deviceId') || '';
  const endpoint = url.searchParams.get('endpoint') || '';

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }

  try {
    const doc = await readDevice(deviceId);
    if (!doc) {
      return json({
        deviceId,
        repos: [],
        pushCount: 0,
        subscribed: false,
        updatedAt: null,
      });
    }

    const subscribed = endpoint
      ? doc.subscriptions.some((s) => s.endpoint === endpoint)
      : false;

    return json({
      deviceId,
      repos: doc.repos,
      pushCount: doc.subscriptions.length,
      subscribed,
      updatedAt: doc.updatedAt,
    });
  } catch (err) {
    console.error('GET /api/state failed:', err);
    return json({ error: 'Failed to load tracked repositories.' }, 500);
  }
}
