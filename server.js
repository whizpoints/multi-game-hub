require('dotenv').config();
process.on('uncaughtException', (err) => {
  console.error('[SERVER UNCAUGHT EXCEPTION]:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[SERVER UNHANDLED REJECTION]:', reason);
});

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const cookieParser = require('cookie-parser');
const db = require('./database');
const sessions = require('./lib/sessions');
const { checkAuthLimit } = require('./lib/ratelimit');
const { getRandomBotName } = require('./botNames');


const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  pingTimeout: 60000,
  pingInterval: 25000,
  connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000 }
});

app.use(express.json());
app.use(cookieParser());

const SESSION_COOKIE = 'ludo_session';
const SESSION_MAX_AGE = 24 * 60 * 60 * 1000;

function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_MAX_AGE,
    path: '/'
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
}

function requestIp(req) {
  return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || null;
}

function publicPlayer(player) {
  const stats = db.getPlayerStats(player.id) || {};
  return {
    id: Number(player.id),
    name: player.name,
    gamesPlayed: Number(stats.games_played) || 0,
    wins: Number(stats.games_won) || 0
  };
}

function getTokenFromHandshake(socket) {
  let raw = socket.handshake.auth && socket.handshake.auth.token;
  if (!raw && socket.handshake.headers.cookie) {
    const pair = socket.handshake.headers.cookie
      .split(';')
      .map(s => s.trim())
      .find(s => s.startsWith(SESSION_COOKIE + '='));
    if (pair) raw = decodeURIComponent(pair.slice(SESSION_COOKIE.length + 1));
  }
  return raw || null;
}

app.get('/healthz', async (_req, res) => {
  try {
    await db.initDb();
    res.json({ ok: true, db: 'turso', time: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ ok: false, error: err.message });
  }
});

// Stroke-Play Clean URLs (Redirect legacy .html to clean endpoints)
app.get('/play.html', (req, res) => {
  res.redirect(301, '/play');
});
app.get('/monopoly/index.html', (req, res) => {
  res.redirect(301, '/monopoly');
});
app.get('/monopoly/play', (req, res) => {
  res.redirect(301, '/monopoly');
});

app.get('/play', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'play.html'));
});

app.get('/monopoly', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'monopoly', 'index.html'));
});

app.use(express.static(path.join(__dirname, 'public'), {
    etag: false,
    maxAge: 0,
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
    }
}));
app.get('/log-error', (req, res) => { console.error('CLIENT ERROR:', req.query.msg); res.send('logged'); });

// ── IP & NETWORK DISCOVERY ───────────────────────────────────────────────────
function getNetworkIps() {
  const nets = os.networkInterfaces();
  const results = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        results.push({ name, address: net.address });
      }
    }
  }
  return results;
}

app.get('/api/server-info', (req, res) => {
  const ips = getNetworkIps();
  const primaryIp = ips.length > 0 ? ips[0].address : 'localhost';
  const port = process.env.PORT || 3000;
  res.json({
    port,
    primaryIp,
    ips: ips.map(i => i.address),
    interfaces: ips,
    hubUrl: `http://${primaryIp}:${port}/`,
    ludoUrl: `http://${primaryIp}:${port}/play`,
    monopolyUrl: `http://${primaryIp}:${port}/monopoly/index.html`
  });
});


// ── BOARD CONSTANTS & DIVERSE DISTINCT COLOR PALETTES ─────────────────────────
const ALL_LUDO_COLORS = ['Red', 'Green', 'Blue', 'Yellow', 'Purple', 'Orange', 'Cyan', 'Pink'];
const COLORS = ALL_LUDO_COLORS;

// 15×15 grid. Common path: 52 squares {row,col} going clockwise.
const COMMON_PATH = [
  {row:6,col:1},{row:6,col:2},{row:6,col:3},{row:6,col:4},{row:6,col:5},             
  {row:5,col:6},{row:4,col:6},{row:3,col:6},{row:2,col:6},{row:1,col:6},{row:0,col:6},
  {row:0,col:7},{row:0,col:8},                                                        
  {row:1,col:8},{row:2,col:8},{row:3,col:8},{row:4,col:8},{row:5,col:8},              
  {row:6,col:9},{row:6,col:10},{row:6,col:11},{row:6,col:12},{row:6,col:13},{row:6,col:14}, 
  {row:7,col:14},{row:8,col:14},                                                      
  {row:8,col:13},{row:8,col:12},{row:8,col:11},{row:8,col:10},{row:8,col:9},          
  {row:9,col:8},{row:10,col:8},{row:11,col:8},{row:12,col:8},{row:13,col:8},{row:14,col:8}, 
  {row:14,col:7},{row:14,col:6},                                                      
  {row:13,col:6},{row:12,col:6},{row:11,col:6},{row:10,col:6},{row:9,col:6},          
  {row:8,col:5},{row:8,col:4},{row:8,col:3},{row:8,col:2},{row:8,col:1},{row:8,col:0},
  {row:7,col:0},{row:6,col:0}                                                         
];

const CORNER_SEATS = [
  {
    name: 'TopLeft',
    start: 0,
    homeEntry: 50,
    homeColumns: [{row:7,col:1},{row:7,col:2},{row:7,col:3},{row:7,col:4},{row:7,col:5}],
    cagePixels: [{x:125,y:115},{x:235,y:115},{x:125,y:245},{x:235,y:245},{x:125,y:180},{x:235,y:180}],
    homePixels: [{x:385,y:450},{x:385,y:420},{x:385,y:480},{x:415,y:435},{x:415,y:465},{x:435,y:450}],
    basePos: { x: 0, y: 0 },
    tri: '360,360 360,540 450,450'
  },
  {
    name: 'TopRight',
    start: 13,
    homeEntry: 11,
    homeColumns: [{row:1,col:7},{row:2,col:7},{row:3,col:7},{row:4,col:7},{row:5,col:7}],
    cagePixels: [{x:665,y:115},{x:775,y:115},{x:665,y:245},{x:775,y:245},{x:665,y:180},{x:775,y:180}],
    homePixels: [{x:450,y:385},{x:420,y:385},{x:480,y:385},{x:435,y:415},{x:465,y:415},{x:450,y:435}],
    basePos: { x: 540, y: 0 },
    tri: '360,360 540,360 450,450'
  },
  {
    name: 'BottomRight',
    start: 26,
    homeEntry: 24,
    homeColumns: [{row:7,col:13},{row:7,col:12},{row:7,col:11},{row:7,col:10},{row:7,col:9}],
    cagePixels: [{x:665,y:655},{x:775,y:655},{x:665,y:785},{x:775,y:785},{x:665,y:720},{x:775,y:720}],
    homePixels: [{x:515,y:450},{x:515,y:480},{x:515,y:420},{x:485,y:465},{x:485,y:435},{x:465,y:450}],
    basePos: { x: 540, y: 540 },
    tri: '540,540 540,360 450,450'
  },
  {
    name: 'BottomLeft',
    start: 39,
    homeEntry: 37,
    homeColumns: [{row:13,col:7},{row:12,col:7},{row:11,col:7},{row:10,col:7},{row:9,col:7}],
    cagePixels: [{x:125,y:655},{x:235,y:655},{x:125,y:785},{x:235,y:785},{x:125,y:720},{x:235,y:720}],
    homePixels: [{x:450,y:515},{x:480,y:515},{x:420,y:515},{x:465,y:485},{x:435,y:485},{x:450,y:465}],
    basePos: { x: 0, y: 540 },
    tri: '540,540 360,540 450,450'
  }
];

const COLOR_START = {};
const HOME_ENTRY_INDEX = {};
const HOME_COLUMNS = {};
const CAGE_PIXELS = {};
const HOME_PIXELS = {};
const DEFAULT_BASE_POS = {};
const DEFAULT_TRI_DEFS = {};

// Initialize default mapping for all colors
ALL_LUDO_COLORS.forEach((color, idx) => {
  const seat = CORNER_SEATS[idx % CORNER_SEATS.length];
  COLOR_START[color] = seat.start;
  HOME_ENTRY_INDEX[color] = seat.homeEntry;
  HOME_COLUMNS[color] = seat.homeColumns;
  CAGE_PIXELS[color] = seat.cagePixels;
  HOME_PIXELS[color] = seat.homePixels;
  DEFAULT_BASE_POS[color] = seat.basePos;
  DEFAULT_TRI_DEFS[color] = seat.tri;
});

const HOME_CENTER = {row:7, col:7};
const SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47];

function applyDynamicSeats(gs) {
  const basePos = { ...DEFAULT_BASE_POS };
  const triangleDefs = { ...DEFAULT_TRI_DEFS };
  
  gs.turnOrder.forEach((pid, idx) => {
    const p = gs.players[pid];
    if (!p) return;
    const seatIdx = (typeof p.seatIndex === 'number') ? p.seatIndex : (idx % 4);
    p.seatIndex = seatIdx;
    const seat = CORNER_SEATS[seatIdx];
    const c = p.color;
    
    gs.colorStart[c] = seat.start;
    gs.homeEntryIndex[c] = seat.homeEntry;
    gs.homeColumns[c] = seat.homeColumns;
    gs.cagePixels[c] = seat.cagePixels;
    gs.homePixels[c] = seat.homePixels;
    basePos[c] = seat.basePos;
    triangleDefs[c] = seat.tri;
  });

  return { basePos: basePos, triangleDefs: triangleDefs, colorStart: gs.colorStart, homeEntryIndex: gs.homeEntryIndex, homeColumns: gs.homeColumns, cagePixels: gs.cagePixels, homePixels: gs.homePixels };
}

function randomizeAndAssignPlayerColors(gs) {
  const activePids = gs.turnOrder.filter(pid => gs.players[pid] && (gs.players[pid].connected || gs.players[pid].isBot));
  if (activePids.length === 0) return;

  // Shuffle all distinct colors
  const shuffledColors = [...ALL_LUDO_COLORS];
  for (let i = shuffledColors.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [shuffledColors[i], shuffledColors[j]] = [shuffledColors[j], shuffledColors[i]];
  }

  // Shuffle active player order so turn starting player is also random
  for (let i = activePids.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [activePids[i], activePids[j]] = [activePids[j], activePids[i]];
  }

  activePids.forEach((pid, idx) => {
    gs.players[pid].color = shuffledColors[idx];
    gs.players[pid].seatIndex = idx % 4;
  });

  gs.turnOrder = activePids;
  applyDynamicSeats(gs);
}

// ── GAME STATE ───────────────────────────────────────────────────────────────
function freshGameState() {
  return {
    status: 'LOBBY',
    players: {},       
    turnOrder: [],     
    currentTurnIndex: 0,
    tokens: {},        
    tokensPerPlayer: 4, 
    enableBlockRule: true,
    consecutiveSixes: 0,
    lastMovedToken: null,
    diceRoll: null,
    hasRolled: false,
    awaitingTokenSelection: false,
    rankings: [],
    pausedFor: null,
    restartVotes: {},
    hostPersistentId: null,
    hostSocketId: null,
    colorStart: Object.assign({}, COLOR_START),
    homeEntryIndex: Object.assign({}, HOME_ENTRY_INDEX),
    homeColumns: Object.assign({}, HOME_COLUMNS),
    cagePixels: Object.assign({}, CAGE_PIXELS),
    homePixels: Object.assign({}, HOME_PIXELS)
  };
}

// ── GAME STATE ───────────────────────────────────────────────────────────────
const MAX_ROOMS = 5;
const ludoRooms = new Map();
let ludoRoomSeq = 0;
function makeLudoRoom(id) {
  return { id: id, gs: freshGameState(), sockets: new Set(), pingByPid: {}, voice: new Map(), createdAt: Date.now() };
}
function createLudoRoom() {
  if (ludoRooms.size >= MAX_ROOMS) return null;
  ludoRoomSeq += 1;
  const room = makeLudoRoom('table-' + ludoRoomSeq);
  ludoRooms.set(room.id, room);
  return room;
}
function defaultLudoRoom() {
  let room = ludoRooms.get('table-1');
  if (!room) {
    room = makeLudoRoom('table-1');
    if (ludoRoomSeq < 1) ludoRoomSeq = 1;
    ludoRooms.set(room.id, room);
  }
  return room;
}
const gs = defaultLudoRoom().gs;
function emit(room, event, data) {
  if (room && room.id) io.to(room.id).emit(event, data);
}
function roomList() {
  return Array.from(ludoRooms.values()).map(function (r) {
    return { roomId: r.id, players: r.gs.turnOrder.length, maxPlayers: 4, status: r.gs.status, hostId: r.gs.hostPersistentId };
  });
}
function broadcastRoomsList() {
  io.emit('roomsList', roomList());
}

// Stale-room sweep: finished rooms with nobody connected go back to lobby;
// abandoned mid-match rooms (everyone gone) are recycled so a new deploy
// never hits "Game already in progress" for a board nobody is seeing.
setInterval(function () {
  for (const room of Array.from(ludoRooms.values())) {
    const g = room.gs;
    const anyConnected = g.turnOrder.some(function (pid) {
      return g.players[pid] && g.players[pid].connected;
    });
    if (g.status === 'FINISHED' && !anyConnected) {
      resetRoomToLobby(room);
    } else if ((g.status === 'PLAYING' || g.status === 'PAUSED') && !anyConnected && room.sockets.size === 0) {
      if (room.id === 'table-1') {
        Object.assign(g, freshGameState());
      } else {
        ludoRooms.delete(room.id);
      }
      broadcastRoomsList();
    }
  }
}, 20000).unref();

// ── HELPERS ──────────────────────────────────────────────────────────────────
function rollDice() { return crypto.randomInt(1, 7); }

function getPlayerPubgProfile(name, isBot, botTrait) {
  if (isBot) {
    const traits = ['TYCOON', 'DEALMAKER', 'CAUTIOUS', 'STRATEGIST'];
    const trait = botTrait || traits[Math.abs((name || 'bot').split('').reduce((a,c)=>a+c.charCodeAt(0),0)) % traits.length];
    const botTiers = {
      'TYCOON': { tier: 'CONQUEROR', title: 'Conqueror AI', icon: 'CONQUEROR', color: '#ef4444', score: 3200, winRate: 68 },
      'DEALMAKER': { tier: 'ACE', title: 'Ace Master AI', icon: 'ACE', color: '#f59e0b', score: 2450, winRate: 61 },
      'STRATEGIST': { tier: 'CROWN', title: 'Crown Elite AI', icon: 'CROWN', color: '#a855f7', score: 1850, winRate: 54 },
      'CAUTIOUS': { tier: 'DIAMOND', title: 'Diamond Pro AI', icon: 'DIAMOND', color: '#00f0ff', score: 1400, winRate: 49 }
    };
    const t = botTiers[trait] || botTiers['TYCOON'];
    return {
      name,
      isBot: true,
      botTrait: trait,
      verified: false,
      tier: t.tier,
      tierTitle: t.title,
      tierClass: 'tier-' + t.tier.toLowerCase(),
      tierIcon: t.icon,
      tierColor: t.color,
      score: t.score,
      winRate: t.winRate,
      badges: [
        { id: 'ai', label: `AI • ${trait}`, icon: 'AI', color: '#00f0ff' },
        { id: 'ai_tier', label: `ESPORTS AI`, icon: 'AI', color: t.color }
      ]
    };
  }

  const profile = (db && db.getPlayerProfile) ? db.getPlayerProfile(name) : null;
  if (profile) {
    return {
      name,
      isBot: false,
      verified: profile.verified,
      tier: profile.tier,
      tierTitle: profile.tierTitle,
      tierClass: profile.tierClass,
      tierIcon: profile.tierIcon,
      tierColor: profile.tierColor,
      score: profile.score,
      winRate: profile.winRate,
      badges: profile.badges || []
    };
  }

  const isJosphat = (name && name.toLowerCase() === 'josphat');
  return {
    name,
    isBot: false,
    verified: isJosphat,
    tier: isJosphat ? 'CONQUEROR' : 'PLATINUM',
    tierTitle: isJosphat ? 'Conqueror' : 'Platinum Contender',
    tierClass: isJosphat ? 'tier-conqueror' : 'tier-platinum',
    tierIcon: isJosphat ? 'CONQUEROR' : 'PLATINUM',
    tierColor: isJosphat ? '#ef4444' : '#10b981',
    score: isJosphat ? 4420 : 750,
    winRate: isJosphat ? 78 : 50,
    badges: isJosphat ? [
      { id: 'verified', label: 'VERIFIED PRO', icon: 'PRO', color: '#00f0ff' },
      { id: 'mvp', label: 'ARENA MVP', icon: 'MVP', color: '#f59e0b' }
    ] : [
      { id: 'contender', label: 'CONTENDER', icon: 'CONTENDER', color: '#10b981' }
    ]
  };
}

function stepToCommonIndex(gs, color, step) {
  if (step < 1 || step > 51) return null;
  return (((gs && gs.colorStart && typeof gs.colorStart[color] === 'number') ? gs.colorStart[color] : COLOR_START[color]) + step - 1) % 52;
}

function playersArray(room) {
  const gs = room.gs;
  return gs.turnOrder.map(pid => {
    const p = gs.players[pid];
    if (!p) return null;
    const isBot = !!(p.isBot || pid.startsWith('bot_'));
    const pubg = getPlayerPubgProfile(p.name, isBot, p.botTrait);
    const toks = gs.tokens[p.color] || [];
    const homeCount = toks.filter(function (s) { return s === 57; }).length;
    const progressSteps = toks.reduce(function (a, s) { return a + Math.min(Number(s) || 0, 57); }, 0);
    const progress = gs.tokensPerPlayer > 0 ? Math.round((progressSteps / (gs.tokensPerPlayer * 57)) * 100) : 0;
    return {
      id: pid,
      name: p.name,
      color: p.color,
      seatIndex: (typeof p.seatIndex === 'number') ? p.seatIndex : 0,
      connected: p.connected,
      hostId: p.hostId,
      isBot: isBot,
      isHost: (pid === gs.hostPersistentId),
      socketId: p.socketId || null,
      ping: (room.pingByPid && room.pingByPid[pid]) || 0,
      muted: !!(p.socketId && room.voice.get(p.socketId) && room.voice.get(p.socketId).muted),
      voiceAvailable: !!(p.socketId && room.voice.has(p.socketId)),
      homeCount: homeCount,
      progress: progress,
      ...pubg
    };
  }).filter(Boolean);
}

function emitLobbyUpdate(room) {
  const gs = room.gs;
  // Ghost-host fix: if the squad leader disconnected (entry remains for
  // reconnect), promote the first connected human so the lobby never locks.
  if (gs.status === 'LOBBY' && gs.hostPersistentId && gs.players[gs.hostPersistentId] && !gs.players[gs.hostPersistentId].connected) {
    const nextHost = gs.turnOrder.find(function (pid) {
      const p = gs.players[pid];
      return p && p.connected && !p.isBot;
    });
    if (nextHost) {
      gs.hostPersistentId = nextHost;
      gs.hostSocketId = gs.players[nextHost].socketId;
    }
  }
  const currentHost = (gs.hostPersistentId && gs.players[gs.hostPersistentId])
    ? gs.hostPersistentId 
    : (gs.turnOrder.length > 0 ? gs.turnOrder[0] : null);
  if (!gs.hostPersistentId || !gs.players[gs.hostPersistentId]) {
    gs.hostPersistentId = currentHost;
    if (currentHost && gs.players[currentHost]) {
      gs.hostSocketId = gs.players[currentHost].socketId;
    }
  }
  emit(room, 'lobbyUpdate', {
    players: playersArray(room),
    hostId: gs.hostPersistentId,
    tokensPerPlayer: gs.tokensPerPlayer,
    enableBlockRule: gs.enableBlockRule,
    roomId: room.id
  });
}

// Reset a room's match back to a fresh lobby, preserving connected
// human/bot seats and lobby settings. Used when a match finishes, when
// everyone leaves mid-match, and by the stale-room sweep.
function resetRoomToLobby(room) {
  const gs = room.gs;
  const oldPlayers = Object.assign({}, gs.players);
  const oldOrder = gs.turnOrder.slice();
  const oldTokens = gs.tokensPerPlayer;
  const oldBlockRule = gs.enableBlockRule;
  const oldHostPid = gs.hostPersistentId;
  const oldHostSocket = gs.hostSocketId;
  Object.assign(gs, freshGameState());
  gs.tokensPerPlayer = oldTokens;
  gs.enableBlockRule = oldBlockRule;
  gs.hostPersistentId = oldHostPid;
  gs.hostSocketId = oldHostSocket;
  oldOrder.forEach(function (pid) {
    if (oldPlayers[pid] && (oldPlayers[pid].connected || oldPlayers[pid].isBot)) {
      gs.players[pid] = Object.assign({}, oldPlayers[pid], { hasVotedRestart: false });
      gs.turnOrder.push(pid);
    }
  });
  emit(room, 'gameRestarted');
  emitLobbyUpdate(room);
}

function currentColor(gs) {
  const pid = gs.turnOrder[gs.currentTurnIndex];
  return pid ? gs.players[pid]?.color : null;
}

function isPathBlocked(gs, color, fromStep, toStep) {
  if (!gs.enableBlockRule) return false;
  
  for (let s = fromStep + 1; s <= Math.min(toStep, 51); s++) {
    const ci = stepToCommonIndex(gs, color, s);
    
    // Safe squares (Stars/Starts) have no restrictions or blocks!
    if (SAFE_SQUARES.includes(ci)) continue;

    for (const c of Object.keys(gs.tokens)) {
      if (c === color) continue;
      let count = 0;
      for (const t of gs.tokens[c]) {
        if (t >= 1 && t <= 51 && stepToCommonIndex(gs, c, t) === ci) count++;
      }
      if (count >= 2) return true;
    }
  }
  return false;
}

