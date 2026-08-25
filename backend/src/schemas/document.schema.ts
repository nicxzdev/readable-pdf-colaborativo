import { z } from 'zod';

export const documentIdParamSchema = z.object({
  id: z.string().uuid('ID de documento inválido.'),
});

export type DocumentIdParam = z.infer<typeof documentIdParamSchema>;
