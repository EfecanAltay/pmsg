export type ConnectionMode = 'demo' | 'server';

export interface NetworkSettings {
  mode: ConnectionMode;
  serverUrl: string;
  wsUrl: string;
  e2ee: boolean;
  autoReconnect: boolean;
  timeoutMs: number;
}

const NETWORK_STORAGE_KEY = 'pmsg.network';

export const DEFAULT_NETWORK_SETTINGS: NetworkSettings = {
  mode: 'demo',
  serverUrl: 'http://127.0.0.1:8080',
  wsUrl: '',
  e2ee: true,
  autoReconnect: true,
  timeoutMs: 5000,
};

export function normalizeServerUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function deriveWsUrl(serverUrl: string): string {
  const clean = normalizeServerUrl(serverUrl);
  if (!clean) return '';
  if (clean.startsWith('https://')) {
    return `wss://${clean.slice('https://'.length)}/ws`;
  }
  if (clean.startsWith('http://')) {
    return `ws://${clean.slice('http://'.length)}/ws`;
  }
  return `${clean}/ws`;
}

export function loadNetworkSettings(): NetworkSettings {
  try {
    const raw = localStorage.getItem(NETWORK_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NETWORK_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<NetworkSettings>;
    return {
      mode: parsed.mode === 'server' ? 'server' : 'demo',
      serverUrl:
        typeof parsed.serverUrl === 'string' && parsed.serverUrl.trim()
          ? parsed.serverUrl.trim()
          : DEFAULT_NETWORK_SETTINGS.serverUrl,
      wsUrl: typeof parsed.wsUrl === 'string' ? parsed.wsUrl.trim() : '',
      e2ee: parsed.e2ee ?? DEFAULT_NETWORK_SETTINGS.e2ee,
      autoReconnect:
        parsed.autoReconnect ?? DEFAULT_NETWORK_SETTINGS.autoReconnect,
      timeoutMs:
        typeof parsed.timeoutMs === 'number' &&
        parsed.timeoutMs >= 1000 &&
        parsed.timeoutMs <= 60000
          ? parsed.timeoutMs
          : DEFAULT_NETWORK_SETTINGS.timeoutMs,
    };
  } catch {
    return { ...DEFAULT_NETWORK_SETTINGS };
  }
}

export function saveNetworkSettings(settings: NetworkSettings): NetworkSettings {
  const normalized: NetworkSettings = {
    ...settings,
    serverUrl:
      normalizeServerUrl(settings.serverUrl) ||
      DEFAULT_NETWORK_SETTINGS.serverUrl,
    wsUrl: settings.wsUrl.trim(),
    timeoutMs: Math.min(60000, Math.max(1000, Math.round(settings.timeoutMs))),
  };
  try {
    localStorage.setItem(NETWORK_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return normalized;
}

export async function testServerHealth(
  serverUrl: string,
  timeoutMs = 5000,
): Promise<{ ok: boolean; message: string }> {
  const base = normalizeServerUrl(serverUrl);
  if (!/^https?:\/\/.+/.test(base)) {
    return {
      ok: false,
      message: 'Sunucu adresi http:// veya https:// ile başlamalıdır.',
    };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/health`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        message: `Sunucu HTTP ${res.status} yanıtı döndürdü.`,
      };
    }
    const data = (await res.json()) as { status?: string; service?: string };
    return {
      ok: true,
      message: `Bağlantı başarılı: ${data.service ?? 'pmsg-server'} (${data.status ?? 'ok'})`,
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      message: isAbort
        ? `Bağlantı zaman aşımına uğradı (${timeoutMs} ms).`
        : `Sunucuya ulaşılamadı: ${String(err)}`,
    };
  } finally {
    window.clearTimeout(timer);
  }
}
