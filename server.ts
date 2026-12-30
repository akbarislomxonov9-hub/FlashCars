import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  CARS,
  DAILY_BONUS_TABLE,
  DAILY_QUESTS,
  GIFT_CATALOG,
  TRACKS,
  WEATHERS,
  createDefaultProfile,
  ensureProfileCars,
  getUpgradeCost,
  migrateCarId,
} from './src/shared/catalog.ts';
import type {
  AvatarId,
  CarId,
  CarVisualConfig,
  ChatMessage,
  GiftRecord,
  LeaderboardEntry,
  OnlinePlayerSummary,
  PlayerProfile,
  RaceServerRoom,
  RaceStanding,
  RoomPlayer,
  ServerInvite,
  ServerToClientEvent,
  TelemetryPacket,
  Tournament,
  TrackId,
  UpgradeKey,
  VoicePeer,
  WeatherId,
} from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

interface PersistedDB {
  profiles: Record<string, PlayerProfile>;
  tournaments: Tournament[];
  gifts: GiftRecord[];
  globalChat: ChatMessage[];
}

function loadDB(): PersistedDB {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedDB>;
      const profiles = parsed.profiles ?? {};
      for (const pid of Object.keys(profiles)) {
        if (profiles[pid]) {
          ensureProfileCars(profiles[pid]);
        }
      }
      return {
        profiles,
        tournaments: Array.isArray(parsed.tournaments) ? parsed.tournaments : [],
        gifts: Array.isArray(parsed.gifts) ? parsed.gifts.slice(-100) : [],
        globalChat: Array.isArray(parsed.globalChat) ? parsed.globalChat.slice(-100) : [],
      };
    }
  } catch (err) {
    console.error('DB read error:', err);
  }
  return {
    profiles: {},
    tournaments: [],
    gifts: [],
    globalChat: [
      {
        id: 'welcome-msg',
        channel: 'global',
        senderId: 'system',
        senderName: 'Tezlik',
        senderAvatar: 'crown',
        text: "Tezlik O'zbekiston poyga zaliga xush kelibsiz! Server yarating yoki do'stlaringizga qo'shiling.",
        timestamp: Date.now(),
        system: true,
      },
    ],
  };
}

let db: PersistedDB = loadDB();
let saveTimer: NodeJS.Timeout | null = null;

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
      fs.renameSync(tmpPath, DB_PATH);
    } catch (err) {
      console.error('DB save error:', err);
    }
  }, 400);
}

// Live in-memory runtime state
const clients = new Map<string, WebSocket>(); // playerId -> ws
const socketToPlayer = new WeakMap<WebSocket, string>();
const rooms = new Map<string, RaceServerRoom>();
const roomChats = new Map<string, ChatMessage[]>();
const voiceChannels = new Map<string, Map<string, VoicePeer>>(); // channel -> playerId -> VoicePeer

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function ensureDailyReset(profile: PlayerProfile) {
  const today = new Date().toISOString().slice(0, 10);
  if (profile.dailyDate !== today) {
    profile.dailyDate = today;
    profile.questProgress = {};
    profile.questClaimed = [];
  }
}

function bumpQuest(profile: PlayerProfile, questId: string, amount = 1) {
  ensureDailyReset(profile);
  const spec = DAILY_QUESTS.find((q) => q.id === questId);
  if (!spec) return;
  const cur = profile.questProgress[questId] ?? 0;
  profile.questProgress[questId] = Math.min(spec.target, cur + amount);
}

function send(ws: WebSocket | undefined, event: ServerToClientEvent) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(event));
  }
}

function sendToPlayer(playerId: string, event: ServerToClientEvent) {
  send(clients.get(playerId), event);
}

function broadcast(event: ServerToClientEvent) {
  const raw = JSON.stringify(event);
  clients.forEach((ws) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(raw);
    }
  });
}

function broadcastToRoom(roomId: string, event: ServerToClientEvent, excludeId?: string) {
  const room = rooms.get(roomId);
  if (!room) return;
  const raw = JSON.stringify(event);
  for (const p of room.players) {
    if (p.playerId === excludeId) continue;
    const ws = clients.get(p.playerId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(raw);
    }
  }
}

function findPlayerRoomId(playerId: string): string | null {
  for (const [id, room] of rooms.entries()) {
    if (room.status !== 'closed' && room.players.some((p) => p.playerId === playerId)) {
      return id;
    }
  }
  return null;
}

function getActiveServers(): RaceServerRoom[] {
  return Array.from(rooms.values())
    .filter((r) => r.status !== 'closed')
    .sort((a, b) => b.createdAt - a.createdAt);
}

function getOnlinePlayers(): OnlinePlayerSummary[] {
  const list: OnlinePlayerSummary[] = [];
  clients.forEach((ws, id) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    const p = db.profiles[id];
    if (!p) return;
    list.push({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      status: p.status,
      customNote: p.customNote,
      rating: p.rating,
      wins: p.wins,
      selectedCar: p.selectedCar,
      roomId: findPlayerRoomId(p.id),
      online: true,
    });
  });
  return list.sort((a, b) => b.rating - a.rating);
}

function getLeaderboard(): LeaderboardEntry[] {
  return Object.values(db.profiles)
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      status: p.status,
      rating: p.rating,
      wins: p.wins,
      races: p.races,
      totalEarned: p.totalEarned,
      bestLapMs: p.bestLapMs,
      selectedCar: p.selectedCar,
      giftsReceived: p.giftsReceived,
      online: clients.has(p.id),
    }))
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins)
    .slice(0, 50);
}

function broadcastPresence() {
  broadcast({ type: 'presence:update', onlinePlayers: getOnlinePlayers() });
}

function broadcastServers() {
  broadcast({ type: 'servers:update', servers: getActiveServers() });
}

function broadcastLeaderboard() {
  broadcast({ type: 'leaderboard:update', leaderboard: getLeaderboard() });
}

function broadcastTournaments() {
  broadcast({ type: 'tournaments:update', tournaments: db.tournaments.slice(0, 30) });
}

