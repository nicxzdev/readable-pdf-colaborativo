import type { Annotation, PresenceUser } from '../types';

const WS_URL = import.meta.env.VITE_WS_URL ?? 'ws://localhost:3333';

export type ConnectionStatus = 'connecting' | 'online' | 'offline';

// Payload enviado ao criar uma marcação.
export interface CreateAnnotationPayload {
  clientId?: string;
  pageNumber: number;
  toolType: 'PEN' | 'HIGHLIGHTER';
  color: string;
  strokeWidth: number;
  opacity: number;
  points: { x: number; y: number }[];
}

export interface ReaderSocketHandlers {
  onStatus: (status: ConnectionStatus) => void;
  onBootstrap: (data: {
    me: { userId: string; name: string; role: 'ADMIN' | 'USER' };
    annotations: Annotation[];
    presence: PresenceUser[];
  }) => void;
  onPresence: (presence: PresenceUser[]) => void;
  onAnnotationCreated: (annotation: Annotation, clientId?: string) => void;
  onAnnotationDeleted: (annotationId: string) => void;
  onError: (message: string) => void;
}

/**
 * Cliente WebSocket da sala de um documento, com reconexão automática
 * e fila de mensagens para não perder marcações em pequenas instabilidades.
 */
export class ReaderSocket {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private heartbeat: number | null = null;
  private closedByUser = false;
  private queue: string[] = [];
  private attempts = 0;

  constructor(
    private documentId: string,
    private token: string,
    private handlers: ReaderSocketHandlers,
  ) {}

  connect() {
    this.closedByUser = false;
    this.handlers.onStatus('connecting');
    const url = `${WS_URL}/ws/documents/${this.documentId}?token=${encodeURIComponent(this.token)}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.attempts = 0;
      this.handlers.onStatus('online');
      // Descarrega a fila acumulada durante a queda
      for (const msg of this.queue) ws.send(msg);
      this.queue = [];
      // Heartbeat para manter viva a conexão
      this.heartbeat = window.setInterval(() => this.raw({ type: 'ping' }), 25000);
    };

    ws.onmessage = (event) => {
      let data: any;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      switch (data.type) {
        case 'bootstrap':
          this.handlers.onBootstrap(data);
          break;
        case 'presence':
          this.handlers.onPresence(data.presence);
          break;
        case 'user-online':
        case 'user-offline':
          // presença completa também é enviada logo após; nada a fazer aqui
          break;
        case 'annotation-created':
          this.handlers.onAnnotationCreated(data.annotation, data.clientId);
          break;
        case 'annotation-deleted':
        case 'annotation-undone':
          this.handlers.onAnnotationDeleted(data.annotationId);
          break;
        case 'error':
          this.handlers.onError(data.message ?? 'Erro no servidor.');
          break;
        case 'pong':
          break;
      }
    };

    ws.onclose = () => {
      this.cleanupTimers();
      if (this.closedByUser) return;
      this.handlers.onStatus('offline');
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      // onclose cuidará da reconexão
      ws.close();
    };
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.attempts += 1;
    const delay = Math.min(1000 * 2 ** this.attempts, 15000); // backoff exponencial até 15s
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private cleanupTimers() {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  }

  private raw(message: unknown) {
    const str = JSON.stringify(message);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(str);
    } else {
      // Enfileira até reconectar (evita perda de marcações)
      this.queue.push(str);
    }
  }

  createAnnotation(payload: CreateAnnotationPayload) {
    this.raw({ type: 'annotation-created', payload });
  }

  deleteAnnotation(annotationId: string) {
    this.raw({ type: 'annotation-deleted', payload: { annotationId } });
  }

  undo() {
    this.raw({ type: 'annotation-undone' });
  }

  disconnect() {
    this.closedByUser = true;
    this.cleanupTimers();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