function getValidMoves(gs, color, roll) {
  const tokens = gs.tokens[color];
  const moves = [];
  for (let i = 0; i < gs.tokensPerPlayer; i++) {
    const step = tokens[i];
    let canMove = false;
    let newStep = null;

    if (step === 0) {
      if (roll === 6) {
        if (!isPathBlocked(gs, color, 0, 1)) {
          canMove = true; newStep = 1;
        }
      }
    } else if (step >= 1 && step <= 51) {
      const ns = step + roll;
      if (ns <= 57) {
        if (ns <= 51) {
          if (!isPathBlocked(gs, color, step, ns)) {
            canMove = true; newStep = ns;
          }
        } else {
          if (!isPathBlocked(gs, color, step, 51)) {
            canMove = true; newStep = ns;
          }
        }
      }
    } else if (step >= 52 && step <= 56) {
      const ns = step + roll;
      if (ns <= 57) { canMove = true; newStep = ns; }
    }

    moves.push({ tokenIndex: i, canMove, newStep });
  }
  return moves;
}

function performRoll(room, pid) {
  const gs = room.gs;
  if (gs.status !== 'PLAYING') return;
  const currentPlayer = gs.players[pid];
  if (!currentPlayer || gs.hasRolled) return;

  const roll = rollDice(); // Secure cryptographic random
  gs.diceRoll = roll;
  gs.hasRolled = true;

  if (roll === 6) gs.consecutiveSixes++;
  else gs.consecutiveSixes = 0;

  if (gs.consecutiveSixes === 3) {
    let penaltyToken = null;
    if (gs.lastMovedToken) {
      const { color: lc, index: li } = gs.lastMovedToken;
      if (gs.tokens[lc] && gs.tokens[lc][li] >= 1 && gs.tokens[lc][li] <= 56) {
        gs.tokens[lc][li] = 0;
        penaltyToken = { color: lc, tokenIndex: li };
      }
    }
    gs.consecutiveSixes = 0;
    emit(room, 'diceResult', { roll, playerColor: currentPlayer.color, playerId: pid, validMoves: [], autoEndTurn: true });
    emit(room, 'playSound', 'rollDice');
    emit(room, 'penaltyTripleSix', { color: currentPlayer.color, penaltyToken, allTokens: gs.tokens });
    setTimeout(() => nextTurn(room), 1800);
    return;
  }

  const color = currentPlayer.color;
  const moves = getValidMoves(gs, color, roll);
  const anyValid = moves.some(m => m.canMove);
  const validOnly = moves.filter(m => m.canMove);

  // If all valid movable tokens are on the exact same box/step, auto-move without asking for redundant selection
  const distinctFromSteps = new Set(validOnly.map(m => gs.tokens[color][m.tokenIndex]));
  const allSamePosition = anyValid && distinctFromSteps.size === 1;
  const isAutoMove = (validOnly.length === 1 || allSamePosition) && !currentPlayer.isBot;

  gs.awaitingTokenSelection = anyValid && !isAutoMove && !currentPlayer.isBot;

  emit(room, 'diceResult', {
    roll,
    playerColor: color,
    playerId: pid,
    validMoves: validOnly,
    autoEndTurn: !anyValid
  });
  emit(room, 'playSound', 'rollDice');

  if (!anyValid) {
    setTimeout(() => nextTurn(room), 1500);
  } else if (validOnly.length === 1 || allSamePosition) {
    setTimeout(() => { executeMove(room, pid, validOnly[0].tokenIndex); }, 900);
  } else if (currentPlayer.isBot) {
    setTimeout(() => {
      const chosenMove = chooseUltraIntelligentBotMove(gs, color, validOnly);
      executeMove(room, pid, chosenMove.tokenIndex);
    }, 1200);
  }
}

function isCaptureMoveForAI(gs, color, newStep) {
  if (newStep < 1 || newStep > 51) return false;
  const destCI = stepToCommonIndex(gs, color, newStep);
  if (SAFE_SQUARES.includes(destCI)) return false;
  for (const oc of Object.keys(gs.tokens)) {
    if (oc === color) continue;
    const occ = gs.tokens[oc].filter(s => s >= 1 && s <= 51 && stepToCommonIndex(gs, oc, s) === destCI);
    if (occ.length === 1) return true;
  }
  return false;
}

function isTokenVulnerable(gs, color, step) {
  if (step < 1 || step > 51) return false;
  const myCI = stepToCommonIndex(gs, color, step);
  if (SAFE_SQUARES.includes(myCI)) return false;

  for (const oc of Object.keys(gs.tokens)) {
    if (oc === color) continue;
    for (const os of gs.tokens[oc]) {
      if (os < 1 || os > 51) continue;
      const enemyCI = stepToCommonIndex(gs, oc, os);
      const dist = (myCI - enemyCI + 52) % 52;
      if (dist >= 1 && dist <= 6) {
        if (!gs.enableBlockRule || !isPathBlocked(gs, oc, os, os + dist)) {
          return true;
        }
      }
    }
  }
  return false;
}

function getStalkingScore(gs, color, newStep) {
  if (newStep < 1 || newStep > 51) return 0;
  const myCI = stepToCommonIndex(gs, color, newStep);
  let totalStalk = 0;

  for (const oc of Object.keys(gs.tokens)) {
    if (oc === color) continue;
    for (const os of gs.tokens[oc]) {
      if (os < 1 || os > 51) continue;
      const enemyCI = stepToCommonIndex(gs, oc, os);
      const enemySafe = SAFE_SQUARES.includes(enemyCI);
      const dist = (enemyCI - myCI + 52) % 52;
      if (dist >= 1 && dist <= 6) {
        // Positioned 1 to 6 spaces directly behind enemy!
        totalStalk += enemySafe ? (7 - dist) * 40 : (7 - dist) * 95;
      } else if (dist >= 7 && dist <= 12) {
        // Pursuing enemy in 2 turns
        totalStalk += (13 - dist) * 20;
      }
    }
  }
  return totalStalk;
}

function chooseUltraIntelligentBotMove(gs, color, validMoves) {
  if (validMoves.length === 1) return validMoves[0];

  const scoredMoves = validMoves.map(move => {
    const { tokenIndex, newStep } = move;
    const currentStep = gs.tokens[color][tokenIndex];
    let score = 0;

    // 1. CAPTURE / STRIKE (Highest tactical priority)
    const isCapture = isCaptureMoveForAI(gs, color, newStep);
    if (isCapture) {
      score += 1600;
      const destCI = stepToCommonIndex(gs, color, newStep);
      for (const oc of Object.keys(gs.tokens)) {
        if (oc === color) continue;
        for (const es of gs.tokens[oc]) {
          if (es >= 1 && es <= 51 && stepToCommonIndex(gs, oc, es) === destCI) {
            score += Math.round(es * 15); // Bounty based on enemy track progress
          }
        }
      }
    }

    // 2. REACHING HOME (Step 57)
    if (newStep === 57) {
      score += 1100;
    }

    // 3. ENTERING OR ADVANCING IN SAFE HOME CORRIDOR (Steps 52-56)
    if (newStep >= 52 && newStep <= 56) {
      if (currentStep <= 51) {
        score += 700; // Entering absolute safety
      } else {
        score += 350 + (newStep - 52) * 50;
      }
    }

    // 4. EVASION & DANGER ASSESSMENT
    const wasInDanger = isTokenVulnerable(gs, color, currentStep);
    const willBeInDanger = isTokenVulnerable(gs, color, newStep);

    if (wasInDanger && !willBeInDanger) {
      score += 850; // Successfully fled danger
    } else if (wasInDanger && willBeInDanger) {
      score += 200; // Still in danger, but moving forward
    } else if (!wasInDanger && willBeInDanger) {
      if (!isCapture) {
        score -= 750; // Stepping into a trap!
      } else {
        score += 200; // Worth trading
      }
    }

    // 5. LANDING ON SAFE SQUARES (Stars / Start positions)
    if (newStep >= 1 && newStep <= 51) {
      const destCI = stepToCommonIndex(gs, color, newStep);
      if (SAFE_SQUARES.includes(destCI)) {
        score += 480;
      }
    }

    // 6. STALKING PREY ("Follow users to capture them")
    if (newStep >= 1 && newStep <= 51) {
      score += getStalkingScore(gs, color, newStep);
    }

    // 7. SQUAD FORMATION / PACK MOVEMENT ("Rather be moving with 3 if following")
    const activeTokens = gs.tokens[color].filter(s => s >= 1 && s <= 51);
    const inBaseTokens = gs.tokens[color].filter(s => s === 0);

    if (currentStep === 0 && newStep === 1) {
      if (activeTokens.length === 0) {
        score += 950; // Must have at least 1 token out
      } else if (activeTokens.length === 1 && inBaseTokens.length >= 2) {
        score += 750; // Deploy 2nd hunter
      } else if (activeTokens.length === 2 && inBaseTokens.length >= 1) {
        score += 600; // Form a 3-token hunting pack!
      } else {
        score += 280;
      }
    }

    // Keep active tokens advancing as a cohesive squad
    if (currentStep >= 1 && currentStep <= 51) {
      if (activeTokens.length > 1) {
        const minStep = Math.min(...activeTokens);
        if (currentStep === minStep) {
          score += 260; // Advance trailing hunter to support lead token
        } else if (currentStep > minStep + 22 && !isCapture && !wasInDanger) {
          score -= 120; // Don't overextend a single lone runner while squad lags
        }
      }
      score += newStep * 5; // General forward progress
    }

    // 8. BLOCKADE CREATION
    if (gs.enableBlockRule && newStep >= 1 && newStep <= 51) {
      const destCI = stepToCommonIndex(gs, color, newStep);
      const myOtherTokens = gs.tokens[color].filter((s, idx) => idx !== tokenIndex && s >= 1 && s <= 51 && stepToCommonIndex(gs, color, s) === destCI);
      if (myOtherTokens.length >= 1) {
        score += 420; // Impassable fortress!
      }
    }

    return { move, score };
  });

  scoredMoves.sort((a, b) => b.score - a.score);
  return scoredMoves[0].move;
}

function startDisconnectTimer(room, pid) {
  const gs = room.gs;
  const p = gs.players[pid];
  if (!p) return;
  if (p.disconnectTimer) {
    clearTimeout(p.disconnectTimer);
    p.disconnectTimer = null;
  }
  // Bot takeover removed: match remains paused waiting for the human player to reconnect
}

function nextTurn(room) {
  const gs = room.gs;
  if (gs.status !== 'PLAYING') return;
  if (gs.diceRoll !== 6) gs.consecutiveSixes = 0;

  let loops = 0;
  do {
    gs.currentTurnIndex = (gs.currentTurnIndex + 1) % gs.turnOrder.length;
    loops++;
  } while (
    gs.rankings.find(r => r.playerId === gs.turnOrder[gs.currentTurnIndex]) &&
    loops < gs.turnOrder.length
  );

  gs.hasRolled = false;
  gs.awaitingTokenSelection = false;
  gs.diceRoll = null;

  const nextPid = gs.turnOrder[gs.currentTurnIndex];
  if (gs.players[nextPid] && !gs.players[nextPid].connected) {
    gs.status = 'PAUSED';
    gs.pausedFor = nextPid;
    emit(room, 'gamePaused', { color: gs.players[nextPid].color, name: gs.players[nextPid].name });
    startDisconnectTimer(room, nextPid);
    return;
  }

  emit(room, 'turnChanged', { color: currentColor(gs), name: gs.players[nextPid].name });
  
  if (gs.players[nextPid].isBot) {
    setTimeout(() => performRoll(room, nextPid), 1500);
  }
}

function checkAllFinished(room, forceEnd = false) {
  const gs = room.gs;
  let active = gs.turnOrder.filter(pid => !gs.rankings.find(r => r.playerId === pid));
  if (active.length <= 1 || forceEnd) {
    gs.status = 'FINISHED';
    
    // Sort remaining active players by tokens home (score)
    if (active.length > 0) {
      active.sort((a, b) => {
        const tA = gs.tokens[gs.players[a].color] || [];
        const tB = gs.tokens[gs.players[b].color] || [];
        const homeA = tA.filter(s => s === 57).length;
        const homeB = tB.filter(s => s === 57).length;
        if (homeA !== homeB) return homeB - homeA;
        
        // Tie breaker: sum of all token steps
        const sumA = tA.reduce((acc, val) => acc + val, 0);
        const sumB = tB.reduce((acc, val) => acc + val, 0);
        return sumB - sumA;
      });

      active.forEach(lp => {
        gs.rankings.push({ playerId: lp, color: gs.players[lp].color, name: gs.players[lp].name, rank: gs.rankings.length + 1 });
      });
    }

    // DB updates
    if (gs.rankings.length > 0) {
      try { db.addMatchResult(gs.rankings, gs.rankings[0].name, 'Ludo', 0, { mode: 'Classic Ludo', totalParticipants: gs.rankings.length }); } catch(e){}
      if (gs.players[gs.rankings[0].playerId]?.dbId) {
        try { db.incrementStat(gs.players[gs.rankings[0].playerId].dbId, 'games_won'); } catch(e){}
      }
    }
    for (const pid of gs.turnOrder) {
      if (gs.players[pid]?.dbId) {
        try { db.incrementStat(gs.players[pid].dbId, 'games_played'); } catch(e){}
      }
    }
    setTimeout(() => {
      emit(room, 'playSound', 'winGame');
      emit(room, 'gameOver', { rankings: gs.rankings });
    }, 5500); // Wait 5.5s to let the playerFinished toast show
  }
}

// ── REST API ─────────────────────────────────────────────────────────────────
app.post('/api/register', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const pin = String(req.body.pin || '').trim();
  if (!name) return res.status(400).json({ error: 'Name is required' });
  if (!/^\d{4}$/.test(pin)) return res.status(400).json({ error: 'PIN must be exactly 4 digits' });

  const rate = await checkAuthLimit(`${requestIp(req)}:register:${name.toLowerCase()}`);
  if (!rate.success) return res.status(429).json({ error: 'Too many attempts. Try again later.' });

  try {
    const player = await db.createPlayer(name, pin);
    if (req.body.createOnly !== true) {
      const { token } = await sessions.createSession(player, {
        ip: requestIp(req),
        userAgent: req.headers['user-agent'] || null
      });
      setSessionCookie(res, token);
    }
    res.json(publicPlayer(player));
  } catch (err) {
    const status = err.message === 'NAME_TAKEN' ? 409 : 500;
    res.status(status).json({ error: status === 409 ? 'Name already taken' : 'Registration failed' });
  }
});

app.post('/api/login', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const pin = String(req.body.pin || '').trim();
  if (!name || !pin) return res.status(400).json({ error: 'Name and PIN are required' });

  const rate = await checkAuthLimit(`${requestIp(req)}:login:${name.toLowerCase()}`);
  if (!rate.success) return res.status(429).json({ error: 'Too many attempts. Try again later.' });

  try {
    await db.initDb();
    const result = await db.loginPlayerWithReset(name, pin);
    if (result.status === 'RESET_REQUIRED') {
      return res.status(403).json({
        resetRequired: true,
        player: result.player,
        resetToken: result.resetToken,
        message: 'PIN reset required. Create a new 4-digit PIN to continue.'
      });
    }
    if (result.status !== 'OK') return res.status(401).json({ error: 'Invalid name or PIN' });

    const { token } = await sessions.createSession(result.player, {
      ip: requestIp(req),
      userAgent: req.headers['user-agent'] || null
    });
    setSessionCookie(res, token);
    res.json(publicPlayer(result.player));
  } catch (err) {
    res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/reset-pin', async (req, res) => {
  const resetToken = String(req.body.resetToken || '').trim();
  const pin = String(req.body.pin || '').trim();
  if (!resetToken || !/^\d{4}$/.test(pin)) return res.status(400).json({ error: 'Reset token and a 4-digit PIN are required' });

  const rate = await checkAuthLimit(`${requestIp(req)}:reset`);
  if (!rate.success) return res.status(429).json({ error: 'Too many attempts. Try again later.' });

  try {
    const player = await db.setNewPin(resetToken, pin);
    const { token } = await sessions.createSession(player, {
      ip: requestIp(req),
      userAgent: req.headers['user-agent'] || null
    });
    setSessionCookie(res, token);
    res.json(publicPlayer(player));
  } catch (err) {
    const status = err.message === 'INVALID_RESET_TOKEN' ? 401 : err.message === 'RESET_TOKEN_EXPIRED' ? 410 : 400;
    res.status(status).json({ error: err.message });
  }
});

app.get('/api/me', async (req, res) => {
  const token = req.cookies && req.cookies[SESSION_COOKIE];
  const session = await sessions.getSession(token);
  if (!session) return res.status(401).json({ error: 'Not authenticated' });
  // Session lifetime is absolute: 24 hours from login, not extended by activity.
  res.json({
    id: session.playerId,
    name: session.name,
    expiresAt: session.expiresAt,
    ...publicPlayer({ id: session.playerId, name: session.name })
  });
});

app.post('/api/logout', async (req, res) => {
  const token = req.cookies && req.cookies[SESSION_COOKIE];
  if (token) {
    forceLogoutWhere(socket => socket.sessionToken === token, 'logged-out');
    await sessions.revokeSession(token);
  }
  clearSessionCookie(res);
  res.json({ success: true });
});

app.post('/api/logout-all', async (req, res) => {
  const token = req.cookies && req.cookies[SESSION_COOKIE];
  const session = await sessions.getSession(token);
  if (!session) return res.status(401).json({ error: 'Not authenticated' });
  const count = await sessions.revokeAllSessions(session.playerId);
  clearSessionCookie(res);
  forceLogoutWhere(
    socket => socket.session && Number(socket.session.playerId) === Number(session.playerId),
    'logged-out-all-devices'
  );
  res.json({ success: true, revoked: count });
});

app.get('/api/players', (_req, res) => {
  res.json(db.getAllPlayersWithStats());
});

app.get('/api/leaderboard', (_req, res) => {
  res.json(db.getLeaderboard());
});

app.get('/api/matches', (_req, res) => {
  res.json(db.getRecentMatches(20));
});

app.get('/api/matches/:id', (req, res) => {
  const m = db.getMatchDetails(req.params.id);
  if (m) res.json(m);
  else res.status(404).json({ error: 'Match not found' });
});

app.get('/api/top-champions', (_req, res) => {
  res.json(db.getTopChampions(5));
});

app.get('/api/player/:name', (req, res) => {
  const p = db.getPlayerProfile(req.params.name);
  if (p) res.json(p);
  else res.status(404).json({ error: 'Player profile not found' });
});

app.get('/api/analytics', (_req, res) => {
  res.json(db.getAnalyticsSummary());
});

app.get('/api/board-config', (req, res) => {
  const room = (req.query.roomId && ludoRooms.get(req.query.roomId)) || defaultLudoRoom();
  const rgs = room.gs;
  const dynamicSeats = applyDynamicSeats(rgs);
  res.json({
    COMMON_PATH,
    COLOR_START: rgs.colorStart,
    HOME_ENTRY_INDEX: rgs.homeEntryIndex,
    HOME_COLUMNS: rgs.homeColumns,
    HOME_CENTER,
    SAFE_SQUARES,
    CAGE_PIXELS: rgs.cagePixels,
    HOME_PIXELS: rgs.homePixels,
    basePos: dynamicSeats.basePos,
    triangleDefs: dynamicSeats.triangleDefs,
    ALL_LUDO_COLORS,
    roomId: room.id,
    tokensPerPlayer: rgs.tokensPerPlayer
  });
});

app.get('/api/rooms', (_req, res) => {
  res.json(roomList());
});

// WebRTC ICE config for voice chat.
// Priority: Cloudflare Realtime TURN (TURN_KEY_ID + TURN_KEY_API_TOKEN —
// credentials are minted fresh server-side and cached) -> static TURN
// (TURN_URLS/TURN_USERNAME/TURN_CREDENTIAL, e.g. Metered) -> public
// STUN + shared Metered OpenRelay TURN fallback.
let cfIceCache = { iceServers: null, expiresAt: 0 };
let cfMintBackoffUntil = 0;
async function getCloudflareIceServers() {
  const keyId = process.env.TURN_KEY_ID;
  const token = process.env.TURN_KEY_API_TOKEN;
  if (!keyId || !token) return null;
  if (Date.now() < cfMintBackoffUntil) return null;
  if (cfIceCache.iceServers && Date.now() < cfIceCache.expiresAt) return cfIceCache.iceServers;
  const ttl = 86400;
  const resp = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(keyId) + '/credentials/generate-ice-servers', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: ttl })
  });
  if (!resp.ok) throw new Error('Cloudflare TURN mint failed: HTTP ' + resp.status);
  const data = await resp.json();
  if (!data || !Array.isArray(data.iceServers) || data.iceServers.length === 0) {
    throw new Error('Cloudflare TURN mint returned no iceServers');
  }
  cfIceCache = { iceServers: data.iceServers, expiresAt: Date.now() + (ttl - 3600) * 1000 };
  return data.iceServers;
}

