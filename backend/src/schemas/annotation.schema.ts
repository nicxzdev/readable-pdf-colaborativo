import { z } from 'zod';

// Ponto em coordenadas relativas à página do PDF (viewport na escala 1).
export const pointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const annotationToolSchema = z.enum(['PEN', 'HIGHLIGHTER']);

// Payload usado tanto na rota REST quanto no evento WebSocket "annotation-created".
export const createAnnotationSchema = z.object({
  // ID gerado no cliente para reconciliação otimista (opcional).
  clientId: z.string().max(64).optional(),
  pageNumber: z.number().int().positive(),
  toolType: annotationToolSchema,
  color: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'Cor deve ser hex, ex: #ff0000.'),
  strokeWidth: z.number().positive().max(200),
  opacity: z.number().min(0).max(1).default(1),
  points: z.array(pointSchema).min(1, 'É necessário ao menos um ponto.').max(20000),
});

export type CreateAnnotationInput = z.infer<typeof createAnnotationSchema>;

export const deleteAnnotationSchema = z.object({
  annotationId: z.string().uuid(),
});

export const listAnnotationsQuerySchema = z.object({
  // Filtro opcional por usuário (camadas)
  userId: z.string().uuid().optional(),
});

// Envelope de mensagens trocadas pelo WebSocket.
export const wsClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join-document') }),
  z.object({ type: z.literal('leave-document') }),
  z.object({ type: z.literal('ping') }),
  z.object({
    type: z.literal('annotation-created'),
    payload: createAnnotationSchema,
  }),
  z.object({
    type: z.literal('annotation-deleted'),
    payload: deleteAnnotationSchema,
  }),
  z.object({
    // "desfazer": apaga (soft-delete) a última anotação ativa do próprio usuário
    type: z.literal('annotation-undone'),
    payload: z.object({ annotationId: z.string().uuid().optional() }).optional(),
  }),
]);

export type WsClientMessage = z.infer<typeof wsClientMessageSchema>;