function getVoicePeerList(channel: string): VoicePeer[] {
  const map = voiceChannels.get(channel);
  return map ? Array.from(map.values()) : [];
}

function broadcastVoicePeers(channel: string) {
  const peers = getVoicePeerList(channel);
  if (channel === 'global') {
    broadcast({ type: 'voice:peers', channel, peers });
  } else {
    broadcastToRoom(channel, { type: 'voice:peers', channel, peers });
  }
}

function removeFromAllVoiceChannels(playerId: string) {
  voiceChannels.forEach((map, channel) => {
    if (map.delete(playerId)) {
      broadcastVoicePeers(channel);
    }
  });
}

function toRoomPlayer(profile: PlayerProfile, isHost: boolean): RoomPlayer {
  return {
    playerId: profile.id,
    name: profile.name,
    avatar: profile.avatar,
    rating: profile.rating,
    selectedCar: profile.selectedCar,
    carConfig: profile.carConfigs[profile.selectedCar],
    upgrades: profile.carUpgrades[profile.selectedCar],
    isHost,
    ready: true,
    finished: false,
    finishTimeMs: null,
    lap: 1,
    position: 1,
  };
}

function syncRoomPlayerProfile(profile: PlayerProfile) {
  rooms.forEach((room) => {
    const rp = room.players.find((p) => p.playerId === profile.id);
    if (rp) {
      rp.name = profile.name;
      rp.avatar = profile.avatar;
      rp.rating = profile.rating;
      rp.selectedCar = profile.selectedCar;
      rp.carConfig = profile.carConfigs[profile.selectedCar];
      rp.upgrades = profile.carUpgrades[profile.selectedCar];
    }
    if (room.hostId === profile.id) {
      room.hostName = profile.name;
    }
  });
}

function addSystemRoomMessage(roomId: string, text: string) {
  const msg: ChatMessage = {
    id: makeId('sys'),
    channel: roomId,
    senderId: 'system',
    senderName: 'Server',
    senderAvatar: 'shield',
    text,
    timestamp: Date.now(),
    system: true,
  };
  const arr = roomChats.get(roomId) ?? [];
  arr.push(msg);
  if (arr.length > 100) arr.shift();
  roomChats.set(roomId, arr);
  broadcastToRoom(roomId, { type: 'chat:message', message: msg });
}

function validTrack(id: unknown): TrackId {
  return TRACKS.some((t) => t.id === id) ? (id as TrackId) : 'toshkent';
}

function validWeather(id: unknown): WeatherId {
  return WEATHERS.some((w) => w.id === id) ? (id as WeatherId) : 'sunny';
}

function validCar(id: unknown): CarId {
  return migrateCarId(typeof id === 'string' ? id : undefined);
}

const VALID_AVATARS: AvatarId[] = [
  'falcon',
  'wolf',
  'lightning',
  'crown',
  'wheel',
  'flame',
  'shield',
  'star',
];

function validAvatar(id: unknown): AvatarId {
  return VALID_AVATARS.includes(id as AvatarId) ? (id as AvatarId) : 'falcon';
}

