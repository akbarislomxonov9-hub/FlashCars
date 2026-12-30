import { useState } from 'react';
import {
  Plus,
  Users,
  Copy,
  Check,
  X,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import { TRACKS, WEATHERS } from '../shared/catalog';
import type {
  OnlinePlayerSummary,
  PlayerProfile,
  RaceServerRoom,
  TrackId,
  WeatherId,
} from '../shared/types';
import { AvatarBadge } from './AvatarBadge';

interface ServersPanelProps {
  profile: PlayerProfile;
  servers: RaceServerRoom[];
  onlinePlayers: OnlinePlayerSummary[];
  activeRoom: RaceServerRoom | null;
  onCreateServer: (payload: {
    name: string;
    trackId: TrackId;
    weatherId: WeatherId;
    laps: number;
    maxPlayers: number;
    allowBots: boolean;
    instantJoin: boolean;
  }) => void;
  onJoinRequest: (roomId?: string, code?: string) => void;
  onJoinResponse: (roomId: string, targetPlayerId: string, accept: boolean) => void;
  onKickPlayer: (roomId: string, targetPlayerId: string) => void;
  onLeaveServer: (roomId: string) => void;
  onCloseServer: (roomId: string) => void;
  onStartRace: (roomId: string) => void;
  onInvitePlayer: (roomId: string, targetPlayerId: string) => void;
  onUpdateSettings: (
    roomId: string,
    partial: Partial<{ trackId: TrackId; weatherId: WeatherId; laps: number; allowBots: boolean; instantJoin: boolean }>,
  ) => void;
  onClosePanel: () => void;
}

export function ServersPanel({
  profile,
  servers,
  onlinePlayers,
  activeRoom,
  onCreateServer,
  onJoinRequest,
  onJoinResponse,
  onKickPlayer,
  onLeaveServer,
  onCloseServer,
  onStartRace,
  onInvitePlayer,
  onUpdateSettings,
  onClosePanel,
}: ServersPanelProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [serverName, setServerName] = useState(`${profile.name} xonasi`);
  const [trackId, setTrackId] = useState<TrackId>('toshkent');
  const [weatherId, setWeatherId] = useState<WeatherId>('night');
  const [laps, setLaps] = useState(2);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [allowBots, setAllowBots] = useState(true);
  const [instantJoin, setInstantJoin] = useState(true);
  const [codeInput, setCodeInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);

  const isHost = activeRoom?.hostId === profile.id;

  const copyInvite = (code: string) => {
    const shareText = `${window.location.origin}?server=${code}`;
    void navigator.clipboard?.writeText(shareText);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-30 bg-black/65 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[86vh] bg-[#0d131f] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Multiplayer serverlar
            </h2>
            <p className="text-xs text-slate-400">
              Server yarating yoki ro‘yxatdagilarga kirish so‘rovini yuboring ({onlinePlayers.length} o‘yinchi onlayn)
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!activeRoom && (
              <button
                onClick={() => setShowCreate((v) => !v)}
                className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus size={14} />
                Server yaratish
              </button>
            )}
            <button
              onClick={onClosePanel}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Active Room Lobby View */}
          {activeRoom && (
            <div className="rounded-xl border border-amber-500/35 bg-[#121a2a] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-lg font-bold text-white">
                      {activeRoom.name}
                    </h3>
                    <span className="text-xs font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/25">
                      {activeRoom.code}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Egasi: {activeRoom.hostName} · {activeRoom.players.length}/{activeRoom.maxPlayers} o‘yinchi
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => copyInvite(activeRoom.code)}
                    className="px-3 py-1.5 rounded-lg border border-white/15 text-xs font-medium text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5"
                  >
                    {copiedCode ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                    {copiedCode ? 'Nusxalandi' : 'Havola nusxalash'}
                  </button>
                  <button
                    onClick={() => setShowInviteModal((v) => !v)}
                    className="px-3 py-1.5 rounded-lg border border-white/15 text-xs font-medium text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5"
                  >
                    <UserPlus size={13} />
                    Do‘stlarni taklif qilish
                  </button>
                  {isHost ? (
                    <>
                      <button
                        onClick={() => onStartRace(activeRoom.id)}
                        className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 inline-flex items-center gap-1.5"
                      >
                        <Play size={13} fill="currentColor" />
                        Poygani boshlash
                      </button>
                      <button
                        onClick={() => onCloseServer(activeRoom.id)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-xs font-semibold text-rose-300"
                      >
                        Serverni yopish
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => onLeaveServer(activeRoom.id)}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200"
                    >
                      Chiqish
                    </button>
                  )}
                </div>
              </div>

              {/* Host Settings */}
              {isHost && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-3 border-t border-white/10 text-xs">
                  <select
                    value={activeRoom.trackId}
                    onChange={(e) => onUpdateSettings(activeRoom.id, { trackId: e.target.value as TrackId })}
                    className="bg-[#0b0f17] border border-white/15 rounded-lg px-2.5 py-2 text-white"
                  >
                    {TRACKS.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                  <select
                    value={activeRoom.weatherId}
                    onChange={(e) => onUpdateSettings(activeRoom.id, { weatherId: e.target.value as WeatherId })}
                    className="bg-[#0b0f17] border border-white/15 rounded-lg px-2.5 py-2 text-white"
                  >
                    {WEATHERS.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                  <select
                    value={activeRoom.laps}
                    onChange={(e) => onUpdateSettings(activeRoom.id, { laps: Number(e.target.value) })}
                    className="bg-[#0b0f17] border border-white/15 rounded-lg px-2.5 py-2 text-white"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>{n} aylana</option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2 px-2.5 py-2 bg-[#0b0f17] border border-white/15 rounded-lg text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeRoom.allowBots}
                      onChange={(e) => onUpdateSettings(activeRoom.id, { allowBots: e.target.checked })}
                      className="accent-amber-500"
                    />
                    AI raqiblar
                  </label>
                  <label className="flex items-center gap-2 px-2.5 py-2 bg-[#0b0f17] border border-white/15 rounded-lg text-emerald-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeRoom.instantJoin !== false}
                      onChange={(e) => onUpdateSettings(activeRoom.id, { instantJoin: e.target.checked })}
                      className="accent-emerald-500"
                    />
                    Ochiq kirish
                  </label>
                </div>
              )}

              {/* Direct Invite Online Friends Picker */}
              {showInviteModal && (
                <div className="p-3 rounded-lg bg-[#0b0f17] border border-white/10">
                  <div className="text-xs font-semibold text-slate-300 mb-2">
                    Onlayn do‘stlarga taklifnoma yuborish
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {onlinePlayers.filter((p) => p.id !== profile.id).length === 0 ? (
                      <div className="text-xs text-slate-500">Hozircha boshqa onlayn o‘yinchilar yo‘q. Yuqoridagi havolani ulashing!</div>
                    ) : (
                      onlinePlayers
                        .filter((p) => p.id !== profile.id)
                        .map((p) => (
                          <div key={p.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#131a26]">
                            <div className="flex items-center gap-2 text-xs text-white">
                              <AvatarBadge avatar={p.avatar} size="sm" />
                              <span>{p.name}</span>
                              <span className="text-slate-400">· {p.status}</span>
                            </div>
                            <button
                              onClick={() => onInvitePlayer(activeRoom.id, p.id)}
                              className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-[11px] font-bold text-slate-950 inline-flex items-center gap-1"
                            >
                              <Send size={11} />
                              Taklif
                            </button>
                          </div>
                        ))
                    )}
                  </div>
                </div>
              )}

              {/* Players in Lobby */}
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">
                  Serverdagi o‘yinchilar
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeRoom.players.map((p) => (
                    <div
                      key={p.playerId}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0b0f17] border border-white/10"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge avatar={p.avatar} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {p.name} {p.isHost ? '(Egasi)' : ''}
                          </div>
                          <div className="text-[11px] text-slate-400 font-tabular">
                            Reyting: {p.rating}
                          </div>
                        </div>
                      </div>
                      {isHost && !p.isHost && (
                        <button
                          onClick={() => onKickPlayer(activeRoom.id, p.playerId)}
                          className="text-xs text-rose-400 hover:text-rose-300 px-2 py-1"
                        >
                          Chiqarish
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Pending Join Requests (Host Approval Gate!) */}
              {isHost && (
                <div className="pt-3 border-t border-white/10">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 mb-2">
                    <ShieldAlert size={14} />
                    Kirish so‘rovlari ({activeRoom.requests.filter((r) => r.status === 'pending').length})
                  </div>
                  {activeRoom.requests.filter((r) => r.status === 'pending').length === 0 ? (
                    <div className="text-xs text-slate-500">Hozircha yangi so‘rovlar yo‘q.</div>
                  ) : (
                    <div className="space-y-2">
                      {activeRoom.requests
                        .filter((r) => r.status === 'pending')
                        .map((req) => (
                          <div
                            key={req.playerId}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30"
                          >
                            <div className="flex items-center gap-2.5">
                              <AvatarBadge avatar={req.avatar} size="sm" />
                              <div>
                                <div className="text-sm font-semibold text-white">
                                  {req.name}
                                  {req.attempts > 1 && (
                                    <span className="ml-2 text-[11px] text-amber-300">
                                      ({req.attempts}-so‘rov)
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-300 font-tabular">
                                  Reyting: {req.rating}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => onJoinResponse(activeRoom.id, req.playerId, true)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950 inline-flex items-center gap-1"
                              >
                                <Check size={13} />
                                Qabul qilish
                              </button>
                              <button
                                onClick={() => onJoinResponse(activeRoom.id, req.playerId, false)}
                                className="px-3 py-1.5 rounded-lg bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/40 text-xs font-semibold text-rose-200 inline-flex items-center gap-1"
                              >
                                <X size={13} />
                                Rad etish
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Create Server Form */}
          {showCreate && !activeRoom && (
            <div className="rounded-xl border border-white/15 bg-[#121a2a] p-4 space-y-3">
              <h3 className="font-display font-bold text-base text-white">Yangi server ochish</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Server nomi</label>
                  <input
                    value={serverName}
                    onChange={(e) => setServerName(e.target.value)}
                    maxLength={32}
                    className="w-full bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white"
                    placeholder="Masalan: Toshkent poygasi"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Trassa</label>
                  <select
                    value={trackId}
                    onChange={(e) => setTrackId(e.target.value as TrackId)}
                    className="w-full bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white"
                  >
                    {TRACKS.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Ob-havo</label>
                  <select
                    value={weatherId}
                    onChange={(e) => setWeatherId(e.target.value as WeatherId)}
                    className="w-full bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white"
                  >
                    {WEATHERS.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Aylanalar soni</label>
                  <select
                    value={laps}
                    onChange={(e) => setLaps(Number(e.target.value))}
                    className="w-full bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>{n} aylana</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Maksimal o‘yinchilar</label>
                  <select
                    value={maxPlayers}
                    onChange={(e) => setMaxPlayers(Number(e.target.value))}
                    className="w-full bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white"
                  >
                    {[2, 3, 4, 6, 8].map((n) => (
                      <option key={n} value={n}>{n} kishi</option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2 pt-5 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowBots}
                    onChange={(e) => setAllowBots(e.target.checked)}
                    className="accent-amber-500"
                  />
                  Bo‘sh o‘rinlarga AI raqiblar qo‘shish
                </label>
              </div>
              <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={instantJoin}
                  onChange={(e) => setInstantJoin(e.target.checked)}
                  className="accent-emerald-500"
                />
                Ulanish bosilsa darhol kirish (ochiq server — hamma ko‘radi va birdan qo‘shiladi)
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-slate-300 hover:bg-white/5"
                >
                  Bekor qilish
                </button>
                <button
                  onClick={() => {
                    onCreateServer({ name: serverName, trackId, weatherId, laps, maxPlayers, allowBots, instantJoin });
                    setShowCreate(false);
                  }}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
                >
                  Serverni ochish
                </button>
              </div>
            </div>
          )}

          {/* Join by Code Bar */}
          {!activeRoom && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                maxLength={8}
                placeholder="Server kodi (masalan: AB12CD)"
                className="flex-1 min-w-[180px] bg-[#131a26] border border-white/10 rounded-lg px-3 py-2 text-sm text-white uppercase font-mono"
              />
              <button
                disabled={!codeInput.trim()}
                onClick={() => {
                  onJoinRequest(undefined, codeInput.trim());
                  setCodeInput('');
                }}
                className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-40 text-xs font-semibold text-white"
              >
                Kod bilan kirish
              </button>
            </div>
          )}

          {/* All Visible Live Servers */}
          <div>
            <div className="text-xs font-semibold text-slate-400 mb-2.5 flex items-center gap-1.5">
              <Users size={14} />
              Faol serverlar ({servers.length})
            </div>
            {servers.length === 0 ? (
              <div className="text-center py-10 rounded-xl border border-dashed border-white/15 text-slate-400 text-sm space-y-3">
                <div>Hozircha ochiq serverlar yo‘q. Birinchi bo‘lib server yarating — hamma o‘yinchilarga darhol ko‘rinadi!</div>
                {!activeRoom && (
                  <button
                    onClick={() => setShowCreate(true)}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 inline-flex items-center gap-1.5"
                  >
                    <Plus size={14} />
                    Yangi server yaratish
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {servers.map((srv) => {
                  const track = TRACKS.find((t) => t.id === srv.trackId) ?? TRACKS[0];
                  const weather = WEATHERS.find((w) => w.id === srv.weatherId) ?? WEATHERS[0];
                  const isIn = srv.players.some((p) => p.playerId === profile.id);
                  const myReq = srv.requests.find((r) => r.playerId === profile.id);
                  const pending = myReq?.status === 'pending';
                  const rejected = myReq?.status === 'rejected';
                  const full = srv.players.length >= srv.maxPlayers;
                  const isOpenJoin = srv.instantJoin !== false;

                  return (
                    <div
                      key={srv.id}
                      className="rounded-xl border border-white/10 bg-[#131a26] p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-display font-bold text-base text-white">
                              {srv.name}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {srv.hostName} · Kod: <span className="font-mono text-slate-300">{srv.code}</span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-tabular text-slate-300">
                              {srv.players.length}/{srv.maxPlayers}
                            </div>
                            <div className={`text-[10px] font-semibold ${isOpenJoin ? 'text-emerald-400' : 'text-amber-400'}`}>
                              {isOpenJoin ? 'Ochiq server' : 'Ruxsat bilan'}
                            </div>
                          </div>
                        </div>
                        <div className="text-xs text-slate-300 mt-2">
                          {track.name} · {weather.name} · {srv.laps} aylana ·{' '}
                          <span className={srv.status === 'racing' ? 'text-amber-400' : 'text-emerald-400'}>
                            {srv.status === 'racing' ? 'Poygada' : 'Kutilmoqda'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                        {isIn ? (
                          <span className="text-xs font-semibold text-emerald-400">
                            Siz shu serverdasiz
                          </span>
                        ) : pending ? (
                          <span className="text-xs font-medium text-amber-300">
                            Tasdiqlash kutilmoqda...
                          </span>
                        ) : rejected ? (
                          <div className="flex items-center justify-between w-full gap-2">
                            <span className="text-xs text-rose-400">Rad etildi</span>
                            <button
                              onClick={() => onJoinRequest(srv.id)}
                              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 inline-flex items-center gap-1"
                            >
                              <RefreshCw size={12} />
                              Qayta yuborish
                            </button>
                          </div>
                        ) : (
                          <button
                            disabled={full || srv.status === 'racing' || Boolean(activeRoom)}
                            onClick={() => onJoinRequest(srv.id)}
                            className={`w-full py-2 rounded-lg text-xs font-bold transition-colors disabled:bg-white/10 disabled:text-slate-500 ${
                              isOpenJoin
                                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            }`}
                          >
                            {full
                              ? "To'la"
                              : srv.status === 'racing'
                                ? 'Poyga ketmoqda'
                                : isOpenJoin
                                  ? 'Ulanish'
                                  : "Kirish so‘rovi"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
