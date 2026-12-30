export type TrackId = 'toshkent' | 'registon' | 'chimyon' | 'orol';
export type WeatherId = 'sunny' | 'rain' | 'fog' | 'night' | 'snow';
export type CarId =
  | 'speed_car_x'
  | 'bmw_m3_e46'
  | 'bmw_m4_g82'
  | 'bmw_m5_f90'
  | 'bmw_m8_comp'
  | 'merc_c63_amg'
  | 'merc_e63_amg'
  | 'merc_amg_gt'
  | 'merc_g63_amg'
  | 'tesla_model_3'
  | 'tesla_model_s'
  | 'tesla_cybertruck'
  | 'porsche_911_gt3rs'
  | 'porsche_taycan'
  | 'audi_rs6'
  | 'audi_r8_v10'
  | 'nissan_gtr_r35'
  | 'toyota_supra_mk5'
  | 'toyota_lc300'
  | 'ford_mustang_gt'
  | 'dodge_challenger'
  | 'lamborghini_aventador'
  | 'ferrari_sf90'
  | 'lamborghini_urus'
  | 'rolls_royce_cullinan'
  | 'bugatti_chiron';
export type FinishType = 'gloss' | 'metallic' | 'matte' | 'pearl';
export type RimStyle = 'sport' | 'mesh' | 'aero' | 'gold';
export type SpoilerStyle = 'none' | 'lip' | 'gt' | 'carbon';
export type CameraMode = 'chase' | 'cockpit' | 'far' | 'hood' | 'orbit';
export type UpgradeKey = 'engine' | 'turbo' | 'handling' | 'brakes' | 'nitro';
export type AvatarId =
  | 'falcon'
  | 'wolf'
  | 'lightning'
  | 'crown'
  | 'wheel'
  | 'flame'
  | 'shield'
  | 'star';

export interface CarUpgrades {
  engine: number;
  turbo: number;
  handling: number;
  brakes: number;
  nitro: number;
}

export interface CarVisualConfig {
  paintColor: string;
  finish: FinishType;
  rimStyle: RimStyle;
  rimColor: string;
  spoiler: SpoilerStyle;
  underglow: string;
  windowTint: number;
  caliperColor: string;
  plateNumber?: string;
}

export interface PlayerProfile {
  id: string;
  name: string;
  avatar: AvatarId;
  status: string;
  customNote: string;
  coins: number;
  rating: number;
  wins: number;
  races: number;
  bestLapMs: number | null;
  totalEarned: number;
  giftsReceived: number;
  giftsSent: number;
  unlockedCars: CarId[];
  selectedCar: CarId;
  carConfigs: Record<CarId, CarVisualConfig>;
  carUpgrades: Record<CarId, CarUpgrades>;
  streakDays: number;
  lastDailyClaim: string | null;
  dailyDate: string;
  questProgress: Record<string, number>;
  questClaimed: string[];
  updatedAt: number;
}

export interface OnlinePlayerSummary {
  id: string;
  name: string;
  avatar: AvatarId;
  status: string;
  customNote: string;
  rating: number;
  wins: number;
  selectedCar: CarId;
  roomId: string | null;
  online: boolean;
}

export interface JoinRequest {
  playerId: string;
  name: string;
  avatar: AvatarId;
  rating: number;
  selectedCar: CarId;
  carColor: string;
  status: 'pending' | 'accepted' | 'rejected';
  requestedAt: number;
  attempts: number;
}

export interface RoomPlayer {
  playerId: string;
  name: string;
  avatar: AvatarId;
  rating: number;
  selectedCar: CarId;
  carConfig: CarVisualConfig;
  upgrades: CarUpgrades;
  isHost: boolean;
  ready: boolean;
  finished: boolean;
  finishTimeMs: number | null;
  lap: number;
  position: number;
}

export interface RaceServerRoom {
  id: string;
  code: string;
  name: string;
  hostId: string;
  hostName: string;
  trackId: TrackId;
  weatherId: WeatherId;
  laps: number;
  maxPlayers: number;
  allowBots: boolean;
  instantJoin?: boolean;
  status: 'lobby' | 'countdown' | 'racing' | 'finished' | 'closed';
  players: RoomPlayer[];
  requests: JoinRequest[];
  createdAt: number;
  raceStartAt: number | null;
  results: RaceStanding[];
}

