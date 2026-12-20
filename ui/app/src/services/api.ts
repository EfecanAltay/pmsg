import {
  loadNetworkSettings,
  normalizeServerUrl,
  type NetworkSettings,
} from '../network';
import type { MessageStyle, Presence } from '../types';

export interface ServerUserProfile {
  id: number;
  email: string;
  username: string;
  name: string;
  mood: string;
  status: Presence;
  pic: number;
}

export interface ServerPublicUser {
  id: number;
  username: string;
  name: string;
  mood: string;
  status: Presence;
  pic: number;
}

export interface ServerContactItem extends ServerPublicUser {
  favorite: boolean;
  nickname: string | null;
}

export interface ServerContactRequest {
  id: number;
  requester: ServerPublicUser;
  target: ServerPublicUser;
  favorite: boolean;
  nickname: string | null;
  status: string;
  created_at: string;
}

export interface ServerContactRequestList {
  incoming: ServerContactRequest[];
  outgoing: ServerContactRequest[];
}

export interface ServerNotificationItem {
  id: number;
  kind: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface ServerNotificationList {
  unread_count: number;
  items: ServerNotificationItem[];
}

export interface ServerAuthResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: ServerUserProfile;
}

export interface ServerTokenPair {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

export interface ServerPublicKeyResponse {
  user_id: number;
  public_key: string;
  fingerprint: string;
  key_version: number;
}

export interface ServerKeyBackupResponse {
  public_key: string;
  fingerprint: string;
  key_version: number;
  encrypted_private_key: string | null;
  key_salt: string | null;
  key_iv: string | null;
}

export interface ServerEncryptedMessage {
  id: number;
  sender_id: number;
  receiver_id: number;
  ciphertext: string;
  iv: string;
  algorithm: string;
  sender_key_version: number;
  receiver_key_version: number;
  nudge: boolean;
  style: MessageStyle;
  created_at: string;
}

export interface RegisterPayload {
  email: string;
  username: string;
  name: string;
  password: string;
  keys?: {
    public_key: string;
    encrypted_private_key?: string;
    key_salt?: string;
    key_iv?: string;
  };
}

export interface LoginPayload {
  identity: string;
  password: string;
  status?: Presence;
}

interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

const TOKEN_STORAGE_KEY = 'pmsg.tokens';

let activeTokens: StoredTokens | null = loadStoredTokens();

function loadStoredTokens(): StoredTokens | null {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredTokens>;
    if (parsed.accessToken && parsed.refreshToken) {
      return {
        accessToken: parsed.accessToken,
        refreshToken: parsed.refreshToken,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function getAccessToken(): string | null {
  return activeTokens?.accessToken ?? null;
}

export function getRefreshToken(): string | null {
  return activeTokens?.refreshToken ?? null;
}

export function setAuthTokens(accessToken: string, refreshToken: string): void {
  activeTokens = { accessToken, refreshToken };
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(activeTokens));
  } catch {
    // Ignore storage restrictions.
  }
}

export function clearAuthTokens(): void {
  activeTokens = null;
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions.
  }
}

function getBaseUrl(settings?: NetworkSettings): string {
  const cfg = settings ?? loadNetworkSettings();
  return normalizeServerUrl(cfg.serverUrl);
}

interface ApiErrorShape {
  error?: { code?: string; message?: string };
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as ApiErrorShape;
    if (body?.error?.message) return body.error.message;
  } catch {
    // Fallback to HTTP status text.
  }
  return `Sunucu hatası (HTTP ${res.status})`;
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean; retry?: boolean } = {},
): Promise<T> {
  const { auth = true, retry = true, headers, ...init } = options;
  const cfg = loadNetworkSettings();
  const baseUrl = getBaseUrl(cfg);

  const reqHeaders = new Headers(headers);
  if (init.body && !reqHeaders.has('Content-Type')) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  if (auth && activeTokens?.accessToken) {
    reqHeaders.set('Authorization', `Bearer ${activeTokens.accessToken}`);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), cfg.timeoutMs);

  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: reqHeaders,
      signal: controller.signal,
    });
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    throw new Error(
      isAbort
        ? `Sunucu yanıt vermedi (${cfg.timeoutMs} ms).`
        : `Sunucuya bağlanılamadı (${baseUrl}).`,
    );
  } finally {
    window.clearTimeout(timer);
  }

  if (res.status === 401 && auth && retry && activeTokens?.refreshToken) {
    const refreshed = await tryRefreshTokens(baseUrl);
    if (refreshed) {
      return request<T>(path, { ...options, retry: false });
    }
  }

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

