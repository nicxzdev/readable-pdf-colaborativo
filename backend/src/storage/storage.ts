import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { env } from '../env.js';

/**
 * Abstração simples de armazenamento.
 * No MVP grava em disco local, mas a interface permite trocar
 * por S3 / Cloudflare R2 / Supabase Storage no futuro sem alterar as rotas.
 */
export interface StorageDriver {
  /** Salva um stream de arquivo e retorna a chave/URL relativa para acesso. */
  save(fileStream: Readable, originalName: string): Promise<{ key: string; url: string }>;
  /** Caminho absoluto local (usado apenas pelo driver local para servir/parsear). */
  absolutePath(key: string): string;
}

class LocalStorageDriver implements StorageDriver {
  private baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  async save(fileStream: Readable, originalName: string) {
    await mkdir(this.baseDir, { recursive: true });
    const ext = path.extname(originalName) || '.pdf';
    const key = `${randomUUID()}${ext}`;
    const dest = path.join(this.baseDir, key);
    await pipeline(fileStream, createWriteStream(dest));
    // URL relativa servida por @fastify/static em /files
    return { key, url: `/files/${key}` };
  }

  absolutePath(key: string) {
    return path.join(this.baseDir, key);
  }
}

export function createStorage(): StorageDriver {
  switch (env.STORAGE_DRIVER) {
    case 'local':
    default:
      return new LocalStorageDriver(env.STORAGE_LOCAL_DIR);
  }
}

export const storage = createStorage();
