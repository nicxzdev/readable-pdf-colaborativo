import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { env } from './env.js';
import prismaPlugin from './plugins/prisma.js';
import authPlugin from './plugins/auth.js';
import websocketPlugin from './plugins/websocket.js';
import { authRoutes } from './routes/auth.routes.js';
import { documentRoutes } from './routes/documents.routes.js';
import { annotationRoutes } from './routes/annotations.routes.js';

async function main() {
  const app = Fastify({
    logger: {
      transport:
        process.env.NODE_ENV === 'production'
          ? undefined
          : { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } },
    },
  });

  // Garante o diretório de uploads
  const uploadsDir = path.resolve(env.STORAGE_LOCAL_DIR);
  mkdirSync(uploadsDir, { recursive: true });

  await app.register(cors, {
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
    credentials: true,
  });

  await app.register(multipart, {
    limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
    attachFieldsToBody: false,
  });

  // Serve os PDFs salvos localmente em /files
  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/files/',
    decorateReply: false,
  });

  // Plugins de infraestrutura
  await app.register(prismaPlugin);
  await app.register(authPlugin);
  await app.register(websocketPlugin);

  // Healthcheck
  app.get('/health', async () => ({ status: 'ok', time: new Date().toISOString() }));

  // Rotas REST
  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(documentRoutes, { prefix: '/documents' });
  await app.register(annotationRoutes, { prefix: '/documents' });

  try {
    await app.listen({ port: env.PORT, host: env.HOST });
    app.log.info(`Servidor no ar em http://${env.HOST}:${env.PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();
