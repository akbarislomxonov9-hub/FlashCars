import { useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, Coins } from 'lucide-react';
import { AvatarBadge } from './components/AvatarBadge';
import { ChatVoiceDrawer } from './components/ChatVoiceDrawer';
import { GarageDock } from './components/GarageDock';
import { RaceHud } from './components/RaceHud';
import { ServersPanel } from './components/ServersPanel';
import {
  GiftModal,
  LeaderboardModal,
  ProfileModal,
  QuestsModal,
  RulesModal,
  TournamentsModal,
} from './components/SocialModals';
import { RacingEngine, type RaceHudSnapshot } from './game/engine';
import { RealtimeClient } from './services/realtime';
import { VoiceChatManager } from './services/voice';
import { createDefaultProfile, formatMoney, TRACKS } from './shared/catalog';
import type {
  AvatarId,
  CarId,
  CarVisualConfig,
  ChatMessage,
  GiftRecord,
  GraphicsSettings,
  LeaderboardEntry,
  OnlinePlayerSummary,
  PlayerProfile,
  RaceServerRoom,
  RaceStanding,
  ServerInvite,
  ServerToClientEvent,
  Tournament,
  TrackId,
  UpgradeKey,
  VoicePeer,
  WeatherId,
} from './shared/types';

type ActiveModal = null | 'servers' | 'tournaments' | 'leaderboard' | 'quests' | 'profile' | 'rules';

