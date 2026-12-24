import { Crown, CreditCard, Flame, Heart, Landmark, Leaf, Moon, Rocket, Sparkles, Star, Sun, Wallet, type LucideIcon } from 'lucide-react';
import { useStore } from '../data/store';
import { initials } from '../lib/format';
import { isIcon, isPhoto, personPic } from '../lib/avatar';
import type { ProfilePic, Tag } from '../data/types';
import { Avatar, cx, vars } from './ui';

export const AVATAR_ICONS: Record<string, { Icon: LucideIcon; label: string }> = {
  wallet: { Icon: Wallet, label: 'Wallet' }, card: { Icon: CreditCard, label: 'Card' }, bank: { Icon: Landmark, label: 'Bank' },
  sparkles: { Icon: Sparkles, label: 'Sparkles' }, rocket: { Icon: Rocket, label: 'Rocket' }, crown: { Icon: Crown, label: 'Crown' },
  leaf: { Icon: Leaf, label: 'Leaf' }, flame: { Icon: Flame, label: 'Flame' }, moon: { Icon: Moon, label: 'Moon' },
  sun: { Icon: Sun, label: 'Sun' }, heart: { Icon: Heart, label: 'Heart' }, star: { Icon: Star, label: 'Star' }
};

/** Your own picture where one is set (photo or icon), otherwise your initials. */
export function ProfileAvatar({ size, pic, name }: { size?: 'sm' | 'lg'; pic?: ProfilePic | null; name?: string }) {
  const settings = useStore((s) => s.settings);
  const a = pic === undefined ? settings.profilePic : pic;
  const who = name ?? settings.displayName;
  if (isPhoto(a)) return <div className={cx('avatar pic', size)} aria-hidden><img src={a.src} alt="" draggable={false} /></div>;
  if (isIcon(a)) {
    const { Icon } = AVATAR_ICONS[a.id];
    return <div className={cx('avatar ico', size)} style={vars({ '--c': a.color })} aria-hidden><Icon /></div>;
  }
  return <div className={cx('avatar', size)} aria-hidden>{who ? initials(who) : 'N'}</div>;
}

/** A person: their photo or icon where one is set, otherwise their initials on their colour. */
export function PersonAvatar({ tag, size }: { tag: Pick<Tag, 'name' | 'color' | 'emoji'>; size?: 'sm' | 'lg' }) {
  const pic = personPic(tag.emoji, tag.color);
  if (!pic) return <Avatar name={tag.name} color={tag.color} size={size} />;
  return <ProfileAvatar size={size} pic={pic} name={tag.name} />;
}
