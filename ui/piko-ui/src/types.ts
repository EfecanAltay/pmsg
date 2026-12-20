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

export interface Person {
  id: number;
  name: string;
  mood: string;
  status: Presence;
  pic: number;
  favorite: boolean;
}

export interface Message {
  peer: number;
  mine: boolean;
  text: string;
  time: string;
  nudge?: boolean;
  style?: MessageStyle;
}

export interface Settings {
  timestamps: boolean;
  motion: boolean;
  enter: boolean;
  theme: Theme;
}

export interface Draft {
  text: string;
  style: MessageStyle;
}

export interface ListFilter {
  folded: ReadonlySet<string>;
  query: string;
  selected: number | null;
  sort: boolean;
  online: boolean;
}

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
