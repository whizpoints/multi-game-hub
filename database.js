const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { turso } = require('./lib/turso');

// ---------------------------------------------------------------------------
// Schema (Turso / libSQL). Sync helper functions below read from an in-memory
// cache that is hydrated by initDb(); writes are sent to Turso immediately.
// This keeps the live game hot-path fast while making Turso the source of truth.
// ---------------------------------------------------------------------------
const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL COLLATE NOCASE,
    pin_hash TEXT,
    legacy_pin_hash TEXT,
    must_reset_pin INTEGER DEFAULT 0,
    pin_updated_at DATETIME,
    reset_token_hash TEXT,
    reset_expires_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS stats (
    player_id INTEGER PRIMARY KEY,
    games_played INTEGER DEFAULT 0,
    games_won INTEGER DEFAULT 0,
    kills INTEGER DEFAULT 0,
    tokens_home INTEGER DEFAULT 0,
    FOREIGN KEY(player_id) REFERENCES players(id)
  )`,
  `CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date DATETIME DEFAULT CURRENT_TIMESTAMP,
    players_json TEXT,
    winner_name TEXT,
    game_type TEXT DEFAULT 'Ludo',
    duration_seconds INTEGER DEFAULT 0,
    details_json TEXT DEFAULT '{}'
  )`,
  `CREATE TABLE IF NOT EXISTS migration_meta (
    key TEXT PRIMARY KEY,
    value TEXT
  )`
];

const MIGRATIONS = [
  "ALTER TABLE players ADD COLUMN pin_hash TEXT",
  "ALTER TABLE players ADD COLUMN legacy_pin_hash TEXT",
  "ALTER TABLE players ADD COLUMN must_reset_pin INTEGER DEFAULT 0",
  "ALTER TABLE players ADD COLUMN pin_updated_at DATETIME",
  "ALTER TABLE players ADD COLUMN reset_token_hash TEXT",
  "ALTER TABLE players ADD COLUMN reset_expires_at DATETIME",
  "ALTER TABLE matches ADD COLUMN game_type TEXT DEFAULT 'Ludo'",
  "ALTER TABLE matches ADD COLUMN duration_seconds INTEGER DEFAULT 0",
  "ALTER TABLE matches ADD COLUMN details_json TEXT DEFAULT '{}'"
];

let playersCache = [];
let statsCache = new Map();
let matchesCache = [];
let initialized = false;
let initPromise = null;

function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizePlayer(row) {
  return {
    id: toNumber(row.id),
    name: String(row.name || ''),
    pin_hash: row.pin_hash || null,
    legacy_pin_hash: row.legacy_pin_hash || null,
    must_reset_pin: toNumber(row.must_reset_pin) === 1,
    pin_updated_at: row.pin_updated_at || null,
    reset_token_hash: row.reset_token_hash || null,
    reset_expires_at: row.reset_expires_at ? toNumber(row.reset_expires_at) : null,
    created_at: row.created_at || null
  };
}

function normalizeStats(row) {
  return {
    player_id: toNumber(row.player_id),
    games_played: toNumber(row.games_played),
    games_won: toNumber(row.games_won),
    kills: toNumber(row.kills),
    tokens_home: toNumber(row.tokens_home)
  };
}

function normalizeMatch(row) {
  return {
    id: toNumber(row.id),
    date: row.date || new Date().toISOString(),
    players_json: row.players_json || '[]',
    winner_name: row.winner_name || '',
    game_type: row.game_type || 'Ludo',
    duration_seconds: toNumber(row.duration_seconds),
    details_json: row.details_json || '{}'
  };
}

async function refreshCaches() {
  const [players, stats, matches] = await Promise.all([
    turso.execute('SELECT * FROM players'),
    turso.execute('SELECT * FROM stats'),
    turso.execute('SELECT * FROM matches')
  ]);
  playersCache = players.rows.map(normalizePlayer);
  statsCache = new Map(stats.rows.map(row => {
    const s = normalizeStats(row);
    return [s.player_id, s];
  }));
  matchesCache = matches.rows.map(normalizeMatch);
}

async function initDb() {
  if (initialized) return;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    for (const sql of SCHEMA_STATEMENTS) {
      await turso.execute(sql);
    }
    for (const sql of MIGRATIONS) {
      try { await turso.execute(sql); } catch (_) { /* column already exists */ }
    }
    await refreshCaches();
    initialized = true;
    console.log(`[DB] Turso ready: ${playersCache.length} players, ${matchesCache.length} matches`);
  })();
  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

function fireAndForget(sql, args = []) {
  turso.execute({ sql, args }).catch(err => console.error('[DB WRITE ERROR]', err.message));
}

function findPlayerByName(name) {
  if (!name) return null;
  const lower = String(name).trim().toLowerCase();
  return playersCache.find(p => p.name.toLowerCase() === lower) || null;
}

function findPlayerById(id) {
  return playersCache.find(p => p.id === toNumber(id)) || null;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// ---------------------------------------------------------------------------
// Async auth functions (new secure flow)
// ---------------------------------------------------------------------------

async function createPlayer(name, pin) {
  await initDb();
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Name is required');
  if (findPlayerByName(cleanName)) throw new Error('NAME_TAKEN');

  const pinHash = await bcrypt.hash(String(pin || ''), 10);
  const now = new Date().toISOString();
  const result = await turso.execute({
    sql: `INSERT INTO players (name, pin_hash, must_reset_pin, pin_updated_at, created_at)
          VALUES (?, ?, 0, ?, ?)`,
    args: [cleanName, pinHash, now, now]
  });
  const id = toNumber(result.lastInsertRowid);
  await turso.execute({ sql: 'INSERT INTO stats (player_id) VALUES (?)', args: [id] });

  const player = normalizePlayer({ id, name: cleanName, pin_hash: pinHash, must_reset_pin: 0, pin_updated_at: now, created_at: now });
  playersCache.push(player);
  statsCache.set(id, { player_id: id, games_played: 0, games_won: 0, kills: 0, tokens_home: 0 });
  return { id, name: cleanName };
}

async function loginPlayerWithReset(name, pin) {
  await initDb();
  const player = findPlayerByName(name);
  if (!player) return { status: 'INVALID' };

  if (player.must_reset_pin || !player.pin_hash) {
    if (player.legacy_pin_hash && await bcrypt.compare(String(pin || ''), player.legacy_pin_hash)) {
      const resetToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = hashToken(resetToken);
      const expiresAt = Date.now() + 10 * 60 * 1000;
      await turso.execute({
        sql: 'UPDATE players SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?',
        args: [tokenHash, expiresAt, player.id]
      });
      player.reset_token_hash = tokenHash;
      player.reset_expires_at = expiresAt;
      return { status: 'RESET_REQUIRED', player: { id: player.id, name: player.name }, resetToken };
    }
    return { status: 'INVALID' };
  }

  if (!(await bcrypt.compare(String(pin || ''), player.pin_hash))) return { status: 'INVALID' };
  return { status: 'OK', player: { id: player.id, name: player.name } };
}

async function setNewPin(resetToken, newPin) {
  await initDb();
  const pin = String(newPin || '').trim();
  if (!/^\d{4}$/.test(pin)) throw new Error('PIN must be exactly 4 digits');

  const tokenHash = hashToken(String(resetToken || ''));
  const player = playersCache.find(p => p.reset_token_hash && p.reset_token_hash === tokenHash);
  if (!player) throw new Error('INVALID_RESET_TOKEN');
  if (!player.reset_expires_at || Date.now() > player.reset_expires_at) throw new Error('RESET_TOKEN_EXPIRED');

  const pinHash = await bcrypt.hash(pin, 10);
  const now = new Date().toISOString();
  await turso.execute({
    sql: `UPDATE players
          SET pin_hash = ?, legacy_pin_hash = NULL, must_reset_pin = 0,
              pin_updated_at = ?, reset_token_hash = NULL, reset_expires_at = NULL
          WHERE id = ?`,
    args: [pinHash, now, player.id]
  });

  player.pin_hash = pinHash;
  player.legacy_pin_hash = null;
  player.must_reset_pin = false;
  player.pin_updated_at = now;
  player.reset_token_hash = null;
  player.reset_expires_at = null;
  return { id: player.id, name: player.name };
}

async function resetAllPins() {
  await initDb();
  const now = new Date().toISOString();
  await turso.execute({
    sql: `UPDATE players
          SET legacy_pin_hash = COALESCE(legacy_pin_hash, pin_hash),
              pin_hash = NULL,
              must_reset_pin = 1,
              reset_token_hash = NULL,
              reset_expires_at = NULL`
  });
  for (const p of playersCache) {
    p.legacy_pin_hash = p.legacy_pin_hash || p.pin_hash;
    p.pin_hash = null;
    p.must_reset_pin = true;
    p.reset_token_hash = null;
    p.reset_expires_at = null;
    p.pin_updated_at = now;
  }
  return playersCache.length;
}

// ---------------------------------------------------------------------------
// Legacy sync compatibility API used by the game engine / leaderboards
// ---------------------------------------------------------------------------

function registerPlayer(name, pin) {
  const cleanName = String(name || '').trim();
  const existing = findPlayerByName(cleanName);
  if (existing) throw new Error('Name already taken');
  const id = Math.max(0, ...playersCache.map(p => p.id)) + 1;
  const now = new Date().toISOString();
  const rawPin = String(pin || '');
  const hasRealPin = /^\d{4}$/.test(rawPin);
  const pinValue = hasRealPin ? rawPin : crypto.randomBytes(24).toString('base64url');
  const pinHash = bcrypt.hashSync(pinValue, 10);
  const mustReset = hasRealPin ? 0 : 1;
  const player = normalizePlayer({ id, name: cleanName, pin_hash: hasRealPin ? pinHash : null, legacy_pin_hash: hasRealPin ? null : pinHash, must_reset_pin: mustReset, pin_updated_at: now, created_at: now });
  playersCache.push(player);
  statsCache.set(id, { player_id: id, games_played: 0, games_won: 0, kills: 0, tokens_home: 0 });
  fireAndForget(
    'INSERT INTO players (id, name, pin_hash, legacy_pin_hash, must_reset_pin, pin_updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, cleanName, hasRealPin ? pinHash : null, hasRealPin ? null : pinHash, mustReset ? 1 : 0, now, now]
  );
  fireAndForget('INSERT INTO stats (player_id) VALUES (?)', [id]);
  return { id, name: cleanName };
}

function loginPlayer(name, pin) {
  const player = findPlayerByName(name);
  if (!player || !player.pin_hash) return null;
  return bcrypt.compareSync(String(pin || ''), player.pin_hash) ? { id: player.id, name: player.name } : null;
}

function getPlayerStats(playerId) {
  return statsCache.get(toNumber(playerId)) || null;
}

function incrementStat(playerId, statName, amount = 1) {
  const allowedStats = ['games_played', 'games_won', 'kills', 'tokens_home'];
  if (!allowedStats.includes(statName)) throw new Error('Invalid stat name: ' + statName);
  const id = toNumber(playerId);
  const stats = statsCache.get(id) || { player_id: id, games_played: 0, games_won: 0, kills: 0, tokens_home: 0 };
  stats[statName] = toNumber(stats[statName]) + toNumber(amount);
  statsCache.set(id, stats);
  fireAndForget(`UPDATE stats SET ${statName} = ${statName} + ? WHERE player_id = ?`, [toNumber(amount), id]);
}

// PUBG-style tiers & badges
function calculateTierAndBadges(p) {
  const gamesWon = p.gamesWon || 0;
  const gamesPlayed = p.gamesPlayed || 0;
  const kills = p.kills || 0;
  const tokensHome = p.tokensHome || 0;
  const score = (gamesWon * 100) + (tokensHome * 10) + (kills * 5) + (gamesPlayed * 5);
  const winRate = gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 100) : 0;

  let tier = 'BRONZE';
  let tierTitle = 'Bronze Cadet';
  let tierClass = 'tier-bronze';
  let tierIcon = 'BRONZE';
  let tierColor = '#b45309';
  let rankClass = 'D';

  if (score >= 2500 || gamesWon >= 15) {
    tier = 'CONQUEROR'; tierTitle = 'Conqueror'; tierClass = 'tier-conqueror'; tierIcon = 'CONQUEROR'; tierColor = '#ef4444'; rankClass = 'S++';
  } else if (score >= 1700 || gamesWon >= 10) {
    tier = 'ACE'; tierTitle = 'Ace Master'; tierClass = 'tier-ace'; tierIcon = 'ACE'; tierColor = '#f59e0b'; rankClass = 'S';
  } else if (score >= 1100 || gamesWon >= 6) {
    tier = 'CROWN'; tierTitle = 'Crown Elite'; tierClass = 'tier-crown'; tierIcon = 'CROWN'; tierColor = '#a855f7'; rankClass = 'A';
  } else if (score >= 600 || gamesWon >= 3) {
    tier = 'DIAMOND'; tierTitle = 'Diamond Pro'; tierClass = 'tier-diamond'; tierIcon = 'DIAMOND'; tierColor = '#38bdf8'; rankClass = 'B';
  } else if (score >= 300 || gamesWon >= 2) {
    tier = 'PLATINUM'; tierTitle = 'Platinum Veteran'; tierClass = 'tier-platinum'; tierIcon = 'PLATINUM'; tierColor = '#10b981'; rankClass = 'C';
  } else if (score >= 150 || gamesWon >= 1) {
    tier = 'GOLD'; tierTitle = 'Gold Challenger'; tierClass = 'tier-gold'; tierIcon = 'GOLD'; tierColor = '#eab308'; rankClass = 'C';
  } else if (score >= 50) {
    tier = 'SILVER'; tierTitle = 'Silver Scout'; tierClass = 'tier-silver'; tierIcon = 'SILVER'; tierColor = '#94a3b8'; rankClass = 'D';
  }

  const badges = [];
  const verified = (gamesPlayed >= 2 || gamesWon >= 1 || p.name === 'Josphat' || p.name === 'Frank');
  if (verified) badges.push({ id: 'verified', label: 'VERIFIED PRO', icon: 'PRO', color: '#38bdf8' });
  if (gamesWon >= 5) badges.push({ id: 'mvp', label: 'ARENA MVP', icon: 'MVP', color: '#eab308' });
  if (kills >= 10) badges.push({ id: 'sniper', label: 'SHARPSHOOTER', icon: 'SNIPER', color: '#ef4444' });
  if (tokensHome >= 10) badges.push({ id: 'striker', label: 'GOAL STRIKER', icon: 'STRIKER', color: '#10b981' });
  if (gamesPlayed >= 10) badges.push({ id: 'veteran', label: 'VETERAN', icon: 'VET', color: '#a855f7' });

  return { ...p, score, winRate, rankClass, tier, tierTitle, tierClass, tierIcon, tierColor, verified, badges };
}

function playerWithStats(p) {
  const s = getPlayerStats(p.id) || {};
  return {
    playerId: p.id,
    name: p.name,
    gamesWon: toNumber(s.games_won),
    gamesPlayed: toNumber(s.games_played),
    kills: toNumber(s.kills),
    tokensHome: toNumber(s.tokens_home)
  };
}

function rankedPlayers(limit) {
  const list = playersCache.map(playerWithStats);
  list.sort((a, b) => b.gamesWon - a.gamesWon || b.tokensHome - a.tokensHome || b.kills - a.kills);
  return limit ? list.slice(0, limit) : list;
}

function getLeaderboard() {
  return rankedPlayers(25).map(calculateTierAndBadges);
}

function getAllPlayersWithStats() {
  const list = playersCache.map(playerWithStats);
  list.sort((a, b) => a.name.localeCompare(b.name));
  return list.map(calculateTierAndBadges);
}

function getTopChampions(limit = 5) {
  const ludoTop = rankedPlayers(limit).map(calculateTierAndBadges);

  const wins = new Map();
  for (const m of matchesCache) {
    if (m.game_type !== 'Monopoly' || !m.winner_name || m.winner_name === 'Draw') continue;
    wins.set(m.winner_name, (wins.get(m.winner_name) || 0) + 1);
  }
  let monopolyWinners = [...wins.entries()]
    .map(([name, w]) => ({ name, wins: w }))
    .sort((a, b) => b.wins - a.wins)
    .slice(0, limit);
  if (monopolyWinners.length === 0) monopolyWinners = ludoTop.map(p => ({ name: p.name, wins: p.gamesWon }));

  const monopolyTop = monopolyWinners.map((w, idx) => {
    const playerRow = findPlayerByName(w.name);
    let fullStats = playerRow ? getPlayerStats(playerRow.id) : null;
    return calculateTierAndBadges({
      playerId: playerRow ? playerRow.id : ('m_' + idx),
      name: w.name,
      gamesWon: w.wins,
      gamesPlayed: fullStats ? toNumber(fullStats.games_played) : (w.wins + 1),
      kills: fullStats ? toNumber(fullStats.kills) : 0,
      tokensHome: fullStats ? toNumber(fullStats.tokens_home) : 0
    });
  });

  return { ludoTop, monopolyTop };
}

function deletePlayer(playerId) {
  const id = toNumber(playerId);
  playersCache = playersCache.filter(p => p.id !== id);
  statsCache.delete(id);
  fireAndForget('DELETE FROM stats WHERE player_id = ?', [id]);
  fireAndForget('DELETE FROM players WHERE id = ?', [id]);
}

function addMatchResult(playersArr, winnerName, gameType = 'Ludo', durationSeconds = 0, details = {}) {
  const row = normalizeMatch({
    id: Math.max(0, ...matchesCache.map(m => m.id)) + 1,
    date: new Date().toISOString(),
    players_json: JSON.stringify(playersArr || []),
    winner_name: winnerName || '',
    game_type: gameType || 'Ludo',
    duration_seconds: durationSeconds || 0,
    details_json: JSON.stringify(details || {})
  });
  matchesCache.push(row);
  fireAndForget(
    'INSERT INTO matches (id, date, players_json, winner_name, game_type, duration_seconds, details_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [row.id, row.date, row.players_json, row.winner_name, row.game_type, row.duration_seconds, row.details_json]
  );
}

function sortedMatches() {
  return [...matchesCache].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function hydrateMatch(row, idx, rows) {
  let streak = 1;
  if (row.winner_name && row.winner_name !== 'Draw') {
    for (let j = idx + 1; j < rows.length; j++) {
      if (rows[j].winner_name && String(rows[j].winner_name).toLowerCase() === String(row.winner_name).toLowerCase()) streak++;
      else break;
    }
  }
  let details = {};
  let players = [];
  try { details = JSON.parse(row.details_json || '{}'); } catch (_) {}
  try { players = JSON.parse(row.players_json || '[]'); } catch (_) {}
  return {
    ...row,
    streak,
    gameType: row.game_type || 'Ludo',
    durationSeconds: toNumber(row.duration_seconds),
    details,
    players
  };
}

function getRecentMatches(limit = 15) {
  const rows = sortedMatches().slice(0, limit);
  return rows.map((row, idx) => hydrateMatch(row, idx, rows));
}

function getMatchDetails(matchId) {
  const row = matchesCache.find(m => m.id === toNumber(matchId));
  return row ? hydrateMatch(row, 0, []) : null;
}

function getPlayerProfile(name) {
  if (!name) return null;
  const player = findPlayerByName(name);
  if (!player) return null;

  const stats = getPlayerStats(player.id) || { games_played: 0, games_won: 0, kills: 0, tokens_home: 0 };
  const calculated = calculateTierAndBadges({
    playerId: player.id,
    name: player.name,
    gamesWon: toNumber(stats.games_won),
    gamesPlayed: toNumber(stats.games_played),
    kills: toNumber(stats.kills),
    tokensHome: toNumber(stats.tokens_home)
  });

  const lowerName = player.name.toLowerCase();
  const playerMatches = getRecentMatches(30).filter(m => {
    const isWinner = m.winner_name && String(m.winner_name).toLowerCase() === lowerName;
    const isParticipant = (m.players || []).some(p => p && p.name && String(p.name).toLowerCase() === lowerName);
    return isWinner || isParticipant;
  });

  return { ...calculated, memberSince: player.created_at, recentMatches: playerMatches.slice(0, 8) };
}

function getAnalyticsSummary() {
  const allPlayers = getAllPlayersWithStats();
  const tierCounts = { CONQUEROR: 0, ACE: 0, CROWN: 0, DIAMOND: 0, PLATINUM: 0, GOLD: 0, SILVER: 0, BRONZE: 0 };
  allPlayers.forEach(p => { if (tierCounts[p.tier] !== undefined) tierCounts[p.tier]++; });
  return {
    totalMatches: matchesCache.length,
    totalPlayers: playersCache.length,
    tierCounts,
    topRanked: allPlayers.slice(0, 7)
  };
}

function getOrCreatePlayer(name) {
  if (!name) return null;
  const cleanName = String(name).trim();
  const existing = findPlayerByName(cleanName);
  if (existing) return { id: existing.id, name: existing.name };
  return registerPlayer(cleanName, null);
}

module.exports = {
  initDb,
  refreshCaches,
  createPlayer,
  loginPlayerWithReset,
  setNewPin,
  resetAllPins,
  findPlayerByName,
  findPlayerById,
  registerPlayer,
  loginPlayer,
  getPlayerStats,
  incrementStat,
  getLeaderboard,
  getAllPlayersWithStats,
  getTopChampions,
  getRecentMatches,
  getMatchDetails,
  getPlayerProfile,
  getAnalyticsSummary,
  deletePlayer,
  addMatchResult,
  getOrCreatePlayer
};
