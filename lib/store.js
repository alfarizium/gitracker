import { put, get, list, del } from '@vercel/blob';

const DEVICE_PREFIX = 'devices/';

export function isStorageConfigured() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

export function deviceKey(deviceId) {
  return `${DEVICE_PREFIX}${deviceId}.json`;
}

export function emptyDevice(deviceId) {
  return {
    deviceId,
    repos: [],
    subscriptions: [],
    telegram: null,
    updatedAt: new Date().toISOString(),
  };
}

export async function readDevice(deviceId) {
  try {
    const result = await get(deviceKey(deviceId), {
      access: 'private',
      useCache: false,
    });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return null;
    }
    const data = await new Response(result.stream).json();
    if (!data || typeof data !== 'object') return null;
    return {
      deviceId,
      repos: Array.isArray(data.repos) ? data.repos : [],
      subscriptions: Array.isArray(data.subscriptions) ? data.subscriptions : [],
      telegram: data.telegram && typeof data.telegram === 'object' ? data.telegram : null,
      updatedAt: data.updatedAt || null,
    };
  } catch (err) {
    const msg = String(err?.message || '');
    const name = String(err?.name || '');
    if (
      name === 'BlobNotFoundError' ||
      err?.status === 404 ||
      err?.statusCode === 404 ||
      /not\s*found/i.test(msg)
    ) {
      return null;
    }
    throw err;
  }
}

export async function writeDevice(deviceId, doc) {
  const payload = {
    deviceId,
    repos: Array.isArray(doc.repos) ? doc.repos : [],
    subscriptions: Array.isArray(doc.subscriptions) ? doc.subscriptions : [],
    telegram: doc.telegram && typeof doc.telegram === 'object' ? doc.telegram : null,
    updatedAt: new Date().toISOString(),
  };
  await put(deviceKey(deviceId), JSON.stringify(payload), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
  });
  return payload;
}

export async function deleteDevice(deviceId) {
  try {
    await del(deviceKey(deviceId));
  } catch (err) {
    console.error('deleteDevice failed:', err?.message || err);
  }
}

export async function listAllDeviceBlobs() {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: DEVICE_PREFIX, cursor });
    for (const blob of page.blobs || []) {
      blobs.push(blob);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

export function extractDeviceIdFromKey(pathname) {
  if (typeof pathname !== 'string') return null;
  if (!pathname.startsWith(DEVICE_PREFIX) || !pathname.endsWith('.json')) return null;
  return pathname.slice(DEVICE_PREFIX.length, -'.json'.length);
}
