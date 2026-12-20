import { deriveWsUrl, loadNetworkSettings } from '../network';
import { getAccessToken, type ServerNotificationItem } from './api';

type NotificationWsFrame =
  | { type: 'notification:new'; notification: ServerNotificationItem }
  | { type: 'notification:unread_count'; unread_count: number };

export interface NotificationSocketHandlers {
  onNotification?: (item: ServerNotificationItem) => void;
  onUnreadCount?: (count: number) => void;
  onStatusChange?: (connected: boolean) => void;
}

function deriveNotificationWsUrl(): string {
  const cfg = loadNetworkSettings();
  const chatWs = cfg.wsUrl.trim() || deriveWsUrl(cfg.serverUrl);
  if (!chatWs) return '';
  if (chatWs.endsWith('/ws')) {
    return `${chatWs}/notifications`;
  }
  return `${chatWs.replace(/\/+$/, '')}/ws/notifications`;
}

/**
 * Separate WebSocket client dedicated to real-time notifications (`/ws/notifications`).
 */
export class NotificationSocketClient {
  private ws: WebSocket | null = null;
  private handlers: NotificationSocketHandlers = {};
  private manualClose = false;
  private reconnectTimer: number | undefined;
  private reconnectAttempt = 0;

  connect(handlers: NotificationSocketHandlers): void {
    this.handlers = handlers;
    this.manualClose = false;
    this.openSocket();
  }

  disconnect(): void {
    this.manualClose = true;
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.handlers.onStatusChange?.(false);
  }

  private openSocket(): void {
    const token = getAccessToken();
    if (!token) return;

    const baseWs = deriveNotificationWsUrl();
    if (!baseWs) return;

    const sep = baseWs.includes('?') ? '&' : '?';
    const url = `${baseWs}${sep}token=${encodeURIComponent(token)}`;

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempt = 0;
      this.handlers.onStatusChange?.(true);
    };

    ws.onmessage = (event) => {
      try {
        const frame = JSON.parse(String(event.data)) as NotificationWsFrame;
        if (frame.type === 'notification:new') {
          this.handlers.onNotification?.(frame.notification);
        } else if (frame.type === 'notification:unread_count') {
          this.handlers.onUnreadCount?.(frame.unread_count);
        }
      } catch {
        // Ignore malformed frames.
      }
    };

    ws.onclose = () => {
      this.handlers.onStatusChange?.(false);
      this.ws = null;
      if (this.manualClose) return;
      const cfg = loadNetworkSettings();
      if (!cfg.autoReconnect) return;
      const delay = Math.min(15000, 1000 * 2 ** this.reconnectAttempt);
      this.reconnectAttempt += 1;
      this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
    };

    ws.onerror = () => {
      ws.close();
    };
  }
}
