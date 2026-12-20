import demoData from '../demo.json';
import type { Action, Session, UnlistenFn, WindowControlKey } from './types';

// The web preview uses a separate, in-memory adapter. Desktop state belongs to Rust.
const tauri = window.__TAURI__;
export const native = Boolean(tauri);
const current = tauri?.window.getCurrentWindow();

export const peerId: number | null = current?.label.startsWith('chat-')
  ? Number(current.label.slice(5))
  : null;

export const windowMode: 'guest' | 'server' =
  new URLSearchParams(window.location.search).get('mode') === 'server'
    ? 'server'
    : 'guest';

let demo: Session | null = null;

function ensureDemo(): Session {
  if (!demo) {
    demo = structuredClone(demoData as Session);
  }
  return demo;
}

export async function snapshot(): Promise<Session> {
  if (tauri) {
    return tauri.core.invoke<Session>('snapshot');
  }
  return structuredClone(ensureDemo());
}

export async function dispatch(action: Action): Promise<Session> {
  if (tauri) {
    return tauri.core.invoke<Session>('dispatch', { action });
  }
  const state = ensureDemo();
  switch (action.type) {
    case 'send':
      state.messages.push({
        mine: true,
        peer: action.peer,
        nudge: false,
        text: action.text,
        style: action.style,
        time: action.time,
      });
      break;
    case 'nudge':
      state.messages.push({
        mine: true,
        peer: action.peer,
        nudge: true,
        text: '',
        time: action.time,
      });
      break;
    case 'profile':
      state.me = {
        ...state.me,
        name: action.name,
        mood: action.mood,
        pic: action.pic,
      };
      break;
    case 'status':
      state.me = { ...state.me, status: action.status };
      break;
    case 'add': {
      const id = state.people.length + 1;
      state.people.push({
        id,
        name: action.name,
        favorite: action.favorite,
        pic: id % 9,
        mood: 'Çevrimdışı',
        status: 'offline',
      });
      break;
    }
    case 'favorite': {
      const person = state.people.find((c) => c.id === action.peer);
      if (!person) throw new Error('Kişi bulunamadı.');
      person.favorite = !person.favorite;
      break;
    }
    case 'settings':
      state.settings = action.settings;
      break;
    case 'clear':
      state.messages = state.messages.filter((m) => m.peer !== action.peer);
      break;
  }
  state.revision += 1;
  return structuredClone(state);
}

export async function openChat(
  peer: number,
  opts?: { name?: string; mode?: 'guest' | 'server' },
): Promise<void> {
  if (!tauri) return;
  await tauri.core.invoke('open_chat', {
    peer,
    name: opts?.name ?? null,
    mode: opts?.mode ?? null,
  });
}

export async function listen(
  fn: (revision: number) => void,
): Promise<UnlistenFn | void> {
  if (!tauri) return undefined;
  return tauri.event.listen<number>('pmsg-changed', (e) => fn(e.payload));
}

export async function nativeControl(key: WindowControlKey): Promise<void> {
  if (!current) return;
  switch (key) {
    case 'minimize':
      return current.minimize();
    case 'maximize':
      return current.toggleMaximize();
    case 'close':
      return current.close();
    case 'drag':
      return current.startDragging();
  }
}