export interface RaceStanding {
  playerId: string;
  name: string;
  avatar: AvatarId;
  isBot?: boolean;
  carId: CarId;
  position: number;
  finishTimeMs: number | null;
  bestLapMs: number | null;
  rewardCoins: number;
  ratingDelta: number;
}

export interface TelemetryPacket {
  roomId: string;
  playerId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  steer: number;
  nitro: boolean;
  braking: boolean;
  drifting: boolean;
  lap: number;
  progress: number;
  position: number;
  finished: boolean;
  finishTimeMs: number | null;
  bestLapMs: number | null;
}

export interface ChatMessage {
  id: string;
  channel: string; // 'global' or roomId
  senderId: string;
  senderName: string;
  senderAvatar: AvatarId;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface GiftRecord {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  giftId: string;
  giftLabel: string;
  coinValue: number;
  message: string;
  timestamp: number;
}

export interface TournamentParticipant {
  playerId: string;
  name: string;
  avatar: AvatarId;
  rating: number;
  points: number;
  wins: number;
}

export interface Tournament {
  id: string;
  name: string;
  creatorId: string;
  creatorName: string;
  trackId: TrackId;
  weatherId: WeatherId;
  laps: number;
  entryFee: number;
  prizePool: number;
  maxPlayers: number;
  status: 'open' | 'active' | 'completed';
  participants: TournamentParticipant[];
  winnerId: string | null;
  winnerName: string | null;
  roomId: string | null;
  createdAt: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  avatar: AvatarId;
  status: string;
  rating: number;
  wins: number;
  races: number;
  totalEarned: number;
  bestLapMs: number | null;
  selectedCar: CarId;
  giftsReceived: number;
  online: boolean;
}

export interface ServerInvite {
  id: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  fromId: string;
  fromName: string;
  trackId: TrackId;
  weatherId: WeatherId;
  timestamp: number;
}

export interface VoicePeer {
  playerId: string;
  name: string;
  avatar: AvatarId;
  muted: boolean;
  speaking: boolean;
}

export type ServerToClientEvent =
  | { type: 'welcome'; profile: PlayerProfile; onlinePlayers: OnlinePlayerSummary[]; servers: RaceServerRoom[]; tournaments: Tournament[]; leaderboard: LeaderboardEntry[]; globalChat: ChatMessage[]; recentGifts: GiftRecord[]; voicePeers: VoicePeer[] }
  | { type: 'profile:updated'; profile: PlayerProfile }
  | { type: 'presence:update'; onlinePlayers: OnlinePlayerSummary[] }
  | { type: 'servers:update'; servers: RaceServerRoom[] }
  | { type: 'server:closed'; roomId: string; roomName: string; reason: string }
  | { type: 'server:join_result'; roomId: string; status: 'accepted' | 'rejected'; roomName: string }
  | { type: 'server:kicked'; roomId: string; roomName: string }
  | { type: 'server:race_started'; room: RaceServerRoom; startAt: number }
  | { type: 'server:race_results'; roomId: string; results: RaceStanding[] }
  | { type: 'server:invite'; invite: ServerInvite }
  | { type: 'race:telemetry'; data: TelemetryPacket }
  | { type: 'chat:message'; message: ChatMessage }
  | { type: 'chat:history'; channel: string; messages: ChatMessage[] }
  | { type: 'gift:received'; gift: GiftRecord; newCoins: number }
  | { type: 'gift:sent'; gift: GiftRecord; newCoins: number }
  | { type: 'tournaments:update'; tournaments: Tournament[] }
  | { type: 'leaderboard:update'; leaderboard: LeaderboardEntry[] }
  | { type: 'voice:peers'; channel: string; peers: VoicePeer[] }
  | { type: 'voice:signal'; channel: string; fromId: string; signalType: 'offer' | 'answer' | 'ice'; payload: unknown }
  | { type: 'toast'; level: 'info' | 'success' | 'warning' | 'error'; message: string };

export interface GraphicsSettings {
  planarReflections: boolean;
  volumetricLights: boolean;
  motionBlur: boolean;
  particles: boolean;
  shadows: boolean;
  colorGrade: 'cinematic' | 'warm' | 'cool' | 'vivid';
}
