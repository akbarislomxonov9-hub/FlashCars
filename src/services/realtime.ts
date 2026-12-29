import type { ServerToClientEvent } from '../shared/types';

export class RealtimeClient {
  private ws: WebSocket | null = null;
  private url: string;
  private playerId: string;
  private playerName: string;
  private onEvent: (ev: ServerToClientEvent) => void;
  private onStatus: (connected: boolean) => void;
  private reconnectTimer: number | null = null;
  private closedManually = false;

  constructor(
    playerId: string,
    playerName: string,
    onEvent: (ev: ServerToClientEvent) => void,
    onStatus: (connected: boolean) => void,
  ) {
    this.playerId = playerId;
    this.playerName = playerName;
    this.onEvent = onEvent;
    this.onStatus = onStatus;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.url = `${proto}//${window.location.host}/ws`;
    this.connect();
  }

  private connect() {
    if (this.closedManually) return;
    try {
      this.ws = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.onStatus(true);
      this.send({ type: 'auth', playerId: this.playerId, name: this.playerName });
    };

    this.ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.data)) as ServerToClientEvent;
        this.onEvent(parsed);
      } catch {
        // ignore malformed packet
      }
    };

    this.ws.onclose = () => {
      this.onStatus(false);
      this.ws = null;
      this.scheduleReconnect();
    };

    this.ws.onerror = () => {
      this.onStatus(false);
    };
  }

  private scheduleReconnect() {
    if (this.closedManually || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2200);
  }

  public send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public disconnect() {
    this.closedManually = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
