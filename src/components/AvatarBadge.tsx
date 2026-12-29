import { Crown, Flame, Shield, Star, Zap, Compass, Feather, CircleDot } from 'lucide-react';
import { AVATAR_OPTIONS } from '../shared/catalog';
import type { AvatarId } from '../shared/types';

export function AvatarBadge({
  avatar,
  size = 'md',
}: {
  avatar: AvatarId;
  size?: 'sm' | 'md' | 'lg';
}) {
  const opt = AVATAR_OPTIONS.find((a) => a.id === avatar) ?? AVATAR_OPTIONS[0];
  const dims =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-12 h-12' : 'w-9 h-9';
  const iconSize = size === 'sm' ? 14 : size === 'lg' ? 22 : 17;

  const Icon =
    avatar === 'crown'
      ? Crown
      : avatar === 'flame'
        ? Flame
        : avatar === 'shield'
          ? Shield
          : avatar === 'star'
            ? Star
            : avatar === 'lightning'
              ? Zap
              : avatar === 'wolf'
                ? Compass
                : avatar === 'wheel'
                  ? CircleDot
                  : Feather;

  return (
    <span
      className={`${dims} rounded-lg inline-flex items-center justify-center shrink-0 border border-white/15`}
      style={{ backgroundColor: opt.bg, color: opt.fg }}
    >
      <Icon size={iconSize} strokeWidth={2.2} />
    </span>
  );
}
