import { Camera, Volume2, VolumeX, LogOut, RotateCcw, Trophy } from 'lucide-react';
import { formatMoney, formatTimeMs, TRACKS, WEATHERS } from '../shared/catalog';
import type { RaceHudSnapshot } from '../game/engine';
import type { CarId, RaceStanding, TrackId, WeatherId } from '../shared/types';

interface RaceHudProps {
  hud: RaceHudSnapshot;
  trackId: TrackId;
  weatherId: WeatherId;
  muted: boolean;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onResetCar: () => void;
  onExitRace: () => void;
  onTouch: (partial: Partial<{ throttle: boolean; brake: boolean; left: boolean; right: boolean; nitro: boolean; drift: boolean }>) => void;
  finishSummary: {
    position: number;
    finishTimeMs: number;
    rewardCoins: number;
    standings: Array<{ name: string; position: number; finishTimeMs: number | null; isSelf?: boolean; isBot?: boolean; carId: CarId }>;
    multiplayerResults?: RaceStanding[] | null;
  } | null;
  onReturnGarage: () => void;
  onRaceAgain: () => void;
}

export function RaceHud({
  hud,
  trackId,
  weatherId,
  muted,
  onToggleMute,
  onCycleCamera,
  onResetCar,
  onExitRace,
  onTouch,
  finishSummary,
  onReturnGarage,
  onRaceAgain,
}: RaceHudProps) {
  const track = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];
  const weather = WEATHERS.find((w) => w.id === weatherId) ?? WEATHERS[0];

  const pathStr = hud.minimapPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ') + (hud.minimapPoints.length > 0 ? ' Z' : '');

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* Remote Player Projected Name Tags */}
      {hud.nameTags.map(
        (tag) =>
          tag.visible && (
            <div
              key={tag.id}
              className="absolute -translate-x-1/2 -translate-y-full px-2 py-0.5 rounded bg-[#0b0f17]/85 border border-white/15 text-[11px] font-semibold text-white whitespace-nowrap"
              style={{ left: `${tag.x}px`, top: `${tag.y}px` }}
            >
              {tag.position}. {tag.name}
            </div>
          ),
      )}

      {/* Top Left Race Telemetry */}
      <div className="absolute top-4 left-4 bg-[#0b0f17]/88 border border-white/10 rounded-xl px-4 py-3 min-w-[210px]">
        <div className="flex items-baseline justify-between gap-4">
          <div className="font-display text-3xl font-bold text-amber-400 font-tabular leading-none">
            {hud.position}
            <span className="text-sm text-slate-400 font-medium">/{hud.totalRacers}</span>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-400">Aylana</div>
            <div className="font-display font-bold text-lg text-white font-tabular leading-none">
              {hud.lap}/{hud.totalLaps}
            </div>
          </div>
        </div>
        <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between text-xs font-tabular text-slate-300">
          <span>{formatTimeMs(hud.elapsedMs)}</span>
          <span className="text-slate-400">{weather.name}</span>
        </div>
        <div className="text-[11px] text-slate-400 mt-1 truncate">{track.name}</div>
      </div>

      {/* Top Right Minimap & Controls */}
      <div className="absolute top-4 right-4 flex flex-col items-end gap-2 pointer-events-auto">
        <div className="flex items-center gap-1.5">
          <button
            onClick={onCycleCamera}
            title="Kamera (C)"
            className="p-2 rounded-lg bg-[#0b0f17]/88 border border-white/10 text-slate-200 hover:border-amber-500/60 hover:text-white"
          >
            <Camera size={16} />
          </button>
          <button
            onClick={onResetCar}
            title="Trassaga qaytarish (R)"
            className="p-2 rounded-lg bg-[#0b0f17]/88 border border-white/10 text-slate-200 hover:border-amber-500/60 hover:text-white"
          >
            <RotateCcw size={16} />
          </button>
          <button
            onClick={onToggleMute}
            title="Ovoz"
            className="p-2 rounded-lg bg-[#0b0f17]/88 border border-white/10 text-slate-200 hover:border-amber-500/60 hover:text-white"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            onClick={onExitRace}
            className="px-3 py-2 rounded-lg bg-[#0b0f17]/88 border border-white/10 text-xs font-semibold text-slate-200 hover:border-rose-500/60 hover:text-rose-300 inline-flex items-center gap-1.5"
          >
            <LogOut size={14} />
            Chiqish
          </button>
        </div>

        {/* SVG Track Minimap */}
        {hud.minimapPoints.length > 0 && (
          <div className="w-32 h-32 rounded-xl bg-[#0b0f17]/85 border border-white/10 p-2">
            <svg viewBox="0 0 100 100" className="w-full h-full">
              <path d={pathStr} fill="none" stroke="rgba(148,163,184,0.35)" strokeWidth="5" strokeLinejoin="round" />
              <path d={pathStr} fill="none" stroke="rgba(226,232,240,0.65)" strokeWidth="1.5" strokeLinejoin="round" />
              {hud.racerDots.map((dot) => (
                <circle
                  key={dot.id}
                  cx={dot.x}
                  cy={dot.y}
                  r={dot.isSelf ? 4.4 : 3.2}
                  fill={dot.color}
                  stroke="#0b0f17"
                  strokeWidth="1.2"
                />
              ))}
            </svg>
          </div>
        )}
      </div>

      {/* Center Countdown / Wrong Way Alert */}
      {hud.countdown !== null && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="font-display text-7xl sm:text-8xl font-bold text-amber-400 drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)]">
            {hud.countdown === 0 ? "BOSHLADIK!" : hud.countdown}
          </div>
        </div>
      )}

      {hud.wrongWay && !hud.finished && !hud.crashed && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 bg-rose-600/95 text-white font-display font-bold text-sm px-5 py-2 rounded-lg border border-rose-300/40">
          Noto‘g‘ri yo‘nalish! Orqaga buriling
        </div>
      )}

      {hud.crashed && !hud.finished && (
        <>
          <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_120px_rgba(225,29,72,0.55)]" />
          <div className="absolute top-20 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
            <div className="font-display text-4xl sm:text-5xl font-bold text-rose-400 drop-shadow-[0_4px_20px_rgba(0,0,0,0.95)] tracking-wide">
              AVARIYA!
            </div>
            <div className="bg-[#0b0f17]/90 border border-rose-500/45 text-rose-200 text-xs font-semibold px-4 py-1 rounded-md">
              Qayta tiklanmoqda... (R — darhol qaytarish)
            </div>
          </div>
        </>
      )}

      {/* Bottom Center Speedometer & Nitro */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#0b0f17]/90 border border-white/10 rounded-xl px-5 py-3 min-w-[260px]">
        <div className="flex items-end justify-between gap-6">
          <div>
            <div className="font-display text-4xl font-bold text-white font-tabular leading-none">
              {hud.speedKmh}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">km/soat</div>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-slate-400">Uzatma</div>
            <div className="font-display text-2xl font-bold text-amber-400 font-tabular leading-none">
              {hud.gear}
            </div>
          </div>
        </div>

        {/* RPM Bar */}
        <div className="h-2 bg-white/10 rounded-sm overflow-hidden mt-2.5">
          <div
            className={`h-full transition-all duration-75 ${
              hud.rpmRatio > 0.85 ? 'bg-rose-500' : 'bg-amber-500'
            }`}
            style={{ width: `${Math.round(hud.rpmRatio * 100)}%` }}
          />
        </div>

        {/* Nitro Bar */}
        <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-300">
          <span className="font-semibold text-sky-400">Nitro</span>
          <div className="flex-1 h-1.5 bg-white/10 rounded-sm overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all duration-75"
              style={{ width: `${hud.nitro}%` }}
            />
          </div>
          <span className="font-tabular w-7 text-right">{hud.nitro}%</span>
        </div>
        <div className="hidden md:block text-[10px] text-slate-500 mt-1.5 text-center">
          WASD / Strelkalar · Shift — Nitro · Space — Drift · C — Kamera
        </div>
      </div>

      {/* Mobile Touch Controls */}
      <div className="md:hidden fixed bottom-4 left-3 right-3 flex justify-between pointer-events-auto">
        <div className="flex gap-2">
          <button
            onPointerDown={() => onTouch({ left: true })}
            onPointerUp={() => onTouch({ left: false })}
            onPointerLeave={() => onTouch({ left: false })}
            className="w-14 h-14 rounded-xl bg-[#0b0f17]/85 border border-white/15 text-lg font-bold text-white"
          >
            ◀
          </button>
          <button
            onPointerDown={() => onTouch({ right: true })}
            onPointerUp={() => onTouch({ right: false })}
            onPointerLeave={() => onTouch({ right: false })}
            className="w-14 h-14 rounded-xl bg-[#0b0f17]/85 border border-white/15 text-lg font-bold text-white"
          >
            ▶
          </button>
        </div>
        <div className="flex gap-2">
          <button
            onPointerDown={() => onTouch({ nitro: true, throttle: true })}
            onPointerUp={() => onTouch({ nitro: false, throttle: false })}
            onPointerLeave={() => onTouch({ nitro: false, throttle: false })}
            className="px-3 h-14 rounded-xl bg-sky-500/85 border border-sky-300/40 text-xs font-bold text-slate-950"
          >
            NITRO
          </button>
          <button
            onPointerDown={() => onTouch({ brake: true })}
            onPointerUp={() => onTouch({ brake: false })}
            onPointerLeave={() => onTouch({ brake: false })}
            className="px-3 h-14 rounded-xl bg-rose-500/85 border border-rose-300/40 text-xs font-bold text-white"
          >
            Tormoz
          </button>
          <button
            onPointerDown={() => onTouch({ throttle: true })}
            onPointerUp={() => onTouch({ throttle: false })}
            onPointerLeave={() => onTouch({ throttle: false })}
            className="px-4 h-14 rounded-xl bg-amber-500/90 border border-amber-300/40 text-xs font-bold text-slate-950"
          >
            Gaz
          </button>
        </div>
      </div>

      {/* Finish Podium Modal */}
      {finishSummary && (
        <div className="fixed inset-0 bg-black/65 flex items-center justify-center p-4 pointer-events-auto z-30">
          <div className="w-full max-w-md bg-[#0f1522] border border-white/15 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                <Trophy size={22} />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  {finishSummary.position}-o‘rin!
                </h2>
                <div className="text-xs text-slate-400 font-tabular">
                  Vaqt: {formatTimeMs(finishSummary.finishTimeMs)} · Mukofot: +{formatMoney(finishSummary.rewardCoins)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 mb-5">
              {(finishSummary.multiplayerResults ?? finishSummary.standings).map((st, idx) => (
                <div
                  key={idx}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg text-sm ${
                    'isSelf' in st && st.isSelf
                      ? 'bg-amber-500/15 border border-amber-500/40 text-white'
                      : 'bg-[#151d2e] border border-white/5 text-slate-300'
                  }`}
                >
                  <span className="font-medium">
                    <span className="font-tabular text-amber-400 mr-2">{st.position}.</span>
                    {st.name}
                    {'isBot' in st && st.isBot ? ' (AI)' : ''}
                  </span>
                  <span className="text-xs font-tabular text-slate-400">
                    {st.finishTimeMs ? formatTimeMs(st.finishTimeMs) : 'Davom etmoqda'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex gap-3">
              <button
                onClick={onReturnGarage}
                className="flex-1 py-2.5 px-4 rounded-lg border border-white/15 text-sm font-semibold text-slate-200 hover:bg-white/5"
              >
                Garajga qaytish
              </button>
              <button
                onClick={onRaceAgain}
                className="flex-1 py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-sm font-bold text-slate-950"
              >
                Yana poyga
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
