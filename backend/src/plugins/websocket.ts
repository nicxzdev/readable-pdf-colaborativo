import fp from 'fastify-plugin';
import fastifyWebsocket from '@fastify/websocket';
import type { FastifyPluginAsync } from 'fastify';
import type { WebSocket } from '@fastify/websocket';
import { roomManager, type RoomMember } from '../ws/rooms.js';
import { AnnotationService } from '../services/annotation.service.js';
import { wsClientMessageSchema } from '../schemas/annotation.schema.js';
import type { JwtUser } from './auth.js';

/**
 * Camada de colaboração em tempo real.
 * Cada documento funciona como uma sala. Protocolo JSON:
 *   Cliente -> Servidor: join-document | leave-document | ping |
 *                        annotation-created | annotation-deleted | annotation-undone
 *   Servidor -> Cliente: bootstrap | user-online | user-offline | presence |
 *                        annotation-created | annotation-deleted | annotation-undone | error | pong
 */
const websocketPlugin: FastifyPluginAsync = async (app) => {
  await app.register(fastifyWebsocket, {
    options: { maxPayload: 5 * 1024 * 1024 },
  });

  const annotationService = new AnnotationService(app.prisma);

  // Nota: o @fastify/websocket teve mudança na assinatura do handler entre versões.
  // Em versões novas o 1º argumento já é o WebSocket; em antigas é um SocketStream
  // com `.socket`. Normalizamos aqui para funcionar em ambos os casos.
  app.get('/ws/documents/:id', { websocket: true }, async (connection: any, req) => {
    const socket = (connection?.socket ?? connection) as WebSocket;
    const documentId = (req.params as { id: string }).id;
    const token = (req.query as { token?: string }).token;

    // Autenticação via token no query string (WebSocket não envia headers customizados facilmente)
    let user: JwtUser;
    try {
      if (!token) throw new Error('missing token');
      user = app.jwt.verify<JwtUser>(token);
    } catch {
      socket.send(JSON.stringify({ type: 'error', message: 'Não autenticado.' }));
      socket.close();
      return;
    }

    // Verifica se o documento existe
    const doc = await app.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc) {
      socket.send(JSON.stringify({ type: 'error', message: 'Documento não encontrado.' }));
      socket.close();
      return;
    }

    const member: RoomMember = {
      socket,
      userId: user.sub,
      name: user.name,
      role: user.role,
    };

    const wasUserOnline = roomManager.userStillConnected(documentId, user.sub);
    roomManager.join(documentId, member);

    // Registra sessão no banco (auditoria / histórico)
    const session = await app.prisma.documentSession.create({
      data: { documentId, userId: user.sub },
    });

    // Envia o estado inicial (bootstrap): anotações existentes + presença
    const annotations = await annotationService.listByDocument(documentId);
    socket.send(
      JSON.stringify({
        type: 'bootstrap',
        me: { userId: user.sub, name: user.name, role: user.role },
        annotations,
        presence: roomManager.presence(documentId),
      }),
    );

    // Avisa os demais que um novo usuário entrou (apenas se ainda não estava online)
    if (!wasUserOnline) {
      roomManager.broadcast(
        documentId,
        {
          type: 'user-online',
          user: { userId: user.sub, name: user.name, role: user.role },
        },
        socket,
      );
    }
    // Atualiza a lista de presença para todos
    roomManager.broadcast(documentId, {
      type: 'presence',
      presence: roomManager.presence(documentId),
    });

    socket.on('message', async (raw: Buffer) => {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw.toString());
      } catch {
        socket.send(JSON.stringify({ type: 'error', message: 'JSON inválido.' }));
        return;
      }

      const parsed = wsClientMessageSchema.safeParse(parsedJson);
      if (!parsed.success) {
        socket.send(
          JSON.stringify({
            type: 'error',
            message: 'Mensagem inválida.',
            details: parsed.error.flatten(),
          }),
        );
        return;
      }

      const msg = parsed.data;

      try {
        switch (msg.type) {
          case 'ping':
            socket.send(JSON.stringify({ type: 'pong' }));
            break;

          case 'join-document':
            // Reenvia bootstrap sob demanda (ex.: após reconexão)
            socket.send(
              JSON.stringify({
                type: 'bootstrap',
                me: { userId: user.sub, name: user.name, role: user.role },
                annotations: await annotationService.listByDocument(documentId),
                presence: roomManager.presence(documentId),
              }),
            );
            break;

          case 'leave-document':
            socket.close();
            break;

          case 'annotation-created': {
            const created = await annotationService.create(documentId, user.sub, msg.payload);
            // Confirma para o autor (com clientId para reconciliação) e transmite aos demais
            socket.send(
              JSON.stringify({
                type: 'annotation-created',
                annotation: created,
                clientId: msg.payload.clientId,
              }),
            );
            roomManager.broadcast(
              documentId,
              { type: 'annotation-created', annotation: created },
              socket,
            );
            break;
          }

          case 'annotation-deleted': {
            const deletedId = await annotationService.softDelete(
              documentId,
              msg.payload.annotationId,
              { id: user.sub, role: user.role },
            );
            if (!deletedId) {
              socket.send(
                JSON.stringify({
                  type: 'error',
                  message: 'Não foi possível apagar esta marcação.',
                }),
              );
              break;
            }
            roomManager.broadcast(documentId, {
              type: 'annotation-deleted',
              annotationId: deletedId,
            });
            break;
          }

          case 'annotation-undone': {
            const undoneId = msg.payload?.annotationId
              ? await annotationService.softDelete(documentId, msg.payload.annotationId, {
                  id: user.sub,
                  role: user.role,
                })
              : await annotationService.undoLast(documentId, user.sub);
            if (!undoneId) {
              socket.send(JSON.stringify({ type: 'error', message: 'Nada para desfazer.' }));
              break;
            }
            roomManager.broadcast(documentId, {
              type: 'annotation-undone',
              annotationId: undoneId,
            });
            break;
          }
        }
      } catch (err) {
        app.log.error(err);
        socket.send(JSON.stringify({ type: 'error', message: 'Erro interno ao processar ação.' }));
      }
    });

    const cleanup = async () => {
      roomManager.leave(documentId, member);
      await app.prisma.documentSession
        .update({ where: { id: session.id }, data: { disconnectedAt: new Date() } })
        .catch(() => undefined);

      // Se o usuário não tem mais conexões na sala, avisa que saiu
      if (!roomManager.userStillConnected(documentId, user.sub)) {
        roomManager.broadcast(documentId, {
          type: 'user-offline',
          user: { userId: user.sub, name: user.name, role: user.role },
        });
      }
      roomManager.broadcast(documentId, {
        type: 'presence',
        presence: roomManager.presence(documentId),
      });
    };

    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });
};

export default fp(websocketPlugin, { name: 'websocket', dependencies: ['prisma', 'auth'] });