app.get('/api/ice-config', async (_req, res) => {
  if (process.env.TURN_KEY_ID && process.env.TURN_KEY_API_TOKEN) {
    try {
      const cfServers = await getCloudflareIceServers();
      if (cfServers) return res.json({ iceServers: cfServers, provider: 'cloudflare' });
    } catch (err) {
      cfMintBackoffUntil = Date.now() + 120000;
      console.error('[ICE] Cloudflare TURN mint failed, falling back:', err.message);
    }
  }
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];
  const turnUrls = String(process.env.TURN_URLS || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  if (turnUrls.length > 0) {
    iceServers.push({
      urls: turnUrls,
      username: process.env.TURN_USERNAME || '',
      credential: process.env.TURN_CREDENTIAL || ''
    });
    return res.json({ iceServers: iceServers, provider: 'static-turn' });
  }
  iceServers.push({
    urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443'],
    username: 'openrelayproject',
    credential: 'openrelayproject'
  });
  res.json({ iceServers: iceServers, provider: 'openrelay-fallback' });
});
app.delete('/api/players/:id', async (req, res) => {
  const token = req.cookies && req.cookies[SESSION_COOKIE];
  const session = await sessions.getSession(token);
  if (!session) return res.status(401).json({ error: 'Not authenticated' });
  if (Number(session.playerId) !== Number(req.params.id)) {
    return res.status(403).json({ error: 'You can only delete your own account.' });
  }
  try {
    db.deletePlayer(req.params.id);
    await sessions.revokeAllSessions(req.params.id);
    clearSessionCookie(res);
    res.json({ success: true });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ── SOCKET.IO ────────────────────────────────────────────────────────────────
io.use(async (socket, next) => {
  try {
    const token = getTokenFromHandshake(socket);
    const session = await sessions.getSession(token);
    socket.session = session;
    socket.sessionToken = session ? token : null;
    if (session) enforceSessionExpiry(socket);
  } catch (err) {
    socket.session = null;
    socket.sessionToken = null;
  }
  next();
});

io.on('connection', (socket) => {
  console.log(`+ socket ${socket.id}`);

  // ─── IDENTIFY (join / reconnect) ───
  function leaveRoomInternal(sock, removePlayerEntry) {
    const r = sock.data.room;
    if (!r) return;
    const g = r.gs;
    if (removePlayerEntry) {
      Object.keys(g.players).forEach(function (pid) {
        const p = g.players[pid];
        if (p && !p.isBot && ((p.socketIds && p.socketIds.includes(sock.id)) || p.socketId === sock.id)) {
          delete g.players[pid];
          g.turnOrder = g.turnOrder.filter(function (x) { return x !== pid; });
          if (g.hostPersistentId === pid) {
            g.hostPersistentId = g.turnOrder[0] || null;
            g.hostSocketId = g.turnOrder[0] ? (g.players[g.turnOrder[0]] && g.players[g.turnOrder[0]].socketId) : null;
          }
        }
      });
    }
    r.sockets.delete(sock.id);
    r.voice.delete(sock.id);
    sock.leave(r.id);
    sock.data.room = null;
    if (r.id !== 'table-1' && r.sockets.size === 0 && g.turnOrder.length === 0) {
      ludoRooms.delete(r.id);
    }
    emitLobbyUpdate(r);
    broadcastRoomsList();
  }

  function assignRoom(sock, requestedRoomId) {
    if (requestedRoomId) {
      const r = ludoRooms.get(requestedRoomId);
      if (!r) return null;
      if ((r.gs.status === 'LOBBY' || r.gs.status === 'FINISHED') && (r.gs.status === 'FINISHED' || r.gs.turnOrder.length < 4)) return r;
      return null;
    }
    for (const r of ludoRooms.values()) {
      if (r.gs.status === 'LOBBY' && r.gs.turnOrder.length < 4) return r;
    }
    for (const r of ludoRooms.values()) {
      if (r.gs.status === 'FINISHED') return r;
    }
    if (ludoRooms.size < MAX_ROOMS) return createLudoRoom();
    return null;
  }

  function doIdentify(payload) {
    const persistentId = payload && payload.persistentId;
    const name = payload && payload.name;
    const dbId = payload && payload.dbId;
    const requestedRoomId = payload && payload.roomId;
    if (!persistentId || !name) return;

    // The socket may have connected before login, so its handshake had no
    // session cookie. Ask the client to reconnect (new handshake carries the
    // cookie) instead of kicking them out of the lobby.
    if (dbId && (!socket.session || Number(socket.session.playerId) !== Number(dbId))) {
      return socket.emit('authRefreshRequired', { reason: 'stale-socket-session' });
    }

    let existingRoom = null;
    let existingPid = null;
    for (const r of ludoRooms.values()) {
      const found = Object.keys(r.gs.players).find(function (id) {
        return id === persistentId || (dbId && r.gs.players[id].dbId === dbId);
      });
      if (found) { existingRoom = r; existingPid = found; break; }
    }

    if (requestedRoomId && existingRoom && existingRoom.id !== requestedRoomId) {
      delete existingRoom.gs.players[existingPid];
      existingRoom.gs.turnOrder = existingRoom.gs.turnOrder.filter(function (x) { return x !== existingPid; });
      if (existingRoom.gs.hostPersistentId === existingPid) {
        existingRoom.gs.hostPersistentId = existingRoom.gs.turnOrder[0] || null;
        existingRoom.gs.hostSocketId = existingRoom.gs.turnOrder[0] ? (existingRoom.gs.players[existingRoom.gs.turnOrder[0]] && existingRoom.gs.players[existingRoom.gs.turnOrder[0]].socketId) : null;
      }
      emitLobbyUpdate(existingRoom);
      existingRoom = null;
      existingPid = null;
    }

    if (socket.data.room && requestedRoomId && socket.data.room.id !== requestedRoomId && !(existingRoom && existingRoom.id === requestedRoomId)) {
      leaveRoomInternal(socket, true);
      existingRoom = null;
      existingPid = null;
    }

    const room = existingRoom || socket.data.room || assignRoom(socket, requestedRoomId);
    if (!room) return socket.emit('errorMsg', 'All 5 Ludo matches are full. Please wait for a seat to open.');
    const gs = room.gs;
    // A finished match nobody is watching must not block the lobby/board:
    // recycle it to a fresh lobby before this player joins/merges.
    if (gs.status === 'FINISHED') resetRoomToLobby(room);
    if (room._cleanupTimer) { clearTimeout(room._cleanupTimer); room._cleanupTimer = null; }
    socket.data.room = room;
    room.sockets.add(socket.id);
    socket.join(room.id);

    const targetPid = existingPid || persistentId;

    if (gs.players[targetPid]) {
      const p = gs.players[targetPid];
      if (!p.socketIds) p.socketIds = [p.socketId].filter(Boolean);
      if (!p.socketIds.includes(socket.id)) p.socketIds.push(socket.id);
      p.socketId = socket.id;
      p.connected = true;

      if (persistentId === targetPid || dbId === p.dbId) {
        if (p.hostId && p.hostId !== targetPid) {
          p.hostId = null;
        }
      }

      socket.emit('identityUpdated', targetPid);
      socket.emit('roomJoined', { roomId: room.id, rooms: roomList() });

      if (gs.hostPersistentId === targetPid) {
        gs.hostSocketId = socket.id;
      }

      if (p.disconnectTimer) { clearTimeout(p.disconnectTimer); p.disconnectTimer = null; }
      if (p.wasConvertedToBot) {
        p.isBot = false;
        p.wasConvertedToBot = false;
        emit(room, 'errorMsg', p.name + ' reconnected and reclaimed their spot!');
      }

      Object.keys(gs.players).forEach(function (id) {
        if (gs.players[id].hostId === targetPid) {
          if (!gs.players[id].socketIds) gs.players[id].socketIds = [gs.players[id].socketId].filter(Boolean);
          if (!gs.players[id].socketIds.includes(socket.id)) gs.players[id].socketIds.push(socket.id);
          gs.players[id].socketId = socket.id;
          gs.players[id].connected = true;
          if (gs.players[id].disconnectTimer) { clearTimeout(gs.players[id].disconnectTimer); gs.players[id].disconnectTimer = null; }
          if (gs.players[id].wasConvertedToBot) {
            gs.players[id].isBot = false;
            gs.players[id].wasConvertedToBot = false;
          }
        }
      });

      if (gs.status === 'PAUSED' && gs.players[gs.pausedFor]) {
        const pausedPlayer = gs.players[gs.pausedFor];
        const rollPid = gs.pausedFor;
        if (gs.pausedFor === targetPid || pausedPlayer.hostId === targetPid) {
          gs.status = 'PLAYING';
          gs.pausedFor = null;
          emit(room, 'gameResumed');
          if (pausedPlayer.isBot) {
            setTimeout(function () { performRoll(room, rollPid); }, 1500);
          }
        }
      }

      emitLobbyUpdate(room);
      broadcastRoomsList();

      const currentPid = gs.turnOrder[gs.currentTurnIndex];
      const turnObj = currentPid && gs.players[currentPid] ? { color: gs.players[currentPid].color, name: gs.players[currentPid].name } : null;
      const seatData = applyDynamicSeats(gs);

      socket.emit('gameStateRecovery', {
        roomId: room.id,
        status: gs.status,
        players: playersArray(room),
        tokens: gs.tokens,
        turn: turnObj,
        rankings: gs.rankings,
        currentTurnIndex: gs.currentTurnIndex,
        turnOrder: gs.turnOrder,
        hasRolled: gs.hasRolled,
        diceRoll: gs.diceRoll,
        tokensPerPlayer: gs.tokensPerPlayer,
        hostId: gs.hostPersistentId,
        basePos: seatData.basePos,
        triangleDefs: seatData.triangleDefs,
        colorStart: seatData.colorStart,
        homeColumns: seatData.homeColumns,
        cagePixels: seatData.cagePixels,
        homePixels: seatData.homePixels,
        validMoves: (gs.hasRolled && currentColor(gs)) ? getValidMoves(gs, currentColor(gs), gs.diceRoll).filter(function (m) { return m.canMove; }) : []
      });
      return;
    }

    if (gs.status !== 'LOBBY') return socket.emit('errorMsg', 'Game in progress.');
    if (gs.turnOrder.length >= 4) return socket.emit('errorMsg', 'Lobby is full.');

    const takenColors = gs.turnOrder.map(function (id) { return gs.players[id].color; });
    const assignedColor = COLORS.find(function (c) { return !takenColors.includes(c); }) || COLORS[0];

    gs.players[persistentId] = {
      socketId: socket.id,
      socketIds: [socket.id],
      color: assignedColor,
      name: name,
      connected: true,
      dbId: dbId || null,
      hasVotedRestart: false,
      hostId: null
    };
    gs.turnOrder.push(persistentId);

    if (!gs.hostPersistentId) {
      gs.hostPersistentId = persistentId;
      gs.hostSocketId = socket.id;
    }

    socket.emit('roomJoined', { roomId: room.id, rooms: roomList() });
    emitLobbyUpdate(room);
    broadcastRoomsList();
    socket.emit('settingsUpdated', { tokensPerPlayer: gs.tokensPerPlayer });
  }

  socket.on('identify', doIdentify);

  socket.on('addLocalPlayer', ({ name, hostId, dbId }) => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (gs.status !== 'LOBBY') return;
    if (gs.turnOrder.length >= 4) return socket.emit('errorMsg', 'Lobby is full.');

    if (dbId) {
       const alreadyInLobby = Object.values(gs.players).some(p => p.dbId === dbId);
       if (alreadyInLobby) return socket.emit('errorMsg', 'Player already in lobby.');
    }

    const localId = 'local_' + crypto.randomUUID();
    const takenColors = gs.turnOrder.map(id => gs.players[id].color);
    const assignedColor = COLORS.find(c => !takenColors.includes(c)) || COLORS[0];

    let displayName = name.substring(0, 15);
    if (!dbId) displayName += ' (Guest)';

    gs.players[localId] = {
      socketId: socket.id,
      color: assignedColor,
      name: displayName,
      connected: true,
      dbId: dbId || null,
      hasVotedRestart: false,
      hostId: hostId
    };
    gs.turnOrder.push(localId);

    emitLobbyUpdate(room);
  });

  socket.on('removePlayer', ({ playerId }) => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (gs.status !== 'LOBBY') return;
    if (gs.players[playerId]) {
      delete gs.players[playerId];
      gs.turnOrder = gs.turnOrder.filter(id => id !== playerId);
      emitLobbyUpdate(room);
    }
  });

  socket.on('changeColor', ({ playerId, newColor }) => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (gs.status !== 'LOBBY') return;
    if (gs.players[playerId]) {
      const takenColors = gs.turnOrder.map(id => gs.players[id].color);
      if (!takenColors.includes(newColor) && COLORS.includes(newColor)) {
        gs.players[playerId].color = newColor;
        emitLobbyUpdate(room);
      }
    }
  });

  function isSocketHost(socketId) {
    const room = socket.data.room; if (!room) return false;
    const gs = room.gs;
    if (socketId === gs.hostSocketId) return true;
    const pidsForSocket = Object.keys(gs.players).filter(id => 
      gs.players[id].socketId === socketId || 
      (gs.players[id].socketIds && gs.players[id].socketIds.includes(socketId))
    );
    if (gs.hostPersistentId && pidsForSocket.includes(gs.hostPersistentId)) return true;
    // Ghost-host fallback: leader slot is disconnected in lobby -> any seated connected player may act.
    const hostPlayer = gs.hostPersistentId && gs.players[gs.hostPersistentId];
    if (gs.status === 'LOBBY' && hostPlayer && !hostPlayer.connected && pidsForSocket.length > 0) return true;
    const connectedHumans = Object.values(gs.players).filter(p => !p.isBot && p.connected);
    if (connectedHumans.length <= 1) return true;
    if (gs.turnOrder.length > 0 && pidsForSocket.includes(gs.turnOrder[0])) return true;
    return false;
  }

  // ─── UPDATE SETTINGS ───
  socket.on('updateSettings', (settings) => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (gs.status !== 'LOBBY') return;
    if (!isSocketHost(socket.id)) return; 
    
    if (settings && settings.tokensPerPlayer !== undefined) {
      gs.tokensPerPlayer = Math.max(1, Math.min(6, parseInt(settings.tokensPerPlayer) || 4));
    }
    if (settings && settings.enableBlockRule !== undefined) {
      gs.enableBlockRule = !!settings.enableBlockRule;
    }
    emit(room, 'settingsUpdated', { 
      tokensPerPlayer: gs.tokensPerPlayer,
      enableBlockRule: gs.enableBlockRule
    });
  });

    socket.on('addBot', () => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (gs.status !== 'LOBBY') return;
    if (gs.turnOrder.length >= 4) return socket.emit('errorMsg', 'Lobby is full.');

    const botId = 'bot_' + crypto.randomUUID();
    const takenColors = gs.turnOrder.map(id => gs.players[id].color);
    const assignedColor = COLORS.find(c => !takenColors.includes(c)) || COLORS[0];
    
    // Only host can add bots, get host ID
    const requesterPids = Object.keys(gs.players).filter(id => gs.players[id].socketId === socket.id);
    const hostId = gs.turnOrder.length > 0 ? gs.turnOrder[0] : (requesterPids[0] || null);

    const botName = getRandomBotName(Object.values(gs.players).map(p => p.name));
    gs.players[botId] = {
      socketId: 'bot',
      color: assignedColor,
      name: botName,
      connected: true,
      dbId: null,
      hasVotedRestart: false,
      hostId: hostId,
      isBot: true
    };
    gs.turnOrder.push(botId);
    emitLobbyUpdate(room);
  });

  // ─── START GAME ───
  socket.on('startGame', (settings) => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    // Deploying from a finished match starts a fresh one instead of erroring.
    if (gs.status === 'FINISHED') resetRoomToLobby(room);
    if (gs.status !== 'LOBBY') return socket.emit('errorMsg', 'Game already in progress in room ' + room.id + '.');
    if (gs.turnOrder.length < 2) return socket.emit('errorMsg', 'Need at least 2 players (or add a bot) to start.');
    if (!isSocketHost(socket.id)) return socket.emit('errorMsg', 'Only the squad leader can deploy the game.');
    console.log('[LUDO] startGame room=' + room.id + ' socket=' + socket.id + ' players=' + gs.turnOrder.join(','));

    if (settings) {
      if (settings.tokensPerPlayer !== undefined) {
        gs.tokensPerPlayer = Math.max(1, Math.min(6, parseInt(settings.tokensPerPlayer) || 4));
      }
      if (settings.enableBlockRule !== undefined) {
        gs.enableBlockRule = !!settings.enableBlockRule;
      }
    }

    // Randomize colors and seats on every game start!
    randomizeAndAssignPlayerColors(gs);

    gs.status = 'PLAYING';
    gs.currentTurnIndex = 0;
    gs.tokens = {};
    for (const pid of gs.turnOrder) {
      gs.tokens[gs.players[pid].color] = Array(gs.tokensPerPlayer).fill(0);
    }
    const currentPid = gs.turnOrder[0];
    const boardSeatData = applyDynamicSeats(gs);
    emit(room, 'gameStarted', {
      players: playersArray(room),
      tokens: gs.tokens,
      turn: { color: gs.players[currentPid].color, name: gs.players[currentPid].name },
      tokensPerPlayer: gs.tokensPerPlayer,
      basePos: boardSeatData.basePos,
      triangleDefs: boardSeatData.triangleDefs,
      colorStart: boardSeatData.colorStart,
      homeColumns: boardSeatData.homeColumns,
      cagePixels: boardSeatData.cagePixels,
      homePixels: boardSeatData.homePixels,
      roomId: room.id,
      hostId: gs.hostPersistentId
    });
    emit(room, 'turnChanged', { color: currentColor(gs), name: gs.players[currentPid].name });
    if (gs.players[currentPid].isBot) {
      setTimeout(() => performRoll(room, currentPid), 1500);
    }
  });

  socket.on('rollDice', () => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (gs.status !== 'PLAYING') return;
    const currentPid = gs.turnOrder[gs.currentTurnIndex];
    const currentPlayer = gs.players[currentPid];
    if (!currentPlayer || currentPlayer.isBot) return;
    const isOwner = currentPlayer.socketId === socket.id ||
                    (currentPlayer.socketIds && currentPlayer.socketIds.includes(socket.id)) ||
                    (currentPlayer.hostId && !currentPlayer.isBot && (gs.players[currentPlayer.hostId]?.socketId === socket.id || gs.players[currentPlayer.hostId]?.socketIds?.includes(socket.id)));
    if (!isOwner) return;
    performRoll(room, currentPid);
  });

  // ─── SELECT TOKEN ───
  socket.on('selectToken', ({ tokenIndex }) => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (gs.status !== 'PLAYING') return;
    const currentPid = gs.turnOrder[gs.currentTurnIndex];
    const currentPlayer = gs.players[currentPid];
    if (!currentPlayer || currentPlayer.isBot) return;
    const isOwner = currentPlayer.socketId === socket.id ||
                    (currentPlayer.socketIds && currentPlayer.socketIds.includes(socket.id)) ||
                    (currentPlayer.hostId && !currentPlayer.isBot && (gs.players[currentPlayer.hostId]?.socketId === socket.id || gs.players[currentPlayer.hostId]?.socketIds?.includes(socket.id)));
    if (!isOwner) return;
    if (!gs.hasRolled || !gs.awaitingTokenSelection) return;
    
    executeMove(room, currentPid, tokenIndex);
  });

  function startLudoMatchDirectly() {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (gs.turnOrder.length < 2) {
      returnLudoToLobby();
      return;
    }

    gs.restartProposal = null;
    gs.rankings = [];
    gs.hasRolled = false;
    gs.lastDiceRoll = null;
    gs.rollCount = 0;
    gs.isProcessingMove = false;
    gs.pausedFor = null;

    // Reset tokens
    gs.tokens = {};
    for (const pid of gs.turnOrder) {
      gs.tokens[gs.players[pid].color] = Array(gs.tokensPerPlayer).fill(0);
      if (gs.players[pid]) {
        gs.players[pid].hasVotedRestart = false;
      }
    }

    randomizeAndAssignPlayerColors(gs);

    gs.status = 'PLAYING';
    gs.currentTurnIndex = 0;
    const currentPid = gs.turnOrder[0];
    const boardSeatData = applyDynamicSeats(gs);

    emit(room, 'gameStarted', {
      players: playersArray(room),
      tokens: gs.tokens,
      turn: { color: gs.players[currentPid].color, name: gs.players[currentPid].name },
      tokensPerPlayer: gs.tokensPerPlayer,
      basePos: boardSeatData.basePos,
      triangleDefs: boardSeatData.triangleDefs,
      colorStart: boardSeatData.colorStart,
      homeColumns: boardSeatData.homeColumns,
      cagePixels: boardSeatData.cagePixels,
      homePixels: boardSeatData.homePixels,
      roomId: room.id,
      hostId: gs.hostPersistentId
    });

    emit(room, 'turnChanged', { color: currentColor(gs), name: gs.players[currentPid].name });

    if (gs.players[currentPid].isBot) {
      setTimeout(() => performRoll(room, currentPid), 1500);
    }
  }

  function returnLudoToLobby() {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    gs.restartProposal = null;
    const oldPlayers = { ...gs.players };
    const oldOrder = [...gs.turnOrder];
    const oldTokens = gs.tokensPerPlayer;
    const oldBlockRule = gs.enableBlockRule;
    const oldHostPid = gs.hostPersistentId;
    const oldHostSocket = gs.hostSocketId;

    Object.assign(gs, freshGameState());
    gs.tokensPerPlayer = oldTokens;
    gs.enableBlockRule = oldBlockRule;
    gs.hostPersistentId = oldHostPid;
    gs.hostSocketId = oldHostSocket;

    oldOrder.forEach(pid => {
      if (oldPlayers[pid] && (oldPlayers[pid].connected || oldPlayers[pid].isBot)) {
        gs.players[pid] = { ...oldPlayers[pid], hasVotedRestart: false };
        gs.turnOrder.push(pid);
      }
    });

    emit(room, 'gameRestarted');
    emitLobbyUpdate(room);
  }

  // ─── START NEW GAME / RESTART (LUDO) ───
  socket.on('restartGame', () => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    const pidsForSocket = Object.keys(gs.players).filter(id => gs.players[id].socketIds?.includes(socket.id) || gs.players[id].socketId === socket.id);
    if (pidsForSocket.length === 0) return;
    const isHost = isSocketHost(socket.id);

    if (gs.status === 'FINISHED' || isHost) {
      startLudoMatchDirectly();
    } else {
      if (!gs.restartProposal) {
        gs.restartProposal = { votes: {} };
        const proposerName = gs.players[pidsForSocket[0]]?.name || 'A player';
        socket.to(room.id).emit('showRestartPrompt', { proposerName });
      }
      pidsForSocket.forEach(pid => gs.restartProposal.votes[pid] = true);
      checkRestart();
    }
  });

  // ─── QUIT / RETURN TO LOBBY (LUDO) ───
  socket.on('quitToLobby', () => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    returnLudoToLobby();
  });

  // ─── PROPOSE RESTART ───
  socket.on('proposeRestart', () => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    const pidsForSocket = Object.keys(gs.players).filter(id => gs.players[id].socketId === socket.id || gs.players[id].socketIds?.includes(socket.id));
    if (pidsForSocket.length === 0) return;
    
    if (gs.status === 'FINISHED') {
      startLudoMatchDirectly();
      return;
    }

    if (!gs.restartProposal) {
      gs.restartProposal = { votes: {} };
      const proposerName = gs.players[pidsForSocket[0]]?.name || 'A player';
      socket.to(room.id).emit('showRestartPrompt', { proposerName });
    }
    
    pidsForSocket.forEach(pid => gs.restartProposal.votes[pid] = true);
    checkRestart();
  });

  socket.on('acceptRestart', () => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (!gs.restartProposal) return;
    const pidsForSocket = Object.keys(gs.players).filter(id => gs.players[id].socketId === socket.id || gs.players[id].socketIds?.includes(socket.id));
    pidsForSocket.forEach(pid => gs.restartProposal.votes[pid] = true);
    checkRestart();
  });

  socket.on('declineRestart', () => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    gs.restartProposal = null;
    emit(room, 'restartDeclined');
  });

  function checkRestart() {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (!gs.restartProposal) return;
    const connectedSockets = new Set(Object.values(gs.players).filter(p => p.connected).map(p => p.socketId));
    const votedSockets = new Set(Object.keys(gs.restartProposal.votes).map(pid => gs.players[pid]?.socketId));
    
    emit(room, 'restartVoteUpdate', { votes: votedSockets.size, total: connectedSockets.size });

    if (votedSockets.size === connectedSockets.size && connectedSockets.size > 0) {
      startLudoMatchDirectly();
    }
  }

  socket.on('forceEndGame', () => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (gs.status !== 'PLAYING') return;
    if (isSocketHost(socket.id)) {
      checkAllFinished(room, true);
    }
  });

  socket.on('forceRestart', () => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    if (gs.status !== 'PLAYING' && gs.status !== 'FINISHED') return;
    if (isSocketHost(socket.id)) {
      startLudoMatchDirectly();
    }
  });

  // ─── DISCONNECT ───
  socket.on('playerEmote', (data) => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    emit(room, 'playerEmote', data);
  });

    // ─── ROOMS (up to 5 concurrent matches) ───
  socket.on('listRooms', (cb) => {
    const list = roomList();
    if (typeof cb === 'function') cb(list);
    socket.emit('roomsList', list);
  });

  socket.on('createRoom', (payload) => {
    const identity = payload || {};
    leaveRoomInternal(socket, true);
    const room = createLudoRoom();
    if (!room) return socket.emit('errorMsg', 'Maximum of 5 concurrent matches reached.');
    doIdentify({ persistentId: identity.persistentId, name: identity.name, dbId: identity.dbId, roomId: room.id });
  });

  socket.on('joinRoom', (payload) => {
    const roomId = payload && payload.roomId;
    if (!roomId || !payload.persistentId || !payload.name) return;
    if (socket.data.room && socket.data.room.id === roomId) {
      return socket.emit('roomJoined', { roomId: roomId, rooms: roomList() });
    }
    leaveRoomInternal(socket, true);
    doIdentify({ persistentId: payload.persistentId, name: payload.name, dbId: payload.dbId, roomId: roomId });
  });

  socket.on('leaveRoom', () => {
    leaveRoomInternal(socket, true);
    socket.emit('roomLeft', {});
  });

  // ─── LATENCY ───
  socket.on('pingCheck', (cb) => {
    if (typeof cb === 'function') cb(Date.now());
  });

  socket.on('pingReport', (data) => {
    const room = socket.data.room;
    if (!room || !data) return;
    let pid = data.playerId;
    if (!pid) {
      pid = Object.keys(room.gs.players).find(function (id) {
        const p = room.gs.players[id];
        return p && ((p.socketIds && p.socketIds.includes(socket.id)) || p.socketId === socket.id);
      });
    }
    if (pid && room.gs.players[pid]) {
      const ms = Math.max(0, Math.round(Number(data.ms) || 0));
      room.pingByPid[pid] = ms;
      emit(room, 'pingUpdate', { playerId: pid, ms: ms });
    }
  });

  // ─── VOICE CHAT (WebRTC signaling relay, room-scoped) ───
  socket.on('voiceJoin', (data) => {
    const room = socket.data.room;
    if (!room) return;
    room.voice.set(socket.id, { muted: !!(data && data.muted) });
    emit(room, 'voiceState', { socketId: socket.id, available: true, muted: !!(data && data.muted) });
    emitLobbyUpdate(room);
  });

  socket.on('voiceLeave', () => {
    const room = socket.data.room;
    if (!room) return;
    room.voice.delete(socket.id);
    emit(room, 'voiceState', { socketId: socket.id, available: false, muted: false });
    emitLobbyUpdate(room);
  });

  socket.on('voiceMute', (data) => {
    const room = socket.data.room;
    if (!room) return;
    const muted = !!(data && data.muted);
    const entry = room.voice.get(socket.id) || {};
    entry.muted = muted;
    room.voice.set(socket.id, entry);
    emit(room, 'voiceState', { socketId: socket.id, available: true, muted: muted });
  });

  socket.on('voiceSpeaking', (data) => {
    const room = socket.data.room;
    if (!room) return;
    socket.to(room.id).emit('voiceSpeaking', { socketId: socket.id, speaking: !!(data && data.speaking) });
  });

  function relayVoiceSignal(type, data) {
    const room = socket.data.room;
    if (!room || !data || !data.targetSocketId) return;
    if (!room.sockets.has(data.targetSocketId)) return;
    const payload = Object.assign({}, data, { type: type, fromSocketId: socket.id });
    delete payload.targetSocketId;
    socket.to(data.targetSocketId).emit('voiceSignal', payload);
  }

  socket.on('voiceOffer', (data) => relayVoiceSignal('offer', data));
  socket.on('voiceAnswer', (data) => relayVoiceSignal('answer', data));
  socket.on('voiceIce', (data) => relayVoiceSignal('ice', data));

  socket.on('disconnect', () => {
    const room = socket.data.room; if (!room) return;
    const gs = room.gs;
    const pids = Object.keys(gs.players).filter(id => gs.players[id].socketIds?.includes(socket.id) || gs.players[id].socketId === socket.id);
    pids.forEach(pid => {
      console.log(`- socket ${socket.id}  (${gs.players[pid].name})`);
      const p = gs.players[pid];
      if (p.socketIds) p.socketIds = p.socketIds.filter(id => id !== socket.id);
      
      if (!p.socketIds || p.socketIds.length === 0) {
        p.connected = false;

        if (gs.status === 'PLAYING' && gs.turnOrder[gs.currentTurnIndex] === pid) {
          gs.status = 'PAUSED';
          gs.pausedFor = pid;
          emit(room, 'gamePaused', { color: gs.players[pid].color, name: gs.players[pid].name });
          startDisconnectTimer(room, pid);
        }
      }
    });
    room.sockets.delete(socket.id);
    room.voice.delete(socket.id);
    emit(room, 'voiceState', { socketId: socket.id, available: false, muted: false });
    socket.leave(room.id);
    if (pids.length > 0) emitLobbyUpdate(room);
    if (room.id !== 'table-1' && room.sockets.size === 0 && room.gs.turnOrder.length === 0) ludoRooms.delete(room.id);
    broadcastRoomsList();
    // Abandoned-room recycle: if this was the last socket, reset/delete the
    // room after a grace period (reconnects cancel the timer in identify).
    if (room.sockets.size === 0 && ludoRooms.get(room.id) === room) {
      if (room._cleanupTimer) clearTimeout(room._cleanupTimer);
      room._cleanupTimer = setTimeout(function () {
        room._cleanupTimer = null;
        if (room.sockets.size > 0) return;
        if (room.id === 'table-1') {
          Object.assign(room.gs, freshGameState());
        } else {
          ludoRooms.delete(room.id);
        }
        broadcastRoomsList();
      }, 30000);
      if (room._cleanupTimer.unref) room._cleanupTimer.unref();
    }
  });
});

