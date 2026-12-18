const crypto = require('crypto');
const { redis } = require('./redis');

const SESSION_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const INDEX_KEY = 'ludo:sessions:index';

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function assertRedis() {
  if (!redis) {
    throw new Error('UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN are not configured');
  }
}

function sessionKey(tokenHash) {
  return `ludo:sess:${tokenHash}`;
}

async function createSession(player, meta = {}) {
  assertRedis();
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const now = Date.now();
  const session = {
    playerId: Number(player.id),
    name: String(player.name || ''),
    createdAt: now,
    expiresAt: now + SESSION_TTL_SECONDS * 1000,
    lastSeenAt: now,
    ip: meta.ip || null,
    userAgent: meta.userAgent || null
  };
  await Promise.all([
    redis.set(sessionKey(tokenHash), session, { ex: SESSION_TTL_SECONDS }),
    redis.sadd(INDEX_KEY, `${session.playerId}:${tokenHash}`)
  ]);
  return { token, session };
}

async function getSession(token) {
  if (!token || !redis) return null;
  const tokenHash = hashToken(token);
  const session = await redis.get(sessionKey(tokenHash));
  if (!session) return null;
  if (!session.expiresAt || Date.now() > Number(session.expiresAt)) {
    await revokeSession(token).catch(() => {});
    return null;
  }
  return session;
}

async function touchSession(token) {
  if (!token || !redis) return;
  const tokenHash = hashToken(token);
  const session = await redis.get(sessionKey(tokenHash));
  if (!session) return;
  session.lastSeenAt = Date.now();
  await redis.set(sessionKey(tokenHash), session, { ex: SESSION_TTL_SECONDS });
}

async function revokeSession(token) {
  if (!token || !redis) return;
  const tokenHash = hashToken(token);
  const session = await redis.get(sessionKey(tokenHash)).catch(() => null);
  await redis.del(sessionKey(tokenHash));
  if (session) await redis.srem(INDEX_KEY, `${session.playerId}:${tokenHash}`);
}

async function revokeAllSessions(playerId) {
  if (!redis) return 0;
  const members = await redis.smembers(INDEX_KEY) || [];
  const prefix = `${Number(playerId)}:`;
  const mine = members.filter(m => String(m).startsWith(prefix));
  if (mine.length === 0) return 0;
  const keys = mine.map(m => sessionKey(String(m).slice(prefix.length)));
  await Promise.all([
    redis.del(...keys),
    redis.srem(INDEX_KEY, ...mine)
  ]);
  return mine.length;
}

module.exports = {
  SESSION_TTL_SECONDS,
  createSession,
  getSession,
  touchSession,
  revokeSession,
  revokeAllSessions
};
