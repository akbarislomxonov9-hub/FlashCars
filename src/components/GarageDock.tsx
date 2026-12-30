import { useState } from 'react';
import { ChevronDown, ChevronUp, Play, Lock, Check, CloudRain, Sun, Moon, CloudFog, Snowflake } from 'lucide-react';
import {
  CARS,
  FINISH_LABELS,
  PAINT_SWATCHES,
  RIM_COLORS,
  RIM_LABELS,
  SPOILER_LABELS,
  TRACKS,
  UNDERGLOW_SWATCHES,
  UPGRADE_INFO,
  UZ_REGIONS,
  WEATHERS,
  formatMoney,
  generateRandomPlate,
  getCarEffectiveStats,
  getUpgradeCost,
  sanitizePlateNumber,
} from '../shared/catalog';
import type {
  CarId,
  CarVisualConfig,
  FinishType,
  PlayerProfile,
  RimStyle,
  SpoilerStyle,
  TrackId,
  UpgradeKey,
  WeatherId,
} from '../shared/types';

type DockTab = 'cars' | 'tune' | 'style' | 'track';

interface GarageDockProps {
  profile: PlayerProfile;
  selectedTrack: TrackId;
  selectedWeather: WeatherId;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectTrack: (t: TrackId) => void;
  onSelectWeather: (w: WeatherId) => void;
  onSelectCar: (id: CarId) => void;
  onBuyCar: (id: CarId) => void;
  onUpgrade: (carId: CarId, key: UpgradeKey) => void;
  onUpdateConfig: (carId: CarId, cfg: CarVisualConfig) => void;
  onQuickRace: () => void;
}

