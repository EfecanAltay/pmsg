import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Overlay, PikoWindow, statusLabel } from '@pmsg/piko-ui';
import type {
  MessageStyle,
  ModalConfig,
  OverlayHandle,
  Presence,
  WindowControlKey,
} from '@pmsg/piko-ui';
import {
  LoginScreen,
  type LoginCredentials,
} from './screens/auth/LoginScreen';
import { createNetworkSettingsModal } from './screens/auth/NetworkSettingsModal';
import {
  createRegisterModal,
  type RegisterFormValues,
} from './screens/auth/RegisterModal';
import { Conversation } from './screens/chat/Conversation';
import { ContactRequestsScreen } from './screens/roster/ContactRequestsScreen';
import { Roster } from './screens/roster/Contacts';
import {
  loadNetworkSettings,
  saveNetworkSettings,
  type NetworkSettings,
} from './network';
import {
  authApi,
  chatApi,
  userApi,
  type ServerAuthResponse,
  type ServerContactItem,
  type ServerEncryptedMessage,
  type ServerPublicKeyResponse,
} from './services/api';
import {
  clearSharedKeyCache,
  decryptMessage,
  encryptMessage,
  ensureIdentityKeys,
  type ClientIdentityKeys,
} from './services/e2ee';
import { NotificationSocketClient } from './services/notifications';
import { ChatSocketClient } from './services/socket';
import {
  dispatch,
  listen,
  native,
  nativeControl,
  openChat,
  peerId,
  snapshot,
  windowMode,
} from './bridge';
import {
  createAddContactModal,
  createClearHistoryModal,
  createPersonInfoModal,
  createProfileModal,
  createSettingsModal,
  useFilePicker,
} from './forms';
import type {
  Action,
  Draft,
  ListFilter,
  Message,
  Person,
  Session,
  Settings,
} from './types';

const EMOJIS = [
  '😊',
  '😉',
  '😂',
  '😍',
  '😎',
  '😄',
  '😇',
  '😢',
  '😜',
  '😮',
  '🥳',
  '🤗',
  '🙃',
  '😴',
  '😅',
  '❤️',
  '👍',
  '🌹',
  '☕',
  '✨',
];

const TEXT_STYLES: Record<MessageStyle, string> = {
  normal: 'Normal',
  bold: 'Kalın',
  italic: 'İtalik',
  blue: 'Okyanus mavisi',
  purple: 'Mor',
};

const EMPTY_DRAFT: Draft = { text: '', style: 'normal' };
const DEFAULT_SETTINGS: Settings = {
  motion: true,
  timestamps: true,
  enter: true,
  theme: 'ocean',
};
const LOGIN_STORAGE_KEY = 'pmsg.login';

type ActiveSessionMode = 'guest' | 'server';

function loadSavedLogin(): Partial<LoginCredentials> | undefined {
  try {
    const raw = localStorage.getItem(LOGIN_STORAGE_KEY);
    if (!raw) return undefined;
    return JSON.parse(raw) as Partial<LoginCredentials>;
  } catch {
    return undefined;
  }
}

