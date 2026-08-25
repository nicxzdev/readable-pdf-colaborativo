import { readFile } from 'node:fs/promises';
import type { FastifyPluginAsync } from 'fastify';
import { PDFDocument } from 'pdf-lib';
import { DocumentService } from '../services/document.service.js';
import { AnnotationService } from '../services/annotation.service.js';
import { documentIdParamSchema } from '../schemas/document.schema.js';
import { storage } from '../storage/storage.js';

export const documentRoutes: FastifyPluginAsync = async (app) => {
  const documents = new DocumentService(app.prisma);
  const annotations = new AnnotationService(app.prisma);

  // GET /documents — lista textos disponíveis (qualquer usuário autenticado)
  app.get('/', { onRequest: [app.authenticate] }, async () => {
    return { documents: await documents.list() };
  });

  // GET /documents/:id — metadados de um documento
  app.get('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = documentIdParamSchema.safeParse(request.params);
    if (!parsed.success) return reply.status(400).send({ message: 'ID inválido.' });
    const doc = await documents.getById(parsed.data.id);
    if (!doc) return reply.status(404).send({ message: 'Documento não encontrado.' });
    return { document: doc };
  });

  // GET /documents/:id/annotations — carrega marcações ativas (bootstrap REST alternativo ao WS)
  app.get('/:id/annotations', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = documentIdParamSchema.safeParse(request.params);
    if (!parsed.success) return reply.status(400).send({ message: 'ID inválido.' });
    const doc = await documents.getById(parsed.data.id);
    if (!doc) return reply.status(404).send({ message: 'Documento não encontrado.' });
    return { annotations: await annotations.listByDocument(parsed.data.id) };
  });

  // POST /documents — importa um novo PDF (APENAS ADMIN)
  // multipart/form-data: campo "file" (PDF) e campo opcional "title"
  app.post('/', { onRequest: [app.requireAdmin] }, async (request, reply) => {
    const data = await request.file();
    if (!data) {
      return reply.status(400).send({ message: 'Arquivo PDF é obrigatório (campo "file").' });
    }
    if (data.mimetype !== 'application/pdf') {
      return reply.status(400).send({ message: 'O arquivo deve ser um PDF.' });
    }

    const titleField = data.fields?.title;
    const title =
      titleField && 'value' in titleField && typeof titleField.value === 'string'
        ? titleField.value.trim()
        : '';

    // Salva o arquivo via driver de storage
    const { key, url } = await storage.save(data.file, data.filename);

    // Conta as páginas com pdf-lib (parser moderno; suporta xref streams / PDF 1.5+)
    let totalPages = 0;
    try {
      const buffer = await readFile(storage.absolutePath(key));
      const pdfDoc = await PDFDocument.load(buffer, { updateMetadata: false });
      totalPages = pdfDoc.getPageCount();
    } catch (err) {
      app.log.warn({ err }, 'Falha ao contar páginas do PDF');
    }

    const finalTitle = title || data.filename.replace(/\.pdf$/i, '');

    const doc = await documents.create({
      title: finalTitle,
      fileUrl: url,
      uploadedBy: request.user.sub,
      totalPages,
    });

    return reply.status(201).send({ document: doc });
  });
};