export function GarageDock({
  profile,
  selectedTrack,
  selectedWeather,
  collapsed,
  onToggleCollapse,
  onSelectTrack,
  onSelectWeather,
  onSelectCar,
  onBuyCar,
  onUpgrade,
  onUpdateConfig,
  onQuickRace,
}: GarageDockProps) {
  const [tab, setTab] = useState<DockTab>('cars');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const activeCar = CARS.find((c) => c.id === profile.selectedCar) ?? CARS[0];
  const cfg = profile.carConfigs[profile.selectedCar] ?? profile.carConfigs.bmw_m3_e46;
  const upg = profile.carUpgrades[profile.selectedCar] ?? profile.carUpgrades.bmw_m3_e46;
  const stats = getCarEffectiveStats(profile.selectedCar, upg);

  const brandFilters: Array<{ key: string; label: string; match: (brand: string, body: string) => boolean }> = [
    { key: 'all', label: `Barchasi (${CARS.length})`, match: () => true },
    { key: 'speed', label: 'Speed Car', match: (_, s) => s === 'speed_car' },
    { key: 'bmw', label: 'BMW', match: (b) => b === 'BMW' },
    { key: 'merc', label: 'Mercedes', match: (b) => b === 'Mercedes' },
    { key: 'tesla', label: 'Tesla', match: (b) => b === 'Tesla' },
    { key: 'de', label: 'Porsche / Audi', match: (b) => b === 'Porsche' || b === 'Audi' },
    { key: 'exotic', label: 'Super / Giper', match: (b) => ['Lamborghini', 'Ferrari', 'Bugatti'].includes(b) },
    { key: 'suv', label: 'SUV / Pikap', match: (_, s) => s === 'suv_box' || s === 'suv_coupe' || s === 'cybertruck' },
    { key: 'jdm', label: 'JDM / Muscle', match: (b) => ['Nissan', 'Toyota', 'Ford', 'Dodge'].includes(b) },
  ];

  const currentPlate = cfg.plateNumber || (profile.selectedCar === 'speed_car_x' ? '01 S 777 XX' : '01 A 777 AA');
  const plateParts = currentPlate.trim().split(/\s+/);
  const currentRegion = /^\d{2}$/.test(plateParts[0] ?? '') ? plateParts[0] : '01';
  const currentPlateBody = /^\d{2}$/.test(plateParts[0] ?? '')
    ? plateParts.slice(1).join(' ') || 'A 777 AA'
    : currentPlate;

  const applyRegion = (nextRegion: string) => {
    const rest = /^\d{2}$/.test(plateParts[0] ?? '') ? plateParts.slice(1).join(' ') : plateParts.join(' ');
    const next = sanitizePlateNumber(`${nextRegion} ${rest || 'A 777 AA'}`);
    onUpdateConfig(profile.selectedCar, { ...cfg, plateNumber: next });
  };

  const applyPlateInput = (raw: string) => {
    const cleaned = raw.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').slice(0, 12);
    onUpdateConfig(profile.selectedCar, { ...cfg, plateNumber: cleaned });
  };
  const activeFilter = brandFilters.find((f) => f.key === brandFilter) ?? brandFilters[0];
  const filteredCars = CARS.filter((c) => activeFilter.match(c.brand, c.bodyStyle));

  const weatherIcon = (id: WeatherId) => {
    if (id === 'rain') return <CloudRain size={14} />;
    if (id === 'night') return <Moon size={14} />;
    if (id === 'fog') return <CloudFog size={14} />;
    if (id === 'snow') return <Snowflake size={14} />;
    return <Sun size={14} />;
  };

  return (
    <div
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(980px,95vw)] transition-transform duration-300 ease-out ${
        collapsed ? 'translate-y-[calc(100%-30px)]' : 'translate-y-0'
      }`}
    >
      {/* Collapse handle */}
      <div className="flex justify-center">
        <button
          onClick={onToggleCollapse}
          className="px-4 py-1 text-xs font-medium text-slate-300 hover:text-white bg-[#0f1522]/95 border border-b-0 border-white/10 rounded-t-lg flex items-center gap-1.5 whitespace-nowrap"
        >
          {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {collapsed ? "Boshqaruvni ochish (H)" : "Yashirish (H)"}
        </button>
      </div>

      {/* Main Dock */}
      <div className="bg-[#0b0f17]/92 border border-white/12 rounded-xl shadow-2xl overflow-hidden">
        {/* Dock Tab Row */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/10 overflow-x-auto">
          <div className="flex items-center gap-1">
            {(
              [
                ['cars', 'Mashinalar'],
                ['tune', 'Yangilash'],
                ['style', 'Sozlash'],
                ['track', 'Trassa va ob-havo'],
              ] as Array<[DockTab, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  tab === k
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="hidden sm:flex items-center gap-3 text-xs text-slate-400 font-tabular whitespace-nowrap shrink-0">
            <span className="font-semibold text-white">{activeCar.name}</span>
            <span>·</span>
            <span>{stats.topSpeedKmh} km/s</span>
            <span>·</span>
            <span className="text-amber-400">Boshq. {stats.handling}</span>
          </div>

          <button
            onClick={onQuickRace}
            className="px-4 py-1.5 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Play size={13} fill="currentColor" />
            Tez poyga
          </button>
        </div>

        {/* Dock Body */}
        <div className="p-3.5 max-h-[295px] overflow-y-auto">
          {tab === 'cars' && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {brandFilters.map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setBrandFilter(f.key)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                      brandFilter === f.key
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[#131a26] text-slate-300 border-white/10 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
                {filteredCars.map((car) => {
                  const owned = profile.unlockedCars.includes(car.id);
                  const selected = profile.selectedCar === car.id;
                  const carCfg = profile.carConfigs[car.id];
                  const carUpg = profile.carUpgrades[car.id];
                  const carStats = getCarEffectiveStats(car.id, carUpg);
                  return (
                    <button
                      key={car.id}
                      onClick={() => (owned ? onSelectCar(car.id) : onBuyCar(car.id))}
                      className={`text-left p-2.5 rounded-lg border transition-colors ${
                        selected
                          ? 'border-amber-500 bg-amber-500/12'
                          : 'border-white/10 bg-[#131a26] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 mb-0.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 truncate">
                          {car.brand}
                        </span>
                        {owned ? (
                          selected && <Check size={13} className="text-amber-400 shrink-0" />
                        ) : (
                          <Lock size={12} className="text-slate-400 shrink-0" />
                        )}
                      </div>
                      <div className="font-display font-bold text-xs text-white truncate mb-1">
                        {car.name}
                      </div>
                      <div className="text-[10px] text-slate-400 mb-1.5 truncate">
                        {car.category} · {carStats.topSpeedKmh} km/s
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-tabular">
                        {owned ? (
                          <span className={selected ? 'text-amber-400 font-medium' : 'text-emerald-400'}>
                            {selected ? 'Tanlangan' : 'Mavjud'}
                          </span>
                        ) : (
                          <span className={profile.coins >= car.price ? 'text-amber-400 font-semibold' : 'text-rose-400'}>
                            {formatMoney(car.price)}
                          </span>
                        )}
                        <span
                          className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                          style={{ backgroundColor: carCfg?.paintColor ?? car.defaultColor }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'tune' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {(['engine', 'turbo', 'handling', 'brakes', 'nitro'] as UpgradeKey[]).map((key) => {
                const info = UPGRADE_INFO[key];
                const lvl = upg[key];
                const isMax = lvl >= 5;
                const cost = isMax ? 0 : getUpgradeCost(key, lvl);
                return (
                  <div
                    key={key}
                    className="p-3 rounded-lg border border-white/10 bg-[#131a26] flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs font-semibold text-white">
                        <span>{info.name}</span>
                        <span className="font-tabular text-amber-400">{lvl}/5</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{info.desc}</p>
                      <div className="grid grid-cols-5 gap-1 mt-2">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <div
                            key={n}
                            className={`h-1.5 rounded-sm ${n <= lvl ? 'bg-amber-500' : 'bg-white/10'}`}
                          />
                        ))}
                      </div>
                    </div>
                    <button
                      disabled={isMax || profile.coins < cost}
                      onClick={() => onUpgrade(profile.selectedCar, key)}
                      className={`w-full py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap font-tabular ${
                        isMax
                          ? 'bg-emerald-500/15 text-emerald-300 cursor-default'
                          : profile.coins >= cost
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            : 'bg-white/5 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {isMax ? 'Maksimal' : formatMoney(cost)}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'style' && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <div className="text-slate-400 mb-2 font-medium">Kuzov rangi</div>
                  <div className="flex flex-wrap gap-1.5">
                    {PAINT_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        title={sw.name}
                        onClick={() => onUpdateConfig(profile.selectedCar, { ...cfg, paintColor: sw.hex })}
                        className={`w-6 h-6 rounded-md border transition-transform ${
                          cfg.paintColor === sw.hex ? 'border-white scale-110' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-slate-400 mb-2 font-medium">Qoplama turi</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['metallic', 'gloss', 'matte', 'pearl'] as FinishType[]).map((f) => (
                      <button
                        key={f}
                        onClick={() => onUpdateConfig(profile.selectedCar, { ...cfg, finish: f })}
                        className={`py-1.5 px-2 rounded-md border text-[11px] font-medium ${
                          cfg.finish === f
                            ? 'bg-amber-500 text-slate-950 border-amber-400'
                            : 'bg-[#131a26] text-slate-300 border-white/10 hover:border-white/25'
                        }`}
                      >
                        {FINISH_LABELS[f]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-slate-400 mb-2 font-medium">Disk va spoyler</div>
                  <div className="grid grid-cols-2 gap-1.5 mb-2">
                    {(['sport', 'mesh', 'aero', 'gold'] as RimStyle[]).map((r) => (
                      <button
                        key={r}
                        onClick={() => onUpdateConfig(profile.selectedCar, { ...cfg, rimStyle: r })}
                        className={`py-1 px-2 rounded-md border text-[11px] ${
                          cfg.rimStyle === r
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                            : 'bg-[#131a26] text-slate-300 border-white/10'
                        }`}
                      >
                        {RIM_LABELS[r]}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    {RIM_COLORS.map((rc) => (
                      <button
                        key={rc.hex}
                        title={rc.name}
                        onClick={() => onUpdateConfig(profile.selectedCar, { ...cfg, rimColor: rc.hex })}
                        className={`w-5 h-5 rounded-full border ${
                          cfg.rimColor === rc.hex ? 'border-white scale-110' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: rc.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-slate-400 mb-2 font-medium">Spoyler va neon</div>
                  <div className="grid grid-cols-2 gap-1.5 mb-2">
                    {(['none', 'lip', 'gt', 'carbon'] as SpoilerStyle[]).map((s) => (
                      <button
                        key={s}
                        onClick={() => onUpdateConfig(profile.selectedCar, { ...cfg, spoiler: s })}
                        className={`py-1 px-2 rounded-md border text-[11px] ${
                          cfg.spoiler === s
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                            : 'bg-[#131a26] text-slate-300 border-white/10'
                        }`}
                      >
                        {SPOILER_LABELS[s]}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {UNDERGLOW_SWATCHES.map((u) => (
                      <button
                        key={u.hex}
                        title={u.name}
                        onClick={() => onUpdateConfig(profile.selectedCar, { ...cfg, underglow: u.hex })}
                        className={`w-5 h-5 rounded-full border ${
                          cfg.underglow === u.hex ? 'border-white scale-110' : 'border-white/20'
                        }`}
                        style={{
                          backgroundColor: u.hex === 'none' ? '#1e293b' : u.hex,
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Uzbekistan Custom License Plate Editor */}
              <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-slate-400 font-medium">Avtomobil raqami:</span>
                  {/* Live mini UZ license plate preview */}
                  <div className="inline-flex items-stretch h-8 rounded bg-slate-50 border-2 border-slate-900 shadow-inner overflow-hidden font-mono select-none">
                    <div className="px-1.5 flex items-center justify-center text-sm font-black text-slate-950 border-r-2 border-slate-900">
                      {currentRegion}
                    </div>
                    <div className="px-2 flex items-center justify-center text-sm font-black tracking-wider text-slate-950 min-w-[92px]">
                      {currentPlateBody}
                    </div>
                    <div className="px-1 flex flex-col items-center justify-center bg-slate-100 border-l border-slate-300">
                      <div className="flex flex-col w-4 h-2.5 overflow-hidden rounded-[1px] border border-slate-300">
                        <div className="h-1/3 bg-sky-500" />
                        <div className="h-1/3 bg-white border-y border-rose-500/80" />
                        <div className="h-1/3 bg-emerald-500" />
                      </div>
                      <span className="text-[7px] font-black text-sky-700 leading-none mt-0.5">UZ</span>
                    </div>
                  </div>
                </div>

                <select
                  value={currentRegion}
                  onChange={(e) => applyRegion(e.target.value)}
                  className="bg-[#131a26] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-amber-500"
                >
                  {UZ_REGIONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.name}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={currentPlate}
                  maxLength={12}
                  placeholder="01 A 777 AA"
                  onChange={(e) => applyPlateInput(e.target.value)}
                  onBlur={() =>
                    onUpdateConfig(profile.selectedCar, {
                      ...cfg,
                      plateNumber: sanitizePlateNumber(currentPlate),
                    })
                  }
                  className="w-36 bg-[#131a26] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold tracking-wider uppercase text-white outline-none focus:border-amber-500"
                />

                <button
                  onClick={() =>
                    onUpdateConfig(profile.selectedCar, {
                      ...cfg,
                      plateNumber: generateRandomPlate(currentRegion),
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#1c2638] hover:bg-amber-500 hover:text-slate-950 border border-white/15 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
                >
                  Tasodifiy
                </button>
              </div>
            </div>
          )}

          {tab === 'track' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {TRACKS.map((tr) => {
                  const active = selectedTrack === tr.id;
                  return (
                    <button
                      key={tr.id}
                      onClick={() => onSelectTrack(tr.id)}
                      className={`relative rounded-lg overflow-hidden border text-left transition-colors group ${
                        active ? 'border-amber-500' : 'border-white/10 hover:border-white/30'
                      }`}
                    >
                      <div className="h-20 relative bg-[#131a26]">
                        <img
                          src={tr.image}
                          alt={tr.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                        <div className="absolute bottom-1.5 left-2.5 right-2.5">
                          <div className="text-xs font-display font-bold text-white truncate">
                            {tr.name}
                          </div>
                          <div className="text-[10px] text-slate-300 font-tabular">
                            {tr.lengthLabel} · {tr.difficulty} · {formatMoney(tr.rewardBase)}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-slate-400 mr-1">Ob-havo:</span>
                {WEATHERS.map((w) => (
                  <button
                    key={w.id}
                    onClick={() => onSelectWeather(w.id)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      selectedWeather === w.id
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[#131a26] text-slate-300 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {weatherIcon(w.id)}
                    {w.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