async function tryRefreshTokens(baseUrl: string): Promise<boolean> {
  if (!activeTokens?.refreshToken) return false;
  try {
    const res = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: activeTokens.refreshToken }),
    });
    if (!res.ok) {
      clearAuthTokens();
      return false;
    }
    const pair = (await res.json()) as ServerTokenPair;
    setAuthTokens(pair.access_token, pair.refresh_token);
    return true;
  } catch {
    return false;
  }
}

export const authApi = {
  async register(payload: RegisterPayload): Promise<ServerAuthResponse> {
    const res = await request<ServerAuthResponse>('/api/auth/register', {
      method: 'POST',
      auth: false,
      body: JSON.stringify(payload),
    });
    setAuthTokens(res.access_token, res.refresh_token);
    return res;
  },

  async login(payload: LoginPayload): Promise<ServerAuthResponse> {
    const res = await request<ServerAuthResponse>('/api/auth/login', {
      method: 'POST',
      auth: false,
      body: JSON.stringify(payload),
    });
    setAuthTokens(res.access_token, res.refresh_token);
    return res;
  },

  async logout(): Promise<void> {
    const refreshToken = getRefreshToken();
    try {
      await request<void>('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
    } finally {
      clearAuthTokens();
    }
  },
};

export const userApi = {
  getMe(): Promise<ServerUserProfile> {
    return request<ServerUserProfile>('/api/users/me');
  },

  updateMe(patch: {
    name?: string;
    mood?: string;
    pic?: number;
    status?: Presence;
  }): Promise<ServerUserProfile> {
    return request<ServerUserProfile>('/api/users/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteMe(): Promise<void> {
    return request<void>('/api/users/me', { method: 'DELETE' });
  },

  searchUsers(q: string): Promise<ServerPublicUser[]> {
    return request<ServerPublicUser[]>(
      `/api/users/search?q=${encodeURIComponent(q)}`,
    );
  },

  getPublicUser(id: number): Promise<ServerPublicUser> {
    return request<ServerPublicUser>(`/api/users/${id}`);
  },

  listContacts(): Promise<ServerContactItem[]> {
    return request<ServerContactItem[]>('/api/users/contacts');
  },

  sendContactRequest(payload: {
    peer_id?: number;
    identity?: string;
    favorite?: boolean;
    nickname?: string;
  }): Promise<ServerContactRequest> {
    return request<ServerContactRequest>('/api/users/contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listContactRequests(): Promise<ServerContactRequestList> {
    return request<ServerContactRequestList>('/api/users/contact-requests');
  },

  acceptContactRequest(requestId: number): Promise<ServerContactItem> {
    return request<ServerContactItem>(
      `/api/users/contact-requests/${requestId}/accept`,
      { method: 'POST' },
    );
  },

  rejectContactRequest(requestId: number): Promise<void> {
    return request<void>(`/api/users/contact-requests/${requestId}/reject`, {
      method: 'POST',
    });
  },

  updateContact(
    peerId: number,
    patch: { favorite?: boolean; nickname?: string },
  ): Promise<ServerContactItem> {
    return request<ServerContactItem>(`/api/users/contacts/${peerId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  removeContact(peerId: number): Promise<void> {
    return request<void>(`/api/users/contacts/${peerId}`, {
      method: 'DELETE',
    });
  },

  upsertMyKeys(payload: {
    public_key: string;
    encrypted_private_key?: string;
    key_salt?: string;
    key_iv?: string;
  }): Promise<ServerPublicKeyResponse> {
    return request<ServerPublicKeyResponse>('/api/users/me/keys', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  getMyKeyBackup(): Promise<ServerKeyBackupResponse> {
    return request<ServerKeyBackupResponse>('/api/users/me/key-backup');
  },

  getUserPublicKey(id: number): Promise<ServerPublicKeyResponse> {
    return request<ServerPublicKeyResponse>(`/api/users/${id}/keys`);
  },
};

export const chatApi = {
  listMessages(
    peerId: number,
    beforeId?: number,
    limit = 50,
  ): Promise<ServerEncryptedMessage[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (beforeId !== undefined) params.set('before_id', String(beforeId));
    return request<ServerEncryptedMessage[]>(
      `/api/chat/messages/${peerId}?${params.toString()}`,
    );
  },

  clearMessages(peerId: number): Promise<void> {
    return request<void>(`/api/chat/messages/${peerId}`, {
      method: 'DELETE',
    });
  },
};

export const notificationApi = {
  list(): Promise<ServerNotificationList> {
    return request<ServerNotificationList>('/api/notifications');
  },

  markRead(id: number): Promise<void> {
    return request<void>(`/api/notifications/${id}/read`, {
      method: 'PATCH',
    });
  },

  markAllRead(): Promise<void> {
    return request<void>('/api/notifications/read-all', {
      method: 'POST',
    });
  },
};
