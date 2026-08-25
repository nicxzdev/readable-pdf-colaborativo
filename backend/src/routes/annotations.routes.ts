import type { FastifyPluginAsync } from 'fastify';
import { AnnotationService } from '../services/annotation.service.js';
import { DocumentService } from '../services/document.service.js';
import { documentIdParamSchema } from '../schemas/document.schema.js';
import {
  createAnnotationSchema,
  deleteAnnotationSchema,
} from '../schemas/annotation.schema.js';
import { roomManager } from '../ws/rooms.js';

/**
 * Rotas REST de marcações — fallback para o WebSocket.
 * O caminho principal de colaboração é o WS, mas estas rotas garantem que
 * marcações não se percam em instabilidades e permitem integração externa.
 * Ao criar/apagar via REST, também transmitimos aos clientes conectados na sala.
 */
export const annotationRoutes: FastifyPluginAsync = async (app) => {
  const annotations = new AnnotationService(app.prisma);
  const documents = new DocumentService(app.prisma);

  // POST /documents/:id/annotations
  app.post('/:id/annotations', { onRequest: [app.authenticate] }, async (request, reply) => {
    const paramParsed = documentIdParamSchema.safeParse(request.params);
    if (!paramParsed.success) return reply.status(400).send({ message: 'ID inválido.' });

    const doc = await documents.getById(paramParsed.data.id);
    if (!doc) return reply.status(404).send({ message: 'Documento não encontrado.' });

    const bodyParsed = createAnnotationSchema.safeParse(request.body);
    if (!bodyParsed.success) {
      return reply
        .status(400)
        .send({ message: 'Dados inválidos.', details: bodyParsed.error.flatten() });
    }

    const created = await annotations.create(
      paramParsed.data.id,
      request.user.sub,
      bodyParsed.data,
    );
    roomManager.broadcast(paramParsed.data.id, {
      type: 'annotation-created',
      annotation: created,
    });
    return reply.status(201).send({ annotation: created });
  });

  // DELETE /documents/:id/annotations — apaga marcação (própria; admin apaga qualquer)
  app.delete('/:id/annotations', { onRequest: [app.authenticate] }, async (request, reply) => {
    const paramParsed = documentIdParamSchema.safeParse(request.params);
    if (!paramParsed.success) return reply.status(400).send({ message: 'ID inválido.' });

    const bodyParsed = deleteAnnotationSchema.safeParse(request.body);
    if (!bodyParsed.success) {
      return reply.status(400).send({ message: 'Dados inválidos.' });
    }

    const deletedId = await annotations.softDelete(
      paramParsed.data.id,
      bodyParsed.data.annotationId,
      { id: request.user.sub, role: request.user.role },
    );
    if (!deletedId) {
      return reply.status(403).send({ message: 'Não foi possível apagar esta marcação.' });
    }
    roomManager.broadcast(paramParsed.data.id, {
      type: 'annotation-deleted',
      annotationId: deletedId,
    });
    return reply.send({ annotationId: deletedId });
  });
};
