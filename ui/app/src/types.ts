import type {
  Draft,
  ListFilter,
  Message,
  MessageStyle,
  Person,
  Presence,
  Settings,
  Theme,
} from '@pmsg/piko-ui';

export type {
  Draft,
  ListFilter,
  Message,
  MessageStyle,
  Person,
  Presence,
  Settings,
  Theme,
};

export interface Session {
  revision: number;
  me: Person;
  people: Person[];
  messages: Message[];
  settings: Settings;
}

export type Action =
  | { type: 'send'; peer: number; text: string; time: string; style: MessageStyle }
  | { type: 'nudge'; peer: number; time: string }
  | { type: 'profile'; name: string; mood: string; pic: number }
  | { type: 'status'; status: Presence }
  | { type: 'add'; name: string; favorite: boolean }
  | { type: 'favorite'; peer: number }
  | { type: 'clear'; peer: number }
  | { type: 'settings'; settings: Settings };

export type WindowControlKey = 'minimize' | 'maximize' | 'close' | 'drag';

export type UnlistenFn = () => void;

export interface TauriWindow {
  label: string;
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  startDragging(): Promise<void>;
}

export interface TauriGlobal {
  window: {
    getCurrentWindow(): TauriWindow;
  };
  core: {
    invoke<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  };
  event: {
    listen<T = unknown>(
      event: string,
      handler: (event: { payload: T }) => void,
    ): Promise<UnlistenFn | void>;
  };
}

declare global {
  interface Window {
    __TAURI__?: TauriGlobal;
  }
}
