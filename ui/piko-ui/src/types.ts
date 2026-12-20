import type { ReactNode } from 'react';

export type Presence = 'online' | 'busy' | 'away' | 'offline';

export type MessageStyle = 'normal' | 'bold' | 'italic' | 'blue' | 'purple';

export type Theme = 'ocean' | 'lilac' | 'mint';

export type WindowControlKey = 'minimize' | 'maximize' | 'close' | 'drag';

export type IconName =
  | 'search'
  | 'add'
  | 'gear'
  | 'sort'
  | 'phone'
  | 'video'
  | 'more'
  | 'bolt'
  | 'image'
  | 'clip'
  | 'send'
  | 'chat'
  | 'down'
  | 'right'
  | 'close'
  | 'minimize'
  | 'maximize'
  | 'star'
  | 'face';

export interface MenuItem {
  label: string;
  onSelect: () => void;
  icon?: IconName | null;
}

export interface ModalConfig {
  title: string;
  submitLabel?: string;
  content: ReactNode;
  onSubmit: () => void | Promise<void>;
  onClose?: () => void;
}

export const statusLabel: Record<Presence, string> = {
  online: 'Çevrimiçi',
  offline: 'Çevrimdışı',
  busy: 'Meşgul',
  away: 'Uzakta',
};

export function lower(s: string): string {
  return s.toLocaleLowerCase('tr-TR');
}
