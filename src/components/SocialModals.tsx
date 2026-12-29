import { useState } from 'react';
import { X, Trophy, Gift, Check, Plus, Play } from 'lucide-react';
import {
  AVATAR_OPTIONS,
  DAILY_BONUS_TABLE,
  DAILY_QUESTS,
  GIFT_CATALOG,
  STATUS_PRESETS,
  TRACKS,
  WEATHERS,
  formatMoney,
  formatTimeMs,
} from '../shared/catalog';
import type {
  AvatarId,
  GiftRecord,
  GraphicsSettings,
  LeaderboardEntry,
  PlayerProfile,
  Tournament,
  TrackId,
  WeatherId,
} from '../shared/types';
import { AvatarBadge } from './AvatarBadge';

function ModalFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-30 bg-black/65 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[85vh] bg-[#0d131f] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-bold text-white">{title}</h2>
            {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function LeaderboardModal({
  leaderboard,
  selfId,
  onOpenGift,
  onClose,
}: {
  leaderboard: LeaderboardEntry[];
  selfId: string;
  onOpenGift: (toId: string, toName: string) => void;
  onClose: () => void;
}) {
  return (
    <ModalFrame
      title="Reyting jadvali"
      subtitle="Eng kuchli poygachilar reyting, g‘alabalar va mukofotlar bo‘yicha saralanadi"
      onClose={onClose}
    >
      {leaderboard.length === 0 ? (
        <div className="text-center py-10 text-sm text-slate-400">
          Hozircha reyting bo‘sh. Poygada qatnashib birinchi bo‘ling!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-white/10">
              <tr>
                <th className="py-2.5 pr-3">#</th>
                <th className="py-2.5 pr-3">Poygachi</th>
                <th className="py-2.5 pr-3 text-right">Reyting</th>
                <th className="py-2.5 pr-3 text-right">G‘alaba</th>
                <th className="py-2.5 pr-3 text-right">Eng tez aylana</th>
                <th className="py-2.5 text-right">Sovg‘a</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-tabular">
              {leaderboard.map((row, idx) => (
                <tr key={row.id} className={row.id === selfId ? 'bg-amber-500/10' : ''}>
                  <td className="py-2.5 pr-3 font-bold text-amber-400">{idx + 1}</td>
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2.5">
                      <AvatarBadge avatar={row.avatar} size="sm" />
                      <div>
                        <div className="font-semibold text-white">
                          {row.name} {row.id === selfId ? '(Siz)' : ''}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {row.status} {row.online ? '· Onlayn' : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 text-right font-semibold text-white">{row.rating}</td>
                  <td className="py-2.5 pr-3 text-right text-emerald-400">{row.wins}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-300">{formatTimeMs(row.bestLapMs)}</td>
                  <td className="py-2.5 text-right">
                    {row.id !== selfId && (
                      <button
                        onClick={() => onOpenGift(row.id, row.name)}
                        className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-semibold text-white inline-flex items-center gap-1 transition-colors"
                      >
                        <Gift size={12} />
                        Yuborish
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ModalFrame>
  );
}

export function TournamentsModal({
  profile,
  tournaments,
  onCreate,
  onJoin,
  onStart,
  onClose,
}: {
  profile: PlayerProfile;
  tournaments: Tournament[];
  onCreate: (p: { name: string; trackId: TrackId; weatherId: WeatherId; laps: number; entryFee: number; maxPlayers: number }) => void;
  onJoin: (id: string) => void;
  onStart: (id: string) => void;
  onClose: () => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("Do'stlar kubogi");
  const [trackId, setTrackId] = useState<TrackId>('registon');
  const [weatherId, setWeatherId] = useState<WeatherId>('sunny');
  const [laps, setLaps] = useState(3);
  const [entryFee, setEntryFee] = useState(500);
  const [maxPlayers, setMaxPlayers] = useState(8);

  return (
    <ModalFrame
      title="Turnirlar"
      subtitle="Do‘stlaringiz bilan turnir tashkil qiling va umumiy mukofot fondini yutib oling"
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="flex justify-end">
          <button
            onClick={() => setShowForm((v) => !v)}
            className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 inline-flex items-center gap-1.5"
          >
            <Plus size={14} />
            Turnir yaratish
          </button>
        </div>

        {showForm && (
          <div className="p-4 rounded-xl bg-[#131a26] border border-white/15 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={36}
                placeholder="Turnir nomi"
                className="bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white"
              />
              <select
                value={trackId}
                onChange={(e) => setTrackId(e.target.value as TrackId)}
                className="bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white"
              >
                {TRACKS.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <select
                value={weatherId}
                onChange={(e) => setWeatherId(e.target.value as WeatherId)}
                className="bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white"
              >
                {WEATHERS.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
              <select
                value={laps}
                onChange={(e) => setLaps(Number(e.target.value))}
                className="bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n} aylana</option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={20000}
                step={250}
                value={entryFee}
                onChange={(e) => setEntryFee(Number(e.target.value))}
                placeholder="Kirish badali"
                className="bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white font-tabular"
              />
              <select
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="bg-[#0b0f17] border border-white/15 rounded-lg px-3 py-2 text-white"
              >
                {[4, 8, 12, 16].map((n) => (
                  <option key={n} value={n}>{n} ishtirokchi</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowForm(false)}
                className="px-3 py-1.5 rounded-lg border border-white/15 text-slate-300"
              >
                Bekor
              </button>
              <button
                onClick={() => {
                  onCreate({ name, trackId, weatherId, laps, entryFee, maxPlayers });
                  setShowForm(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold"
              >
                Yaratish
              </button>
            </div>
          </div>
        )}

        {tournaments.length === 0 ? (
          <div className="text-center py-10 text-sm text-slate-400 border border-dashed border-white/15 rounded-xl">
            Hozircha turnirlar yo‘q. Birinchi turnirni tashkil qiling!
          </div>
        ) : (
          <div className="space-y-3">
            {tournaments.map((t) => {
              const joined = t.participants.some((p) => p.playerId === profile.id);
              const isCreator = t.creatorId === profile.id;
              const tr = TRACKS.find((x) => x.id === t.trackId) ?? TRACKS[0];
              return (
                <div key={t.id} className="p-4 rounded-xl bg-[#131a26] border border-white/10 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-display font-bold text-base text-white flex items-center gap-2">
                        <Trophy size={15} className="text-amber-400" />
                        {t.name}
                      </div>
                      <div className="text-xs text-slate-400">
                        {tr.name} · {t.laps} aylana · Badal: {formatMoney(t.entryFee)} · Fond:{' '}
                        <span className="text-amber-400 font-semibold">{formatMoney(t.prizePool)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-tabular text-slate-300">
                        {t.participants.length}/{t.maxPlayers}
                      </span>
                      {t.status === 'open' && !joined && (
                        <button
                          onClick={() => onJoin(t.id)}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
                        >
                          Qo‘shilish
                        </button>
                      )}
                      {t.status === 'open' && isCreator && (
                        <button
                          onClick={() => onStart(t.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950 inline-flex items-center gap-1"
                        >
                          <Play size={12} fill="currentColor" />
                          Boshlash
                        </button>
                      )}
                      {t.status === 'completed' && t.winnerName && (
                        <span className="text-xs font-semibold text-emerald-400">
                          G‘olib: {t.winnerName}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalFrame>
  );
}

export function QuestsModal({
  profile,
  onClaimDaily,
  onClaimQuest,
  onClose,
}: {
  profile: PlayerProfile;
  onClaimDaily: () => void;
  onClaimQuest: (questId: string) => void;
  onClose: () => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const dailyClaimed = profile.lastDailyClaim === today;

  return (
    <ModalFrame
      title="Kundalik vazifalar va bonuslar"
      subtitle="Har kuni kiring va qo‘shimcha so‘m ishlab toping"
      onClose={onClose}
    >
      <div className="space-y-5">
        {/* 7-day Streak Bonus */}
        <div className="p-4 rounded-xl bg-[#131a26] border border-amber-500/30">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <div className="font-display font-bold text-base text-white">Kundalik kirish bonusi</div>
              <div className="text-xs text-slate-400">Joriy ketma-ketlik: {profile.streakDays} kun</div>
            </div>
            <button
              disabled={dailyClaimed}
              onClick={onClaimDaily}
              className={`px-4 py-2 rounded-lg text-xs font-bold ${
                dailyClaimed
                  ? 'bg-emerald-500/15 text-emerald-300 cursor-default'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              }`}
            >
              {dailyClaimed ? 'Bugun olingan' : 'Bonusni olish'}
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-center font-tabular">
            {DAILY_BONUS_TABLE.map((amt, idx) => {
              const done = idx < profile.streakDays;
              return (
                <div
                  key={idx}
                  className={`py-2 px-1 rounded-lg border text-[11px] ${
                    done
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-[#0b0f17] border-white/10 text-slate-400'
                  }`}
                >
                  <div className="font-semibold">{idx + 1}-kun</div>
                  <div className="text-[10px] mt-0.5">{amt}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Daily Quests */}
        <div className="space-y-2.5">
          {DAILY_QUESTS.map((q) => {
            const prog = profile.questProgress[q.id] ?? 0;
            const claimed = profile.questClaimed.includes(q.id);
            const ready = prog >= q.target && !claimed;
            return (
              <div
                key={q.id}
                className="p-3.5 rounded-xl bg-[#131a26] border border-white/10 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex-1 min-w-[200px]">
                  <div className="text-sm font-semibold text-white">{q.title}</div>
                  <div className="text-xs text-slate-400">{q.description}</div>
                  <div className="flex items-center gap-2 mt-2">
                    <div className="flex-1 h-1.5 bg-white/10 rounded-sm overflow-hidden max-w-[200px]">
                      <div
                        className="h-full bg-amber-500"
                        style={{ width: `${Math.min(100, (prog / q.target) * 100)}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-tabular text-slate-300">
                      {prog}/{q.target} {q.unit}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-amber-400 font-tabular">
                    +{formatMoney(q.rewardCoins)}
                  </span>
                  {claimed ? (
                    <span className="text-xs font-semibold text-emerald-400 inline-flex items-center gap-1">
                      <Check size={14} /> Olindi
                    </span>
                  ) : (
                    <button
                      disabled={!ready}
                      onClick={() => onClaimQuest(q.id)}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-slate-500 text-xs font-bold text-slate-950"
                    >
                      Olish
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </ModalFrame>
  );
}

export function ProfileModal({
  profile,
  graphics,
  recentGifts,
  onSaveProfile,
  onUpdateGraphics,
  onClose,
}: {
  profile: PlayerProfile;
  graphics: GraphicsSettings;
  recentGifts: GiftRecord[];
  onSaveProfile: (p: { name: string; avatar: AvatarId; status: string; customNote: string }) => void;
  onUpdateGraphics: (g: GraphicsSettings) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(profile.name);
  const [avatar, setAvatar] = useState<AvatarId>(profile.avatar);
  const [status, setStatus] = useState(profile.status);
  const [customNote, setCustomNote] = useState(profile.customNote);

  const myGifts = recentGifts.filter((g) => g.toId === profile.id || g.fromId === profile.id).slice(0, 6);

  return (
    <ModalFrame
      title="Profil va grafik sozlamalari"
      subtitle="Avataringiz, statusingiz va 3D rendering sifatini sozlang"
      onClose={onClose}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Profile Editor */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">O‘yinchi ismi</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={22}
                className="w-full bg-[#131a26] border border-white/15 rounded-lg px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Avatar</label>
              <div className="grid grid-cols-4 gap-2">
                {AVATAR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setAvatar(opt.id)}
                    className={`p-2 rounded-lg border flex flex-col items-center gap-1 text-[10px] ${
                      avatar === opt.id ? 'border-amber-500 bg-amber-500/10 text-white' : 'border-white/10 bg-[#131a26] text-slate-400'
                    }`}
                  >
                    <AvatarBadge avatar={opt.id} size="sm" />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Status</label>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_PRESETS.map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatus(st)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] ${
                      status === st
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                        : 'bg-[#131a26] text-slate-300 border-white/10'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Qisqa izoh</label>
              <input
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                maxLength={60}
                className="w-full bg-[#131a26] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>

            <button
              onClick={() => {
                onSaveProfile({ name: name.trim() || profile.name, avatar, status, customNote });
                onClose();
              }}
              className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
            >
              Saqlash
            </button>
          </div>

          {/* Stats & 3D Graphics Settings */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 text-xs font-tabular">
              <div className="p-3 rounded-lg bg-[#131a26] border border-white/10">
                <div className="text-slate-400">Reyting</div>
                <div className="font-display text-lg font-bold text-white">{profile.rating}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#131a26] border border-white/10">
                <div className="text-slate-400">G‘alabalar</div>
                <div className="font-display text-lg font-bold text-emerald-400">{profile.wins}/{profile.races}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#131a26] border border-white/10">
                <div className="text-slate-400">Jami daromad</div>
                <div className="font-display text-base font-bold text-amber-400">{formatMoney(profile.totalEarned)}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#131a26] border border-white/10">
                <div className="text-slate-400">Sovg‘alar</div>
                <div className="font-display text-lg font-bold text-sky-400">{profile.giftsReceived}</div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#131a26] border border-white/10 space-y-2 text-xs">
              <div className="font-semibold text-white mb-1">3D Grafika effektlari</div>
              {(
                [
                  ['planarReflections', 'Planar akslar (ko‘zgu pol/suv)'],
                  ['volumetricLights', 'Hajmli yorug‘lik nurlari (Volumetric)'],
                  ['motionBlur', 'Tezlik harakat xiraligi (Motion Blur)'],
                  ['particles', 'Zarralar (yomg‘ir, qor, tutun, nitro)'],
                  ['shadows', 'Yumshoq soyalar (Soft Shadows)'],
                ] as Array<[keyof GraphicsSettings, string]>
              ).map(([k, label]) => (
                <label key={k} className="flex items-center justify-between gap-2 text-slate-300 cursor-pointer py-0.5">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(graphics[k])}
                    onChange={(e) => onUpdateGraphics({ ...graphics, [k]: e.target.checked })}
                    className="accent-amber-500"
                  />
                </label>
              ))}
              <div className="pt-2 border-t border-white/10">
                <div className="text-slate-400 mb-1.5">Rang korreksiyasi (Color Grade)</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      ['cinematic', 'Kino'],
                      ['warm', 'Issiq'],
                      ['cool', 'Sovuq'],
                      ['vivid', 'Yorqin'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      onClick={() => onUpdateGraphics({ ...graphics, colorGrade: val })}
                      className={`py-1 rounded border text-[11px] ${
                        graphics.colorGrade === val
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                          : 'bg-[#0b0f17] text-slate-300 border-white/10'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Gift History */}
        {myGifts.length > 0 && (
          <div className="pt-3 border-t border-white/10">
            <div className="text-xs font-semibold text-slate-300 mb-2">So‘nggi sovg‘alar</div>
            <div className="space-y-1.5 text-xs">
              {myGifts.map((g) => (
                <div key={g.id} className="px-3 py-1.5 rounded bg-[#131a26] flex justify-between gap-2">
                  <span className="text-slate-300">
                    <span className="text-white font-medium">{g.fromName}</span> →{' '}
                    <span className="text-white font-medium">{g.toName}</span>: {g.giftLabel}
                  </span>
                  <span className="text-amber-400 font-tabular">+{formatMoney(g.coinValue)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalFrame>
  );
}

export function GiftModal({
  targetName,
  balance,
  onSend,
  onClose,
}: {
  targetName: string;
  balance: number;
  onSend: (giftId: string, message: string) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(GIFT_CATALOG[0].id);
  const [message, setMessage] = useState('Omad, do‘stim!');

  return (
    <ModalFrame
      title={`Sovg‘a yuborish: ${targetName}`}
      subtitle={`Balansingiz: ${formatMoney(balance)}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {GIFT_CATALOG.map((g) => (
            <button
              key={g.id}
              onClick={() => setSelected(g.id)}
              className={`p-3 rounded-xl border text-left transition-colors ${
                selected === g.id
                  ? 'border-amber-500 bg-amber-500/10'
                  : 'border-white/10 bg-[#131a26] hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between text-sm font-semibold text-white">
                <span>{g.name}</span>
                <span className="text-amber-400 font-tabular text-xs">{formatMoney(g.cost)}</span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5">{g.description}</div>
            </button>
          ))}
        </div>

        <input
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={120}
          placeholder="Tabrik yoki tilak yozing..."
          className="w-full bg-[#131a26] border border-white/15 rounded-lg px-3 py-2 text-sm text-white"
        />

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-slate-300"
          >
            Bekor qilish
          </button>
          <button
            onClick={() => {
              onSend(selected, message);
              onClose();
            }}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
          >
            Sovg‘ani yuborish
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalFrame
      title="O‘yin qoidalari va boshqaruv"
      subtitle="Barcha bo‘limlar bo‘yicha qisqa va tushunarli yo‘riqnoma"
      onClose={onClose}
    >
      <div className="space-y-4 text-sm text-slate-300 leading-relaxed">
        <div>
          <h3 className="font-display font-bold text-white mb-1">1. Boshqaruv tugmalari</h3>
          <p className="text-xs text-slate-400">
            W / ↑ — Gaz · S / ↓ — Tormoz va orqaga · A / D yoki ← / → — Burilish · Space — Drift (nitro tezroq to‘ladi) · Shift — Nitro tezlatgich · C — Kamera ko‘rinishini almashtirish · R — Mashinani trassaga qaytarish · H — Garaj panelini yashirish.
          </p>
        </div>
        <div>
          <h3 className="font-display font-bold text-white mb-1">2. Multiplayer server tizimi</h3>
          <p className="text-xs text-slate-400">
            Istalgan o‘yinchi yangi server yaratishi mumkin va u barcha foydalanuvchilar ro‘yxatida ko‘rinadi. Kirish uchun “O‘yinga kirish” tugmasini bosing. Server yaratgan o‘yinchi so‘rovni <strong className="text-emerald-400">Qabul qilsa</strong> — xonaga qo‘shilasiz va poyga boshlanadi. <strong className="text-rose-400">Rad etsa</strong> — kira olmaysiz, lekin “Qayta yuborish” tugmasi orqali yana so‘rov yuborishingiz mumkin. Server egasi istalgan vaqtda “Serverni yopish” tugmasi bilan butun serverni yopa oladi.
          </p>
        </div>
        <div>
          <h3 className="font-display font-bold text-white mb-1">3. Daromad, yangilash va turnirlar</h3>
          <p className="text-xs text-slate-400">
            Har bir yakunlangan poyga, kundalik vazifalar va ketma-ket kirish bonuslari sizga so‘m keltiradi. Ularga yangi avtomobillar (Qoplon RS, Tulpor V10, Shunqor Hyper) sotib olishingiz, qismlarni 5-darajagacha kuchaytirishingiz, do‘stlaringizga sovg‘a yuborishingiz va turnirlarga qo‘shilishingiz mumkin.
          </p>
        </div>
        <div>
          <h3 className="font-display font-bold text-white mb-1">4. Ob-havo va 3D grafika</h3>
          <p className="text-xs text-slate-400">
            Quyoshli, Yomg‘irli, Tumanli, Tungi va Qorli ob-havo sharoitlari trassadagi sirpanish va ko‘rinishga haqiqiy ta’sir qiladi. Profil bo‘limidan planar akslar, hajmli yorug‘lik, harakat xiraligi va rang korreksiyasini sozlashingiz mumkin.
          </p>
        </div>
      </div>
    </ModalFrame>
  );
}