// ── Move execution ────────
function executeMove(room, pid, tokenIndex) {
  const gs = room.gs;
  if (gs.status !== 'PLAYING') return;
  if (!gs.players[pid]) return;
  if (gs.turnOrder[gs.currentTurnIndex] !== pid) return;
  const color = gs.players[pid].color;
  const roll = gs.diceRoll;
  if (!roll) return;
  const moves = getValidMoves(gs, color, roll);
  const move = moves.find(m => m.tokenIndex === tokenIndex && m.canMove);
  if (!move) return;

  const fromStep = gs.tokens[color][tokenIndex];
  gs.tokens[color][tokenIndex] = move.newStep;
  gs.lastMovedToken = { color, index: tokenIndex };
  emit(room, 'playSound', 'moveToken');
  gs.awaitingTokenSelection = false;

  let captured = null;
  let bonusRoll = false;

  if (move.newStep >= 1 && move.newStep <= 51) {
    const destCI = stepToCommonIndex(gs, color, move.newStep);
    if (!SAFE_SQUARES.includes(destCI)) {
      for (const oc of Object.keys(gs.tokens)) {
        if (oc === color) continue;
        const occ = [];
        gs.tokens[oc].forEach((s, i) => {
          if (s >= 1 && s <= 51 && stepToCommonIndex(gs, oc, s) === destCI) occ.push(i);
        });
        if (occ.length === 1) {
          gs.tokens[oc][occ[0]] = 0;
          captured = { color: oc, tokenIndex: occ[0] };
          emit(room, 'playSound', 'captureToken');
          bonusRoll = true;
          if (gs.players[pid]?.dbId) try { db.incrementStat(gs.players[pid].dbId, 'kills'); } catch(e){}
        }
      }
    }
  }

  let reachedHome = false;
  if (move.newStep === 57) {
    reachedHome = true;
    emit(room, 'playSound', 'homeToken');
    bonusRoll = true;
    if (gs.players[pid]?.dbId) try { db.incrementStat(gs.players[pid].dbId, 'tokens_home'); } catch(e){}
    if (gs.tokens[color].every(s => s === 57)) {
      gs.rankings.push({ playerId: pid, color, name: gs.players[pid].name, rank: gs.rankings.length + 1 });
      emit(room, 'playerFinished', { color, name: gs.players[pid].name, rank: gs.rankings.length, playerId: pid });
      checkAllFinished(room);
    }
  }

  if (roll === 6) bonusRoll = true;

  emit(room, 'tokenMoved', {
    color,
    tokenIndex,
    fromStep,
    toStep: move.newStep,
    capturedInfo: captured,
    isCapture: !!captured,
    reachedHome,
    allTokens: gs.tokens
  });

  if (gs.status === 'FINISHED') return;

  const moveDuration = Math.max(1, move.newStep - fromStep) * 190 + (captured ? 450 : 200);
  const turnDelay = Math.max(750, moveDuration + 250);

  if (bonusRoll) {
    gs.hasRolled = false;
    gs.awaitingTokenSelection = false;
    gs.diceRoll = null;
    setTimeout(() => {
      emit(room, 'bonusRoll', { color });
      if (gs.players[pid].isBot) {
        setTimeout(() => performRoll(room, pid), 1000);
      }
    }, turnDelay);
  } else {
    setTimeout(() => nextTurn(room), turnDelay);
  }
}

// ── BOOT ─────────────────────────────────────────────────────────────────────

// ════════════════════════════════════════════════════════════════
// MONOPOLY NAMESPACE
const monopolyIo = io.of('/monopoly');
const boardData = require('./public/monopoly/boardData.js');

function allGameSockets() {
  return [
    ...io.sockets.sockets.values(),
    ...monopolyIo.sockets.sockets.values()
  ];
}

function forceLogoutWhere(predicate, reason) {
  for (const socket of allGameSockets()) {
    if (predicate(socket)) {
      socket.emit('forceLogout', { reason });
      socket.disconnect(true);
    }
  }
}

function enforceSessionExpiry(socket) {
  if (!socket.session || !socket.session.expiresAt) return;
  const delay = Math.max(0, Number(socket.session.expiresAt) - Date.now());
  const timer = setTimeout(() => {
    socket.emit('sessionExpired', { reason: '24h-expired' });
    socket.disconnect(true);
  }, delay);
  socket.on('disconnect', () => clearTimeout(timer));
}

function hasDbIdentityAccess(socket, dbId) {
  if (!dbId) return true;
  if (!socket.session || Number(socket.session.playerId) !== Number(dbId)) {
    socket.emit('forceLogout', { reason: 'session-expired' });
    socket.disconnect(true);
    return false;
  }
  return true;
}

monopolyIo.use(async (socket, next) => {
  try {
    const token = getTokenFromHandshake(socket);
    const session = await sessions.getSession(token);
    socket.session = session;
    socket.sessionToken = session ? token : null;
    if (session) enforceSessionExpiry(socket);
  } catch (err) {
    socket.session = null;
    socket.sessionToken = null;
  }
  next();
});

let globalEndTurn = null;
const monopolyState = {
  status: 'LOBBY',
  host: null,
  players: {}, 
  turnOrder: [],
  currentTurnIndex: 0,
  properties: {}, // Track ownership: { tileIndex: { owner, houses: 0, mortgaged: false } }
  isRolling: false,
  lastDrawnCard: null,
  allPropertiesSold: false,
  activeTrades: {}
};

function enrichMonopolyPlayer(p) {
  if (!p) return;
  const isBot = !!p.isBot;
  const pubg = getPlayerPubgProfile(p.username, isBot, p.botTrait);
  Object.assign(p, pubg);
}

function areAllPropertiesSold() {
    return boardData.every((tile, idx) => {
        if (tile.type === 'property' || tile.type === 'station' || tile.type === 'utility') {
            return !!(monopolyState.properties[idx] && monopolyState.properties[idx].owner);
        }
        return true;
    });
}

const tokenColors = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#ec4899', '#f97316', '#06b6d4', '#8b5cf6'];
const tokenSymbols = [
    '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="M4 17h16v2H4zm2-2h12v-6c0-2-1.5-4-4-4h-4c-2.5 0-4 2-4 4v6z"/></svg>', // Hat
    '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="M21.9 14.2l-2.3-5.3c-.3-.8-1.2-1.4-2.1-1.4H6.5c-.9 0-1.7.6-2.1 1.4l-2.3 5.3C1.4 14.9 1 15.6 1 16.5V20c0 .6.4 1 1 1h1c.6 0 1-.4 1-1v-1h16v1c0 .6.4 1 1 1h1c.6 0 1-.4 1-1v-3.5c0-.9-.4-1.6-1.1-2.3zM7.5 9h9c.3 0 .6.2.7.4l1.6 3.6H5.2L6.8 9.4c.1-.2.4-.4.7-.4zm-3 8c-.8 0-1.5-.7-1.5-1.5S3.7 14 4.5 14 6 14.7 6 15.5 5.3 17 4.5 17zm15 0c-.8 0-1.5-.7-1.5-1.5s.7-1.5 1.5-1.5 1.5.7 1.5 1.5-.7 1.5-1.5 1.5z"/></svg>', // Car
    '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="M19 14h-5v-1c0-2-1.5-3.5-3.5-3.5H9V5c0-1.1-.9-2-2-2H5C3.9 3 3 3.9 3 5v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-3c0-1.1-.9-2-2-2z"/></svg>', // Boot
    '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="M19 8h-2V6c0-1.1-.9-2-2-2H9C7.9 4 7 4.9 7 6v1H5c-1.1 0-2 .9-2 2v6c0 1.1.9 2 2 2h1v3c0 1.1.9 2 2 2h2c1.1 0 2-.9 2-2v-3h2v3c0 1.1.9 2 2 2h2c1.1 0 2-.9 2-2v-5h1c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2z"/></svg>', // Dog
    '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="M22 17c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2 0-.7.4-1.4 1-1.7V5c0-1.1.9-2 2-2h4c.7 0 1.4.4 1.7 1h4.6c.3-.6 1-1 1.7-1h4c1.1 0 2 .9 2 2v10.3c.6.3 1 1 1 1.7z"/></svg>', // Ship
    '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="M14 2c-1.1 0-2 .9-2 2 0 .4.1.7.3 1H9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v9H8v2h8v-2h-2v-9h1c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2h-.3c.2-.3.3-.6.3-1 0-1.1-.9-2-2-2z"/></svg>', // Horse
    '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="M21 16h-2v-2h-5l-2-6H4c-1.1 0-2 .9-2 2v2h2v4c0 1.1.9 2 2 2h2c1.1 0 2-.9 2-2v-2h5l2 6h4c1.1 0 2-.9 2-2v-2z"/></svg>', // Cart
    '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="M16 4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-3 12h-2v-2h2v2zm0-4h-2v-2h2v2zm0-4h-2V6h2v2z"/></svg>'  // Thimble
];

let auctionInterval = null;
let botAuctionTimeout = null;
let botTurnTimeout = null;

function checkBotAuctionBid() {
    if (monopolyState.status !== 'AUCTION' || !monopolyState.auction) return;
    if (botAuctionTimeout) clearTimeout(botAuctionTimeout);

    const auc = monopolyState.auction;
    const tileData = boardData[auc.tileIndex];
    const tilePrice = tileData ? (tileData.price || 1000) : 1000;

    // Find bot bidders who are still active and not the current highest bidder
    const candidateBots = auc.activeBidders
        .map(uuid => monopolyState.players[uuid])
        .filter(p => p && p.isBot && p.uuid !== auc.highestBidder);

    if (candidateBots.length === 0) return;

    // Pick one bot to consider bidding
    const bot = candidateBots[Math.floor(Math.random() * candidateBots.length)];
    let valuationMultiplier = 0.95;
    if (tileData && tileData.group) {
        const groupProps = boardData.filter(t => t.group && t.group === tileData.group);
        const botOwned = groupProps.filter(t => monopolyState.properties[t.id]?.owner === bot.uuid).length;
        const opponentMaxOwned = Math.max(0, ...Object.keys(monopolyState.players).filter(id => id !== bot.uuid).map(oid => {
            return groupProps.filter(t => monopolyState.properties[t.id]?.owner === oid).length;
        }));

        if (botOwned >= 1) {
            valuationMultiplier = (botOwned === groupProps.length - 1) ? 1.35 : 1.15;
        } else if (opponentMaxOwned === groupProps.length - 1) {
            valuationMultiplier = 1.25; // Counter/block opponent monopoly
        }
    } else if (tileData?.type === 'station') {
        valuationMultiplier = 1.10;
    } else if (tileData?.type === 'utility') {
        valuationMultiplier = 1.05;
    }

    const maxValuation = Math.min(bot.cash - 500, Math.floor(tilePrice * valuationMultiplier));

    // Delay bot reaction between 1.2s and 2.5s so human players can see and bid
    const delay = 1200 + Math.floor(Math.random() * 1200);

    botAuctionTimeout = setTimeout(() => {
        if (monopolyState.status !== 'AUCTION' || !monopolyState.auction) return;
        const currentAuc = monopolyState.auction;
        if (!currentAuc.activeBidders.includes(bot.uuid) || bot.uuid === currentAuc.highestBidder) {
            checkBotAuctionBid();
            return;
        }

        const bidIncrements = [10, 20, 50];
        let chosenIncrement = 10;
        if (currentAuc.currentBid + 50 <= maxValuation) {
            chosenIncrement = bidIncrements[Math.floor(Math.random() * bidIncrements.length)];
        } else if (currentAuc.currentBid + 20 <= maxValuation) {
            chosenIncrement = Math.random() < 0.5 ? 20 : 10;
        }

        const newBid = currentAuc.currentBid + chosenIncrement;

        if (newBid <= maxValuation && bot.cash >= newBid) {
            currentAuc.currentBid = newBid;
            currentAuc.highestBidder = bot.uuid;
            currentAuc.timer = Math.max(currentAuc.timer, 10); // reset countdown timer
            monopolyIo.emit('systemMessage', `🤖 ${bot.username} placed a bid of $${newBid}!`);
            monopolyIo.emit('gameState', monopolyState);

            // Allow other bots or human to react
            checkBotAuctionBid();
        } else {
            // Bot folds
            currentAuc.activeBidders = currentAuc.activeBidders.filter(id => id !== bot.uuid);
            monopolyIo.emit('systemMessage', `🤖 ${bot.username} folded from the auction.`);
            monopolyIo.emit('gameState', monopolyState);

            if ((currentAuc.activeBidders.length < 2 && currentAuc.highestBidder) || currentAuc.activeBidders.length === 0) {
                endAuction();
            } else {
                checkBotAuctionBid();
            }
        }
    }, delay);
}