interface ToastItem {
  id: string;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

function getOrCreateLocalPlayerId(): string {
  const key = 'tezlik_player_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingEngine | null>(null);
  const wsRef = useRef<RealtimeClient | null>(null);
  const voiceRef = useRef<VoiceChatManager | null>(null);

  const playerId = useMemo(() => getOrCreateLocalPlayerId(), []);
  const [profile, setProfile] = useState<PlayerProfile>(() => createDefaultProfile(playerId));
  const [onlinePlayers, setOnlinePlayers] = useState<OnlinePlayerSummary[]>([]);
  const [servers, setServers] = useState<RaceServerRoom[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [globalChat, setGlobalChat] = useState<ChatMessage[]>([]);
  const [roomChat, setRoomChat] = useState<ChatMessage[]>([]);
  const [recentGifts, setRecentGifts] = useState<GiftRecord[]>([]);
  const [voicePeers, setVoicePeers] = useState<VoicePeer[]>([]);
  const [voiceChannel, setVoiceChannel] = useState<string | null>(null);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const [selectedTrack, setSelectedTrack] = useState<TrackId>('toshkent');
  const [selectedWeather, setSelectedWeather] = useState<WeatherId>('night');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [webglLost, setWebglLost] = useState(false);
  const [giftTarget, setGiftTarget] = useState<{ id: string; name: string } | null>(null);
  const [incomingInvite, setIncomingInvite] = useState<ServerInvite | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [graphics, setGraphics] = useState<GraphicsSettings>(() => {
    try {
      const saved = localStorage.getItem('tezlik_graphics');
      if (saved) return JSON.parse(saved) as GraphicsSettings;
    } catch {
      // ignore
    }
    return {
      planarReflections: true,
      volumetricLights: true,
      motionBlur: true,
      particles: true,
      shadows: true,
      colorGrade: 'cinematic',
    };
  });

  const [hud, setHud] = useState<RaceHudSnapshot>({
    mode: 'garage',
    speedKmh: 0,
    rpmRatio: 0,
    gear: 1,
    nitro: 100,
    steer: 0,
    throttle: 0,
    brake: 0,
    turboBar: 0,
    engineTempC: 82,
    fuelPct: 100,
    absActive: false,
    driftActive: false,
    isEV: false,
    cameraMode: 'chase',
    carName: '',
    lap: 1,
    totalLaps: 2,
    position: 1,
    totalRacers: 1,
    elapsedMs: 0,
    currentLapMs: 0,
    bestLapMs: null,
    countdown: null,
    wrongWay: false,
    crashed: false,
    finished: false,
    minimapPoints: [],
    racerDots: [],
    nameTags: [],
  });

  const [finishSummary, setFinishSummary] = useState<{
    position: number;
    finishTimeMs: number;
    rewardCoins: number;
    standings: Array<{ name: string; position: number; finishTimeMs: number | null; isSelf?: boolean; isBot?: boolean; carId: CarId }>;
    multiplayerResults?: RaceStanding[] | null;
  } | null>(null);

  const profileRef = useRef(profile);
  profileRef.current = profile;
  const selectedTrackRef = useRef(selectedTrack);
  selectedTrackRef.current = selectedTrack;
  const selectedWeatherRef = useRef(selectedWeather);
  selectedWeatherRef.current = selectedWeather;
  const activeRoomRef = useRef<RaceServerRoom | null>(null);

  const activeRoom = useMemo(
    () => servers.find((s) => s.players.some((p) => p.playerId === profile.id)) ?? null,
    [servers, profile.id],
  );
  activeRoomRef.current = activeRoom;

  const pushToast = (level: ToastItem['level'], message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, level, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  };

  // Mount Three.js RacingEngine ONCE
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const engine = new RacingEngine(host, {
      onHudUpdate: (snap) => setHud(snap),
      onTelemetrySend: (pkt) => {
        wsRef.current?.send({ type: 'race:telemetry', data: pkt });
      },
      onRaceFinish: (info) => {
        const track = TRACKS.find((t) => t.id === info.trackId) ?? TRACKS[0];
        const mult = info.position === 1 ? 1.0 : info.position === 2 ? 0.65 : info.position === 3 ? 0.45 : 0.25;
        const estReward = Math.round(track.rewardBase * mult * Math.max(0.8, info.laps * 0.55));
        setFinishSummary({
          position: info.position,
          finishTimeMs: info.finishTimeMs,
          rewardCoins: estReward,
          standings: info.standings,
          multiplayerResults: null,
        });
        if (info.roomId) {
          wsRef.current?.send({
            type: 'race:finish',
            roomId: info.roomId,
            finishTimeMs: info.finishTimeMs,
            bestLapMs: info.bestLapMs,
          });
        } else {
          wsRef.current?.send({
            type: 'solo:finish',
            trackId: info.trackId,
            position: info.position,
            laps: info.laps,
            bestLapMs: info.bestLapMs,
          });
        }
      },
      onContextLost: () => setWebglLost(true),
    });
    engineRef.current = engine;
    engine.setGraphicsSettings(graphics);

    const onKeyH = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'h') {
        setDockCollapsed((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyH);

    return () => {
      window.removeEventListener('keydown', onKeyH);
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Connect WebSocket & WebRTC VoiceChatManager
  useEffect(() => {
    const savedName = localStorage.getItem('tezlik_player_name') || '';
    const client = new RealtimeClient(
      playerId,
      savedName,
      (ev: ServerToClientEvent) => {
        switch (ev.type) {
          case 'welcome':
            setProfile(ev.profile);
            localStorage.setItem('tezlik_player_name', ev.profile.name);
            setOnlinePlayers(ev.onlinePlayers);
            setServers(ev.servers);
            setTournaments(ev.tournaments);
            setLeaderboard(ev.leaderboard);
            setGlobalChat(ev.globalChat);
            setRecentGifts(ev.recentGifts);
            setVoicePeers(ev.voicePeers);
            engineRef.current?.updateGarageCar(
              ev.profile.selectedCar,
              ev.profile.carConfigs[ev.profile.selectedCar],
            );
            // Auto-handle ?server=CODE invite link
            {
              const params = new URLSearchParams(window.location.search);
              const inviteCode = params.get('server');
              if (inviteCode) {
                client.send({ type: 'server:join_request', code: inviteCode });
                setActiveModal('servers');
                window.history.replaceState({}, '', window.location.pathname);
              }
            }
            break;
          case 'profile:updated':
            setProfile(ev.profile);
            localStorage.setItem('tezlik_player_name', ev.profile.name);
            engineRef.current?.updateGarageCar(
              ev.profile.selectedCar,
              ev.profile.carConfigs[ev.profile.selectedCar],
            );
            break;
          case 'presence:update':
            setOnlinePlayers(ev.onlinePlayers);
            break;
          case 'servers:update':
            setServers(ev.servers);
            break;
          case 'server:closed':
            pushToast('warning', `"${ev.roomName}" serveri yopildi: ${ev.reason}`);
            if (hud.mode === 'race') {
              engineRef.current?.enterGarage(
                profileRef.current.selectedCar,
                profileRef.current.carConfigs[profileRef.current.selectedCar],
                selectedWeatherRef.current,
              );
            }
            setFinishSummary(null);
            setRoomChat([]);
            break;
          case 'server:kicked':
            pushToast('error', `"${ev.roomName}" serveridan chiqarildingiz.`);
            setRoomChat([]);
            break;
          case 'server:join_result':
            if (ev.status === 'accepted') {
              setActiveModal('servers');
              engineRef.current?.audio.playCoin();
            }
            break;
          case 'server:invite':
            setIncomingInvite(ev.invite);
            engineRef.current?.audio.playTone(720, 0.16, 'sine', 0.14);
            break;
          case 'server:race_started': {
            const p = profileRef.current;
            setActiveModal(null);
            setFinishSummary(null);
            setSelectedTrack(ev.room.trackId);
            setSelectedWeather(ev.room.weatherId);
            engineRef.current?.startRace({
              roomId: ev.room.id,
              trackId: ev.room.trackId,
              weatherId: ev.room.weatherId,
              laps: ev.room.laps,
              startAt: ev.startAt,
              selfPlayerId: p.id,
              selfCarId: p.selectedCar,
              selfConfig: p.carConfigs[p.selectedCar],
              selfUpgrades: p.carUpgrades[p.selectedCar],
              opponents: ev.room.players,
              addBots: ev.room.allowBots,
            });
            break;
          }
          case 'server:race_results':
            setFinishSummary((prev) =>
              prev
                ? {
                    ...prev,
                    multiplayerResults: ev.results,
                    rewardCoins:
                      ev.results.find((r) => r.playerId === profileRef.current.id)?.rewardCoins ??
                      prev.rewardCoins,
                  }
                : null,
            );
            break;
          case 'race:telemetry':
            engineRef.current?.applyRemoteTelemetry(ev.data);
            break;
          case 'chat:message':
            if (ev.message.channel === 'global') {
              setGlobalChat((prev) => [...prev.slice(-80), ev.message]);
            } else {
              setRoomChat((prev) => [...prev.slice(-80), ev.message]);
            }
            break;
          case 'chat:history':
            if (ev.channel === 'global') setGlobalChat(ev.messages);
            else setRoomChat(ev.messages);
            break;
          case 'gift:received':
            setRecentGifts((prev) => [ev.gift, ...prev.slice(0, 29)]);
            engineRef.current?.audio.playCoin();
            break;
          case 'gift:sent':
            setRecentGifts((prev) => [ev.gift, ...prev.slice(0, 29)]);
            break;
          case 'tournaments:update':
            setTournaments(ev.tournaments);
            break;
          case 'leaderboard:update':
            setLeaderboard(ev.leaderboard);
            break;
          case 'voice:peers':
            setVoicePeers(ev.peers);
            voiceRef.current?.syncPeers(ev.channel, ev.peers);
            break;
          case 'voice:signal':
            void voiceRef.current?.handleSignal(ev.channel, ev.fromId, ev.signalType, ev.payload);
            break;
          case 'toast':
            pushToast(ev.level, ev.message);
            break;
        }
      },
      () => {},
    );
    wsRef.current = client;
    voiceRef.current = new VoiceChatManager(client, playerId);

    return () => {
      voiceRef.current?.leave();
      client.disconnect();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerId]);

  const handleQuickRace = () => {
    setActiveModal(null);
    setFinishSummary(null);
    engineRef.current?.startRace({
      roomId: null,
      trackId: selectedTrack,
      weatherId: selectedWeather,
      laps: 2,
      startAt: Date.now() + 3200,
      selfPlayerId: profile.id,
      selfCarId: profile.selectedCar,
      selfConfig: profile.carConfigs[profile.selectedCar],
      selfUpgrades: profile.carUpgrades[profile.selectedCar],
      opponents: [],
      addBots: true,
    });
  };

  const handleExitRace = () => {
    setFinishSummary(null);
    engineRef.current?.enterGarage(
      profile.selectedCar,
      profile.carConfigs[profile.selectedCar],
      selectedWeather,
    );
    if (activeRoom && activeRoom.hostId === profile.id) {
      wsRef.current?.send({ type: 'server:reset_lobby', roomId: activeRoom.id });
    }
  };

  const handleSelectWeather = (w: WeatherId) => {
    setSelectedWeather(w);
    engineRef.current?.setGarageWeather(w);
  };

  const handleSelectCar = (carId: CarId) => {
    setProfile((prev) => ({ ...prev, selectedCar: carId }));
    engineRef.current?.updateGarageCar(carId, profile.carConfigs[carId]);
    wsRef.current?.send({ type: 'profile:update', selectedCar: carId });
    engineRef.current?.audio.playTone(520, 0.08, 'sine', 0.08);
  };

  const handleBuyCar = (carId: CarId) => {
    wsRef.current?.send({ type: 'car:buy', carId });
    engineRef.current?.audio.playCoin();
  };

  const handleUpgrade = (carId: CarId, key: UpgradeKey) => {
    wsRef.current?.send({ type: 'car:upgrade', carId, key });
    engineRef.current?.audio.playTone(620, 0.1, 'triangle', 0.1);
  };

  const handleUpdateConfig = (carId: CarId, cfg: CarVisualConfig) => {
    setProfile((prev) => ({
      ...prev,
      carConfigs: { ...prev.carConfigs, [carId]: cfg },
    }));
    engineRef.current?.updateGarageCar(carId, cfg);
    wsRef.current?.send({ type: 'profile:update', carId, carConfig: cfg });
  };

  const handleUpdateGraphics = (next: GraphicsSettings) => {
    setGraphics(next);
    localStorage.setItem('tezlik_graphics', JSON.stringify(next));
    engineRef.current?.setGraphicsSettings(next);
  };

  const handleJoinVoice = async (channel: string) => {
    setVoiceError(null);
    const res = await voiceRef.current?.join(channel);
    if (res?.ok) {
      setVoiceChannel(channel);
      setVoiceMuted(false);
    } else if (res?.error) {
      setVoiceError(res.error);
    }
  };

  const handleLeaveVoice = () => {
    voiceRef.current?.leave();
    setVoiceChannel(null);
  };

  const handleToggleVoiceMute = () => {
    const m = voiceRef.current?.toggleMute() ?? false;
    setVoiceMuted(m);
  };

  const handleToggleAudioMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.audio.setMuted(next);
  };

  const pendingRequestCount =
    activeRoom && activeRoom.hostId === profile.id
      ? activeRoom.requests.filter((r) => r.status === 'pending').length
      : 0;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b0f17] text-slate-100">
      {/* Dedicated Isolated WebGL Canvas Container */}
      <div ref={canvasHostRef} className="fixed inset-0 w-full h-full" />

      {/* Graceful WebGL Fallback */}
      {webglLost && (
        <div className="fixed inset-0 z-50 bg-[#0b0f17] flex flex-col items-center justify-center p-6 text-center">
          <img
            src="/src/assets/images/garage_showroom_bg_1798528918454.jpg"
            alt="Garaj"
            className="w-full max-w-xl rounded-xl border border-white/15 mb-5"
          />
          <h2 className="font-display text-2xl font-bold text-white mb-2">
            3D grafika uzilib qoldi
          </h2>
          <p className="text-sm text-slate-400 mb-4">
            Sahifani yangilab qayta urinib ko‘ring.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-sm"
          >
            Qayta yuklash
          </button>
        </div>
      )}

      {/* Garage Mode Top Navigation Bar (Strict 3-zone contract) */}
      {hud.mode === 'garage' && (
        <header className="fixed top-0 inset-x-0 z-20 flex items-center justify-between gap-6 px-5 sm:px-7 py-3.5 bg-gradient-to-b from-[#0b0f17]/95 via-[#0b0f17]/70 to-transparent">
          {/* Zone 1: Brand Wordmark */}
          <div className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Tezlik
          </div>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium text-slate-300 overflow-x-auto">
            <button
              onClick={() => setActiveModal('servers')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Serverlar
              {(servers.length > 0 || pendingRequestCount > 0) && (
                <span className="ml-1.5 text-amber-400 font-tabular">
                  ({pendingRequestCount > 0 ? pendingRequestCount : servers.length})
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveModal('tournaments')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Turnirlar
            </button>
            <button
              onClick={() => setActiveModal('leaderboard')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Reyting
            </button>
            <button
              onClick={() => setActiveModal('quests')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Vazifalar
            </button>
            <button
              onClick={() => setActiveModal('rules')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 hidden sm:inline"
            >
              Qoidalar
            </button>
          </nav>

          {/* Zone 3: Balance, Sound & Profile Trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-bold text-amber-400 font-tabular whitespace-nowrap">
              <Coins size={14} />
              {formatMoney(profile.coins)}
            </div>
            <button
              onClick={handleToggleAudioMute}
              title="Ovoz"
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <button
              onClick={() => setActiveModal('profile')}
              className="flex items-center gap-2 pr-2 py-1 pl-1 rounded-lg bg-[#131a26]/90 border border-white/12 hover:border-amber-500/60 transition-colors shrink-0"
            >
              <AvatarBadge avatar={profile.avatar} size="sm" />
              <span className="text-xs font-semibold text-white max-w-[92px] truncate hidden md:inline">
                {profile.name}
              </span>
            </button>
          </div>
        </header>
      )}

      {/* Garage Mode Collapsible Bottom Control Dock */}
      {hud.mode === 'garage' && (
        <GarageDock
          profile={profile}
          selectedTrack={selectedTrack}
          selectedWeather={selectedWeather}
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((v) => !v)}
          onSelectTrack={(t) => {
            setSelectedTrack(t);
            const spec = TRACKS.find((x) => x.id === t);
            if (spec) handleSelectWeather(spec.defaultWeather);
          }}
          onSelectWeather={handleSelectWeather}
          onSelectCar={handleSelectCar}
          onBuyCar={handleBuyCar}
          onUpgrade={handleUpgrade}
          onUpdateConfig={handleUpdateConfig}
          onQuickRace={handleQuickRace}
        />
      )}

      {/* In-Race Minimal HUD */}
      {hud.mode === 'race' && (
        <RaceHud
          hud={hud}
          trackId={selectedTrack}
          weatherId={selectedWeather}
          muted={muted}
          onToggleMute={handleToggleAudioMute}
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onResetCar={() => engineRef.current?.resetCarToTrack()}
          onExitRace={handleExitRace}
          onTouch={(p) => engineRef.current?.setTouchInput(p)}
          finishSummary={finishSummary}
          onReturnGarage={handleExitRace}
          onRaceAgain={() => {
            if (activeRoom && activeRoom.hostId === profile.id) {
              wsRef.current?.send({ type: 'server:start_race', roomId: activeRoom.id });
            } else {
              handleQuickRace();
            }
          }}
        />
      )}

      {/* Active Modals */}
      {activeModal === 'servers' && (
        <ServersPanel
          profile={profile}
          servers={servers}
          onlinePlayers={onlinePlayers}
          activeRoom={activeRoom}
          onCreateServer={(p) => wsRef.current?.send({ type: 'server:create', ...p })}
          onJoinRequest={(roomId, code) => wsRef.current?.send({ type: 'server:join_request', roomId, code })}
          onJoinResponse={(roomId, targetPlayerId, accept) =>
            wsRef.current?.send({ type: 'server:join_response', roomId, targetPlayerId, accept })
          }
          onKickPlayer={(roomId, targetPlayerId) =>
            wsRef.current?.send({ type: 'server:kick', roomId, targetPlayerId })
          }
          onLeaveServer={(roomId) => wsRef.current?.send({ type: 'server:leave', roomId })}
          onCloseServer={(roomId) => wsRef.current?.send({ type: 'server:close', roomId })}
          onStartRace={(roomId) => wsRef.current?.send({ type: 'server:start_race', roomId })}
          onInvitePlayer={(roomId, targetPlayerId) =>
            wsRef.current?.send({ type: 'server:invite', roomId, targetPlayerId })
          }
          onUpdateSettings={(roomId, partial) =>
            wsRef.current?.send({ type: 'server:update_settings', roomId, ...partial })
          }
          onClosePanel={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'tournaments' && (
        <TournamentsModal
          profile={profile}
          tournaments={tournaments}
          onCreate={(p) => wsRef.current?.send({ type: 'tournament:create', ...p })}
          onJoin={(tournamentId) => wsRef.current?.send({ type: 'tournament:join', tournamentId })}
          onStart={(tournamentId) => wsRef.current?.send({ type: 'tournament:start', tournamentId })}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'leaderboard' && (
        <LeaderboardModal
          leaderboard={leaderboard}
          selfId={profile.id}
          onOpenGift={(id, name) => setGiftTarget({ id, name })}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'quests' && (
        <QuestsModal
          profile={profile}
          onClaimDaily={() => wsRef.current?.send({ type: 'daily:claim' })}
          onClaimQuest={(questId) => wsRef.current?.send({ type: 'quest:claim', questId })}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'profile' && (
        <ProfileModal
          profile={profile}
          graphics={graphics}
          recentGifts={recentGifts}
          onSaveProfile={(p) => wsRef.current?.send({ type: 'profile:update', ...p })}
          onUpdateGraphics={handleUpdateGraphics}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'rules' && <RulesModal onClose={() => setActiveModal(null)} />}

      {giftTarget && (
        <GiftModal
          targetName={giftTarget.name}
          balance={profile.coins}
          onSend={(giftId, message) =>
            wsRef.current?.send({ type: 'gift:send', toId: giftTarget.id, giftId, message })
          }
          onClose={() => setGiftTarget(null)}
        />
      )}

      {/* Collapsible Text + WebRTC Voice Chat Drawer (hidden during active race mobile touch) */}
      {hud.mode === 'garage' && (
        <ChatVoiceDrawer
          open={chatOpen}
          onToggle={() => setChatOpen((v) => !v)}
          activeRoomId={activeRoom?.id ?? null}
          activeRoomName={activeRoom?.name ?? null}
          globalMessages={globalChat}
          roomMessages={roomChat}
          onSendMessage={(channel, text) => wsRef.current?.send({ type: 'chat:send', channel, text })}
          voicePeers={voicePeers}
          voiceChannel={voiceChannel}
          voiceMuted={voiceMuted}
          voiceError={voiceError}
          onJoinVoice={(ch) => void handleJoinVoice(ch)}
          onLeaveVoice={handleLeaveVoice}
          onToggleMute={handleToggleVoiceMute}
        />
      )}

      {/* Incoming Friend Invite Banner */}
      {incomingInvite && (
        <div className="fixed top-16 right-4 z-40 w-[min(320px,90vw)] bg-[#131a26] border border-amber-500/50 rounded-xl p-3.5 shadow-2xl">
          <div className="text-xs font-bold text-amber-400 mb-0.5">Do‘stingizdan taklifnoma</div>
          <div className="text-sm text-white">
            <span className="font-semibold">{incomingInvite.fromName}</span> sizni{' '}
            <span className="font-semibold">“{incomingInvite.roomName}”</span> serveriga taklif qildi.
          </div>
          <div className="flex gap-2 mt-3">
            <button
              onClick={() => {
                wsRef.current?.send({ type: 'server:join_request', roomId: incomingInvite.roomId });
                setIncomingInvite(null);
                setActiveModal('servers');
              }}
              className="flex-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
            >
              Kirish so‘rovi
            </button>
            <button
              onClick={() => setIncomingInvite(null)}
              className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-slate-300"
            >
              Keyinroq
            </button>
          </div>
        </div>
      )}

      {/* Toast Notifications */}
      <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2 rounded-lg text-xs font-semibold shadow-xl border ${
              t.level === 'success'
                ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200'
                : t.level === 'error'
                  ? 'bg-rose-950/95 border-rose-500/50 text-rose-200'
                  : t.level === 'warning'
                    ? 'bg-amber-950/95 border-amber-500/50 text-amber-200'
                    : 'bg-[#131a26]/95 border-white/20 text-slate-100'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
