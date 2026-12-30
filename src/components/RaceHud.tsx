import { useRef, useState } from 'react';
import { Camera, Volume2, VolumeX, LogOut, RotateCcw, Trophy } from 'lucide-react';
import { formatMoney, formatTimeMs, TRACKS, WEATHERS } from '../shared/catalog';
import type { RaceHudSnapshot } from '../game/engine';
import type { CameraMode, CarId, RaceStanding, TrackId, WeatherId } from '../shared/types';

interface RaceHudProps {
  hud: RaceHudSnapshot;
  trackId: TrackId;
  weatherId: WeatherId;
  muted: boolean;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onResetCar: () => void;
  onExitRace: () => void;
  onTouch: (
    partial: Partial<{
      throttle: boolean;
      brake: boolean;
      left: boolean;
      right: boolean;
      nitro: boolean;
      drift: boolean;
      steerAxis: number | null;
    }>,
  ) => void;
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

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Orqa',
  cockpit: 'Salon (rul)',
  far: 'Uzoq',
  hood: 'Kaput',
  orbit: 'Orbit',
};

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

  const [draggingWheel, setDraggingWheel] = useState(false);
  const wheelCenterRef = useRef<{ x: number; y: number } | null>(null);

  const pathStr =
    hud.minimapPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') +
    (hud.minimapPoints.length > 0 ? ' Z' : '');

  // Analog tachometer needle angle (-130deg = 0 RPM, +130deg = 8000 RPM)
  const rpmDeg = -130 + Math.max(0, Math.min(1, hud.rpmRatio)) * 260;
  // Realistic steering wheel rotation angle (270 deg lock-to-lock, counter-clockwise when turning left)
  const wheelDeg = -hud.steer * 135;
  const gearLabel = hud.gear === -1 ? 'R' : String(hud.gear);
  const turboLabel = hud.isEV ? 'Quvvat' : 'Turbo';
  const turboValue = hud.isEV
    ? `${Math.round(hud.turboBar * 340)} kW`
    : `${hud.turboBar.toFixed(1)} BAR`;
  const tempHot = hud.engineTempC >= 101;
  const fuelLow = hud.fuelPct <= 22;

  const handleWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    wheelCenterRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    setDraggingWheel(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    const dx = e.clientX - wheelCenterRef.current.x;
    const axis = Math.max(-1, Math.min(1, -dx / (rect.width * 0.48)));
    onTouch({ steerAxis: axis });
  };

  const handleWheelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingWheel || !wheelCenterRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - wheelCenterRef.current.x;
    const axis = Math.max(-1, Math.min(1, -dx / (rect.width * 0.48)));
    onTouch({ steerAxis: axis });
  };

  const handleWheelPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setDraggingWheel(false);
    wheelCenterRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    onTouch({ steerAxis: null });
  };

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
        <div className="text-[11px] text-slate-400 mt-1 truncate">
          {hud.carName ? `${hud.carName} · ` : ''}{track.name}
        </div>
      </div>

      {/* Top Right Minimap & Controls */}
      <div className="absolute top-4 right-4 flex flex-col items-end gap-2 pointer-events-auto">
        <div className="flex items-center gap-1.5">
          <button
            onClick={onCycleCamera}
            title="Kamera (C)"
            className="px-2.5 py-2 rounded-lg bg-[#0b0f17]/88 border border-white/10 text-xs font-medium text-slate-200 hover:border-amber-500/60 hover:text-white inline-flex items-center gap-1.5"
          >
            <Camera size={15} />
            <span className="hidden sm:inline">{CAMERA_LABELS[hud.cameraMode] ?? 'Kamera'}</span>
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
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-xl bg-[#0b0f17]/85 border border-white/10 p-2">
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

      {/* Center Countdown / Wrong Way / Crash Alerts */}
      {hud.countdown !== null && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="font-display text-7xl sm:text-8xl font-bold text-amber-400 drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)]">
            {hud.countdown === 0 ? 'BOSHLADIK!' : hud.countdown}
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

      {/* =======================================================
          BOTTOM-LEFT: REALISTIC INTERACTIVE SPORT STEERING WHEEL
          ======================================================= */}
      <div className="fixed bottom-3 left-3 sm:bottom-4 sm:left-5 flex flex-col items-center gap-1 pointer-events-auto select-none">
        <div
          onPointerDown={handleWheelPointerDown}
          onPointerMove={handleWheelPointerMove}
          onPointerUp={handleWheelPointerUp}
          onPointerCancel={handleWheelPointerUp}
          className="relative w-28 h-28 sm:w-36 sm:h-36 touch-none cursor-grab active:cursor-grabbing drop-shadow-[0_10px_22px_rgba(0,0,0,0.75)]"
          title="Rulni chapga/o'ngga buring"
        >
          <svg
            viewBox="0 0 200 200"
            className="w-full h-full transition-transform duration-75"
            style={{ transform: `rotate(${wheelDeg.toFixed(1)}deg)` }}
          >
            <defs>
              <linearGradient id="rimGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="50%" stopColor="#0f172a" />
                <stop offset="100%" stopColor="#1e293b" />
              </linearGradient>
              <linearGradient id="metalSpoke" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#94a3b8" />
                <stop offset="50%" stopColor="#475569" />
                <stop offset="100%" stopColor="#1e293b" />
              </linearGradient>
            </defs>

            {/* Aluminum Paddle Shifters */}
            <rect x="28" y="64" width="16" height="46" rx="4" fill="#64748b" stroke="#0f172a" strokeWidth="2" />
            <rect x="156" y="64" width="16" height="46" rx="4" fill="#64748b" stroke="#0f172a" strokeWidth="2" />
            <text x="36" y="92" textAnchor="middle" fill="#f8fafc" fontSize="14" fontWeight="bold">-</text>
            <text x="164" y="92" textAnchor="middle" fill="#f8fafc" fontSize="14" fontWeight="bold">+</text>

            {/* Metallic 3 Spokes */}
            <path d="M 24 94 L 84 90 L 84 114 L 24 110 Z" fill="url(#metalSpoke)" stroke="#0f172a" strokeWidth="2" />
            <path d="M 176 94 L 116 90 L 116 114 L 176 110 Z" fill="url(#metalSpoke)" stroke="#0f172a" strokeWidth="2" />
            <path d="M 86 118 L 114 118 L 110 176 L 90 176 Z" fill="url(#metalSpoke)" stroke="#0f172a" strokeWidth="2" />

            {/* Flat-bottom Leather Sport Rim */}
            <path
              d="M 52 164 A 80 80 0 1 1 148 164 Q 100 172 52 164 Z"
              fill="none"
              stroke="url(#rimGrad)"
              strokeWidth="22"
              strokeLinecap="round"
            />
            <path
              d="M 52 164 A 80 80 0 1 1 148 164 Q 100 172 52 164 Z"
              fill="none"
              stroke="#475569"
              strokeWidth="2"
              opacity="0.55"
            />

            {/* Perforated Grip Accents (9 & 3 o'clock) */}
            <path d="M 23 76 A 80 80 0 0 0 23 124" fill="none" stroke="#1e293b" strokeWidth="24" />
            <path d="M 177 76 A 80 80 0 0 1 177 124" fill="none" stroke="#1e293b" strokeWidth="24" />

            {/* Red 12-o'clock Motorsport Centering Stripe */}
            <rect x="94" y="9" width="12" height="22" rx="2" fill="#ef4444" />

            {/* Center Airbag Hub */}
            <circle cx="100" cy="102" r="28" fill="#0f172a" stroke="#64748b" strokeWidth="2.5" />
            <circle cx="100" cy="102" r="19" fill="#1e293b" stroke="#f59e0b" strokeWidth="1.5" opacity="0.85" />
            <text x="100" y="106" textAnchor="middle" fill="#f8fafc" fontSize="9" fontWeight="bold" letterSpacing="1">
              TEZLIK
            </text>
          </svg>
        </div>
        <div className="px-2.5 py-0.5 rounded bg-[#0b0f17]/90 border border-white/10 text-[10px] font-tabular text-slate-300 flex items-center gap-1.5">
          <span className={hud.steer > 0.08 ? 'text-amber-400 font-bold' : 'text-slate-600'}>◀</span>
          <span>Rul: {Math.round(Math.abs(wheelDeg))}°</span>
          <span className={hud.steer < -0.08 ? 'text-amber-400 font-bold' : 'text-slate-600'}>▶</span>
        </div>
      </div>

      {/* =======================================================
          BOTTOM-CENTER: FULL WORKING COCKPIT GAUGES / DATCHIKLAR
          ======================================================= */}
      <div className="hidden md:flex fixed bottom-3 left-1/2 -translate-x-1/2 bg-[#0b0f17]/92 border border-white/12 rounded-2xl px-4 py-2.5 items-center gap-4 shadow-[0_12px_32px_rgba(0,0,0,0.7)]">
        {/* Analog SVG Tachometer with Speed & Gear inside */}
        <div className="relative w-32 h-28 shrink-0">
          <svg viewBox="0 0 160 140" className="w-full h-full">
            {/* Background Dial */}
            <path
              d="M 24 114 A 66 66 0 1 1 136 114"
              fill="none"
              stroke="rgba(148,163,184,0.22)"
              strokeWidth="10"
              strokeLinecap="round"
            />
            {/* Redline Zone (7000-8000 RPM) */}
            <path
              d="M 122 35 A 66 66 0 0 1 136 114"
              fill="none"
              stroke="#ef4444"
              strokeWidth="10"
              strokeLinecap="round"
              opacity="0.85"
            />
            {/* Active RPM Arc */}
            <path
              d="M 24 114 A 66 66 0 1 1 136 114"
              fill="none"
              stroke={hud.rpmRatio > 0.84 ? '#ef4444' : '#f59e0b'}
              strokeWidth="6"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray={`${Math.max(2, hud.rpmRatio * 100)} 100`}
            />
            {/* Tick labels 0..8 */}
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
              const ang = ((-130 + (n / 8) * 260) * Math.PI) / 180;
              const tx = 80 + Math.sin(ang) * 51;
              const ty = 78 - Math.cos(ang) * 51;
              return (
                <text
                  key={n}
                  x={tx}
                  y={ty + 3}
                  textAnchor="middle"
                  fill={n >= 7 ? '#f87171' : '#94a3b8'}
                  fontSize="9"
                  fontWeight="bold"
                >
                  {n}
                </text>
              );
            })}
            {/* Sweeping RPM Needle */}
            <g transform={`rotate(${rpmDeg.toFixed(1)} 80 78)`}>
              <line x1="80" y1="84" x2="80" y2="22" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
              <circle cx="80" cy="78" r="6" fill="#0f172a" stroke="#f59e0b" strokeWidth="2" />
            </g>
          </svg>
          {/* Digital Speed + Gear readout */}
          <div className="absolute inset-x-0 bottom-2 text-center">
            <div className="font-display text-2xl font-bold text-white font-tabular leading-none">
              {hud.speedKmh}
            </div>
            <div className="text-[9px] text-slate-400">
              km/soat · <span className="text-amber-400 font-bold">{gearLabel}</span>
            </div>
          </div>
        </div>

        {/* Live Telemetry Gauges / Datchiklar */}
        <div className="flex flex-col gap-1.5 min-w-[215px]">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="px-2 py-1 rounded-lg bg-[#131a26] border border-white/10">
              <div className="text-[9px] text-slate-400 uppercase">{turboLabel}</div>
              <div className="text-xs font-bold text-sky-400 font-tabular">{turboValue}</div>
            </div>
            <div className={`px-2 py-1 rounded-lg border ${tempHot ? 'bg-rose-950/70 border-rose-500/50' : 'bg-[#131a26] border-white/10'}`}>
              <div className="text-[9px] text-slate-400 uppercase">Harorat</div>
              <div className={`text-xs font-bold font-tabular ${tempHot ? 'text-rose-400' : 'text-emerald-400'}`}>
                {hud.engineTempC}°C
              </div>
            </div>
            <div className={`px-2 py-1 rounded-lg border ${fuelLow ? 'bg-amber-950/70 border-amber-500/50' : 'bg-[#131a26] border-white/10'}`}>
              <div className="text-[9px] text-slate-400 uppercase">{hud.isEV ? 'Batareya' : 'Yoqilg‘i'}</div>
              <div className={`text-xs font-bold font-tabular ${fuelLow ? 'text-amber-300' : 'text-slate-100'}`}>
                {hud.fuelPct}%
              </div>
            </div>
          </div>

          {/* Nitro Gauge */}
          <div className="flex items-center gap-2 text-[10px] text-slate-300">
            <span className="font-semibold text-sky-400 w-9">Nitro</span>
            <div className="flex-1 h-2 bg-white/10 rounded-sm overflow-hidden">
              <div className="h-full bg-sky-400 transition-all duration-75" style={{ width: `${hud.nitro}%` }} />
            </div>
            <span className="font-tabular w-7 text-right">{hud.nitro}%</span>
          </div>

          {/* Warning & Assist Indicator Lights */}
          <div className="flex items-center justify-between gap-1 text-[9px] font-bold tracking-wider">
            <span className={`px-1.5 py-0.5 rounded border ${hud.absActive ? 'bg-amber-500 text-slate-950 border-amber-300' : 'bg-white/5 text-slate-600 border-white/5'}`}>
              ABS
            </span>
            <span className={`px-1.5 py-0.5 rounded border ${hud.driftActive ? 'bg-orange-500 text-slate-950 border-orange-300' : 'bg-white/5 text-slate-600 border-white/5'}`}>
              DRIFT
            </span>
            <span className={`px-1.5 py-0.5 rounded border ${hud.nitro < 100 && hud.throttle > 0 && hud.turboBar > 1.3 ? 'bg-sky-500 text-slate-950 border-sky-300' : 'bg-white/5 text-slate-600 border-white/5'}`}>
              {hud.isEV ? 'BOOST' : 'TURBO'}
            </span>
            <span className={`px-1.5 py-0.5 rounded border ${hud.isEV ? 'bg-emerald-500/25 text-emerald-300 border-emerald-500/40' : 'bg-white/5 text-slate-600 border-white/5'}`}>
              EV
            </span>
            <span className="text-[9px] font-normal text-slate-500 ml-1">WASD · Space · Shift · C</span>
          </div>
        </div>
      </div>

      {/* =======================================================
          BOTTOM-RIGHT: REALISTIC WORKING GAS & BRAKE PEDALS
          ======================================================= */}
      <div className="fixed bottom-3 right-3 sm:bottom-4 sm:right-5 flex items-end gap-2 pointer-events-auto select-none">
        {/* Compact Nitro + Speed readout for mobile */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="md:hidden bg-[#0b0f17]/90 border border-white/10 rounded-lg px-2.5 py-1 text-right">
            <div className="font-display text-xl font-bold text-white font-tabular leading-none">{hud.speedKmh}</div>
            <div className="text-[9px] text-amber-400 font-bold">{gearLabel} · {turboValue}</div>
          </div>
          <button
            onPointerDown={() => onTouch({ nitro: true, throttle: true })}
            onPointerUp={() => onTouch({ nitro: false, throttle: false })}
            onPointerLeave={() => onTouch({ nitro: false, throttle: false })}
            className="px-2.5 py-2 rounded-lg bg-sky-500/85 hover:bg-sky-400 border border-sky-300/40 text-[10px] font-bold text-slate-950"
          >
            NITRO {hud.nitro}%
          </button>
        </div>

        {/* Brake Pedal (Tormoz) */}
        <button
          onPointerDown={() => onTouch({ brake: true })}
          onPointerUp={() => onTouch({ brake: false })}
          onPointerLeave={() => onTouch({ brake: false })}
          className={`w-14 h-20 sm:w-16 sm:h-24 rounded-lg border-2 flex flex-col items-center justify-between py-2 transition-transform duration-75 ${
            hud.brake > 0
              ? 'bg-rose-600/90 border-rose-300 scale-95 translate-y-1 shadow-[0_0_16px_rgba(244,63,94,0.6)]'
              : 'bg-[#1a2232]/92 border-slate-500/70'
          }`}
        >
          <div className="flex flex-col gap-1 w-9">
            <div className="h-1 rounded bg-slate-400/70" />
            <div className="h-1 rounded bg-slate-400/70" />
            <div className="h-1 rounded bg-slate-400/70" />
          </div>
          <span className="text-[10px] font-bold text-white tracking-wide">Tormoz</span>
        </button>

        {/* Gas Pedal (Gaz) */}
        <button
          onPointerDown={() => onTouch({ throttle: true })}
          onPointerUp={() => onTouch({ throttle: false })}
          onPointerLeave={() => onTouch({ throttle: false })}
          className={`w-14 h-24 sm:w-16 sm:h-28 rounded-lg border-2 flex flex-col items-center justify-between py-2 transition-transform duration-75 ${
            hud.throttle > 0
              ? 'bg-amber-500/95 border-amber-200 scale-95 translate-y-1.5 shadow-[0_0_18px_rgba(245,158,11,0.65)]'
              : 'bg-[#1a2232]/92 border-amber-500/60'
          }`}
        >
          <div className="flex flex-col gap-1.5 w-8">
            <div className="h-1 rounded bg-amber-300/70" />
            <div className="h-1 rounded bg-amber-300/70" />
            <div className="h-1 rounded bg-amber-300/70" />
            <div className="h-1 rounded bg-amber-300/70" />
          </div>
          <span className={`text-[11px] font-bold tracking-wide ${hud.throttle > 0 ? 'text-slate-950' : 'text-amber-300'}`}>
            Gaz
          </span>
        </button>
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
