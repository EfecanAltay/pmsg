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
import { Conversation } from './screens/chat/Conversation';
import { Roster } from './screens/roster/Contacts';
import {
  loadNetworkSettings,
  saveNetworkSettings,
  type NetworkSettings,
} from './network';
import {
  dispatch,
  listen,
  native,
  nativeControl,
  openChat,
  peerId,
  snapshot,
} from './bridge';
import {
  createAddContactModal,
  createClearHistoryModal,
  createPersonInfoModal,
  createProfileModal,
  createSettingsModal,
  useFilePicker,
} from './forms';
import type { Action, Draft, ListFilter, Session } from './types';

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
const LOGIN_STORAGE_KEY = 'pmsg.login';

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

function displayNameFromIdentity(identity: string): string {
  const base = identity.includes('@') ? identity.split('@')[0] : identity;
  return base.trim().slice(0, 40);
}

function clock(): string {
  return new Date().toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function App() {
  const [savedLogin, setSavedLogin] = useState<
    Partial<LoginCredentials> | undefined
  >(() => loadSavedLogin());
  const [networkSettings, setNetworkSettings] = useState<NetworkSettings>(() =>
    loadNetworkSettings(),
  );
  const [signedIn, setSignedIn] = useState<boolean>(
    () =>
      peerId !== null ||
      Boolean(
        savedLogin?.autoSignIn && savedLogin?.identity && savedLogin?.password,
      ),
  );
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
  const postingRef = useRef(false);

  const showRoster = !peerId;
  const showChat = !native || peerId !== null;
  const selectedPeer = filter.selected;
  const activePerson =
    session?.people.find((p) => p.id === selectedPeer) ?? null;
  const activeDraft =
    selectedPeer !== null ? (drafts[selectedPeer] ?? EMPTY_DRAFT) : EMPTY_DRAFT;

  const pickFile = useFilePicker(setModal);

  const applySession = useCallback((next: Session) => {
    if (sessionRef.current && next.revision <= sessionRef.current.revision) {
      return;
    }
    sessionRef.current = next;
    document.documentElement.dataset.theme = next.settings.theme;
    setSession(next);
  }, []);

  const report = useCallback((error: unknown) => {
    overlayRef.current?.notice(String(error));
  }, []);

  const change = useCallback(
    async (action: Action) => {
      applySession(await dispatch(action));
    },
    [applySession],
  );

  useEffect(() => {
    document.body.className = native ? 'native' : 'preview';
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    async function start() {
      const stop = await listen(async (rev) => {
        if (cancelled) return;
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
    };
  }, [applySession, report]);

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
        await openChat(peer).catch(report);
        return;
      }
      setChatHidden(false);
      setTalking(true);
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [report],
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
            const current = loadSavedLogin();
            if (current?.autoSignIn) {
              const updated = { ...current, autoSignIn: false };
              try {
                localStorage.setItem(
                  LOGIN_STORAGE_KEY,
                  JSON.stringify(updated),
                );
              } catch {
                // Ignore storage errors.
              }
              setSavedLogin(updated);
            }
            setSignedIn(false);
          },
        },
      ]);
    },
    [change, handleOpenNetworkSettings, report, session],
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

  const handleSignIn = useCallback(
    async (creds: LoginCredentials) => {
      saveLoginPrefs(creds);
      setSavedLogin(creds.rememberMe ? creds : undefined);
      const current = sessionRef.current;
      if (current) {
        const nextName = displayNameFromIdentity(creds.identity);
        if (nextName && nextName !== current.me.name) {
          await change({
            type: 'profile',
            name: nextName,
            mood: current.me.mood,
            pic: current.me.pic,
          });
        }
        if (creds.status !== current.me.status) {
          await change({ type: 'status', status: creds.status });
        }
      }
      setSignedIn(true);
    },
    [change],
  );

  const handleLoginLink = useCallback(
    (action: 'forgot' | 'status' | 'register') => {
      if (action === 'status') {
        handleOpenNetworkSettings();
        return;
      }
      const messages = {
        forgot:
          'Yerel demo modunda şifre sıfırlama gerekmez; herhangi bir şifreyle giriş yapabilirsiniz.',
        register:
          'Yerel demo modunda yeni hesap oluşturmadan doğrudan giriş yapabilirsiniz.',
      };
      overlayRef.current?.notice(messages[action]);
    },
    [handleOpenNetworkSettings],
  );

  const handleListMenu = useCallback((anchor: HTMLButtonElement) => {
    overlayRef.current?.openMenu(anchor, [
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
  }, [filter.online, filter.sort]);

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
      createAddContactModal(async (action) => {
        setFilter((prev) => ({
          ...prev,
          query: '',
          online: false,
          folded: new Set<string>(),
        }));
        await change(action);
      }),
    );
  }, [change]);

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
              networkSummary={
                networkSettings.mode === 'server'
                  ? networkSettings.serverUrl.replace(/^https?:\/\//, '')
                  : 'Yerel Demo'
              }
              onSignIn={handleSignIn}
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
                title="Piko Messanger"
                hidden={rosterHidden}
                maximized={rosterMax}
                onControl={(key) => handleWindowControl('roster', key)}
              >
                <Roster
                  me={session.me}
                  people={session.people}
                  filter={filter}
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
                  onListMenu={handleListMenu}
                  onSettings={() =>
                    setModal(createSettingsModal(session.settings, change))
                  }
                />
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
