import type { WebSocket } from '@fastify/websocket';

export interface RoomMember {
  socket: WebSocket;
  userId: string;
  name: string;
  role: 'ADMIN' | 'USER';
}

export interface PresenceUser {
  userId: string;
  name: string;
  role: 'ADMIN' | 'USER';
  connections: number;
}

/**
 * Gerencia salas em memória: cada documento é uma sala.
 * Mantém múltiplas conexões por usuário (várias abas) e calcula presença.
 */
export class RoomManager {
  // documentId -> conjunto de membros conectados
  private rooms = new Map<string, Set<RoomMember>>();

  join(documentId: string, member: RoomMember) {
    let room = this.rooms.get(documentId);
    if (!room) {
      room = new Set();
      this.rooms.set(documentId, room);
    }
    room.add(member);
  }

  leave(documentId: string, member: RoomMember) {
    const room = this.rooms.get(documentId);
    if (!room) return;
    room.delete(member);
    if (room.size === 0) this.rooms.delete(documentId);
  }

  /** Lista de usuários únicos online na sala. */
  presence(documentId: string): PresenceUser[] {
    const room = this.rooms.get(documentId);
    if (!room) return [];
    const byUser = new Map<string, PresenceUser>();
    for (const m of room) {
      const existing = byUser.get(m.userId);
      if (existing) {
        existing.connections += 1;
      } else {
        byUser.set(m.userId, {
          userId: m.userId,
          name: m.name,
          role: m.role,
          connections: 1,
        });
      }
    }
    return [...byUser.values()];
  }

  /** Envia uma mensagem JSON para todos na sala (opcionalmente exceto um socket). */
  broadcast(documentId: string, message: unknown, except?: WebSocket) {
    const room = this.rooms.get(documentId);
    if (!room) return;
    const data = JSON.stringify(message);
    for (const m of room) {
      if (except && m.socket === except) continue;
      // 1 === WebSocket.OPEN
      if (m.socket.readyState === 1) {
        m.socket.send(data);
      }
    }
  }

  /** True se ainda existe outra conexão do mesmo usuário na sala. */
  userStillConnected(documentId: string, userId: string): boolean {
    const room = this.rooms.get(documentId);
    if (!room) return false;
    for (const m of room) {
      if (m.userId === userId) return true;
    }
    return false;
  }
}

export const roomManager = new RoomManager();
