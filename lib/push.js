import webpush from 'web-push';

let configuredSignature = null;

export function isPushConfigured() {
  return Boolean(
    process.env.VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY &&
      process.env.VAPID_SUBJECT
  );
}

function ensureConfigured() {
  if (!isPushConfigured()) {
    throw new Error('Web Push VAPID environment variables are not configured');
  }
  const sig = `${process.env.VAPID_SUBJECT}|${process.env.VAPID_PUBLIC_KEY}`;
  if (configuredSignature !== sig) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT,
      process.env.VAPID_PUBLIC_KEY,
      process.env.VAPID_PRIVATE_KEY
    );
    configuredSignature = sig;
  }
}

export async function sendPushNotification(subscription, payload) {
  ensureConfigured();
  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: 86400,
    });
    return { ok: true };
  } catch (err) {
    const statusCode = err?.statusCode || 0;
    const expired = statusCode === 404 || statusCode === 410;
    return {
      ok: false,
      expired,
      statusCode,
      error: err?.message || 'Push send failed',
    };
  }
}