function startAuction(tileIndex, basePrice) {
    monopolyState.status = 'AUCTION';
    if (botAuctionTimeout) clearTimeout(botAuctionTimeout);
    if (auctionInterval) clearInterval(auctionInterval);

    // All solvent players (human, local, and bots) join the auction
    const activeUuids = monopolyState.turnOrder.filter(uuid => {
        const p = monopolyState.players[uuid];
        return p && !p.debtState && (p.online || p.isBot || p.isLocal);
    });

    const tile = boardData[tileIndex];
    const startingBid = Math.max(10, Math.floor((tile?.price || 100) * 0.1));

    monopolyState.auction = {
        tileIndex,
        currentBid: startingBid,
        highestBidder: null,
        activeBidders: activeUuids,
        timer: 15
    };

    monopolyIo.emit('gameState', monopolyState);
    monopolyIo.emit('systemMessage', `📢 Live Auction started for ${tile ? tile.name : 'Property'}! Starting bid: $${startingBid}`);

    auctionInterval = setInterval(() => {
        if (monopolyState.status !== 'AUCTION' || !monopolyState.auction) {
            clearInterval(auctionInterval);
            return;
        }
        monopolyState.auction.timer--;
        if (monopolyState.auction.timer <= 0) {
            endAuction();
        } else if (monopolyState.auction.activeBidders.length < 2 && monopolyState.auction.highestBidder) {
            endAuction();
        } else if (monopolyState.auction.activeBidders.length === 0) {
            endAuction();
        } else {
            monopolyIo.emit('gameState', monopolyState); // Sync countdown timer
        }
    }, 1000);

    // Kick off bot auction bids
    checkBotAuctionBid();
}

function endAuction() {
    if (auctionInterval) clearInterval(auctionInterval);
    if (botAuctionTimeout) clearTimeout(botAuctionTimeout);

    const auc = monopolyState.auction;
    if (!auc) return;

    monopolyState.status = 'PLAYING';
    monopolyState.auction = null;

    if (auc.highestBidder) {
        const winner = monopolyState.players[auc.highestBidder];
        if (winner) {
            winner.cash -= auc.currentBid;
            winner.cash = Math.round(winner.cash);
            monopolyState.properties[auc.tileIndex] = { owner: auc.highestBidder, houses: 0, mortgaged: false };
            const wasAllSold = monopolyState.allPropertiesSold;
            monopolyState.allPropertiesSold = areAllPropertiesSold();
            if (!wasAllSold && monopolyState.allPropertiesSold) {
                monopolyIo.emit('systemMessage', "🎉 All properties have been purchased! Property trading and negotiations are now OPEN!");
            }
            monopolyIo.emit('systemMessage', `🎉 ${winner.username} won the auction for ${boardData[auc.tileIndex].name} at $${auc.currentBid}!`);
        }
    } else {
        monopolyIo.emit('systemMessage', `🏛️ All players passed. ${boardData[auc.tileIndex].name} was returned to the Bank.`);
    }

    monopolyIo.emit('gameState', monopolyState);
    setTimeout(() => { if (globalEndTurn) globalEndTurn(); }, 2000);
}

// Auction Socket Events

function applyCard(uuid, card) {
    const player = monopolyState.players[uuid];
    if (!player) return false;

    const deckType = card.deck || (card.action === 'advance_utility' || card.action === 'advance_rail' ? 'chance' : 'chest');
    monopolyState.lastDrawnCard = {
        deck: deckType,
        title: card.title || (deckType === 'chance' ? 'CHANCE' : 'COMMUNITY CHEST'),
        text: card.text,
        subtext: card.subtext || '',
        playerName: player.username,
        playerColor: player.color || '#3b82f6',
        symbol: deckType === 'chest' ? '🎁' : '❓',
        timestamp: Date.now()
    };

    monopolyIo.emit('systemMessage', `${player.username} drew: "${card.text}"`);
    monopolyIo.emit('cardDrawn', monopolyState.lastDrawnCard);
    let moved = false;
    const oldPos = player.position;

    if (card.action === 'advance_to') {
        player.position = card.target;
        if (card.target === 0 || player.position < oldPos) {
            player.cash += 2000;
            player.cash = Math.round(player.cash);
            monopolyIo.emit('systemMessage', `💰 ${player.username} collected $2000 for passing/reaching GO.`);
        }
        moved = true;
    } else if (card.action === 'advance_rail') {
        const p = player.position;
        let target = 5;
        if (p >= 5 && p < 15) target = 15;
        else if (p >= 15 && p < 25) target = 25;
        else if (p >= 25 && p < 35) target = 35;

        if (target === 5 && p >= 35) {
            player.cash += 2000;
            player.cash = Math.round(player.cash);
            monopolyIo.emit('systemMessage', `💰 ${player.username} passed GO and collected $2000.`);
        }
        player.position = target;
        moved = true;
    } else if (card.action === 'advance_utility') {
        const p = player.position;
        let target = 12;
        if (p >= 12 && p < 28) target = 28;

        if (target === 12 && p >= 28) {
            player.cash += 2000;
            player.cash = Math.round(player.cash);
            monopolyIo.emit('systemMessage', `💰 ${player.username} passed GO and collected $2000.`);
        }
        player.position = target;
        player.isUtilityCardMove = true;
        moved = true;
    } else if (card.action === 'go_back_3') {
        player.position = (player.position - 3 + 40) % 40;
        moved = true;
    } else if (card.action === 'get_out_jail') {
        player.getOutJailFree = (player.getOutJailFree || 0) + 1;
        player.getOutCards = (player.getOutCards || 0) + 1;
    } else if (card.action === 'go_jail') {
        player.position = 10;
        player.inJail = true;
        player.jailTurns = 0;
        player.doublesCount = 0;
        player.justRolledDouble = false;
        moved = true;
    } else if (card.action.startsWith('pay_all')) {
        const amt = card.amount || 50;
        let totalPaid = 0;
        monopolyState.turnOrder.forEach(uid => {
            if (uid !== uuid && monopolyState.players[uid]) {
                totalPaid += amt;
            }
        });

        if (player.cash >= totalPaid) {
            player.cash -= totalPaid;
            monopolyState.turnOrder.forEach(uid => {
                if (uid !== uuid && monopolyState.players[uid]) {
                    monopolyState.players[uid].cash += amt;
                }
            });
        } else {
            monopolyIo.emit('systemMessage', `${player.username} does not have enough cash to pay all players!`);
            player.debtState = { type: 'pay_all', amount: totalPaid, creditor: null, payAllAmount: amt };
        }
    } else if (card.action.startsWith('collect_from_all')) {
        const amt = card.amount || 10;
        let totalCollected = 0;
        monopolyState.turnOrder.forEach(uid => {
            if (uid !== uuid && monopolyState.players[uid]) {
                monopolyState.players[uid].cash -= amt;
                totalCollected += amt;
            }
        });
        player.cash += totalCollected;
    } else if (card.action === 'street_repairs') {
        let houses = 0;
        let hotels = 0;
        const boardData = require('./public/monopoly/boardData.js');
        boardData.forEach((t, i) => {
            if (t.type === 'property' && monopolyState.properties[i] && monopolyState.properties[i].owner === uuid) {
                const h = monopolyState.properties[i].houses || 0;
                if (h === 5) {
                    hotels += 1;
                } else {
                    houses += h;
                }
            }
        });
        const total = (houses * 200) + (hotels * 800);
        if (player.cash >= total) {
            player.cash -= total;
        } else {
            monopolyIo.emit('systemMessage', `${player.username} does not have enough cash for street repairs!`);
            player.debtState = { type: 'street_repairs', amount: total, creditor: null };
        }
    } else if (card.action.startsWith('pay_')) {
        const amt = parseInt(card.action.split('_')[1], 10);
        if (player.cash >= amt) {
            player.cash -= amt;
        } else {
            monopolyIo.emit('systemMessage', `${player.username} does not have enough cash to pay!`);
            player.debtState = { type: 'card_pay', amount: amt, creditor: null };
        }
    } else if (card.action.startsWith('collect_')) {
        const amt = parseInt(card.action.split('_')[1], 10);
        player.cash += amt;
    }
    return moved;
}

function deduplicateMonopolyLobby() {
    if (monopolyState.status !== 'LOBBY') return;
    const seenNames = new Set();
    const seenDbIds = new Set();
    const toRemove = [];

    // Prioritize keeping online players first
    const sortedUuids = [...monopolyState.turnOrder].sort((a, b) => {
        const pa = monopolyState.players[a];
        const pb = monopolyState.players[b];
        if (pa?.online && !pb?.online) return -1;
        if (!pa?.online && pb?.online) return 1;
        return 0;
    });

    for (const uid of sortedUuids) {
        const p = monopolyState.players[uid];
        if (!p || p.isBot) continue;
        
        const lowerName = p.username ? p.username.toLowerCase() : '';
        const dbId = p.dbId;

        const isDup = (dbId && seenDbIds.has(dbId)) || (lowerName && seenNames.has(lowerName));
        if (isDup) {
            toRemove.push(uid);
        } else {
            if (dbId) seenDbIds.add(dbId);
            if (lowerName) seenNames.add(lowerName);
        }
    }

    toRemove.forEach(uid => {
        delete monopolyState.players[uid];
        monopolyState.turnOrder = monopolyState.turnOrder.filter(id => id !== uid);
        if (monopolyState.matchParticipants) {
            monopolyState.matchParticipants = monopolyState.matchParticipants.filter(s => s.uuid !== uid);
        }
    });

    // Ensure host is valid and online
    if (!monopolyState.host || !monopolyState.players[monopolyState.host] || !monopolyState.players[monopolyState.host].online) {
        const firstOnlineHuman = monopolyState.turnOrder.find(uid => {
            const p = monopolyState.players[uid];
            return p && !p.isBot && p.online;
        });
        if (firstOnlineHuman) {
            monopolyState.host = firstOnlineHuman;
        }
    }
}