function finalizeRaceRoom(room: RaceServerRoom) {
  if (room.status === 'finished' || room.status === 'closed') return;
  room.status = 'finished';

  const track = TRACKS.find((t) => t.id === room.trackId) ?? TRACKS[0];
  const sorted = [...room.players].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.lap - a.lap || a.position - b.position;
  });

  const results: RaceStanding[] = sorted.map((p, idx) => {
    const pos = idx + 1;
    const rewardMult = pos === 1 ? 1.0 : pos === 2 ? 0.65 : pos === 3 ? 0.45 : 0.25;
    const lapMult = Math.max(1, room.laps * 0.6);
    const rewardCoins = p.finished
      ? Math.round(track.rewardBase * rewardMult * lapMult)
      : Math.round(track.rewardBase * 0.15);
    const ratingDelta = pos === 1 ? 28 : pos === 2 ? 12 : pos === 3 ? 0 : -10;

    const prof = db.profiles[p.playerId];
    if (prof) {
      prof.coins += rewardCoins;
      prof.totalEarned += rewardCoins;
      prof.races += 1;
      if (pos === 1 && p.finished) {
        prof.wins += 1;
        bumpQuest(prof, 'win_race', 1);
      }
      if (p.finished) {
        bumpQuest(prof, 'finish_races', 1);
      }
      prof.rating = Math.max(400, prof.rating + ratingDelta);
      prof.updatedAt = Date.now();
      sendToPlayer(prof.id, { type: 'profile:updated', profile: prof });
    }

    return {
      playerId: p.playerId,
      name: p.name,
      avatar: p.avatar,
      carId: p.selectedCar,
      position: pos,
      finishTimeMs: p.finishTimeMs,
      bestLapMs: prof?.bestLapMs ?? null,
      rewardCoins,
      ratingDelta,
    };
  });

  room.results = results;

  // Update tournament if linked
  const tour = db.tournaments.find((t) => t.roomId === room.id && t.status === 'active');
  if (tour) {
    for (const r of results) {
      const part = tour.participants.find((pt) => pt.playerId === r.playerId);
      if (part) {
        part.points += r.position === 1 ? 25 : r.position === 2 ? 18 : r.position === 3 ? 12 : 6;
        if (r.position === 1) part.wins += 1;
      }
    }
    const ranked = [...tour.participants].sort((a, b) => b.points - a.points || b.wins - a.wins);
    if (ranked.length > 0) {
      tour.status = 'completed';
      tour.winnerId = ranked[0].playerId;
      tour.winnerName = ranked[0].name;
      const winProf = db.profiles[ranked[0].playerId];
      if (winProf) {
        winProf.coins += tour.prizePool;
        winProf.totalEarned += tour.prizePool;
        sendToPlayer(winProf.id, { type: 'profile:updated', profile: winProf });
        sendToPlayer(winProf.id, {
          type: 'toast',
          level: 'success',
          message: `"${tour.name}" turnirida g'olib bo'ldingiz! +${tour.prizePool} so'm`,
        });
      }
    }
    broadcastTournaments();
  }

  scheduleSave();
  broadcastToRoom(room.id, { type: 'server:race_results', roomId: room.id, results });
  broadcastServers();
  broadcastLeaderboard();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, online: clients.size, servers: getActiveServers().length });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({ leaderboard: getLeaderboard() });
  });

  app.get('/api/servers', (_req, res) => {
    res.json({ servers: getActiveServers() });
  });

  app.get('/api/tournaments', (_req, res) => {
    res.json({ tournaments: db.tournaments.slice(0, 30) });
  });

  app.get('/api/gifts', (_req, res) => {
    res.json({ gifts: db.gifts.slice(-40).reverse() });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type ?? '');

      if (type === 'auth') {
        const requestedId = sanitizeText(msg.playerId, 48);
        const requestedName = sanitizeText(msg.name, 22);
        const playerId = requestedId || makeId('pl');
        let profile = db.profiles[playerId];
        if (!profile) {
          profile = createDefaultProfile(
            playerId,
            requestedName || `Poygachi_${Math.floor(100 + Math.random() * 900)}`,
          );
          db.profiles[playerId] = profile;
          scheduleSave();
        } else if (requestedName && requestedName !== profile.name) {
          profile.name = requestedName;
        }
        ensureDailyReset(profile);

        // Kick old socket for same playerId cleanly
        const prev = clients.get(playerId);
        if (prev && prev !== ws && prev.readyState === WebSocket.OPEN) {
          prev.close();
        }
        clients.set(playerId, ws);
        socketToPlayer.set(ws, playerId);

        send(ws, {
          type: 'welcome',
          profile,
          onlinePlayers: getOnlinePlayers(),
          servers: getActiveServers(),
          tournaments: db.tournaments.slice(0, 30),
          leaderboard: getLeaderboard(),
          globalChat: db.globalChat.slice(-60),
          recentGifts: db.gifts.slice(-30).reverse(),
          voicePeers: getVoicePeerList('global'),
        });

        broadcastPresence();
        broadcastLeaderboard();
        return;
      }

      const playerId = socketToPlayer.get(ws);
      if (!playerId) return;
      const profile = db.profiles[playerId];
      if (!profile) return;

      switch (type) {
        case 'profile:update': {
          if (typeof msg.name === 'string') {
            const name = sanitizeText(msg.name, 22);
            if (name.length >= 2) profile.name = name;
          }
          if (msg.avatar !== undefined) profile.avatar = validAvatar(msg.avatar);
          if (typeof msg.status === 'string') {
            profile.status = sanitizeText(msg.status, 24) || 'Tayyor';
          }
          if (typeof msg.customNote === 'string') {
            profile.customNote = sanitizeText(msg.customNote, 60);
          }
          if (msg.selectedCar !== undefined) {
            const carId = validCar(msg.selectedCar);
            if (profile.unlockedCars.includes(carId)) {
              profile.selectedCar = carId;
            }
          }
          if (msg.carConfig && typeof msg.carConfig === 'object') {
            const carId = validCar(msg.carId ?? profile.selectedCar);
            const cfg = msg.carConfig as Partial<CarVisualConfig>;
            const prevCfg = profile.carConfigs[carId];
            profile.carConfigs[carId] = {
              paintColor: typeof cfg.paintColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.paintColor)
                ? cfg.paintColor
                : prevCfg.paintColor,
              finish: ['gloss', 'metallic', 'matte', 'pearl'].includes(String(cfg.finish))
                ? (cfg.finish as CarVisualConfig['finish'])
                : prevCfg.finish,
              rimStyle: ['sport', 'mesh', 'aero', 'gold'].includes(String(cfg.rimStyle))
                ? (cfg.rimStyle as CarVisualConfig['rimStyle'])
                : prevCfg.rimStyle,
              rimColor: typeof cfg.rimColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.rimColor)
                ? cfg.rimColor
                : prevCfg.rimColor,
              spoiler: ['none', 'lip', 'gt', 'carbon'].includes(String(cfg.spoiler))
                ? (cfg.spoiler as CarVisualConfig['spoiler'])
                : prevCfg.spoiler,
              underglow:
                cfg.underglow === 'none' ||
                (typeof cfg.underglow === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.underglow))
                  ? cfg.underglow
                  : prevCfg.underglow,
              windowTint: typeof cfg.windowTint === 'number'
                ? Math.max(0.2, Math.min(0.95, cfg.windowTint))
                : prevCfg.windowTint,
              caliperColor:
                typeof cfg.caliperColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.caliperColor)
                  ? cfg.caliperColor
                  : prevCfg.caliperColor,
              plateNumber:
                typeof cfg.plateNumber === 'string'
                  ? (cfg.plateNumber.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12) || '01 A 777 AA')
                  : prevCfg.plateNumber,
            };
          }
          profile.updatedAt = Date.now();
          syncRoomPlayerProfile(profile);
          scheduleSave();
          send(ws, { type: 'profile:updated', profile });
          broadcastPresence();
          broadcastServers();
          broadcastLeaderboard();
          break;
        }

        case 'car:buy': {
          const carId = validCar(msg.carId);
          const car = CARS.find((c) => c.id === carId);
          if (!car) break;
          if (profile.unlockedCars.includes(carId)) {
            profile.selectedCar = carId;
            send(ws, { type: 'profile:updated', profile });
            break;
          }
          if (profile.coins < car.price) {
            send(ws, { type: 'toast', level: 'error', message: "Mablag' yetarli emas!" });
            break;
          }
          profile.coins -= car.price;
          profile.unlockedCars.push(carId);
          profile.selectedCar = carId;
          profile.updatedAt = Date.now();
          syncRoomPlayerProfile(profile);
          scheduleSave();
          send(ws, { type: 'profile:updated', profile });
          send(ws, { type: 'toast', level: 'success', message: `${car.name} sotib olindi!` });
          broadcastServers();
          break;
        }

        case 'car:upgrade': {
          const carId = validCar(msg.carId ?? profile.selectedCar);
          const key = String(msg.key ?? '') as UpgradeKey;
          if (!['engine', 'turbo', 'handling', 'brakes', 'nitro'].includes(key)) break;
          if (!profile.unlockedCars.includes(carId)) break;
          const curLevel = profile.carUpgrades[carId][key];
          if (curLevel >= 5) {
            send(ws, { type: 'toast', level: 'info', message: 'Bu qism maksimal darajada!' });
            break;
          }
          const cost = getUpgradeCost(key, curLevel);
          if (profile.coins < cost) {
            send(ws, { type: 'toast', level: 'error', message: "Yangilash uchun mablag' yetarli emas!" });
            break;
          }
          profile.coins -= cost;
          profile.carUpgrades[carId][key] = curLevel + 1;
          bumpQuest(profile, 'upgrade_car', 1);
          profile.updatedAt = Date.now();
          syncRoomPlayerProfile(profile);
          scheduleSave();
          send(ws, { type: 'profile:updated', profile });
          send(ws, { type: 'toast', level: 'success', message: `Yangilandi: daraja ${curLevel + 1}!` });
          broadcastServers();
          break;
        }

        case 'solo:finish': {
          const trackId = validTrack(msg.trackId);
          const position = Math.max(1, Math.min(8, Number(msg.position) || 1));
          const laps = Math.max(1, Math.min(5, Number(msg.laps) || 2));
          const bestLapMs = typeof msg.bestLapMs === 'number' && msg.bestLapMs > 15000 ? msg.bestLapMs : null;
          const track = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];
          const rewardMult = position === 1 ? 1.0 : position === 2 ? 0.65 : position === 3 ? 0.45 : 0.25;
          const rewardCoins = Math.round(track.rewardBase * rewardMult * Math.max(0.8, laps * 0.55));
          const ratingDelta = position === 1 ? 15 : position === 2 ? 6 : 0;

          profile.coins += rewardCoins;
          profile.totalEarned += rewardCoins;
          profile.races += 1;
          if (position === 1) {
            profile.wins += 1;
            bumpQuest(profile, 'win_race', 1);
          }
          bumpQuest(profile, 'finish_races', 1);
          profile.rating = Math.max(400, profile.rating + ratingDelta);
          if (bestLapMs && (!profile.bestLapMs || bestLapMs < profile.bestLapMs)) {
            profile.bestLapMs = Math.round(bestLapMs);
          }
          profile.updatedAt = Date.now();
          scheduleSave();
          send(ws, { type: 'profile:updated', profile });
          send(ws, {
            type: 'toast',
            level: 'success',
            message: `${position}-o'rin! Mukofot: +${rewardCoins} so'm`,
          });
          broadcastLeaderboard();
          break;
        }

        case 'daily:claim': {
          const today = new Date().toISOString().slice(0, 10);
          if (profile.lastDailyClaim === today) {
            send(ws, { type: 'toast', level: 'info', message: 'Bugungi bonus allaqachon olingan!' });
            break;
          }
          const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
          profile.streakDays = profile.lastDailyClaim === yesterday ? (profile.streakDays % 7) + 1 : 1;
          profile.lastDailyClaim = today;
          const bonus = DAILY_BONUS_TABLE[Math.min(DAILY_BONUS_TABLE.length - 1, profile.streakDays - 1)];
          profile.coins += bonus;
          profile.totalEarned += bonus;
          profile.updatedAt = Date.now();
          scheduleSave();
          send(ws, { type: 'profile:updated', profile });
          send(ws, {
            type: 'toast',
            level: 'success',
            message: `Kundalik bonus olindi (${profile.streakDays}-kun): +${bonus} so'm!`,
          });
          broadcastLeaderboard();
          break;
        }

        case 'quest:claim': {
          ensureDailyReset(profile);
          const questId = sanitizeText(msg.questId, 40);
          const spec = DAILY_QUESTS.find((q) => q.id === questId);
          if (!spec) break;
          if (profile.questClaimed.includes(questId)) break;
          if ((profile.questProgress[questId] ?? 0) < spec.target) {
            send(ws, { type: 'toast', level: 'warning', message: 'Vazifa hali bajarilmagan.' });
            break;
          }
          profile.questClaimed.push(questId);
          profile.coins += spec.rewardCoins;
          profile.totalEarned += spec.rewardCoins;
          profile.updatedAt = Date.now();
          scheduleSave();
          send(ws, { type: 'profile:updated', profile });
          send(ws, {
            type: 'toast',
            level: 'success',
            message: `Vazifa mukofoti: +${spec.rewardCoins} so'm!`,
          });
          break;
        }

        case 'server:create': {
          // Leave any previous room this player hosted or joined
          const existingRoomId = findPlayerRoomId(playerId);
          if (existingRoomId) {
            const old = rooms.get(existingRoomId);
            if (old && old.hostId === playerId) {
              old.status = 'closed';
              broadcastToRoom(existingRoomId, {
                type: 'server:closed',
                roomId: old.id,
                roomName: old.name,
                reason: 'Server egasi yangi server yaratdi.',
              });
              rooms.delete(existingRoomId);
            } else if (old) {
              old.players = old.players.filter((p) => p.playerId !== playerId);
            }
          }

          const roomId = makeId('srv');
          const roomName = sanitizeText(msg.name, 32) || `${profile.name} serveri`;
          const instantJoin = msg.instantJoin !== false;
          const room: RaceServerRoom = {
            id: roomId,
            code: makeRoomCode(),
            name: roomName,
            hostId: playerId,
            hostName: profile.name,
            trackId: validTrack(msg.trackId),
            weatherId: validWeather(msg.weatherId),
            laps: Math.max(1, Math.min(5, Number(msg.laps) || 2)),
            maxPlayers: Math.max(2, Math.min(8, Number(msg.maxPlayers) || 4)),
            allowBots: Boolean(msg.allowBots ?? true),
            instantJoin,
            status: 'lobby',
            players: [toRoomPlayer(profile, true)],
            requests: [],
            createdAt: Date.now(),
            raceStartAt: null,
            results: [],
          };
          rooms.set(roomId, room);
          roomChats.set(roomId, []);
          addSystemRoomMessage(roomId, `${profile.name} yangi server yaratdi. Kod: ${room.code}`);
          send(ws, { type: 'chat:history', channel: roomId, messages: roomChats.get(roomId) ?? [] });
          broadcastServers();
          broadcastPresence();
          send(ws, {
            type: 'toast',
            level: 'success',
            message: `"${room.name}" serveri ochildi! Barcha o'yinchilarga ko'rinmoqda.`,
          });
          // Notify all other online players so they see the newly created server right away
          clients.forEach((peerWs, peerId) => {
            if (peerId !== playerId) {
              send(peerWs, {
                type: 'toast',
                level: 'info',
                message: `${profile.name} "${room.name}" serverini ochdi! Kirish uchun Serverlar bo'limiga kiring.`,
              });
            }
          });
          break;
        }

        case 'server:update_settings': {
          const room = rooms.get(String(msg.roomId ?? ''));
          if (!room || room.hostId !== playerId || room.status === 'closed') break;
          if (msg.trackId !== undefined) room.trackId = validTrack(msg.trackId);
          if (msg.weatherId !== undefined) room.weatherId = validWeather(msg.weatherId);
          if (msg.laps !== undefined) room.laps = Math.max(1, Math.min(5, Number(msg.laps) || 2));
          if (msg.allowBots !== undefined) room.allowBots = Boolean(msg.allowBots);
          if (msg.instantJoin !== undefined) room.instantJoin = Boolean(msg.instantJoin);
          if (msg.maxPlayers !== undefined) room.maxPlayers = Math.max(2, Math.min(8, Number(msg.maxPlayers) || 4));
          broadcastServers();
          break;
        }

        case 'server:join_request': {
          const targetId = String(msg.roomId ?? '');
          const room =
            rooms.get(targetId) ??
            Array.from(rooms.values()).find(
              (r) => r.code.toUpperCase() === sanitizeText(msg.code, 10).toUpperCase() && r.status !== 'closed',
            );
          if (!room || room.status === 'closed') {
            send(ws, { type: 'toast', level: 'error', message: 'Server topilmadi yoki yopilgan.' });
            break;
          }
          if (room.players.some((p) => p.playerId === playerId)) {
            send(ws, { type: 'toast', level: 'info', message: "Siz allaqachon bu serverdasiz." });
            break;
          }
          if (room.players.length >= room.maxPlayers) {
            send(ws, { type: 'toast', level: 'warning', message: "Server to'la!" });
            break;
          }
          if (room.status === 'racing') {
            send(ws, { type: 'toast', level: 'warning', message: 'Poyga allaqachon boshlangan.' });
            break;
          }

          // Open server: instant one-click entry!
          if (room.instantJoin !== false) {
            // Cleanly leave any previous room before joining the new one
            const prevRoomId = findPlayerRoomId(playerId);
            if (prevRoomId && prevRoomId !== room.id) {
              const old = rooms.get(prevRoomId);
              if (old && old.hostId === playerId) {
                old.status = 'closed';
                broadcastToRoom(prevRoomId, {
                  type: 'server:closed',
                  roomId: old.id,
                  roomName: old.name,
                  reason: 'Server egasi boshqa serverga o‘tdi.',
                });
                rooms.delete(prevRoomId);
              } else if (old) {
                old.players = old.players.filter((p) => p.playerId !== playerId);
              }
            }

            room.players.push(toRoomPlayer(profile, false));
            room.requests = room.requests.filter((r) => r.playerId !== playerId);
            addSystemRoomMessage(room.id, `${profile.name} serverga qo'shildi!`);
            send(ws, {
              type: 'chat:history',
              channel: room.id,
              messages: roomChats.get(room.id) ?? [],
            });
            send(ws, {
              type: 'server:join_result',
              roomId: room.id,
              status: 'accepted',
              roomName: room.name,
            });
            send(ws, {
              type: 'toast',
              level: 'success',
              message: `"${room.name}" serveriga ulandingiz!`,
            });
            sendToPlayer(room.hostId, {
              type: 'toast',
              level: 'info',
              message: `${profile.name} "${room.name}" serveriga qo'shildi!`,
            });
            broadcastServers();
            broadcastPresence();
            break;
          }

          // Approval-required server flow
          const existingReq = room.requests.find((r) => r.playerId === playerId);
          if (existingReq) {
            // Re-send request even if previously rejected!
            existingReq.status = 'pending';
            existingReq.requestedAt = Date.now();
            existingReq.attempts += 1;
            existingReq.name = profile.name;
            existingReq.avatar = profile.avatar;
            existingReq.rating = profile.rating;
            existingReq.selectedCar = profile.selectedCar;
            existingReq.carColor = profile.carConfigs[profile.selectedCar].paintColor;
          } else {
            room.requests.push({
              playerId,
              name: profile.name,
              avatar: profile.avatar,
              rating: profile.rating,
              selectedCar: profile.selectedCar,
              carColor: profile.carConfigs[profile.selectedCar].paintColor,
              status: 'pending',
              requestedAt: Date.now(),
              attempts: 1,
            });
          }

          broadcastServers();
          send(ws, {
            type: 'toast',
            level: 'info',
            message: `"${room.name}" server egasiga so'rov yuborildi. Tasdiqlash kutilmoqda...`,
          });
          sendToPlayer(room.hostId, {
            type: 'toast',
            level: 'warning',
            message: `${profile.name} "${room.name}" serveriga kirish so'rovini yubordi!`,
          });
          break;
        }

        case 'server:join_response': {
          const room = rooms.get(String(msg.roomId ?? ''));
          if (!room || room.hostId !== playerId || room.status === 'closed') break;
          const targetPlayerId = String(msg.targetPlayerId ?? '');
          const accept = Boolean(msg.accept);
          const req = room.requests.find((r) => r.playerId === targetPlayerId);
          if (!req) break;

          if (accept) {
            if (room.players.length >= room.maxPlayers) {
              send(ws, { type: 'toast', level: 'warning', message: "Serverda bo'sh joy yo'q!" });
              break;
            }
            req.status = 'accepted';
            const targetProf = db.profiles[targetPlayerId];
            if (targetProf && !room.players.some((p) => p.playerId === targetPlayerId)) {
              room.players.push(toRoomPlayer(targetProf, false));
              addSystemRoomMessage(room.id, `${targetProf.name} serverga qabul qilindi!`);
              sendToPlayer(targetPlayerId, {
                type: 'chat:history',
                channel: room.id,
                messages: roomChats.get(room.id) ?? [],
              });
            }
            sendToPlayer(targetPlayerId, {
              type: 'server:join_result',
              roomId: room.id,
              status: 'accepted',
              roomName: room.name,
            });
            sendToPlayer(targetPlayerId, {
              type: 'toast',
              level: 'success',
              message: `Tabriklaymiz! "${room.name}" serveriga qabul qilindingiz.`,
            });
          } else {
            req.status = 'rejected';
            sendToPlayer(targetPlayerId, {
              type: 'server:join_result',
              roomId: room.id,
              status: 'rejected',
              roomName: room.name,
            });
            sendToPlayer(targetPlayerId, {
              type: 'toast',
              level: 'error',
              message: `"${room.name}" server egasi so'rovni rad etdi. Qayta yuborishingiz mumkin.`,
            });
          }
          broadcastServers();
          broadcastPresence();
          break;
        }

        case 'server:kick': {
          const room = rooms.get(String(msg.roomId ?? ''));
          if (!room || room.hostId !== playerId) break;
          const targetId = String(msg.targetPlayerId ?? '');
          if (targetId === playerId) break;
          const removed = room.players.find((p) => p.playerId === targetId);
          room.players = room.players.filter((p) => p.playerId !== targetId);
          room.requests = room.requests.filter((r) => r.playerId !== targetId);
          if (removed) {
            addSystemRoomMessage(room.id, `${removed.name} serverdan chiqarildi.`);
            sendToPlayer(targetId, {
              type: 'server:kicked',
              roomId: room.id,
              roomName: room.name,
            });
          }
          broadcastServers();
          broadcastPresence();
          break;
        }

        case 'server:leave': {
          const room = rooms.get(String(msg.roomId ?? ''));
          if (!room) break;
          if (room.hostId === playerId) {
            // Leaving as host closes the entire server
            room.status = 'closed';
            broadcastToRoom(room.id, {
              type: 'server:closed',
              roomId: room.id,
              roomName: room.name,
              reason: 'Server egasi serverni yopdi.',
            });
            voiceChannels.delete(room.id);
            rooms.delete(room.id);
            roomChats.delete(room.id);
          } else {
            room.players = room.players.filter((p) => p.playerId !== playerId);
            addSystemRoomMessage(room.id, `${profile.name} serverni tark etdi.`);
          }
          broadcastServers();
          broadcastPresence();
          break;
        }

        case 'server:close': {
          const room = rooms.get(String(msg.roomId ?? ''));
          if (!room || room.hostId !== playerId) break;
          room.status = 'closed';
          const closedEvent: ServerToClientEvent = {
            type: 'server:closed',
            roomId: room.id,
            roomName: room.name,
            reason: 'Server egasi butun serverni yopdi.',
          };
          broadcastToRoom(room.id, closedEvent);
          // Notify pending requesters too
          for (const req of room.requests) {
            sendToPlayer(req.playerId, closedEvent);
          }
          voiceChannels.delete(room.id);
          rooms.delete(room.id);
          roomChats.delete(room.id);
          broadcastServers();
          broadcastPresence();
          send(ws, { type: 'toast', level: 'info', message: `"${room.name}" serveri to'liq yopildi.` });
          break;
        }

        case 'server:invite': {
          const room = rooms.get(String(msg.roomId ?? ''));
          const targetId = String(msg.targetPlayerId ?? '');
          if (!room || !targetId || !room.players.some((p) => p.playerId === playerId)) break;
          const invite: ServerInvite = {
            id: makeId('inv'),
            roomId: room.id,
            roomCode: room.code,
            roomName: room.name,
            fromId: playerId,
            fromName: profile.name,
            trackId: room.trackId,
            weatherId: room.weatherId,
            timestamp: Date.now(),
          };
          sendToPlayer(targetId, { type: 'server:invite', invite });
          send(ws, { type: 'toast', level: 'success', message: "Taklifnoma yuborildi!" });
          break;
        }

        case 'server:start_race': {
          const room = rooms.get(String(msg.roomId ?? ''));
          if (!room || room.hostId !== playerId || room.status === 'closed') break;
          room.status = 'racing';
          room.results = [];
          room.raceStartAt = Date.now() + 3400; // 3-2-1 countdown sync
          for (const p of room.players) {
            p.finished = false;
            p.finishTimeMs = null;
            p.lap = 1;
            const latest = db.profiles[p.playerId];
            if (latest) {
              p.selectedCar = latest.selectedCar;
              p.carConfig = latest.carConfigs[latest.selectedCar];
              p.upgrades = latest.carUpgrades[latest.selectedCar];
            }
          }
          addSystemRoomMessage(room.id, "Poyga boshlandi! Omad!");
          broadcastToRoom(room.id, {
            type: 'server:race_started',
            room,
            startAt: room.raceStartAt,
          });
          broadcastServers();
          break;
        }

        case 'server:reset_lobby': {
          const room = rooms.get(String(msg.roomId ?? ''));
          if (!room || room.hostId !== playerId) break;
          room.status = 'lobby';
          room.results = [];
          room.raceStartAt = null;
          for (const p of room.players) {
            p.finished = false;
            p.finishTimeMs = null;
            p.lap = 1;
          }
          broadcastServers();
          break;
        }

        case 'race:telemetry': {
          const data = msg.data as TelemetryPacket | undefined;
          if (!data || !data.roomId) break;
          const room = rooms.get(data.roomId);
          if (!room || !room.players.some((p) => p.playerId === playerId)) break;

          data.playerId = playerId;
          const rp = room.players.find((p) => p.playerId === playerId);
          if (rp) {
            rp.lap = Math.max(1, Number(data.lap) || 1);
            rp.position = Math.max(1, Number(data.position) || 1);
          }
          broadcastToRoom(room.id, { type: 'race:telemetry', data }, playerId);
          break;
        }

        case 'race:finish': {
          const room = rooms.get(String(msg.roomId ?? ''));
          if (!room || room.status !== 'racing') break;
          const rp = room.players.find((p) => p.playerId === playerId);
          if (!rp || rp.finished) break;
          rp.finished = true;
          rp.finishTimeMs = typeof msg.finishTimeMs === 'number' && msg.finishTimeMs > 5000
            ? Math.round(msg.finishTimeMs)
            : Date.now() - (room.raceStartAt ?? Date.now());
          if (typeof msg.bestLapMs === 'number' && msg.bestLapMs > 15000) {
            if (!profile.bestLapMs || msg.bestLapMs < profile.bestLapMs) {
              profile.bestLapMs = Math.round(msg.bestLapMs);
            }
          }
          addSystemRoomMessage(room.id, `${profile.name} marraga yetib keldi!`);
          if (room.players.every((p) => p.finished)) {
            finalizeRaceRoom(room);
          } else {
            // Give remaining racers 25s grace timer before finalizing
            setTimeout(() => {
              const live = rooms.get(room.id);
              if (live && live.status === 'racing') {
                finalizeRaceRoom(live);
              }
            }, 25000);
            broadcastServers();
          }
          break;
        }

        case 'chat:history_request': {
          const channel = sanitizeText(msg.channel, 64) || 'global';
          if (channel === 'global') {
            send(ws, { type: 'chat:history', channel: 'global', messages: db.globalChat.slice(-60) });
          } else {
            const room = rooms.get(channel);
            if (room && room.players.some((p) => p.playerId === playerId)) {
              send(ws, { type: 'chat:history', channel, messages: roomChats.get(channel) ?? [] });
            }
          }
          break;
        }

        case 'chat:send': {
          const channel = sanitizeText(msg.channel, 64) || 'global';
          const text = sanitizeText(msg.text, 280);
          if (!text) break;
          const chatMsg: ChatMessage = {
            id: makeId('msg'),
            channel,
            senderId: playerId,
            senderName: profile.name,
            senderAvatar: profile.avatar,
            text,
            timestamp: Date.now(),
          };
          bumpQuest(profile, 'send_social', 1);
          send(ws, { type: 'profile:updated', profile });

          if (channel === 'global') {
            db.globalChat.push(chatMsg);
            if (db.globalChat.length > 100) db.globalChat.shift();
            scheduleSave();
            broadcast({ type: 'chat:message', message: chatMsg });
          } else {
            const room = rooms.get(channel);
            if (!room || !room.players.some((p) => p.playerId === playerId)) break;
            const arr = roomChats.get(channel) ?? [];
            arr.push(chatMsg);
            if (arr.length > 100) arr.shift();
            roomChats.set(channel, arr);
            broadcastToRoom(channel, { type: 'chat:message', message: chatMsg });
          }
          break;
        }

        case 'gift:send': {
          const toId = sanitizeText(msg.toId, 64);
          const giftId = sanitizeText(msg.giftId, 40);
          const note = sanitizeText(msg.message, 120);
          const spec = GIFT_CATALOG.find((g) => g.id === giftId);
          if (!spec || !toId || toId === playerId) break;
          const recipient = db.profiles[toId];
          if (!recipient) {
            send(ws, { type: 'toast', level: 'error', message: "Qabul qiluvchi topilmadi." });
            break;
          }
          if (profile.coins < spec.cost) {
            send(ws, { type: 'toast', level: 'error', message: "Sovg'a uchun mablag' yetarli emas!" });
            break;
          }
          profile.coins -= spec.cost;
          profile.giftsSent += 1;
          recipient.coins += spec.cost;
          recipient.totalEarned += spec.cost;
          recipient.giftsReceived += 1;
          bumpQuest(profile, 'send_social', 1);
          profile.updatedAt = Date.now();
          recipient.updatedAt = Date.now();

          const record: GiftRecord = {
            id: makeId('gift'),
            fromId: playerId,
            fromName: profile.name,
            toId: recipient.id,
            toName: recipient.name,
            giftId: spec.id,
            giftLabel: spec.name,
            coinValue: spec.cost,
            message: note,
            timestamp: Date.now(),
          };
          db.gifts.push(record);
          if (db.gifts.length > 100) db.gifts.shift();
          scheduleSave();

          send(ws, { type: 'gift:sent', gift: record, newCoins: profile.coins });
          send(ws, { type: 'profile:updated', profile });
          send(ws, { type: 'toast', level: 'success', message: `${recipient.name}ga "${spec.name}" yuborildi!` });

          sendToPlayer(recipient.id, { type: 'gift:received', gift: record, newCoins: recipient.coins });
          sendToPlayer(recipient.id, { type: 'profile:updated', profile: recipient });
          sendToPlayer(recipient.id, {
            type: 'toast',
            level: 'success',
            message: `${profile.name} sizga "${spec.name}" (+${spec.cost} so'm) sovg'a qildi!`,
          });
          broadcastLeaderboard();
          break;
        }

        case 'tournament:create': {
          const name = sanitizeText(msg.name, 36) || `${profile.name} Turniri`;
          const entryFee = Math.max(0, Math.min(20000, Number(msg.entryFee) || 0));
          const maxPlayers = Math.max(2, Math.min(16, Number(msg.maxPlayers) || 8));
          if (profile.coins < entryFee) {
            send(ws, { type: 'toast', level: 'error', message: "Kirish to'lovi uchun mablag' yetarli emas!" });
            break;
          }
          profile.coins -= entryFee;
          const basePrize = entryFee > 0 ? entryFee : 1000;
          const tour: Tournament = {
            id: makeId('tour'),
            name,
            creatorId: playerId,
            creatorName: profile.name,
            trackId: validTrack(msg.trackId),
            weatherId: validWeather(msg.weatherId),
            laps: Math.max(1, Math.min(5, Number(msg.laps) || 3)),
            entryFee,
            prizePool: basePrize + 2500,
            maxPlayers,
            status: 'open',
            participants: [
              {
                playerId,
                name: profile.name,
                avatar: profile.avatar,
                rating: profile.rating,
                points: 0,
                wins: 0,
              },
            ],
            winnerId: null,
            winnerName: null,
            roomId: null,
            createdAt: Date.now(),
          };
          db.tournaments.unshift(tour);
          scheduleSave();
          send(ws, { type: 'profile:updated', profile });
          broadcastTournaments();
          send(ws, { type: 'toast', level: 'success', message: `"${tour.name}" turniri yaratildi!` });
          break;
        }

        case 'tournament:join': {
          const tour = db.tournaments.find((t) => t.id === String(msg.tournamentId ?? ''));
          if (!tour || tour.status !== 'open') break;
          if (tour.participants.some((p) => p.playerId === playerId)) break;
          if (tour.participants.length >= tour.maxPlayers) {
            send(ws, { type: 'toast', level: 'warning', message: "Turnir to'la!" });
            break;
          }
          if (profile.coins < tour.entryFee) {
            send(ws, { type: 'toast', level: 'error', message: "Kirish badali uchun mablag' yetarli emas!" });
            break;
          }
          profile.coins -= tour.entryFee;
          tour.prizePool += tour.entryFee || 500;
          tour.participants.push({
            playerId,
            name: profile.name,
            avatar: profile.avatar,
            rating: profile.rating,
            points: 0,
            wins: 0,
          });
          scheduleSave();
          send(ws, { type: 'profile:updated', profile });
          broadcastTournaments();
          send(ws, { type: 'toast', level: 'success', message: `"${tour.name}" turniriga qo'shildingiz!` });
          break;
        }

        case 'tournament:start': {
          const tour = db.tournaments.find((t) => t.id === String(msg.tournamentId ?? ''));
          if (!tour || tour.creatorId !== playerId || tour.status !== 'open') break;
          const roomId = makeId('tsrv');
          const roomPlayers: RoomPlayer[] = [];
          for (const part of tour.participants) {
            const p = db.profiles[part.playerId];
            if (p && clients.has(p.id)) {
              roomPlayers.push(toRoomPlayer(p, p.id === playerId));
            }
          }
          if (roomPlayers.length === 0) {
            roomPlayers.push(toRoomPlayer(profile, true));
          }
          const room: RaceServerRoom = {
            id: roomId,
            code: makeRoomCode(),
            name: `Turnir: ${tour.name}`,
            hostId: playerId,
            hostName: profile.name,
            trackId: tour.trackId,
            weatherId: tour.weatherId,
            laps: tour.laps,
            maxPlayers: Math.max(2, roomPlayers.length),
            allowBots: true,
            status: 'racing',
            players: roomPlayers,
            requests: [],
            createdAt: Date.now(),
            raceStartAt: Date.now() + 3400,
            results: [],
          };
          rooms.set(roomId, room);
          tour.status = 'active';
          tour.roomId = roomId;
          scheduleSave();
          broadcastTournaments();
          broadcastServers();
          broadcastToRoom(roomId, {
            type: 'server:race_started',
            room,
            startAt: room.raceStartAt!,
          });
          break;
        }

        case 'voice:join': {
          const channel = sanitizeText(msg.channel, 64) || 'global';
          removeFromAllVoiceChannels(playerId);
          let map = voiceChannels.get(channel);
          if (!map) {
            map = new Map();
            voiceChannels.set(channel, map);
          }
          map.set(playerId, {
            playerId,
            name: profile.name,
            avatar: profile.avatar,
            muted: Boolean(msg.muted),
            speaking: false,
          });
          broadcastVoicePeers(channel);
          break;
        }

        case 'voice:leave': {
          removeFromAllVoiceChannels(playerId);
          break;
        }

        case 'voice:state': {
          const channel = sanitizeText(msg.channel, 64) || 'global';
          const map = voiceChannels.get(channel);
          const peer = map?.get(playerId);
          if (peer) {
            if (typeof msg.muted === 'boolean') peer.muted = msg.muted;
            if (typeof msg.speaking === 'boolean') peer.speaking = msg.speaking;
            broadcastVoicePeers(channel);
          }
          break;
        }

        case 'voice:signal': {
          const channel = sanitizeText(msg.channel, 64) || 'global';
          const targetId = sanitizeText(msg.targetId, 64);
          const signalType = msg.signalType as 'offer' | 'answer' | 'ice';
          if (!targetId || !['offer', 'answer', 'ice'].includes(signalType)) break;
          sendToPlayer(targetId, {
            type: 'voice:signal',
            channel,
            fromId: playerId,
            signalType,
            payload: msg.payload,
          });
          break;
        }
      }
    });

    ws.on('close', () => {
      const playerId = socketToPlayer.get(ws);
      if (!playerId) return;
      if (clients.get(playerId) === ws) {
        clients.delete(playerId);
        removeFromAllVoiceChannels(playerId);
        // Clean up rooms where this disconnected player was a guest (keep host rooms briefly? Close if empty)
        rooms.forEach((room, id) => {
          if (room.hostId === playerId) {
            room.status = 'closed';
            broadcastToRoom(id, {
              type: 'server:closed',
              roomId: id,
              roomName: room.name,
              reason: 'Server egasi tarmoqdan uzildi.',
            });
            rooms.delete(id);
            roomChats.delete(id);
            voiceChannels.delete(id);
          } else if (room.players.some((p) => p.playerId === playerId)) {
            room.players = room.players.filter((p) => p.playerId !== playerId);
          }
        });
        broadcastPresence();
        broadcastServers();
        broadcastLeaderboard();
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Tezlik O'zbekiston server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
