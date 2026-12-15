// ── Mini-games framework ─────────────────────────────────────────
// Every room can run one mini-game at a time while music keeps playing.
// The manager owns everything games have in common (lobby, player slots,
// settings, countdown, leaving/disconnects, timers). Each game is a plain
// object in its own file — see typing-duel.js — registered below.
//
// A game definition provides:
//   id, name, emoji, description, minPlayers, maxPlayers
//   settings: [{ key, label, options: [{ value, label }], default }]
//   start(game, ctx)                     – set up game.state, begin play
//   onInput(game, playerIdx, data, ctx)  – a player's action
//   onPlayerLeft(game, playerIdx, ctx)   – a player left mid-game
//   publicState(game)                    – what every client may see
//   playerState(game, playerIdx)         – optional: what one player sees
//                                          instead (for hidden information)
//   coop: true                           – optional: players win together
//
// ctx gives the game: broadcast(), setTimer(fn, ms), clearTimers(),
// finish(result) and now().

const { v4: uuidv4 } = require('uuid');

const registry = new Map();
function register(def) { registry.set(def.id, def); }
register(require('./typing-duel'));
register(require('./type-climb'));
register(require('./garden-wars'));
register(require('./blade-spire'));
register(require('./launch-night'));

const COUNTDOWN_MS = 3000;

function catalog() {
  return Array.from(registry.values()).map(d => ({
    id: d.id, name: d.name, emoji: d.emoji, description: d.description,
    minPlayers: d.minPlayers, maxPlayers: d.maxPlayers, coop: !!d.coop,
    settings: d.settings.map(s => ({ key: s.key, label: s.label, options: s.options, default: s.default }))
  }));
}

function sanitizeSettings(def, input = {}) {
  const out = {};
  for (const s of def.settings) {
    const allowed = s.options.map(o => o.value);
    out[s.key] = allowed.includes(input[s.key]) ? input[s.key] : s.default;
  }
  return out;
}