monopolyIo.on('connection', (socket) => {

    socket.on('addLocalPlayer', (data) => {
        if (monopolyState.status === 'LOBBY' && monopolyState.turnOrder.length < 8) {
            const playerName = (typeof data === 'object' && data.name) ? data.name.trim() : (typeof data === 'string' ? data.trim() : '');
            const dbId = (typeof data === 'object' && data.dbId) ? data.dbId : null;
            if (!playerName) return;
            if (!hasDbIdentityAccess(socket, dbId)) return;

            // Check if player with this dbId or username is already in the lobby
            const alreadyInLobby = Object.values(monopolyState.players).some(p => 
                (dbId && p.dbId === dbId) || (p.username.toLowerCase() === playerName.toLowerCase())
            );
            if (alreadyInLobby) {
                socket.emit('errorMsg', `${playerName} is already in the game!`);
                return;
            }

            const localId = 'local_' + (dbId ? dbId + '_' : '') + Math.floor(Math.random() * 100000);
            const neonColors = ['#ef4444', '#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];
            const color = neonColors[monopolyState.turnOrder.length % neonColors.length];
            monopolyState.players[localId] = {
                uuid: localId,
                username: playerName,
                dbId: dbId,
                cash: 15000,
                position: 0,
                color: color,
                symbol: tokenSymbols[monopolyState.turnOrder.length % tokenSymbols.length],
                online: true, isBot: false, isLocal: true, hostId: socket.uuid,
                doublesCount: 0, inJail: false, jailTurns: 0, getOutCards: 0
            };
            enrichMonopolyPlayer(monopolyState.players[localId]);
            monopolyState.turnOrder.push(localId);
            monopolyIo.emit('systemMessage', `${playerName} joined the lobby.`);
            monopolyIo.emit('gameState', monopolyState);
        }
    });

    socket.on('removePlayer', (targetUuid) => {
        if (monopolyState.status === 'LOBBY') {
            if (targetUuid === socket.uuid) return;
            const p = monopolyState.players[targetUuid];
            if (p) {
                delete monopolyState.players[targetUuid];
                monopolyState.turnOrder = monopolyState.turnOrder.filter(id => id !== targetUuid);
                if (monopolyState.matchParticipants) {
                    monopolyState.matchParticipants = monopolyState.matchParticipants.filter(saved => saved.uuid !== targetUuid);
                }
                if (monopolyState.host === targetUuid) {
                    const nextHost = monopolyState.turnOrder.find(id => monopolyState.players[id] && !monopolyState.players[id].isBot && monopolyState.players[id].online);
                    monopolyState.host = nextHost || null;
                }
                monopolyIo.emit('systemMessage', `${p.username} was removed from the lobby.`);
                monopolyIo.emit('gameState', monopolyState);
            }
        }
    });

    socket.on('editName', (data) => {
        const uuid = socket.uuid || (data && data.uuid);
        if (monopolyState.status === 'LOBBY' && uuid) {
            const p = monopolyState.players[uuid];
            const newName = (typeof data === 'object' && data.name) ? data.name.trim() : (typeof data === 'string' ? data.trim() : '');
            const dbId = (typeof data === 'object' && data.dbId) ? data.dbId : null;
            if (!hasDbIdentityAccess(socket, dbId)) return;
            if (p && newName && newName.length > 0) {
                const oldName = p.username;
                p.username = newName.substring(0, 15);
                if (dbId) p.dbId = dbId;
                enrichMonopolyPlayer(p);
                monopolyIo.emit('systemMessage', `${oldName} switched profile to ${p.username}.`);
                monopolyIo.emit('gameState', monopolyState);
            }
        }
    });

    socket.on('joinGame', (data) => {
        if (!data || !data.uuid) return;
        const requestedName = (data.username && !data.username.startsWith('Guest ') && data.username !== 'Guest') 
            ? data.username.trim() 
            : (monopolyState.players[data.uuid]?.username || data.username || 'Player 1');
        const dbId = data.dbId || null;
        if (!hasDbIdentityAccess(socket, dbId)) return;

        // Check if an existing human player with this uuid, dbId, or username already exists
        let targetUuid = data.uuid;
        const existingUuid = Object.keys(monopolyState.players).find(id => {
            const p = monopolyState.players[id];
            if (!p || p.isBot) return false;
            if (id === data.uuid) return true;
            if (dbId && p.dbId && p.dbId === dbId) return true;
            if (p.username && requestedName && p.username.toLowerCase() === requestedName.toLowerCase()) return true;
            return false;
        });

        if (existingUuid) {
            targetUuid = existingUuid;
        }

        socket.uuid = targetUuid;
        socket.emit('identityUpdated', targetUuid);

        if (monopolyState.players[targetUuid]) {
            const p = monopolyState.players[targetUuid];
            p.online = true;
            if (requestedName) p.username = requestedName;
            if (dbId) p.dbId = dbId;
            enrichMonopolyPlayer(p);
            if (!monopolyState.turnOrder.includes(targetUuid)) {
                monopolyState.turnOrder.push(targetUuid);
            }
        } else {
            const neonColors = ['#ef4444', '#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];
            const color = neonColors[monopolyState.turnOrder.length % neonColors.length];
            monopolyState.players[targetUuid] = {
                uuid: targetUuid,
                username: requestedName,
                dbId: dbId,
                cash: 15000,
                position: 0,
                color: color,
                symbol: tokenSymbols[monopolyState.turnOrder.length % tokenSymbols.length],
                online: true, isBot: false,
                doublesCount: 0,
                inJail: false,
                debtState: false,
                pendingAction: null,
                getOutJailFree: 0
            };
            enrichMonopolyPlayer(monopolyState.players[targetUuid]);
            if (!monopolyState.turnOrder.includes(targetUuid)) {
                monopolyState.turnOrder.push(targetUuid);
            }
        }

        deduplicateMonopolyLobby();

        if (!monopolyState.host || !monopolyState.players[monopolyState.host] || !monopolyState.players[monopolyState.host].online) {
            monopolyState.host = targetUuid;
        }
        monopolyIo.emit('systemMessage', `${monopolyState.players[targetUuid].username} connected to the lobby.`);
        monopolyIo.emit('gameState', monopolyState);
    });

    socket.on('addBot', () => {
        if (true && monopolyState.status === 'LOBBY' && monopolyState.turnOrder.length < 8) {
            const botId = 'bot_' + Math.floor(Math.random() * 10000);
            const neonColors = ['#ef4444', '#10b981', '#3b82f6', '#d97706', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];
            const color = neonColors[monopolyState.turnOrder.length % neonColors.length];
            const botName = getRandomBotName(Object.values(monopolyState.players).map(p => p.username));
            monopolyState.players[botId] = {
                uuid: botId,
                username: botName,
                cash: 15000,
                position: 0,
                color: color,
                symbol: tokenSymbols[monopolyState.turnOrder.length % tokenSymbols.length],
                online: true, isBot: true,
                doublesCount: 0,
                inJail: false,
                debtState: false,
                pendingAction: null,
                getOutJailFree: 0
            };
            enrichMonopolyPlayer(monopolyState.players[botId]);
            monopolyState.turnOrder.push(botId);
            monopolyIo.emit('systemMessage', `${monopolyState.players[botId].username} joined the lobby.`);
            monopolyIo.emit('gameState', monopolyState);
        }
    });

    socket.on('addTwoBots', () => {
        if (monopolyState.status !== 'LOBBY') return;
        const added = [];
        for (let i = 0; i < 2; i++) {
            if (monopolyState.turnOrder.length < 8) {
                const botId = 'bot_' + Math.floor(Math.random() * 10000);
                const neonColors = ['#ef4444', '#10b981', '#3b82f6', '#d97706', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];
                const color = neonColors[monopolyState.turnOrder.length % neonColors.length];
                const existingNames = Object.values(monopolyState.players).map(p => p.username).concat(added);
                const botName = getRandomBotName(existingNames);
                added.push(botName);
                monopolyState.players[botId] = {
                    uuid: botId,
                    username: botName,
                    cash: 15000,
                    position: 0,
                    color: color,
                    symbol: tokenSymbols[monopolyState.turnOrder.length % tokenSymbols.length],
                    online: true, isBot: true,
                    doublesCount: 0,
                    inJail: false,
                    debtState: false,
                    pendingAction: null,
                    getOutJailFree: 0
                };
                enrichMonopolyPlayer(monopolyState.players[botId]);
                monopolyState.turnOrder.push(botId);
                added.push(monopolyState.players[botId].username);
            }
        }
        if (added.length > 0) {
            monopolyIo.emit('systemMessage', `${added.join(' and ')} joined the lobby.`);
            monopolyIo.emit('gameState', monopolyState);
        }
    });

    const initialChanceDeck = [
        { deck: 'chance', title: 'Advance to GO', text: 'Advance to GO.', subtext: 'Collect $2000 as you cross GO.', action: 'advance_to', target: 0 },
        { deck: 'chance', title: 'Advance to Mumbai', text: 'Take a trip to Mumbai.', subtext: 'If you pass GO, collect $2000.', action: 'advance_to', target: 24 },
        { deck: 'chance', title: 'Advance to Kobe', text: 'Advance to Kobe.', subtext: 'If you pass GO, collect $2000.', action: 'advance_to', target: 11 },
        { deck: 'chance', title: 'Advance to Nearest Utility', text: 'Advance token to the nearest Utility.', subtext: 'If unowned, you may buy it from the Bank. If owned, throw dice and pay owner 10 times the amount rolled (100x roll in Megacity economy)!', action: 'advance_utility' },
        { deck: 'chance', title: 'Advance to Nearest Railroad', text: 'Advance token to the nearest Railroad.', subtext: 'If unowned, you may buy it from the Bank. If owned, pay owner regular railroad rent.', action: 'advance_rail' },
        { deck: 'chance', title: 'Bank Dividend', text: 'Bank pays you dividend of $500.', subtext: 'Collect $500 from the Bank.', action: 'collect_500' },
        { deck: 'chance', title: 'Get Out of Jail Free', text: 'Get Out of Jail Free.', subtext: 'This card may be kept until needed or used automatically when in Jail.', action: 'get_out_jail' },
        { deck: 'chance', title: 'Go Back 3 Spaces', text: 'Go Back 3 Spaces.', subtext: 'Move backwards 3 spaces and follow instructions on that tile.', action: 'go_back_3' },
        { deck: 'chance', title: 'Go Directly to Jail', text: 'Go directly to Jail.', subtext: 'Do not pass GO, do not collect $2000.', action: 'go_jail' },
        { deck: 'chance', title: 'Poor Tax', text: 'Pay Poor Tax of $200.', subtext: 'Pay $200 to the Bank.', action: 'pay_200' },
        { deck: 'chance', title: 'Trip to Rail 3', text: 'Take a trip to Rail 3.', subtext: 'If you pass GO, collect $2000.', action: 'advance_to', target: 5 },
        { deck: 'chance', title: 'Advance to Baku', text: 'Advance to Baku (Boardwalk).', subtext: 'If you pass GO, collect $2000.', action: 'advance_to', target: 39 },
        { deck: 'chance', title: 'Chairman of the Board', text: 'Elected Chairman of the Board.', subtext: 'Pay each player $500.', action: 'pay_all', amount: 500 },
        { deck: 'chance', title: 'Building Loan Matures', text: 'Your building loan matures.', subtext: 'Collect $1500 from the Bank.', action: 'collect_1500' },
        { deck: 'chance', title: 'Speeding Fine', text: 'Speeding fine $200.', subtext: 'Pay $200 fine to the Bank.', action: 'pay_200' },
        { deck: 'chance', title: 'Crossword Competition', text: 'Won a crossword competition.', subtext: 'Collect $1000 prize from the Bank.', action: 'collect_1000' }
    ];

    const initialChestDeck = [
        { deck: 'chest', title: 'Advance to GO', text: 'Advance to GO.', subtext: 'Collect $2000 reward.', action: 'advance_to', target: 0 },
        { deck: 'chest', title: 'Bank Error in Your Favor', text: 'Bank error in your favor.', subtext: 'Collect $2000 from the Bank.', action: 'collect_2000' },
        { deck: 'chest', title: 'Doctor\'s Fees', text: 'Doctor\'s fees.', subtext: 'Pay $500 to the Bank.', action: 'pay_500' },
        { deck: 'chest', title: 'Stock Sale', text: 'From sale of stock you get $500.', subtext: 'Collect $500 from the Bank.', action: 'collect_500' },
        { deck: 'chest', title: 'Get Out of Jail Free', text: 'Get Out of Jail Free.', subtext: 'This card may be kept until needed.', action: 'get_out_jail' },
        { deck: 'chest', title: 'Go Directly to Jail', text: 'Go directly to Jail.', subtext: 'Do not pass GO, do not collect $2000.', action: 'go_jail' },
        { deck: 'chest', title: 'Holiday Fund Matures', text: 'Holiday Fund matures.', subtext: 'Receive $1000 from the Bank.', action: 'collect_1000' },
        { deck: 'chest', title: 'Income Tax Refund', text: 'Income tax refund.', subtext: 'Collect $2000 from the Bank.', action: 'collect_2000' },
        { deck: 'chest', title: 'It is Your Birthday', text: 'It is your birthday!', subtext: 'Collect $100 gift from every player.', action: 'collect_from_all', amount: 100 },
        { deck: 'chest', title: 'Life Insurance Matures', text: 'Life insurance matures.', subtext: 'Collect $1000 from the Bank.', action: 'collect_1000' },
        { deck: 'chest', title: 'Hospital Fees', text: 'Pay hospital fees of $500.', subtext: 'Pay $500 to the Bank.', action: 'pay_500' },
        { deck: 'chest', title: 'School Fees', text: 'Pay school fees of $500.', subtext: 'Pay $500 to the Bank.', action: 'pay_500' },
        { deck: 'chest', title: 'Consultancy Fee', text: 'Receive $250 consultancy fee.', subtext: 'Collect $250 from the Bank.', action: 'collect_250' },
        { deck: 'chest', title: 'Street Repairs', text: 'Assessed for street repairs.', subtext: 'Pay $200 per house and $800 per hotel.', action: 'street_repairs' },
        { deck: 'chest', title: 'Beauty Contest', text: 'Won 2nd prize in a beauty contest.', subtext: 'Collect $1000 prize.', action: 'collect_1000' },
        { deck: 'chest', title: 'Inheritance', text: 'You inherit $1000.', subtext: 'Collect $1000 inheritance.', action: 'collect_1000' }
    ];

    function shuffleDeck(deck) {
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        return deck;
    }

    function resetMonopolyDecks() {
        monopolyState.chanceDeck = shuffleDeck([...initialChanceDeck]);
        monopolyState.chestDeck = shuffleDeck([...initialChestDeck]);
    }

    function restoreAndResetMonopolyPlayers() {
        if (monopolyState.matchParticipants && monopolyState.matchParticipants.length > 0) {
            monopolyState.matchParticipants.forEach(saved => {
                const uid = saved.uuid;
                if (!monopolyState.players[uid]) {
                    monopolyState.players[uid] = { ...saved };
                }
                if (!monopolyState.turnOrder.includes(uid)) {
                    monopolyState.turnOrder.push(uid);
                }
            });
        }

        const connectedUuids = new Set();
        const connectedSockets = monopolyIo.sockets?.sockets || monopolyIo.sockets;
        if (connectedSockets) {
            const socketIterable = typeof connectedSockets.values === 'function' 
                ? connectedSockets.values() 
                : (Array.isArray(connectedSockets) ? connectedSockets : Object.values(connectedSockets));
            for (const s of socketIterable) {
                if (s && s.uuid) {
                    connectedUuids.add(s.uuid);
                    if (monopolyState.players[s.uuid]) {
                        monopolyState.players[s.uuid].online = true;
                        if (!monopolyState.turnOrder.includes(s.uuid)) {
                            monopolyState.turnOrder.push(s.uuid);
                        }
                    }
                }
            }
        }

        Object.values(monopolyState.players).forEach(p => {
            p.cash = 15000;
            p.position = 0;
            p.inJail = false;
            p.jailTurns = 0;
            p.doublesCount = 0;
            p.pendingAction = null;
            p.debtState = false;
            p.getOutJailFree = 0;
            p.getOutCards = 0;
            p.justRolledDouble = false;
            if (!p.isBot && !p.isLocal) {
                p.online = connectedUuids.has(p.uuid);
            }
        });

        deduplicateMonopolyLobby();

        // Ensure host is valid and online
        if (!monopolyState.host || !monopolyState.players[monopolyState.host] || !monopolyState.players[monopolyState.host].online) {
            const firstOnlineHuman = monopolyState.turnOrder.find(uid => {
                const p = monopolyState.players[uid];
                return p && !p.isBot && p.online;
            });
            if (firstOnlineHuman) {
                monopolyState.host = firstOnlineHuman;
            }
        }
    }

    socket.on('startGame', () => {
        if (monopolyState.status === 'LOBBY') {
            if (monopolyState.turnOrder.length < 2) {
                socket.emit('errorMsg', "At least 2 players are needed to start the game! Add a bot or local player.");
                return;
            }
            monopolyState.status = 'PLAYING';
            monopolyState.currentTurnIndex = 0;
            monopolyState.lastDrawnCard = null;
            monopolyState.allPropertiesSold = areAllPropertiesSold();
            monopolyState.activeTrades = {};
            monopolyState.matchParticipants = monopolyState.turnOrder.map(uuid => {
                const p = monopolyState.players[uuid];
                return { ...p };
            });

            resetMonopolyDecks();
            monopolyState.isRolling = false;
            if (botTurnTimeout) { clearTimeout(botTurnTimeout); botTurnTimeout = null; }
            if (auctionInterval) { clearInterval(auctionInterval); auctionInterval = null; }
            if (botAuctionTimeout) { clearTimeout(botAuctionTimeout); botAuctionTimeout = null; }
            monopolyIo.emit('systemMessage', `The game has started!`);
            monopolyIo.emit('gameState', monopolyState);
            checkBotTurn();
        }
    });

    socket.on('quitToLobby', () => {
        monopolyState.status = 'LOBBY';
        monopolyState.properties = {};
        monopolyState.currentTurnIndex = 0;
        monopolyState.auction = null;
        monopolyState.isRolling = false;
        monopolyState.lastDrawnCard = null;
        monopolyState.allPropertiesSold = false;
        monopolyState.activeTrades = {};
        if (botTurnTimeout) { clearTimeout(botTurnTimeout); botTurnTimeout = null; }
        if (auctionInterval) { clearInterval(auctionInterval); auctionInterval = null; }
        if (botAuctionTimeout) { clearTimeout(botAuctionTimeout); botAuctionTimeout = null; }
        
        restoreAndResetMonopolyPlayers();
        
        monopolyIo.emit('systemMessage', "The game was reset to the Lobby.");
        monopolyIo.emit('gameState', monopolyState);
    });

    socket.on('restartGame', () => {
        monopolyState.properties = {};
        monopolyState.currentTurnIndex = 0;
        monopolyState.auction = null;
        monopolyState.isRolling = false;
        monopolyState.lastDrawnCard = null;
        monopolyState.allPropertiesSold = false;
        monopolyState.activeTrades = {};
        if (botTurnTimeout) { clearTimeout(botTurnTimeout); botTurnTimeout = null; }
        if (auctionInterval) { clearInterval(auctionInterval); auctionInterval = null; }
        if (botAuctionTimeout) { clearTimeout(botAuctionTimeout); botAuctionTimeout = null; }
        
        restoreAndResetMonopolyPlayers();

        if (monopolyState.turnOrder.length >= 2) {
            monopolyState.status = 'PLAYING';
            resetMonopolyDecks();
            monopolyIo.emit('systemMessage', "🎮 New match started! Let the battle begin!");
            monopolyIo.emit('gameState', monopolyState);
            checkBotTurn();
        } else {
            monopolyState.status = 'LOBBY';
            monopolyIo.emit('systemMessage', "Game reset to Lobby.");
            monopolyIo.emit('gameState', monopolyState);
        }
    });

    socket.on('rollDice', () => {
        const currentPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
        const player = monopolyState.players[currentPid];
        const canControl = player && (socket.uuid === currentPid || (player.isLocal && (player.hostId === socket.uuid || !player.hostId || monopolyState.host === socket.uuid)));
        if (canControl) {
            handleRollDice(currentPid);
        }
    });

    socket.on('payJailFine', () => {
        const currentPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
        const player = monopolyState.players[currentPid];
        const canControl = player && (socket.uuid === currentPid || (player.isLocal && (player.hostId === socket.uuid || !player.hostId || monopolyState.host === socket.uuid)));
        if (canControl) {
            if (player.inJail) {
                if (player.cash >= 50) {
                    player.cash -= 50;
                    player.inJail = false;
                    player.jailTurns = 0;
                    monopolyIo.emit('systemMessage', `${player.username} paid $50 to leave jail.`);
                    monopolyIo.emit('gameState', monopolyState);
                } else {
                    socket.emit('errorMsg', "Insufficient funds. Roll for doubles!");
                }
            }
        }
    });

    

    
    socket.on('buyProperty', (willBuy) => {
        const currentPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
        const pAuth = monopolyState.players[currentPid];
        const canControl = pAuth && (socket.uuid === currentPid || (pAuth.isLocal && (pAuth.hostId === socket.uuid || !pAuth.hostId || monopolyState.host === socket.uuid)));
        if (!canControl) return;
        const uuid = currentPid;
        const player = monopolyState.players[uuid];
        if (player && player.pendingAction && player.pendingAction.type === 'buy') {
            const tileIndex = player.pendingAction.tileIndex;
            const price = Math.round(player.pendingAction.price);
            
            if (willBuy) {
                if (player.cash >= price) {
                    player.cash -= price;
                    player.cash = Math.round(player.cash);
                    monopolyState.properties[tileIndex] = { owner: uuid, houses: 0, mortgaged: false };
                    
                    const name = boardData[tileIndex] ? boardData[tileIndex].name : ('Property ' + tileIndex);
                    const wasAllSold = monopolyState.allPropertiesSold;
                    monopolyState.allPropertiesSold = areAllPropertiesSold();
                    if (!wasAllSold && monopolyState.allPropertiesSold) {
                        monopolyIo.emit('systemMessage', "🎉 All properties have been purchased! Property trading and negotiations are now OPEN!");
                    }
                    monopolyIo.emit('systemMessage', `${player.username} bought ${name}.`);
                } else {
                    socket.emit('errorMsg', "Insufficient funds to buy this property. Mortgage properties first or pass to auction.");
                    return;
                }
                player.pendingAction = null;
                monopolyIo.emit('gameState', monopolyState);
                setTimeout(() => { if (globalEndTurn) globalEndTurn(); }, 500);
            } else {
                player.pendingAction = null;
                startAuction(tileIndex, Math.max(10, Math.floor(price / 4)));
            }
        }
    });

    socket.on('auctionProperty', (tileIndex) => {
        const uuid = socket.uuid;
        const player = monopolyState.players[uuid];
        if (player && player.pendingAction && player.pendingAction.type === 'buy') {
            const price = player.pendingAction.price;
            player.pendingAction = null;
            startAuction(tileIndex, Math.max(10, Math.floor(price / 4)));
        }
    });

    socket.on('placeBid', (data) => {
        if (monopolyState.status === 'AUCTION') {
            const auc = monopolyState.auction;
            if (!auc) return;

            const bidderUuid = (data && typeof data === 'object' && data.bidderUuid) ? data.bidderUuid : socket.uuid;
            const amount = (data && typeof data === 'object' && data.amount) ? Number(data.amount) : Number(data);

            const bidder = monopolyState.players[bidderUuid];
            if (!bidder) return;

            const canControl = (socket.uuid === bidderUuid) || (bidder.isLocal && (bidder.hostId === socket.uuid || !bidder.hostId || monopolyState.host === socket.uuid));
            if (!canControl) return socket.emit('errorMsg', "You cannot bid for this player.");

            if (!auc.activeBidders.includes(bidderUuid)) return;

            const nextBid = auc.currentBid + amount;
            if (bidder.cash < nextBid) {
                return socket.emit('errorMsg', `${bidder.username} does not have enough cash ($${nextBid}) for this bid!`);
            }

            auc.currentBid = nextBid;
            auc.highestBidder = bidderUuid;
            auc.timer = Math.max(auc.timer, 10);
            monopolyIo.emit('systemMessage', `🙋 ${bidder.username} bid $${auc.currentBid}!`);
            monopolyIo.emit('gameState', monopolyState);
            checkBotAuctionBid();
        }
    });

    socket.on('foldAuction', (data) => {
        if (monopolyState.status === 'AUCTION') {
            const auc = monopolyState.auction;
            if (auc) {
                const bidderUuid = (data && typeof data === 'object' && data.bidderUuid) ? data.bidderUuid : socket.uuid;
                const bidder = monopolyState.players[bidderUuid];
                if (!bidder) return;

                const canControl = (socket.uuid === bidderUuid) || (bidder.isLocal && (bidder.hostId === socket.uuid || !bidder.hostId || monopolyState.host === socket.uuid));
                if (!canControl) return;

                auc.activeBidders = auc.activeBidders.filter(u => u !== bidderUuid);
                monopolyIo.emit('systemMessage', `👋 ${bidder.username} folded from the auction.`);

                if (auc.activeBidders.length < 2 && auc.highestBidder) {
                    endAuction();
                } else if (auc.activeBidders.length === 0) {
                    endAuction();
                } else {
                    monopolyIo.emit('gameState', monopolyState);
                    checkBotAuctionBid();
                }
            }
        }
    });

    socket.on('buyHouse', (tileIndex) => {
        const uuid = socket.uuid;
        const prop = monopolyState.properties[tileIndex];
        const tileData = boardData[tileIndex];
        if (!prop || prop.mortgaged || prop.houses >= 5) return;
        
        const owner = monopolyState.players[prop.owner];
        if (!owner) return;
        const canControl = (prop.owner === uuid) || (owner.isLocal && (owner.hostId === uuid || !owner.hostId || monopolyState.host === uuid));
        if (!canControl) return;

        const color = tileData.color;
        if (color) {
            const sameColorTiles = boardData.filter(t => t.color === color);
            const ownsAll = sameColorTiles.every(t => {
                const idx = boardData.indexOf(t);
                return monopolyState.properties[idx] && monopolyState.properties[idx].owner === prop.owner && !monopolyState.properties[idx].mortgaged;
            });
            if (!ownsAll) {
                socket.emit('errorMsg', "You must own all unmortgaged properties of this color to build!");
                return;
            }

            // Even Building Rule: cannot build if this property already has more houses than any other in the group
            const houseCounts = sameColorTiles.map(t => monopolyState.properties[boardData.indexOf(t)]?.houses || 0);
            const minHouses = Math.min(...houseCounts);
            if ((prop.houses || 0) > minHouses) {
                socket.emit('errorMsg', `Even Building Rule: You must upgrade other properties of this color to ${minHouses + 1} house(s) first!`);
                return;
            }
        }
        const cost = Math.round(tileData.houseCost || 50);
        if (owner.cash >= cost) {
            owner.cash -= cost;
            owner.cash = Math.round(owner.cash);
            prop.houses = (prop.houses || 0) + 1;
            const bName = prop.houses === 5 ? 'a Hotel' : `House #${prop.houses}`;
            monopolyIo.emit('systemMessage', `${owner.username} upgraded ${tileData.name} with ${bName}.`);
            monopolyIo.emit('gameState', monopolyState);
        } else {
            socket.emit('errorMsg', `${owner.username} does not have enough cash ($${cost}) to upgrade!`);
        }
    });

    socket.on('useJailCard', () => {
        const currentPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
        const player = monopolyState.players[currentPid];
        if (!player) return;
        const canControl = (socket.uuid === currentPid) || (player.isLocal && (player.hostId === socket.uuid || !player.hostId || monopolyState.host === socket.uuid));
        if (!canControl) return;

        if (player.inJail && ((player.getOutJailFree && player.getOutJailFree > 0) || (player.getOutCards && player.getOutCards > 0))) {
            if (player.getOutJailFree > 0) player.getOutJailFree--;
            if (player.getOutCards > 0) player.getOutCards--;
            player.inJail = false;
            player.jailTurns = 0;
            monopolyState.chanceDeck.push({
                deck: 'chance',
                title: 'Get Out of Jail Free',
                text: 'Get Out of Jail Free.',
                subtext: 'This card may be kept until needed or used automatically when in Jail.',
                action: 'get_out_jail'
            });
            monopolyIo.emit('systemMessage', `${player.username} used a Get Out of Jail Free card!`);
            monopolyIo.emit('gameState', monopolyState);
        }
    });

    socket.on('resolveCard', () => {
        const currentPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
        const player = monopolyState.players[currentPid];
        if (!player || !player.pendingAction || player.pendingAction.type !== 'draw_card') return;
        const canControl = (socket.uuid === currentPid) || (player.isLocal && (player.hostId === socket.uuid || !player.hostId || monopolyState.host === socket.uuid));
        if (!canControl) return;
        
        const deckName = player.pendingAction.deck + 'Deck';
        if (!monopolyState[deckName] || monopolyState[deckName].length === 0) return;
        
        const drawnCard = monopolyState[deckName].shift();
        drawnCard.deck = player.pendingAction.deck;
        if (drawnCard.action !== 'get_out_jail') {
            monopolyState[deckName].push(drawnCard); // put at bottom
        }
        
        const oldPos = player.position;
        const moved = applyCard(currentPid, drawnCard);
        player.pendingAction = null;
        
        if (moved) {
            monopolyIo.emit('gameState', monopolyState);
            if (player.inJail) {
                setTimeout(() => { endTurnOrRollAgain(); }, 1500);
            } else {
                const steps = (player.position - oldPos + 40) % 40;
                const delay = steps > 12 ? 800 : Math.max(800, steps * 200 + 400);
                setTimeout(() => { handleLanding(currentPid); }, delay);
            }
        } else {
            monopolyIo.emit('gameState', monopolyState);
            setTimeout(() => { endTurnOrRollAgain(); }, 2000);
        }
    });

    socket.on('getGameState', () => {
        socket.emit('gameState', monopolyState);
    });

    socket.on('mortgageProperty', (tileIndex) => {
        const uuid = socket.uuid;
        const prop = monopolyState.properties[tileIndex];
        const tileData = boardData[tileIndex];
        if (!prop || prop.mortgaged || (prop.houses && prop.houses > 0)) return;

        const owner = monopolyState.players[prop.owner];
        if (!owner) return;
        const canControl = (prop.owner === uuid) || (owner.isLocal && (owner.hostId === uuid || !owner.hostId || monopolyState.host === uuid));
        if (!canControl) return;
        
        const val = Math.round(tileData.mortgageValue || (tileData.price ? tileData.price / 2 : 50));
        owner.cash += val;
        owner.cash = Math.round(owner.cash);
        prop.mortgaged = true;
        monopolyIo.emit('systemMessage', `${owner.username} mortgaged ${tileData.name} for $${val}.`);
        monopolyIo.emit('gameState', monopolyState);
    });

    function executeBankruptcy(targetUuid) {
        const player = monopolyState.players[targetUuid];
        if (!player) return;

        monopolyIo.emit('systemMessage', `💥 ${player.username} has declared BANKRUPTCY!`);

        const creditor = player.debtState ? player.debtState.creditor : null;
        const debtAmount = (player.debtState && player.debtState.amount) ? Math.round(player.debtState.amount) : 0;

        // 1. The Bank deposits the amount owed to the player they landed on (creditor)
        if (creditor && monopolyState.players[creditor] && debtAmount > 0) {
            monopolyState.players[creditor].cash += debtAmount;
            monopolyState.players[creditor].cash = Math.round(monopolyState.players[creditor].cash);
            monopolyIo.emit('systemMessage', `🏛️ The Bank deposited $${debtAmount.toLocaleString()} to ${monopolyState.players[creditor].username} for unpaid debt owed by ${player.username}.`);
        } else if (player.debtState && player.debtState.type === 'pay_all' && player.debtState.payAllAmount) {
            const amt = Math.round(player.debtState.payAllAmount);
            monopolyState.turnOrder.forEach(uid => {
                if (uid !== targetUuid && monopolyState.players[uid]) {
                    monopolyState.players[uid].cash += amt;
                    monopolyState.players[uid].cash = Math.round(monopolyState.players[uid].cash);
                }
            });
            monopolyIo.emit('systemMessage', `🏛️ The Bank deposited $${amt.toLocaleString()} to each player for the amount owed by ${player.username}.`);
        }

        // 2. All assets of the bankrupt user (mortgaged or unmortgaged) return to the Bank for users to purchase (never given to creditor)
        Object.keys(monopolyState.properties).forEach(tileIndex => {
            const prop = monopolyState.properties[tileIndex];
            if (prop && prop.owner === targetUuid) {
                delete monopolyState.properties[tileIndex];
                const propName = boardData[tileIndex] ? boardData[tileIndex].name : `Property ${tileIndex}`;
                monopolyIo.emit('systemMessage', `🏛️ ${propName} has returned to the Bank and is available for purchase.`);
            }
        });

        player.cash = 0;
        player.debtState = false;
        monopolyState.turnOrder = monopolyState.turnOrder.filter(id => id !== targetUuid);
        delete monopolyState.players[targetUuid];

        monopolyState.allPropertiesSold = areAllPropertiesSold();

        if (checkGameOver()) {
            return;
        } else {
            if (monopolyState.currentTurnIndex >= monopolyState.turnOrder.length) {
                monopolyState.currentTurnIndex = 0;
            }
            nextTurn();
        }
        monopolyIo.emit('gameState', monopolyState);
    }

    function checkGameOver() {
        if ((monopolyState.status === 'PLAYING' || monopolyState.status === 'RUNNING' || monopolyState.status === 'AUCTION') && monopolyState.turnOrder && monopolyState.turnOrder.length <= 1) {
            monopolyState.status = 'FINISHED';
            if (typeof botTurnTimeout !== 'undefined' && botTurnTimeout) {
                clearTimeout(botTurnTimeout);
                botTurnTimeout = null;
            }
            const winnerUuid = monopolyState.turnOrder && monopolyState.turnOrder.length > 0 ? monopolyState.turnOrder[0] : null;
            const winner = winnerUuid ? monopolyState.players[winnerUuid] : null;
            const winnerName = winner ? winner.username : 'Unknown';
            const winnerCash = winner ? winner.cash : 0;
            const winnerColor = winner ? winner.color : '#22c55e';
            const propertiesCount = winner ? Object.values(monopolyState.properties).filter(p => p.owner === winnerUuid).length : 0;

            monopolyIo.emit('systemMessage', `🏆 GAME OVER! ${winnerName} is the last remaining tycoon and WINS Megacity Monopoly!`);

            // Record match to DB for Wall of Fame & Stats
            try {
                let winnerDbId = winner ? winner.dbId : null;
                if (!winnerDbId && winner && !winner.isBot && winner.username) {
                    const pRow = db.getOrCreatePlayer(winner.username);
                    if (pRow) winnerDbId = pRow.id;
                }
                if (winnerDbId) {
                    try { db.incrementStat(winnerDbId, 'games_won'); } catch(e){}
                    try { db.incrementStat(winnerDbId, 'games_played'); } catch(e){}
                }

                // Prepare match results array for Wall of Fame with all match participants
                const participants = (monopolyState.matchParticipants && monopolyState.matchParticipants.length > 0)
                    ? monopolyState.matchParticipants
                    : Object.values(monopolyState.players);
                const matchPlayers = participants.map(p => ({
                    id: p.dbId || (p.isBot ? p.uuid : null),
                    name: p.username || p.name,
                    color: p.color,
                    isBot: p.isBot
                }));
                db.addMatchResult(matchPlayers, winnerName, 'Monopoly', 0, { mode: 'Megacity Monopoly', totalParticipants: matchPlayers.length, cash: winner ? winner.cash : 0, properties: propertiesCount });

                // Increment games_played for any other participating human players
                participants.forEach(p => {
                    if (p.uuid !== winnerUuid && !p.isBot) {
                        let pDbId = p.dbId;
                        if (!pDbId && p.username) {
                            const found = db.getOrCreatePlayer(p.username);
                            if (found) pDbId = found.id;
                        }
                        if (pDbId) {
                            try { db.incrementStat(pDbId, 'games_played'); } catch(e){}
                        }
                    }
                });
            } catch(e) {
                console.error('Failed to record Monopoly stats to DB:', e);
            }

            monopolyIo.emit('gameOver', {
                winnerUuid,
                winnerName,
                winnerColor,
                winnerCash,
                propertiesCount
            });
            monopolyIo.emit('gameState', monopolyState);
            return true;
        }
        return false;
    }

    socket.on('declareBankruptcy', () => {
        const currentPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
        let targetUuid = socket.uuid;
        const currentP = monopolyState.players[currentPid];
        if (currentP && currentP.debtState && (socket.uuid === currentPid || (currentP.isLocal && (currentP.hostId === socket.uuid || !currentP.hostId || monopolyState.host === socket.uuid)))) {
            targetUuid = currentPid;
        }
        const player = monopolyState.players[targetUuid];
        if (!player || !player.debtState) return;
        executeBankruptcy(targetUuid);
    });

    socket.on('payDebt', () => {
        const currentPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
        let targetUuid = socket.uuid;
        const currentP = monopolyState.players[currentPid];
        if (currentP && currentP.debtState && (socket.uuid === currentPid || (currentP.isLocal && (currentP.hostId === socket.uuid || !currentP.hostId || monopolyState.host === socket.uuid)))) {
            targetUuid = currentPid;
        }
        const player = monopolyState.players[targetUuid];
        if (!player || !player.debtState) return;

        if (player.cash >= player.debtState.amount) {
            player.cash -= player.debtState.amount;
            player.cash = Math.round(player.cash);
            if (player.debtState.creditor && monopolyState.players[player.debtState.creditor]) {
                monopolyState.players[player.debtState.creditor].cash += player.debtState.amount;
                monopolyState.players[player.debtState.creditor].cash = Math.round(monopolyState.players[player.debtState.creditor].cash);
            } else if (player.debtState.type === 'pay_all') {
                const amt = player.debtState.payAllAmount;
                monopolyState.turnOrder.forEach(uid => {
                    if (uid !== targetUuid && monopolyState.players[uid]) {
                        monopolyState.players[uid].cash += amt;
                        monopolyState.players[uid].cash = Math.round(monopolyState.players[uid].cash);
                    }
                });
            }

            monopolyIo.emit('systemMessage', `${player.username} successfully paid off their debt of $${player.debtState.amount}.`);
            player.debtState = false;
            monopolyIo.emit('gameState', monopolyState);

            setTimeout(endTurnOrRollAgain, 500);
        }
    });

    socket.on('sellHouse', (tileIndex) => {
        const uuid = socket.uuid;
        const prop = monopolyState.properties[tileIndex];
        const tileData = boardData[tileIndex];
        if (!prop || !prop.houses || prop.houses <= 0) return;

        const owner = monopolyState.players[prop.owner];
        if (!owner) return;
        const canControl = (prop.owner === uuid) || (owner.isLocal && (owner.hostId === uuid || !owner.hostId || monopolyState.host === uuid));
        if (!canControl) return;

        const color = tileData.color;
        if (color) {
            const sameColorTiles = boardData.filter(t => t.color === color);
            const houseCounts = sameColorTiles.map(t => monopolyState.properties[boardData.indexOf(t)]?.houses || 0);
            const maxHouses = Math.max(...houseCounts);
            if ((prop.houses || 0) < maxHouses) {
                socket.emit('errorMsg', `Even Selling Rule: You must sell houses from other properties in this color group first!`);
                return;
            }
        }
        const cost = Math.round(tileData.houseCost || 50);
        const refund = Math.floor(cost / 2);
        owner.cash += refund;
        owner.cash = Math.round(owner.cash);
        prop.houses -= 1;
        monopolyIo.emit('systemMessage', `${owner.username} sold a house on ${tileData.name} for $${refund}.`);
        monopolyIo.emit('gameState', monopolyState);
    });

    socket.on('unmortgageProperty', (tileIndex) => {
        const uuid = socket.uuid;
        const prop = monopolyState.properties[tileIndex];
        const tileData = boardData[tileIndex];
        if (!prop || !prop.mortgaged) return;

        const owner = monopolyState.players[prop.owner];
        if (!owner) return;
        const canControl = (prop.owner === uuid) || (owner.isLocal && (owner.hostId === uuid || !owner.hostId || monopolyState.host === uuid));
        if (!canControl) return;
        
        const cost = Math.round(tileData.unmortgageCost || Math.ceil((tileData.mortgageValue || 0) * 1.1));
        if (owner.cash >= cost) {
            owner.cash -= cost;
            owner.cash = Math.round(owner.cash);
            prop.mortgaged = false;
            monopolyIo.emit('systemMessage', `${owner.username} unmortgaged ${tileData.name} for $${cost}.`);
            monopolyIo.emit('gameState', monopolyState);
        } else {
            socket.emit('errorMsg', `${owner.username} does not have enough cash ($${cost}) to unmortgage!`);
        }
    });

  function handleLanding(targetUuid) {
    const player = monopolyState.players[targetUuid];
    if (!player) return;

    const tileIndex = player.position;
    const tileData = boardData[tileIndex];

    if (tileData && (tileData.type === 'property' || tileData.type === 'station' || tileData.type === 'utility')) {
        const prop = monopolyState.properties[tileIndex];
        if (!prop) {
            // Unowned - prompt buy
            player.isUtilityCardMove = false;
            player.pendingAction = { type: 'buy', tileIndex, price: tileData.price };
            monopolyIo.emit('gameState', monopolyState);

            if (player.isBot) {
                setTimeout(() => {
                    if (monopolyState.players[targetUuid]) monopolyState.players[targetUuid].pendingAction = null;
                    const willBuy = player.cash > (tileData.price + 500);
                    if (willBuy) {
                        player.cash -= tileData.price;
                        player.cash = Math.round(player.cash);
                        monopolyState.properties[tileIndex] = { owner: targetUuid, houses: 0, mortgaged: false };
                        const wasAllSold = monopolyState.allPropertiesSold;
                        monopolyState.allPropertiesSold = areAllPropertiesSold();
                        if (!wasAllSold && monopolyState.allPropertiesSold) {
                            monopolyIo.emit('systemMessage', "🎉 All properties have been purchased! Property trading and negotiations are now OPEN!");
                        }
                        monopolyIo.emit('systemMessage', `🤖 ${player.username} bought ${tileData.name} for $${tileData.price}.`);
                        monopolyIo.emit('gameState', monopolyState);
                        setTimeout(() => { endTurnOrRollAgain(); }, 1200);
                    } else {
                        monopolyIo.emit('systemMessage', `🤖 ${player.username} passed on ${tileData.name}. Starting auction!`);
                        startAuction(tileIndex, Math.max(10, Math.floor(tileData.price / 4)));
                    }
                }, 1500);
            }
            return;
        } else if (prop.owner !== targetUuid && !prop.mortgaged) {
            const owner = prop.owner;
            let rent = 0;

            if (tileData.type === 'property') {
                const houses = prop.houses || 0;
                if (houses === 1) rent = tileData.rent.house1;
                else if (houses === 2) rent = tileData.rent.house2;
                else if (houses === 3) rent = tileData.rent.house3;
                else if (houses === 4) rent = tileData.rent.house4;
                else if (houses === 5) rent = tileData.rent.hotel;
                else {
                    rent = tileData.rent ? tileData.rent.base : 100;
                    const sameColor = boardData.filter(t => t.color === tileData.color);
                    const ownsAll = sameColor.every((t) => {
                        const idx = boardData.indexOf(t);
                        return monopolyState.properties[idx] && monopolyState.properties[idx].owner === owner && !monopolyState.properties[idx].mortgaged;
                    });
                    if (ownsAll) rent *= 2;
                }
            } else if (tileData.type === 'station') {
                const ownedStations = boardData.filter((t, i) => t.type === 'station' && monopolyState.properties[i] && monopolyState.properties[i].owner === owner && !monopolyState.properties[i].mortgaged).length;
                if (ownedStations === 1) rent = 250;
                else if (ownedStations === 2) rent = 500;
                else if (ownedStations === 3) rent = 1000;
                else if (ownedStations >= 4) rent = 2000;
                else rent = 250;
            } else if (tileData.type === 'utility') {
                const ownedUtilities = boardData.filter((t, i) => t.type === 'utility' && monopolyState.properties[i] && monopolyState.properties[i].owner === owner && !monopolyState.properties[i].mortgaged).length;
                const rollVal = player.lastRoll || (Math.floor(Math.random() * 10) + 2);
                if (player.isUtilityCardMove) {
                    rent = 100 * rollVal; // Special utility card rule: 10 times dice roll (100x roll in 10x economy)
                    monopolyIo.emit('systemMessage', `⚡ Special Utility Card Rule: 10x dice roll applied (${rollVal} x 100 = $${rent})!`);
                } else {
                    rent = (ownedUtilities >= 2 ? 100 : 40) * rollVal;
                }
                player.isUtilityCardMove = false;
            }

            if (rent > 0) {
                rent = Math.round(rent);
                if (player.cash >= rent) {
                    player.cash -= rent;
                    player.cash = Math.round(player.cash);
                    if (monopolyState.players[owner]) {
                        monopolyState.players[owner].cash += rent;
                        monopolyState.players[owner].cash = Math.round(monopolyState.players[owner].cash);
                    }
                    monopolyIo.emit('systemMessage', `💸 ${player.username} paid $${rent} rent to ${monopolyState.players[owner]?.username || 'owner'}.`);
                } else {
                    monopolyIo.emit('systemMessage', `⚠️ ${player.username} does not have enough cash to pay $${rent} rent to ${monopolyState.players[owner]?.username || 'owner'}!`);
                    player.debtState = { type: 'rent', amount: rent, creditor: owner };
                }
            }
        }
    } else if (tileData && tileData.type === 'tax') {
        const amt = Math.round(tileData.amount || 2000);
        if (player.cash >= amt) {
            player.cash -= amt;
            player.cash = Math.round(player.cash);
            monopolyIo.emit('systemMessage', `🏛️ ${player.username} paid $${amt} in taxes to the Bank.`);
        } else {
            monopolyIo.emit('systemMessage', `⚠️ ${player.username} does not have enough cash to pay $${amt} taxes!`);
            player.debtState = { type: 'tax', amount: amt, creditor: null };
        }
    } else if (tileData && (tileData.type === 'chest' || tileData.type === 'chance')) {
        player.pendingAction = { type: 'draw_card', deck: tileData.type };
        monopolyIo.emit('gameState', monopolyState);
        if (player.isBot) {
            setTimeout(() => {
                const deckName = player.pendingAction?.deck + 'Deck';
                if (monopolyState[deckName] && monopolyState[deckName].length > 0) {
                    const drawnCard = monopolyState[deckName].shift();
                    drawnCard.deck = player.pendingAction?.deck;
                    if (drawnCard.action !== 'get_out_jail') {
                        monopolyState[deckName].push(drawnCard);
                    }
                    const oldPos = player.position;
                    const moved = applyCard(targetUuid, drawnCard);
                    if (monopolyState.players[targetUuid]) monopolyState.players[targetUuid].pendingAction = null;
                    if (moved) {
                        monopolyIo.emit('gameState', monopolyState);
                        if (player.inJail) {
                            setTimeout(() => { endTurnOrRollAgain(); }, 1500);
                        } else {
                            const steps = (player.position - oldPos + 40) % 40;
                            const delay = steps > 12 ? 800 : Math.max(800, steps * 200 + 400);
                            setTimeout(() => handleLanding(targetUuid), delay);
                        }
                        return;
                    }
                }
                if (monopolyState.players[targetUuid]) monopolyState.players[targetUuid].pendingAction = null;
                monopolyIo.emit('gameState', monopolyState);
                setTimeout(() => { endTurnOrRollAgain(); }, 2000);
            }, 1500);
        }
        return;
    } else if (tileData && tileData.type === 'go') {
        monopolyIo.emit('systemMessage', `🏁 ${player.username} landed on GO!`);
    } else if (tileData && tileData.type === 'jail') {
        monopolyIo.emit('systemMessage', `👀 ${player.username} is just visiting Jail.`);
    } else if (tileData && tileData.type === 'free_parking') {
        monopolyIo.emit('systemMessage', `🚗 ${player.username} is resting in Free Parking (Safe Zone).`);
    }

    monopolyIo.emit('gameState', monopolyState);

    if (!player.debtState) {
        if (player.isBot) {
            setTimeout(endTurnOrRollAgain, 2000);
        } else {
            setTimeout(endTurnOrRollAgain, 1500);
        }
    } else {
        if (player.isBot) {
            setTimeout(() => handleBotDebt(targetUuid), 1500);
        }
    }
  }

  function handleRollDice(targetUuid) {
    if (monopolyState.status !== 'PLAYING') return;
    if (monopolyState.isRolling) return;
    const currentPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
    if (targetUuid !== currentPid) return;
    const player = monopolyState.players[targetUuid];
    if (!player || player.debtState || player.pendingAction) return;
    
    monopolyState.isRolling = true;

    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    let isDouble = (d1 === d2);
    const steps = d1 + d2;
    player.lastRoll = steps;
    
    const wasInJail = player.inJail;

    if (player.inJail) {
        if (isDouble) {
            player.inJail = false;
            player.jailTurns = 0;
            player.doublesCount = 0;
            player.justRolledDouble = false;
            isDouble = false; // Rolling doubles to exit jail does not grant another turn
            monopolyIo.emit('systemMessage', `🎲 ${player.username} rolled doubles (${d1}, ${d2}) and got out of Jail!`);
        } else {
            player.jailTurns = (player.jailTurns || 0) + 1;
            if (player.jailTurns >= 3) {
                if (player.cash >= 50) {
                    player.cash -= 50;
                    player.inJail = false;
                    player.jailTurns = 0;
                    monopolyIo.emit('systemMessage', `⚖️ ${player.username} served 3 turns in jail, paid $50 fine, and got out.`);
                } else {
                    monopolyIo.emit('systemMessage', `⚖️ ${player.username} could not pay $50 to leave jail!`);
                    player.debtState = { type: 'jail_fine', amount: 50, creditor: null };
                    monopolyIo.emit('diceRolled', { d1, d2, uuid: targetUuid, steps });
                    monopolyIo.emit('gameState', monopolyState);
                    monopolyState.isRolling = false;
                    return;
                }
            } else {
                monopolyIo.emit('systemMessage', `🔒 ${player.username} rolled ${d1}+${d2} (no doubles) and stays in jail (${player.jailTurns}/3).`);
                monopolyIo.emit('diceRolled', { d1, d2, uuid: targetUuid, steps });
                monopolyIo.emit('gameState', monopolyState);
                setTimeout(() => {
                    monopolyState.isRolling = false;
                    nextTurn();
                }, 1500);
                return;
            }
        }
    }

    if (isDouble) {
        player.doublesCount = (player.doublesCount || 0) + 1;
        if (player.doublesCount === 3) {
            player.position = 10;
            player.inJail = true;
            player.jailTurns = 0;
            player.doublesCount = 0;
            player.justRolledDouble = false;
            monopolyIo.emit('diceRolled', { d1, d2, uuid: targetUuid, steps });
            monopolyIo.emit('gameState', monopolyState);
            setTimeout(() => {
                monopolyIo.emit('systemMessage', `🚔 ${player.username} rolled 3 consecutive doubles and was sent to Jail!`);
                monopolyState.isRolling = false;
                nextTurn();
            }, 1500);
            return;
        }
    } else {
        player.doublesCount = 0;
    }

    player.justRolledDouble = isDouble;

    const oldPos = player.position;
    let newPos = oldPos + steps;
    let passedGo = false;
    if (newPos >= 40) {
        newPos -= 40;
        passedGo = true;
    }
    player.position = newPos;

    let sentToJail = false;
    if (player.position === 30) {
        sentToJail = true;
    }

    monopolyIo.emit('diceRolled', { d1, d2, uuid: targetUuid, steps });
    monopolyIo.emit('gameState', monopolyState);

    // Each hop on client takes 200ms + 500ms dice roll animation
    const delay = 500 + (steps * 200) + 250;

    setTimeout(() => {
        if (sentToJail) {
            player.position = 10;
            player.inJail = true;
            player.jailTurns = 0;
            player.justRolledDouble = false;
            monopolyIo.emit('systemMessage', `🚔 ${player.username} landed on Go to Jail and was sent directly to Jail!`);
            monopolyIo.emit('gameState', monopolyState);
            setTimeout(() => {
                monopolyState.isRolling = false;
                nextTurn();
            }, 1500);
            return;
        }
        if (passedGo) {
            player.cash += 2000;
            monopolyIo.emit('systemMessage', `💰 ${player.username} passed GO and collected $2000.`);
        }
        handleLanding(targetUuid);
    }, delay);
  }

  globalEndTurn = endTurnOrRollAgain;
  function endTurnOrRollAgain() {
      const currentPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
      const player = monopolyState.players[currentPid];
      if (player && player.justRolledDouble && !player.inJail && !player.debtState) {
          player.justRolledDouble = false;
          monopolyState.isRolling = false;
          monopolyIo.emit('systemMessage', `🎲 ${player.username} rolled doubles and gets to roll again!`);
          monopolyIo.emit('gameState', monopolyState);
          if (player.isBot) {
              if (botTurnTimeout) clearTimeout(botTurnTimeout);
              botTurnTimeout = setTimeout(() => handleRollDice(currentPid), 2500);
          }
      } else {
          if (player) {
              player.justRolledDouble = false;
              if (player.isBot && !player.debtState) {
                  botUpgradeProperties(currentPid);
              }
          }
          monopolyState.isRolling = false;
          nextTurn();
      }
  }

  function nextTurn() {
    monopolyState.isRolling = false;
    if (botTurnTimeout) {
        clearTimeout(botTurnTimeout);
        botTurnTimeout = null;
    }
    if (!monopolyState.turnOrder || monopolyState.turnOrder.length === 0) return;
    if (checkGameOver()) return;
    let attempts = 0;
    do {
        monopolyState.currentTurnIndex = (monopolyState.currentTurnIndex + 1) % monopolyState.turnOrder.length;
        attempts++;
        const p = monopolyState.players[monopolyState.turnOrder[monopolyState.currentTurnIndex]];
        if (p && (p.online || p.isBot || p.isLocal)) break;
    } while (attempts < monopolyState.turnOrder.length);
    
    const newPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
    if (monopolyState.players[newPid]) {
        monopolyState.players[newPid].justRolledDouble = false;
    }
    
    monopolyIo.emit('gameState', monopolyState);
    checkBotTurn();
  }

  function botUpgradeProperties(botUuid) {
      const bot = monopolyState.players[botUuid];
      if (!bot || !bot.isBot || bot.debtState) return;

      const colorGroups = {};
      boardData.forEach((tile, idx) => {
          if (tile.type === 'property' && tile.color) {
              if (!colorGroups[tile.color]) colorGroups[tile.color] = [];
              colorGroups[tile.color].push({ tile, idx });
          }
      });

      let upgraded = false;
      for (const color of Object.keys(colorGroups)) {
          const group = colorGroups[color];
          const ownsAll = group.every(item => {
              const p = monopolyState.properties[item.idx];
              return p && p.owner === botUuid && !p.mortgaged;
          });
          if (!ownsAll) continue;

          let canUpgradeMore = true;
          while (canUpgradeMore) {
              const counts = group.map(item => monopolyState.properties[item.idx]?.houses || 0);
              const minH = Math.min(...counts);
              if (minH >= 5) break;

              const target = group.find(item => (monopolyState.properties[item.idx]?.houses || 0) === minH);
              if (!target) break;

              const cost = Math.round(target.tile.houseCost || 1000);
              // Safety reserve: keep at least $1000 cash for rent/tax buffer
              if (bot.cash >= (cost + 1000)) {
                  bot.cash -= cost;
                  bot.cash = Math.round(bot.cash);
                  const p = monopolyState.properties[target.idx];
                  p.houses = (p.houses || 0) + 1;
                  upgraded = true;
                  const bName = p.houses === 5 ? 'a Hotel' : `House #${p.houses}`;
                  monopolyIo.emit('systemMessage', `🤖 ${bot.username} upgraded ${target.tile.name} with ${bName}!`);
              } else {
                  canUpgradeMore = false;
              }
          }
      }
      if (upgraded) {
          monopolyIo.emit('gameState', monopolyState);
      }
  }

  function handleBotDebt(botUuid) {
      const bot = monopolyState.players[botUuid];
      if (!bot || !bot.isBot || !bot.debtState) return;

      const debt = bot.debtState.amount;
      if (bot.cash >= debt) {
          bot.cash -= debt;
          bot.cash = Math.round(bot.cash);
          if (bot.debtState.creditor && monopolyState.players[bot.debtState.creditor]) {
              monopolyState.players[bot.debtState.creditor].cash += debt;
              monopolyState.players[bot.debtState.creditor].cash = Math.round(monopolyState.players[bot.debtState.creditor].cash);
          }
          monopolyIo.emit('systemMessage', `🤖 ${bot.username} paid off their debt of $${debt}.`);
          bot.debtState = false;
          monopolyIo.emit('gameState', monopolyState);
          setTimeout(endTurnOrRollAgain, 1000);
          return;
      }

      // Sell houses first, respecting the Even Selling Rule:
      // In any color group, you can ONLY sell from a property with the maximum houses in that group!
      function getBotPropertyToSellEvenly(bUuid) {
          const colorGroups = {};
          boardData.forEach((tile, idx) => {
              if (tile.type === 'property' && tile.color) {
                  if (!colorGroups[tile.color]) colorGroups[tile.color] = [];
                  colorGroups[tile.color].push({ tile, idx });
              }
          });

          let bestCandidate = null;
          let highestCost = -1;

          for (const color of Object.keys(colorGroups)) {
              const group = colorGroups[color];
              const botPropsInGroup = group.filter(item => {
                  const p = monopolyState.properties[item.idx];
                  return p && p.owner === bUuid && (p.houses || 0) > 0;
              });
              if (botPropsInGroup.length === 0) continue;

              const houseCounts = group.map(item => monopolyState.properties[item.idx]?.houses || 0);
              const maxHouses = Math.max(...houseCounts);
              if (maxHouses <= 0) continue;

              // Only properties owned by the bot that have houses === maxHouses can have a house sold!
              const eligible = botPropsInGroup.filter(item => {
                  const p = monopolyState.properties[item.idx];
                  return (p.houses || 0) === maxHouses;
              });

              for (const cand of eligible) {
                  const cost = cand.tile.houseCost || 100;
                  if (cost > highestCost) {
                      highestCost = cost;
                      bestCandidate = cand;
                  }
              }
          }
          return bestCandidate;
      }

      while (bot.cash < debt) {
          const candidate = getBotPropertyToSellEvenly(botUuid);
          if (!candidate) break;

          const p = monopolyState.properties[candidate.idx];
          const t = candidate.tile;
          const refund = Math.floor((t.houseCost || 100) / 2);
          const wasHotel = (p.houses === 5);
          p.houses -= 1;
          bot.cash += refund;
          bot.cash = Math.round(bot.cash);
          const soldType = wasHotel ? 'a hotel (converted to 4 houses)' : 'a house';
          monopolyIo.emit('systemMessage', `🤖 ${bot.username} sold ${soldType} on ${t.name} for $${refund} to pay debt.`);
      }

      // Mortgage unmortgaged properties
      if (bot.cash < debt) {
          const unmortgaged = Object.keys(monopolyState.properties)
              .map(Number)
              .filter(idx => monopolyState.properties[idx].owner === botUuid && !monopolyState.properties[idx].mortgaged && (!monopolyState.properties[idx].houses || monopolyState.properties[idx].houses === 0));
          
          for (const idx of unmortgaged) {
              if (bot.cash >= debt) break;
              const p = monopolyState.properties[idx];
              const t = boardData[idx];
              const mVal = Math.round(t.mortgageValue || 500);
              p.mortgaged = true;
              bot.cash += mVal;
              bot.cash = Math.round(bot.cash);
              monopolyIo.emit('systemMessage', `🤖 ${bot.username} mortgaged ${t.name} for $${mVal} to pay debt.`);
          }
      }

      if (bot.cash >= debt) {
          bot.cash -= debt;
          bot.cash = Math.round(bot.cash);
          if (bot.debtState.creditor && monopolyState.players[bot.debtState.creditor]) {
              monopolyState.players[bot.debtState.creditor].cash += debt;
              monopolyState.players[bot.debtState.creditor].cash = Math.round(monopolyState.players[bot.debtState.creditor].cash);
          }
          monopolyIo.emit('systemMessage', `🤖 ${bot.username} paid off their debt of $${debt}.`);
          bot.debtState = false;
          monopolyIo.emit('gameState', monopolyState);
          setTimeout(endTurnOrRollAgain, 1000);
      } else {
          monopolyIo.emit('systemMessage', `💥 🤖 ${bot.username} could not pay the debt of $${debt} and is BANKRUPT!`);
          executeBankruptcy(botUuid);
      }
  }

  function evaluateBotTrade(botUuid, proposerUuid, offerProps, offerCash, requestProps, requestCash) {
      const bot = monopolyState.players[botUuid];
      const proposer = monopolyState.players[proposerUuid];
      if (!bot || !proposer) return { accept: false, reason: 'Invalid players' };

      if (requestCash > bot.cash) {
          return { accept: false, reason: `I only have $${bot.cash} in cash right now.` };
      }
      if (offerCash > proposer.cash) {
          return { accept: false, reason: `You don't have $${offerCash} in cash!` };
      }

      let offerValue = offerCash;
      offerProps.forEach(idx => {
          const t = boardData[idx];
          let val = t.price || 1000;
          if (t.color) {
              const sameColor = boardData.filter(other => other.color === t.color);
              const botAlreadyOwns = sameColor.filter(other => {
                  const oi = boardData.indexOf(other);
                  return monopolyState.properties[oi]?.owner === botUuid;
              }).length;
              if (botAlreadyOwns === sameColor.length - 1) {
                  val *= 2.6; // Completing a monopoly is worth huge value to bot!
              } else if (botAlreadyOwns > 0) {
                  val *= 1.4;
              }
          }
          offerValue += val;
      });

      let requestValue = requestCash;
      let breaksMonopoly = false;
      requestProps.forEach(idx => {
          const t = boardData[idx];
          let val = t.price || 1000;
          if (t.color) {
              const sameColor = boardData.filter(other => other.color === t.color);
              const botAlreadyOwns = sameColor.filter(other => {
                  const oi = boardData.indexOf(other);
                  return monopolyState.properties[oi]?.owner === botUuid;
              }).length;
              if (botAlreadyOwns === sameColor.length) {
                  breaksMonopoly = true;
                  val *= 3.5; // Bot refuses to break monopoly unless offer is astronomical
              }
              const proposerAlreadyOwns = sameColor.filter(other => {
                  const oi = boardData.indexOf(other);
                  return monopolyState.properties[oi]?.owner === proposerUuid;
              }).length;
              if (proposerAlreadyOwns === sameColor.length - 1) {
                  val *= 1.6; // Threat multiplier
              }
          }
          requestValue += val;
      });

      if (breaksMonopoly && offerValue < requestValue * 1.5) {
          return { accept: false, reason: "I will not break my completed color monopoly for this offer!" };
      }

      if (offerValue >= requestValue) {
          return { accept: true };
      } else {
          const cashDiff = Math.round(requestValue - offerValue);
          return {
              accept: false,
              counterOfferCash: cashDiff,
              reason: `That deal is not balanced for me. If you add at least $${cashDiff} in cash, I will accept!`
          };
      }
  }

  function checkBotTurn() {
      if (botTurnTimeout) {
          clearTimeout(botTurnTimeout);
          botTurnTimeout = null;
      }
      if (monopolyState.status !== 'PLAYING') return;
      const currentPid = monopolyState.turnOrder[monopolyState.currentTurnIndex];
      const currentPlayer = monopolyState.players[currentPid];
      if (!currentPlayer || !currentPlayer.isBot) return;

      if (currentPlayer.debtState) {
          botTurnTimeout = setTimeout(() => handleBotDebt(currentPid), 1500);
          return;
      }
      if (currentPlayer.pendingAction) return;

      botUpgradeProperties(currentPid);

      if (currentPlayer.inJail && currentPlayer.cash >= 50) {
          botTurnTimeout = setTimeout(() => {
              currentPlayer.cash -= 50;
              currentPlayer.cash = Math.round(currentPlayer.cash);
              currentPlayer.inJail = false;
              currentPlayer.jailTurns = 0;
              monopolyIo.emit('systemMessage', `⚖️ ${currentPlayer.username} paid $50 fine to get out of Jail.`);
              monopolyIo.emit('gameState', monopolyState);
              botTurnTimeout = setTimeout(() => handleRollDice(currentPid), 2000);
          }, 2000);
      } else {
          botTurnTimeout = setTimeout(() => handleRollDice(currentPid), 2500);
      }
  }

  socket.on('proposeTrade', (tradeData) => {
      const proposerUuid = tradeData.proposerUuid || socket.uuid;
      const targetUuid = tradeData.targetUuid;
      const offerProps = (tradeData.offerProps || []).map(Number);
      const offerCash = Math.max(0, Math.round(tradeData.offerCash || 0));
      const requestProps = (tradeData.requestProps || []).map(Number);
      const requestCash = Math.max(0, Math.round(tradeData.requestCash || 0));

      const proposer = monopolyState.players[proposerUuid];
      const target = monopolyState.players[targetUuid];
      if (!proposer || !target || proposerUuid === targetUuid) {
          return socket.emit('errorMsg', "Invalid trade participants.");
      }

      // Trading is locked until all 28 properties are purchased from the Bank
      const buyableTiles = boardData.filter(t => t.type === 'property' || t.type === 'station' || t.type === 'utility');
      const ownedCount = Object.keys(monopolyState.properties || {}).filter(idx => {
          const t = boardData[parseInt(idx)];
          return t && (t.type === 'property' || t.type === 'station' || t.type === 'utility');
      }).length;
      if (ownedCount < buyableTiles.length) {
          const remaining = buyableTiles.length - ownedCount;
          return socket.emit('errorMsg', `Trading is not available until all properties are purchased from the Bank (${remaining} still owned by Bank).`);
      }

      const canControlProposer = (socket.uuid === proposerUuid) || 
          (proposer.isLocal && (proposer.hostId === socket.uuid || !proposer.hostId || monopolyState.host === socket.uuid)) ||
          (monopolyState.host === socket.uuid);
      if (!canControlProposer) {
          return socket.emit('errorMsg', "You cannot trade on behalf of this player.");
      }

      if (proposer.cash < offerCash) {
          return socket.emit('errorMsg', `${proposer.username} doesn't have enough cash for this offer.`);
      }
      for (const idx of offerProps) {
          const p = monopolyState.properties[idx];
          if (!p || p.owner !== proposerUuid) {
              return socket.emit('errorMsg', `${proposer.username} does not own ${boardData[idx]?.name || 'this property'}.`);
          }
          if (p.houses > 0) {
              return socket.emit('errorMsg', `Cannot trade ${boardData[idx]?.name} while it has houses. Sell houses first!`);
          }
      }

      if (target.cash < requestCash) {
          return socket.emit('errorMsg', `${target.username} does not have $${requestCash} in cash.`);
      }
      for (const idx of requestProps) {
          const p = monopolyState.properties[idx];
          if (!p || p.owner !== targetUuid) {
              return socket.emit('errorMsg', `${target.username} does not own ${boardData[idx]?.name || 'this property'}.`);
          }
          if (p.houses > 0) {
              return socket.emit('errorMsg', `Cannot trade ${boardData[idx]?.name} while it has houses. Sell houses first!`);
          }
      }

      if (offerProps.length === 0 && offerCash === 0 && requestProps.length === 0 && requestCash === 0) {
          return socket.emit('errorMsg', "Trade offer cannot be empty!");
      }

      if (target.isBot) {
          const evalResult = evaluateBotTrade(targetUuid, proposerUuid, offerProps, offerCash, requestProps, requestCash);
          if (evalResult.accept) {
              offerProps.forEach(idx => { monopolyState.properties[idx].owner = targetUuid; });
              requestProps.forEach(idx => { monopolyState.properties[idx].owner = proposerUuid; });
              proposer.cash = Math.round(proposer.cash - offerCash + requestCash);
              target.cash = Math.round(target.cash + offerCash - requestCash);

              const offerNames = offerProps.map(i => boardData[i].name).join(', ') + (offerCash > 0 ? (offerProps.length > 0 ? ` + $${offerCash}` : `$${offerCash}`) : '');
              const requestNames = requestProps.map(i => boardData[i].name).join(', ') + (requestCash > 0 ? (requestProps.length > 0 ? ` + $${requestCash}` : `$${requestCash}`) : '');

              monopolyIo.emit('systemMessage', `🤝 TRADE COMPLETED: ${proposer.username} traded (${offerNames || '$0'}) with 🤖 ${target.username} for (${requestNames || '$0'})!`);
              monopolyIo.emit('gameState', monopolyState);
              socket.emit('tradeSuccess', { message: `🤖 ${target.username} accepted your trade!` });
              botUpgradeProperties(targetUuid);
          } else {
              socket.emit('tradeResponse', {
                  accepted: false,
                  reason: evalResult.reason,
                  counterOfferCash: evalResult.counterOfferCash
              });
          }
      } else {
          const isLocalTrade = (socket.uuid === targetUuid) || 
              (target.isLocal && (target.hostId === socket.uuid || !target.hostId || monopolyState.host === socket.uuid)) ||
              (monopolyState.host === socket.uuid);

          const tradeId = 'trade_' + Date.now();
          monopolyState.activeTrades[tradeId] = {
              tradeId,
              proposerUuid,
              targetUuid,
              offerProps,
              offerCash,
              requestProps,
              requestCash,
              isLocalTrade
          };
          monopolyIo.emit('tradeProposed', {
              tradeId,
              proposerName: proposer.username,
              proposerUuid,
              targetName: target.username,
              targetUuid,
              isLocalTrade,
              offerProps: offerProps.map(i => ({ index: i, name: boardData[i].name, color: boardData[i].color })),
              offerCash,
              requestProps: requestProps.map(i => ({ index: i, name: boardData[i].name, color: boardData[i].color })),
              requestCash
          });
          socket.emit('tradeStatus', { message: `Trade proposal submitted for ${target.username}. Awaiting review...` });
      }
  });

  socket.on('respondTrade', ({ tradeId, accepted }) => {
      const trade = monopolyState.activeTrades[tradeId];
      if (!trade) return;
      delete monopolyState.activeTrades[tradeId];

      const proposer = monopolyState.players[trade.proposerUuid];
      const target = monopolyState.players[trade.targetUuid];
      if (!proposer || !target) return;

      if (accepted) {
          trade.offerProps.forEach(idx => { monopolyState.properties[idx].owner = trade.targetUuid; });
          trade.requestProps.forEach(idx => { monopolyState.properties[idx].owner = trade.proposerUuid; });
          proposer.cash = Math.round(proposer.cash - trade.offerCash + trade.requestCash);
          target.cash = Math.round(target.cash + trade.offerCash - trade.requestCash);

          const offerNames = trade.offerProps.map(i => boardData[i].name).join(', ') + (trade.offerCash > 0 ? (trade.offerProps.length > 0 ? ` + $${trade.offerCash}` : `$${trade.offerCash}`) : '');
          const requestNames = trade.requestProps.map(i => boardData[i].name).join(', ') + (trade.requestCash > 0 ? (trade.requestProps.length > 0 ? ` + $${trade.requestCash}` : `$${trade.requestCash}`) : '');

          monopolyIo.emit('systemMessage', `🤝 TRADE COMPLETED: ${proposer.username} traded (${offerNames || '$0'}) with ${target.username} for (${requestNames || '$0'})!`);
          monopolyIo.emit('gameState', monopolyState);
          monopolyIo.emit('tradeResult', { tradeId, accepted: true, message: `Trade between ${proposer.username} and ${target.username} was completed!` });
      } else {
          monopolyIo.emit('systemMessage', `❌ ${target.username} declined trade proposal from ${proposer.username}.`);
          monopolyIo.emit('tradeResult', { tradeId, accepted: false, message: `${target.username} declined the trade offer.` });
      }
  });

  socket.on('playerEmote', (data) => {
    monopolyIo.emit('playerEmote', data);
  });

  // ─── VOICE + LATENCY RELAY (Monopoly shares the single table) ───
  socket.on('pingCheck', (cb) => {
    if (typeof cb === 'function') cb(Date.now());
  });

  function relayMonopolyVoice(type, data) {
    if (!data) return;
    let targetSocketId = data.targetSocketId;
    if (!targetSocketId && data.targetUuid) {
      for (const s of monopolyIo.sockets.sockets.values()) {
        if (s.voiceUuid === data.targetUuid) { targetSocketId = s.id; break; }
      }
    }
    if (!targetSocketId) return;
    const payload = Object.assign({}, data, { type: type, fromSocketId: socket.id, fromUuid: socket.voiceUuid || null });
    delete payload.targetSocketId;
    delete payload.targetUuid;
    monopolyIo.to(targetSocketId).emit('voiceSignal', payload);
  }

  socket.on('voiceOffer', (data) => relayMonopolyVoice('offer', data));
  socket.on('voiceAnswer', (data) => relayMonopolyVoice('answer', data));
  socket.on('voiceIce', (data) => relayMonopolyVoice('ice', data));
  socket.on('voiceJoin', (data) => {
    socket.voiceUuid = (data && data.uuid) || socket.uuid || null;
    monopolyIo.emit('voiceState', { socketId: socket.id, uuid: socket.voiceUuid, available: true, muted: !!(data && data.muted) });
  });
  socket.on('voiceLeave', () => monopolyIo.emit('voiceState', { socketId: socket.id, available: false, muted: false }));
  socket.on('voiceMute', (data) => monopolyIo.emit('voiceState', { socketId: socket.id, available: true, muted: !!(data && data.muted) }));
  socket.on('voiceSpeaking', (data) => socket.broadcast.emit('voiceSpeaking', { socketId: socket.id, speaking: !!(data && data.speaking) }));

  socket.on('disconnect', () => {
    monopolyIo.emit('voiceState', { socketId: socket.id, available: false, muted: false });
    if (socket.uuid && monopolyState.players[socket.uuid]) {
        monopolyState.players[socket.uuid].online = false;
        if (monopolyState.host === socket.uuid) {
            const nextHost = monopolyState.turnOrder.find(id => monopolyState.players[id] && !monopolyState.players[id].isBot && monopolyState.players[id].online);
            if (nextHost) monopolyState.host = nextHost;
        }
        monopolyIo.emit('gameState', monopolyState);
    }
  });
});
// ════════════════════════════════════════════════════════════════

const PORT = process.env.PORT || 3000;

db.initDb().then(() => {
  server.listen(PORT, '0.0.0.0', () => {
    const ips = getNetworkIps();
    console.log(`\n=============================================================`);
    console.log(`🎲 Multi-Game Hub (Ludo & Monopoly) running on port ${PORT}`);
    console.log(`=============================================================`);
    console.log(`• Localhost:       http://localhost:${PORT}`);
    if (ips.length > 0) {
      ips.forEach(ip => {
        console.log(`• Network (${ip.name}): http://${ip.address}:${PORT}`);
      });
      console.log(`\n📱 Join from phones/tablets on Wi-Fi using the Network address!`);
      console.log(`  - Ludo:     http://${ips[0].address}:${PORT}/play`);
      console.log(`  - Monopoly: http://${ips[0].address}:${PORT}/monopoly/index.html`);
    }
    console.log(`=============================================================\n`);
  });
}).catch(err => {
  console.error('[FATAL] Could not initialize Turso database:', err);
  process.exit(1);
});


