import { deriveWsUrl, loadNetworkSettings } from '../network';
import type { MessageStyle, Presence } from '../types';
import { getAccessToken, type ServerEncryptedMessage } from './api';

export type ServerWsEvent =
  | ({ type: 'chat:message' } & ServerEncryptedMessage)
  | { type: 'chat:typing'; sender_id: number; typing: boolean }
  | { type: 'presence:update'; user_id: number; status: Presence }
  | { type: 'error'; code: string; message: string };

export interface ChatSocketHandlers {
  onMessage?: (msg: ServerEncryptedMessage) => void;
  onTyping?: (senderId: number, typing: boolean) => void;
  onPresence?: (userId: number, status: Presence) => void;
  onError?: (message: string) => void;
  onStatusChange?: (connected: boolean) => void;
}

export class ChatSocketClient {
  private ws: WebSocket | null = null;
  private handlers: ChatSocketHandlers = {};
  private manualClose = false;
  private reconnectTimer: number | undefined;
  private reconnectAttempt = 0;

  connect(handlers: ChatSocketHandlers): void {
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

    const cfg = loadNetworkSettings();
    const baseWs = cfg.wsUrl.trim() || deriveWsUrl(cfg.serverUrl);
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
        const data = JSON.parse(String(event.data)) as ServerWsEvent;
        switch (data.type) {
          case 'chat:message':
            this.handlers.onMessage?.(data);
            break;
          case 'chat:typing':
            this.handlers.onTyping?.(data.sender_id, data.typing);
            break;
          case 'presence:update':
            this.handlers.onPresence?.(data.user_id, data.status);
            break;
          case 'error':
            this.handlers.onError?.(data.message);
            break;
        }
      } catch {
        // Ignore malformed server frames.
      }
    };

    ws.onclose = () => {
      this.handlers.onStatusChange?.(false);
      this.ws = null;
      if (this.manualClose) return;
      const latestCfg = loadNetworkSettings();
      if (!latestCfg.autoReconnect) return;
      const delay = Math.min(15000, 1000 * 2 ** this.reconnectAttempt);
      this.reconnectAttempt += 1;
      this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  private sendRaw(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  sendEncrypted(params: {
    receiver_id: number;
    ciphertext: string;
    iv: string;
    algorithm: string;
    sender_key_version: number;
    receiver_key_version: number;
    style: MessageStyle;
  }): boolean {
    return this.sendRaw({ type: 'chat:send', ...params });
  }

  sendNudge(receiverId: number): boolean {
    return this.sendRaw({ type: 'chat:nudge', receiver_id: receiverId });
  }

  sendTyping(receiverId: number, typing: boolean): boolean {
    return this.sendRaw({
      type: 'chat:typing',
      receiver_id: receiverId,
      typing,
    });
  }

  setPresence(status: Presence): boolean {
    return this.sendRaw({ type: 'presence:set', status });
  }
}