function createGameManager(io, getRoom) {
  // roomCode -> game instance
  const games = new Map();

  // `idx` is the player the view is for, or -1 for spectators
  function view(game, idx = -1) {
    const def = registry.get(game.gameId);
    const started = game.phase === 'playing' || game.phase === 'over';
    const stateFor = () => (idx !== -1 && def.playerState ? def.playerState(game, idx) : def.publicState(game));
    return {
      instanceId: game.instanceId,
      gameId: game.gameId,
      phase: game.phase,                 // 'lobby' | 'countdown' | 'playing' | 'over'
      ownerId: game.ownerId,             // socket id of whoever opened it
      settings: game.settings,
      players: game.players.map(p => p && { socketId: p.socketId, nickname: p.nickname, color: p.color }),
      countdownEndsAt: game.countdownEndsAt || null,
      result: game.result || null,
      state: started ? stateFor() : null,
      serverTime: Date.now()
    };
  }

  function broadcast(roomCode) {
    const game = games.get(roomCode);
    if (!game || !registry.get(game.gameId).playerState) {
      io.to(roomCode).emit('game-state', game ? view(game) : null);
      return;
    }
    // Hidden information: each player gets their own view, spectators the public one
    const seated = game.players.map((p, i) => ({ p, i })).filter(({ p }) => p && !p.left);
    seated.forEach(({ p, i }) => io.to(p.socketId).emit('game-state', view(game, i)));
    io.to(roomCode).except(seated.map(({ p }) => p.socketId)).emit('game-state', view(game));
  }

  function makeCtx(roomCode, game) {
    return {
      now: () => Date.now(),
      broadcast: () => broadcast(roomCode),
      setTimer: (fn, ms) => {
        const t = setTimeout(() => {
          game.timers.delete(t);
          // Ignore timers from a game that was closed/replaced meanwhile
          if (games.get(roomCode) === game) fn();
        }, ms);
        game.timers.add(t);
        return t;
      },
      clearTimers: () => { game.timers.forEach(clearTimeout); game.timers.clear(); },
      finish: (result) => {
        game.timers.forEach(clearTimeout); game.timers.clear();
        game.phase = 'over';
        game.result = result || null;
        broadcast(roomCode);
      }
    };
  }

  function dispose(roomCode) {
    const game = games.get(roomCode);
    if (!game) return;
    game.timers.forEach(clearTimeout);
    games.delete(roomCode);
  }

  function memberMeta(room, socketId) {
    const m = room.userMeta.get(socketId) || {};
    return { socketId, nickname: m.nickname || 'Player', color: m.color || '#00f59b' };
  }

  function playerIndex(game, socketId) {
    return game.players.findIndex(p => p && p.socketId === socketId);
  }

  // A player leaves (button, disconnect, or left the room)
  function leave(roomCode, socketId) {
    const game = games.get(roomCode);
    if (!game) return;
    const idx = playerIndex(game, socketId);
    if (idx === -1) return;
    const def = registry.get(game.gameId);

    if (game.phase === 'lobby') {
      game.players[idx] = null;
      if (game.ownerId === socketId) {
        // Hand the lobby to the next player, or close it if nobody is left
        const next = game.players.find(Boolean);
        if (!next) { dispose(roomCode); broadcast(roomCode); return; }
        game.ownerId = next.socketId;
      }
      broadcast(roomCode);
    } else if (game.phase === 'countdown') {
      game.timers.forEach(clearTimeout); game.timers.clear();
      game.players[idx] = null;
      game.phase = 'lobby';
      if (game.ownerId === socketId) {
        const next = game.players.find(Boolean);
        if (!next) { dispose(roomCode); broadcast(roomCode); return; }
        game.ownerId = next.socketId;
      }
      broadcast(roomCode);
    } else if (game.phase === 'playing') {
      game.players[idx].left = true;
      def.onPlayerLeft(game, idx, makeCtx(roomCode, game));
    }
  }

  function attachSocket(socket) {
    const inRoom = () => {
      const room = socket.currentRoom && getRoom(socket.currentRoom);
      return room && room.users.has(socket.id) ? room : null;
    };
    const fail = (message) => socket.emit('game-error', { message });

    // Send the current game (if any) — used right after joining a room
    socket.on('game-sync', () => {
      if (!inRoom()) return;
      const game = games.get(socket.currentRoom);
      socket.emit('game-state', game ? view(game, playerIndex(game, socket.id)) : null);
    });

    socket.on('game-open', (data = {}) => {
      const room = inRoom(); if (!room) return;
      const def = registry.get(data.gameId);
      if (!def) return fail('Unknown game');
      const existing = games.get(room.code);
      if (existing && existing.phase !== 'over') return fail('A game is already running in this room');
      if (existing) dispose(room.code);

      const game = {
        instanceId: uuidv4(),
        gameId: def.id,
        phase: 'lobby',
        ownerId: socket.id,
        settings: sanitizeSettings(def, data.settings),
        players: new Array(def.maxPlayers).fill(null),
        state: null,
        result: null,
        timers: new Set()
      };
      game.players[0] = memberMeta(room, socket.id);
      games.set(room.code, game);
      broadcast(room.code);
    });

    socket.on('game-settings', (data = {}) => {
      const room = inRoom(); if (!room) return;
      const game = games.get(room.code);
      if (!game || game.phase !== 'lobby' || game.ownerId !== socket.id) return;
      game.settings = sanitizeSettings(registry.get(game.gameId), { ...game.settings, ...data.settings });
      broadcast(room.code);
    });

    socket.on('game-join', (data = {}) => {
      const room = inRoom(); if (!room) return;
      const game = games.get(room.code);
      if (!game || game.phase !== 'lobby') return fail('This game has already started');
      if (playerIndex(game, socket.id) !== -1) return;
      let slot = Number.isInteger(data.slot) ? data.slot : game.players.findIndex(p => !p);
      if (slot < 0 || slot >= game.players.length || game.players[slot]) {
        slot = game.players.findIndex(p => !p);
      }
      if (slot === -1) return fail('The game is full');
      game.players[slot] = memberMeta(room, socket.id);
      broadcast(room.code);
    });

    // Switch to another empty seat (e.g. left ↔ right shooter)
    socket.on('game-switch-slot', (data = {}) => {
      const room = inRoom(); if (!room) return;
      const game = games.get(room.code);
      if (!game || game.phase !== 'lobby') return;
      const from = playerIndex(game, socket.id);
      const to = data.slot;
      if (from === -1 || !Number.isInteger(to) || to < 0 || to >= game.players.length || game.players[to]) return;
      game.players[to] = game.players[from];
      game.players[from] = null;
      broadcast(room.code);
    });

    socket.on('game-leave', () => {
      if (!inRoom()) return;
      leave(socket.currentRoom, socket.id);
    });

    socket.on('game-start', () => {
      const room = inRoom(); if (!room) return;
      const game = games.get(room.code);
      if (!game || game.phase !== 'lobby') return;
      if (game.ownerId !== socket.id) return fail('Only the player who opened the game can start it');
      const def = registry.get(game.gameId);
      const count = game.players.filter(Boolean).length;
      if (count < def.minPlayers) return fail(`Need ${def.minPlayers} players to start`);

      game.phase = 'countdown';
      game.countdownEndsAt = Date.now() + COUNTDOWN_MS;
      const ctx = makeCtx(room.code, game);
      ctx.setTimer(() => {
        game.phase = 'playing';
        game.countdownEndsAt = null;
        def.start(game, ctx);
        broadcast(room.code);
      }, COUNTDOWN_MS);
      broadcast(room.code);
    });

    socket.on('game-input', (data = {}) => {
      const room = inRoom(); if (!room) return;
      const game = games.get(room.code);
      if (!game || game.phase !== 'playing') return;
      const idx = playerIndex(game, socket.id);
      if (idx === -1) return;
      registry.get(game.gameId).onInput(game, idx, data, makeCtx(room.code, game));
    });

    // Back to the lobby with the same players and settings
    socket.on('game-rematch', () => {
      const room = inRoom(); if (!room) return;
      const game = games.get(room.code);
      if (!game || game.phase !== 'over' || playerIndex(game, socket.id) === -1) return;
      game.phase = 'lobby';
      game.instanceId = uuidv4(); // a fresh match
      game.state = null;
      game.result = null;
      // Drop players who left the room meanwhile
      game.players = game.players.map(p => (p && room.users.has(p.socketId) && !p.left) ? memberMeta(room, p.socketId) : null);
      if (!game.players.some(p => p && p.socketId === game.ownerId)) {
        game.ownerId = socket.id;
      }
      broadcast(room.code);
    });

    socket.on('game-close', () => {
      const room = inRoom(); if (!room) return;
      const game = games.get(room.code);
      if (!game) return;
      // The owner can close any time; anyone can clear a finished game
      if (game.ownerId !== socket.id && game.phase !== 'over') return fail('Only the player who opened the game can close it');
      dispose(room.code);
      broadcast(room.code);
    });
  }

  return {
    attachSocket,
    catalog,
    // Call when a socket leaves a room (disconnect or switching rooms)
    handleLeave: (roomCode, socketId) => leave(roomCode, socketId),
    // Call when a room is deleted
    disposeRoom: (roomCode) => dispose(roomCode)
  };
}

module.exports = { createGameManager, catalog };