function saveLoginPrefs(creds: LoginCredentials): void {
  try {
    if (!creds.rememberMe) {
      localStorage.removeItem(LOGIN_STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      LOGIN_STORAGE_KEY,
      JSON.stringify({
        identity: creds.identity,
        password: creds.rememberPassword ? creds.password : '',
        status: creds.status,
        rememberMe: creds.rememberMe,
        rememberPassword: creds.rememberPassword,
        autoSignIn: creds.autoSignIn,
      }),
    );
  } catch {
    // Storage may be unavailable in restricted contexts.
  }
}

function clock(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function mapContactToPerson(c: ServerContactItem): Person {
  return {
    id: c.id,
    name: c.nickname || c.name,
    mood: c.mood,
    status: c.status,
    pic: c.pic,
    favorite: c.favorite,
  };
}

export function App() {
  const [savedLogin, setSavedLogin] = useState<
    Partial<LoginCredentials> | undefined
  >(() => loadSavedLogin());
  const [networkSettings, setNetworkSettings] = useState<NetworkSettings>(() =>
    loadNetworkSettings(),
  );
  const [sessionMode, setSessionMode] = useState<ActiveSessionMode>(
    () => windowMode,
  );
  const [rosterView, setRosterView] = useState<'contacts' | 'requests'>(
    'contacts',
  );
  const [pendingRequestCount, setPendingRequestCount] = useState(0);
  const [requestsRefreshSignal, setRequestsRefreshSignal] = useState(0);
  const [signedIn, setSignedIn] = useState<boolean>(() => peerId !== null);
  const [session, setSession] = useState<Session | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalConfig | null>(null);

  const [filter, setFilter] = useState<ListFilter>(() => ({
    folded: new Set(['Çevrimdışı']),
    query: '',
    selected: peerId ?? (native ? null : 1),
    sort: false,
    online: false,
  }));

  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [chatQuery, setChatQuery] = useState<string | null>(null);
  const [talking, setTalking] = useState(false);
  const [rosterHidden, setRosterHidden] = useState(false);
  const [chatHidden, setChatHidden] = useState(false);
  const [rosterMax, setRosterMax] = useState(false);
  const [chatMax, setChatMax] = useState(false);

  const workspaceRef = useRef<HTMLElement | null>(null);
  const overlayRef = useRef<OverlayHandle | null>(null);
  const chatSurfaceRef = useRef<HTMLElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);

  const sessionRef = useRef<Session | null>(null);
  const sessionModeRef = useRef<ActiveSessionMode>(windowMode);
  const postingRef = useRef(false);

  // Server mode runtime refs
  const socketRef = useRef<ChatSocketClient | null>(null);
  const notifySocketRef = useRef<NotificationSocketClient | null>(null);
  const myKeysRef = useRef<ClientIdentityKeys | null>(null);
  const myKeyVersionRef = useRef<number>(1);
  const peerKeysRef = useRef<Map<number, ServerPublicKeyResponse>>(new Map());
  const loadedHistoryPeersRef = useRef<Set<number>>(new Set());

  const showRoster = !peerId;
  const showChat = !native || peerId !== null;
  const selectedPeer = filter.selected;
  const activePerson =
    session?.people.find((p) => p.id === selectedPeer) ?? null;
  const activeDraft =
    selectedPeer !== null ? (drafts[selectedPeer] ?? EMPTY_DRAFT) : EMPTY_DRAFT;

  const pickFile = useFilePicker(setModal);

  const applySession = useCallback((next: Session, force = false) => {
    if (
      !force &&
      sessionRef.current &&
      next.revision <= sessionRef.current.revision
    ) {
      return;
    }
    sessionRef.current = next;
    document.documentElement.dataset.theme = next.settings.theme;
    setSession(next);
  }, []);

  const mutateServerSession = useCallback(
    (updater: (prev: Session) => Session) => {
      const prev = sessionRef.current;
      if (!prev) return;
      const next = updater(prev);
      const stamped = { ...next, revision: prev.revision + 1 };
      applySession(stamped, true);
    },
    [applySession],
  );

  const report = useCallback((error: unknown) => {
    overlayRef.current?.notice(String(error));
  }, []);

  const getPeerPublicKey = useCallback(
    async (targetPeerId: number): Promise<ServerPublicKeyResponse | null> => {
      const cached = peerKeysRef.current.get(targetPeerId);
      if (cached) return cached;
      try {
        const key = await userApi.getUserPublicKey(targetPeerId);
        peerKeysRef.current.set(targetPeerId, key);
        return key;
      } catch {
        return null;
      }
    },
    [],
  );

  const decryptServerMessage = useCallback(
    async (msg: ServerEncryptedMessage, myUserId: number): Promise<Message> => {
      const mine = msg.sender_id === myUserId;
      const otherPeerId = mine ? msg.receiver_id : msg.sender_id;
      let text = '';
      if (!msg.nudge) {
        const myKeys = myKeysRef.current;
        const peerKey = await getPeerPublicKey(otherPeerId);
        if (myKeys && peerKey && msg.ciphertext && msg.iv) {
          text = await decryptMessage(
            myKeys.privateKey,
            peerKey.public_key,
            msg.ciphertext,
            msg.iv,
          );
        } else {
          text = '[Şifreli mesaj — anahtar bekleniyor]';
        }
      }
      return {
        peer: otherPeerId,
        mine,
        text,
        time: clock(msg.created_at),
        nudge: msg.nudge,
        style: msg.style,
      };
    },
    [getPeerPublicKey],
  );

  const loadPeerHistory = useCallback(
    async (targetPeerId: number) => {
      if (
        sessionModeRef.current !== 'server' ||
        loadedHistoryPeersRef.current.has(targetPeerId)
      ) {
        return;
      }
      const myUserId = sessionRef.current?.me.id;
      if (!myUserId) return;
      loadedHistoryPeersRef.current.add(targetPeerId);
      try {
        const encrypted = await chatApi.listMessages(targetPeerId);
        const decrypted = await Promise.all(
          encrypted.map((m) => decryptServerMessage(m, myUserId)),
        );
        mutateServerSession((prev) => ({
          ...prev,
          messages: [
            ...prev.messages.filter((m) => m.peer !== targetPeerId),
            ...decrypted,
          ],
        }));
      } catch (err) {
        loadedHistoryPeersRef.current.delete(targetPeerId);
        report(err);
      }
    },
    [decryptServerMessage, mutateServerSession, report],
  );

  const bootServerSession = useCallback(
    async (authResp: ServerAuthResponse) => {
      const keys = await ensureIdentityKeys(authResp.user.id);
      myKeysRef.current = keys;
      try {
        const uploaded = await userApi.upsertMyKeys({
          public_key: keys.publicKeyB64,
        });
        myKeyVersionRef.current = uploaded.key_version;
      } catch (err) {
        report(`E2EE anahtar senkronizasyonu başarısız: ${String(err)}`);
      }

      const contacts = await userApi.listContacts();
      const people = contacts.map(mapContactToPerson);
      const firstPeer = people[0]?.id ?? null;

      try {
        const reqs = await userApi.listContactRequests();
        setPendingRequestCount(reqs.incoming.length);
      } catch {
        setPendingRequestCount(0);
      }
      setRosterView('contacts');

      peerKeysRef.current.clear();
      loadedHistoryPeersRef.current.clear();

      const nextSession: Session = {
        revision: 1,
        me: {
          id: authResp.user.id,
          name: authResp.user.name,
          mood: authResp.user.mood,
          status: authResp.user.status,
          pic: authResp.user.pic,
          favorite: false,
        },
        people,
        messages: [],
        settings: sessionRef.current?.settings ?? DEFAULT_SETTINGS,
      };

      sessionModeRef.current = 'server';
      setSessionMode('server');
      applySession(nextSession, true);
      setFilter((prev) => ({ ...prev, selected: firstPeer }));
      setSignedIn(true);

      socketRef.current?.disconnect();
      const sock = new ChatSocketClient();
      socketRef.current = sock;
      sock.connect({
        onMessage: async (encryptedMsg) => {
          const meId = sessionRef.current?.me.id;
          if (!meId) return;
          const decoded = await decryptServerMessage(encryptedMsg, meId);
          mutateServerSession((prev) => ({
            ...prev,
            messages: [...prev.messages, decoded],
          }));
        },
        onPresence: (userId, status) => {
          mutateServerSession((prev) => ({
            ...prev,
            me: prev.me.id === userId ? { ...prev.me, status } : prev.me,
            people: prev.people.map((p) =>
              p.id === userId ? { ...p, status } : p,
            ),
          }));
        },
        onError: (msg) => report(msg),
      });

      notifySocketRef.current?.disconnect();
      const notifySock = new NotificationSocketClient();
      notifySocketRef.current = notifySock;
      notifySock.connect({
        onNotification: async (item) => {
          overlayRef.current?.notice(`${item.title}: ${item.body}`);
          if (item.kind.startsWith('contact_request:')) {
            setRequestsRefreshSignal((v) => v + 1);
            try {
              const reqs = await userApi.listContactRequests();
              setPendingRequestCount(reqs.incoming.length);
            } catch {
              // Ignore transient errors.
            }
          }
          if (item.kind === 'contact_request:accepted') {
            try {
              const latest = await userApi.listContacts();
              mutateServerSession((prev) => ({
                ...prev,
                people: latest.map(mapContactToPerson),
              }));
            } catch {
              // Ignore transient refresh errors.
            }
          }
        },
      });

      if (firstPeer !== null) {
        await loadPeerHistory(firstPeer);
      }
    },
    [applySession, decryptServerMessage, loadPeerHistory, mutateServerSession, report],
  );

  const change = useCallback(
    async (action: Action) => {
      if (sessionModeRef.current === 'guest') {
        applySession(await dispatch(action));
        return;
      }

      const current = sessionRef.current;
      if (!current) return;

      switch (action.type) {
        case 'profile': {
          const updated = await userApi.updateMe({
            name: action.name,
            mood: action.mood,
            pic: action.pic,
          });
          mutateServerSession((prev) => ({
            ...prev,
            me: {
              ...prev.me,
              name: updated.name,
              mood: updated.mood,
              pic: updated.pic,
            },
          }));
          break;
        }
        case 'status': {
          const updated = await userApi.updateMe({ status: action.status });
          socketRef.current?.setPresence(updated.status);
          mutateServerSession((prev) => ({
            ...prev,
            me: { ...prev.me, status: updated.status },
          }));
          break;
        }
        case 'add': {
          const req = await userApi.sendContactRequest({
            identity: action.name,
            favorite: action.favorite,
          });
          setRequestsRefreshSignal((v) => v + 1);
          overlayRef.current?.notice(
            `${req.target.name} kullanıcısına arkadaşlık isteği gönderildi. Onaylandığında listenize eklenecek.`,
          );
          break;
        }
        case 'favorite': {
          const existing = current.people.find((p) => p.id === action.peer);
          if (!existing) return;
          const updated = await userApi.updateContact(action.peer, {
            favorite: !existing.favorite,
          });
          mutateServerSession((prev) => ({
            ...prev,
            people: prev.people.map((p) =>
              p.id === action.peer ? mapContactToPerson(updated) : p,
            ),
          }));
          break;
        }
        case 'clear': {
          await chatApi.clearMessages(action.peer);
          mutateServerSession((prev) => ({
            ...prev,
            messages: prev.messages.filter((m) => m.peer !== action.peer),
          }));
          break;
        }
        case 'settings': {
          mutateServerSession((prev) => ({
            ...prev,
            settings: action.settings,
          }));
          break;
        }
        case 'nudge': {
          const sent = socketRef.current?.sendNudge(action.peer);
          if (!sent) throw new Error('Sunucu soket bağlantısı açık değil.');
          break;
        }
        case 'send': {
          const myKeys = myKeysRef.current;
          if (!myKeys) {
            throw new Error('E2EE anahtarları henüz hazır değil.');
          }
          const peerKey = await getPeerPublicKey(action.peer);
          if (!peerKey) {
            throw new Error(
              'Karşı tarafın E2EE açık anahtarı bulunamadı. Kullanıcının en az bir kez giriş yapması gerekir.',
            );
          }
          const enc = await encryptMessage(
            myKeys.privateKey,
            peerKey.public_key,
            action.text,
          );
          const sent = socketRef.current?.sendEncrypted({
            receiver_id: action.peer,
            ciphertext: enc.ciphertext,
            iv: enc.iv,
            algorithm: enc.algorithm,
            sender_key_version: myKeyVersionRef.current,
            receiver_key_version: peerKey.key_version,
            style: action.style,
          });
          if (!sent) throw new Error('Sunucu soket bağlantısı açık değil.');
          break;
        }
      }
    },
    [applySession, getPeerPublicKey, mutateServerSession],
  );

  useEffect(() => {
    document.body.className = native ? 'native' : 'preview';
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    async function start() {
      if (peerId !== null && windowMode === 'server') {
        const [me, contacts] = await Promise.all([
          userApi.getMe(),
          userApi.listContacts(),
        ]);
        if (cancelled) return;
        const keys = await ensureIdentityKeys(me.id);
        myKeysRef.current = keys;
        let people = contacts.map(mapContactToPerson);
        if (!people.some((p) => p.id === peerId)) {
          const peer = await userApi.getPublicUser(peerId);
          people = [
            ...people,
            {
              id: peer.id,
              name: peer.name,
              mood: peer.mood,
              status: peer.status,
              pic: peer.pic,
              favorite: false,
            },
          ];
        }
        const serverSession: Session = {
          revision: 1,
          me: {
            id: me.id,
            name: me.name,
            mood: me.mood,
            status: me.status,
            pic: me.pic,
            favorite: false,
          },
          people,
          messages: [],
          settings: DEFAULT_SETTINGS,
        };
        sessionModeRef.current = 'server';
        setSessionMode('server');
        applySession(serverSession, true);

        const sock = new ChatSocketClient();
        socketRef.current = sock;
        sock.connect({
          onMessage: async (encryptedMsg) => {
            const meId = sessionRef.current?.me.id;
            if (!meId) return;
            const decoded = await decryptServerMessage(encryptedMsg, meId);
            mutateServerSession((prev) => ({
              ...prev,
              messages: [...prev.messages, decoded],
            }));
          },
          onPresence: (userId, status) => {
            mutateServerSession((prev) => ({
              ...prev,
              me: prev.me.id === userId ? { ...prev.me, status } : prev.me,
              people: prev.people.map((p) =>
                p.id === userId ? { ...p, status } : p,
              ),
            }));
          },
          onError: (msg) => report(msg),
        });

        await loadPeerHistory(peerId);
        return;
      }

      const stop = await listen(async (rev) => {
        if (cancelled || sessionModeRef.current !== 'guest') return;
        if (rev > (sessionRef.current?.revision ?? -1)) {
          try {
            applySession(await snapshot());
          } catch (err) {
            report(err);
          }
        }
      });
      if (typeof stop === 'function') unlisten = stop;
      const initial = await snapshot();
      if (!cancelled) applySession(initial);
    }

    start().catch((err) => {
      if (!cancelled) setBootError(`Piko başlatılamadı. ${String(err)}`);
    });

    return () => {
      cancelled = true;
      unlisten?.();
      socketRef.current?.disconnect();
      notifySocketRef.current?.disconnect();
    };
  }, [
    applySession,
    decryptServerMessage,
    loadPeerHistory,
    mutateServerSession,
    report,
  ]);

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace || !native) return;

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        !target?.closest('p-titlebar') ||
        target.closest('button') ||
        e.button !== 0
      ) {
        return;
      }
      e.preventDefault();
      nativeControl(e.detail === 2 ? 'maximize' : 'drag').catch(report);
    };

    workspace.addEventListener('mousedown', handleMouseDown);
    return () => workspace.removeEventListener('mousedown', handleMouseDown);
  }, [report]);

  const updateDraft = useCallback(
    (peer: number, updater: (prev: Draft) => Draft) => {
      setDrafts((prev) => ({
        ...prev,
        [peer]: updater(prev[peer] ?? EMPTY_DRAFT),
      }));
    },
    [],
  );

  const handleOpenPeer = useCallback(
    async (peer: number) => {
      setFilter((prev) => ({ ...prev, selected: peer }));
      setChatQuery(null);
      if (native) {
        const target = sessionRef.current?.people.find((p) => p.id === peer);
        await openChat(peer, {
          name: target?.name,
          mode: sessionModeRef.current,
        }).catch(report);
        return;
      }
      setChatHidden(false);
      setTalking(true);
      if (sessionModeRef.current === 'server') {
        await loadPeerHistory(peer);
      }
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [loadPeerHistory, report],
  );

  const handleFold = useCallback((name: string) => {
    setFilter((prev) => {
      const nextFolded = new Set(prev.folded);
      if (nextFolded.has(name)) nextFolded.delete(name);
      else nextFolded.add(name);
      return { ...prev, folded: nextFolded };
    });
  }, []);

  const handlePost = useCallback(
    async (nudge: boolean) => {
      if (selectedPeer === null) return;
      const currentDraft = drafts[selectedPeer] ?? EMPTY_DRAFT;
      const text = currentDraft.text.trim();
      const sentText = currentDraft.text;
      if (postingRef.current || (!nudge && !text)) return;

      postingRef.current = true;
      try {
        await change(
          nudge
            ? { type: 'nudge', peer: selectedPeer, time: clock() }
            : {
                type: 'send',
                peer: selectedPeer,
                text,
                style: currentDraft.style,
                time: clock(),
              },
        );
        if (!nudge) {
          setDrafts((prev) => {
            const latest = prev[selectedPeer] ?? EMPTY_DRAFT;
            if (latest.text !== sentText) return prev;
            return { ...prev, [selectedPeer]: { ...latest, text: '' } };
          });
        }
        textareaRef.current?.focus();
        if (
          nudge &&
          sessionRef.current?.settings.motion &&
          !matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
          chatSurfaceRef.current?.animate(
            [0, -6, 5, -5, 4, -3, 2, 0].map((n) => ({
              transform: `translate(${n}px,${n / 2}px)`,
            })),
            380,
          );
        }
      } catch (err) {
        report(err);
      } finally {
        postingRef.current = false;
      }
    },
    [change, drafts, report, selectedPeer],
  );

  const handleToggleFind = useCallback(() => {
    setChatQuery((prev) => {
      const next = prev === null ? '' : null;
      requestAnimationFrame(() => {
        if (next === null) textareaRef.current?.focus();
        else findInputRef.current?.focus();
      });
      return next;
    });
  }, []);

  const handleWindowControl = useCallback(
    (which: 'roster' | 'chat', key: WindowControlKey) => {
      if (native) {
        nativeControl(key).catch(report);
        return;
      }
      if (key === 'maximize') {
        if (which === 'roster') setRosterMax((v) => !v);
        else setChatMax((v) => !v);
        return;
      }
      if (which === 'roster') setRosterMax(false);
      else setChatMax(false);
      if (matchMedia('(max-width:760px)').matches) {
        setTalking((v) => !v);
        return;
      }
      if (which === 'roster') setRosterHidden(true);
      else setChatHidden(true);
    },
    [report],
  );

  const handleOpenNetworkSettings = useCallback(() => {
    setModal(
      createNetworkSettingsModal(networkSettings, (next) => {
        const saved = saveNetworkSettings(next);
        setNetworkSettings(saved);
        overlayRef.current?.notice('Piko Ağ Hizmeti ayarları kaydedildi.');
      }),
    );
  }, [networkSettings]);

  const handleSignOut = useCallback(async () => {
    if (sessionModeRef.current === 'server') {
      socketRef.current?.disconnect();
      socketRef.current = null;
      notifySocketRef.current?.disconnect();
      notifySocketRef.current = null;
      clearSharedKeyCache();
      peerKeysRef.current.clear();
      loadedHistoryPeersRef.current.clear();
      try {
        await authApi.logout();
      } catch {
        // Ignore network errors during logout.
      }
      sessionModeRef.current = 'guest';
      setSessionMode('guest');
      setRosterView('contacts');
      setPendingRequestCount(0);
      try {
        applySession(await snapshot(), true);
      } catch {
        // Ignore snapshot errors.
      }
    }

    const current = loadSavedLogin();
    if (current?.autoSignIn) {
      const updated = { ...current, autoSignIn: false };
      try {
        localStorage.setItem(LOGIN_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage errors.
      }
      setSavedLogin(updated);
    }
    setSignedIn(false);
  }, [applySession]);

  const handleStatusMenu = useCallback(
    (anchor: HTMLButtonElement) => {
      if (!session) return;
      overlayRef.current?.openMenu(anchor, [
        ...(Object.entries(statusLabel) as [Presence, string][]).map(
          ([status, label]) => ({
            label,
            icon: session.me.status === status ? ('star' as const) : null,
            onSelect: () => {
              change({ type: 'status', status }).catch(report);
            },
          }),
        ),
        {
          label: 'Piko Ağ Hizmeti',
          icon: 'gear',
          onSelect: handleOpenNetworkSettings,
        },
        {
          label: 'Oturumu kapat',
          icon: 'close',
          onSelect: () => {
            handleSignOut().catch(report);
          },
        },
      ]);
    },
    [change, handleOpenNetworkSettings, handleSignOut, report, session],
  );

  const handleLoginStatusMenu = useCallback(
    (
      anchor: HTMLButtonElement,
      currentStatus: Presence,
      onSelect: (status: Presence) => void,
    ) => {
      overlayRef.current?.openMenu(
        anchor,
        (Object.entries(statusLabel) as [Presence, string][]).map(
          ([status, label]) => ({
            label,
            icon: currentStatus === status ? ('star' as const) : null,
            onSelect: () => onSelect(status),
          }),
        ),
      );
    },
    [],
  );

  const handleGuestSignIn = useCallback(async () => {
    sessionModeRef.current = 'guest';
    setSessionMode('guest');
    try {
      const demoSession = await snapshot();
      applySession(demoSession, true);
      setFilter((prev) => ({
        ...prev,
        selected: demoSession.people[0]?.id ?? null,
      }));
      setSignedIn(true);
    } catch (err) {
      report(err);
    }
  }, [applySession, report]);

  const handleSignIn = useCallback(
    async (creds: LoginCredentials) => {
      saveLoginPrefs(creds);
      setSavedLogin(creds.rememberMe ? creds : undefined);

      const authResp = await authApi.login({
        identity: creds.identity,
        password: creds.password,
        status: creds.status,
      });
      await bootServerSession(authResp);
    },
    [bootServerSession],
  );

  const handleRegisterSubmit = useCallback(
    async (values: RegisterFormValues) => {
      const authResp = await authApi.register(values);
      await bootServerSession(authResp);
      overlayRef.current?.notice('Hesap oluşturuldu ve oturum açıldı.');
    },
    [bootServerSession],
  );

  const handleLoginLink = useCallback(
    (action: 'forgot' | 'status' | 'register') => {
      if (action === 'status') {
        handleOpenNetworkSettings();
        return;
      }
      if (action === 'register') {
        setModal(createRegisterModal(handleRegisterSubmit));
        return;
      }
      overlayRef.current?.notice(
        'Şifre sıfırlama için sunucu yöneticinize başvurun veya "Demo olarak gir" ile test edin.',
      );
    },
    [handleOpenNetworkSettings, handleRegisterSubmit],
  );

  const handleOpenRequests = useCallback(() => {
    setRosterView('requests');
    setRequestsRefreshSignal((v) => v + 1);
  }, []);

  const handleListMenu = useCallback(
    (anchor: HTMLButtonElement) => {
      overlayRef.current?.openMenu(anchor, [
        ...(sessionMode === 'server'
          ? [
              {
                label: 'Arkadaşlık istekleri',
                icon: 'add' as const,
                onSelect: handleOpenRequests,
              },
            ]
          : []),
        {
          label: filter.online
            ? 'Çevrimdışı kişileri göster'
            : 'Çevrimdışı kişileri gizle',
          onSelect: () =>
            setFilter((prev) => ({ ...prev, online: !prev.online })),
        },
        {
          label: filter.sort ? 'Varsayılan sıralama' : 'Ada göre sırala',
          onSelect: () => setFilter((prev) => ({ ...prev, sort: !prev.sort })),
        },
        {
          label: 'Tüm grupları aç',
          onSelect: () =>
            setFilter((prev) => ({ ...prev, folded: new Set<string>() })),
        },
      ]);
    },
    [filter.online, filter.sort, handleOpenRequests, sessionMode],
  );

  const handleEmojiMenu = useCallback(
    (anchor: HTMLButtonElement) => {
      if (selectedPeer === null) return;
      overlayRef.current?.openMenu(
        anchor,
        EMOJIS.map((emoji) => ({
          label: emoji,
          onSelect: () => {
            const field = textareaRef.current;
            if (!field || field.value.length + emoji.length > 4000) return;
            const start = field.selectionStart ?? field.value.length;
            const end = field.selectionEnd ?? field.value.length;
            const nextText =
              field.value.slice(0, start) + emoji + field.value.slice(end);
            updateDraft(selectedPeer, (prev) => ({ ...prev, text: nextText }));
            requestAnimationFrame(() => {
              field.focus();
              const caret = start + emoji.length;
              field.setSelectionRange(caret, caret);
            });
          },
        })),
        true,
      );
    },
    [selectedPeer, updateDraft],
  );

  const handleFormatMenu = useCallback(
    (anchor: HTMLButtonElement) => {
      if (selectedPeer === null) return;
      overlayRef.current?.openMenu(
        anchor,
        (Object.entries(TEXT_STYLES) as [MessageStyle, string][]).map(
          ([style, label]) => ({
            label,
            onSelect: () => {
              updateDraft(selectedPeer, (prev) => ({ ...prev, style }));
              textareaRef.current?.focus();
            },
          }),
        ),
        true,
      );
    },
    [selectedPeer, updateDraft],
  );

  const handleChatMenu = useCallback(
    (anchor: HTMLButtonElement) => {
      if (!activePerson) return;
      overlayRef.current?.openMenu(anchor, [
        {
          label: 'Kişi bilgileri',
          icon: 'chat',
          onSelect: () => setModal(createPersonInfoModal(activePerson)),
        },
        {
          label: activePerson.favorite
            ? 'Favorilerden çıkar'
            : 'Favorilere ekle',
          icon: 'star',
          onSelect: () => {
            change({ type: 'favorite', peer: activePerson.id }).catch(report);
          },
        },
        {
          label: 'Mesajlarda ara',
          icon: 'search',
          onSelect: handleToggleFind,
        },
        {
          label: 'Geçmişi temizle',
          icon: 'close',
          onSelect: () =>
            setModal(createClearHistoryModal(activePerson, change)),
        },
      ]);
    },
    [activePerson, change, handleToggleFind, report],
  );

  const handleOpenAddContact = useCallback(() => {
    setModal(
      createAddContactModal(
        async (action) => {
          setFilter((prev) => ({
            ...prev,
            query: '',
            online: false,
            folded: new Set<string>(),
          }));
          await change(action);
        },
        sessionMode === 'server',
      ),
    );
  }, [change, sessionMode]);

  const showLogin = !signedIn && !peerId;
  const workspaceClass = [
    talking ? 'talking' : '',
    showLogin ? 'auth-only' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <main
        id="workspace"
        ref={workspaceRef}
        className={workspaceClass || undefined}
      >
        {bootError ? (
          bootError
        ) : showLogin ? (
          <PikoWindow
            id="login"
            title="Piko Messanger"
            hidden={rosterHidden}
            maximized={rosterMax}
            onControl={(key) => handleWindowControl('roster', key)}
          >
            <LoginScreen
              initialValues={savedLogin}
              networkSummary={networkSettings.serverUrl.replace(
                /^https?:\/\//,
                '',
              )}
              onSignIn={handleSignIn}
              onGuestSignIn={handleGuestSignIn}
              onStatusMenu={handleLoginStatusMenu}
              onOpenNetworkSettings={handleOpenNetworkSettings}
              onLinkClick={handleLoginLink}
            />
          </PikoWindow>
        ) : (
          <>
            {showRoster && session && (
              <PikoWindow
                id="roster"
                title={
                  rosterView === 'requests'
                    ? 'Arkadaşlık İstekleri'
                    : sessionMode === 'guest'
                      ? 'Piko Messanger · Demo'
                      : 'Piko Messanger'
                }
                hidden={rosterHidden}
                maximized={rosterMax}
                onControl={(key) => handleWindowControl('roster', key)}
              >
                {rosterView === 'requests' && sessionMode === 'server' ? (
                  <ContactRequestsScreen
                    refreshSignal={requestsRefreshSignal}
                    onBack={() => setRosterView('contacts')}
                    onAddContact={handleOpenAddContact}
                    onAccepted={(added) => {
                      mutateServerSession((prev) => ({
                        ...prev,
                        people: prev.people.some((p) => p.id === added.id)
                          ? prev.people
                          : [...prev.people, mapContactToPerson(added)],
                      }));
                    }}
                    onCountsChange={setPendingRequestCount}
                    onNotice={(msg) => overlayRef.current?.notice(msg)}
                  />
                ) : (
                  <Roster
                    me={session.me}
                    people={session.people}
                    filter={filter}
                    pendingRequestCount={pendingRequestCount}
                    onQueryChange={(query) =>
                      setFilter((prev) => ({ ...prev, query }))
                    }
                    onFold={handleFold}
                    onOpen={handleOpenPeer}
                    onEditProfile={() =>
                      setModal(createProfileModal(session.me, change))
                    }
                    onStatusMenu={handleStatusMenu}
                    onAddContact={handleOpenAddContact}
                    onOpenRequests={
                      sessionMode === 'server' ? handleOpenRequests : undefined
                    }
                    onListMenu={handleListMenu}
                    onSettings={() =>
                      setModal(createSettingsModal(session.settings, change))
                    }
                  />
                )}
              </PikoWindow>
            )}

            {showChat && session && activePerson && (
              <PikoWindow
                id="chat"
                title={`${activePerson.name} ile sohbet`}
                hidden={chatHidden}
                maximized={chatMax}
                surfaceRef={chatSurfaceRef}
                onControl={(key) => handleWindowControl('chat', key)}
              >
                <Conversation
                  ref={textareaRef}
                  searchInputRef={findInputRef}
                  me={session.me}
                  person={activePerson}
                  messages={session.messages}
                  settings={session.settings}
                  draft={activeDraft}
                  query={chatQuery}
                  onQueryChange={(q) => setChatQuery(q)}
                  onToggleFind={handleToggleFind}
                  onTextChange={(text) => {
                    if (selectedPeer !== null) {
                      updateDraft(selectedPeer, (prev) => ({ ...prev, text }));
                    }
                  }}
                  onSend={() => handlePost(false)}
                  onNudge={() => handlePost(true)}
                  onEmoji={handleEmojiMenu}
                  onFormat={handleFormatMenu}
                  onFile={pickFile}
                  onPreviewFeature={(feature) =>
                    overlayRef.current?.notice(
                      `${feature} bu yerel sürümde bağlı değil.`,
                    )
                  }
                  onChatMenu={handleChatMenu}
                  onPersonInfo={() =>
                    setModal(createPersonInfoModal(activePerson))
                  }
                  onEditProfile={() =>
                    setModal(createProfileModal(session.me, change))
                  }
                />
              </PikoWindow>
            )}

            {!native && showRoster && rosterHidden && (
              <Button
                className="restore roster"
                onClick={() => setRosterHidden(false)}
              >
                Kişiler
              </Button>
            )}
            {!native && showChat && chatHidden && (
              <Button
                className="restore chat"
                onClick={() => setChatHidden(false)}
              >
                Sohbet
              </Button>
            )}
          </>
        )}
      </main>
      <Overlay
        ref={overlayRef}
        modal={modal}
        onCloseModal={() => setModal(null)}
      />
    </>
  );
}
