import type { PrismaClient, Prisma } from '@prisma/client';
import type { CreateAnnotationInput } from '../schemas/annotation.schema.js';

export interface AnnotationDTO {
  id: string;
  documentId: string;
  userId: string;
  userName: string;
  pageNumber: number;
  toolType: 'PEN' | 'HIGHLIGHTER';
  color: string;
  strokeWidth: number;
  opacity: number;
  points: { x: number; y: number }[];
  createdAt: string;
}

function toDTO(a: {
  id: string;
  documentId: string;
  userId: string;
  pageNumber: number;
  toolType: string;
  color: string;
  strokeWidth: number;
  opacity: number;
  pointsJson: unknown;
  createdAt: Date;
  user?: { name: string } | null;
}): AnnotationDTO {
  return {
    id: a.id,
    documentId: a.documentId,
    userId: a.userId,
    userName: a.user?.name ?? '',
    pageNumber: a.pageNumber,
    toolType: a.toolType as 'PEN' | 'HIGHLIGHTER',
    color: a.color,
    strokeWidth: a.strokeWidth,
    opacity: a.opacity,
    points: (a.pointsJson as { x: number; y: number }[]) ?? [],
    createdAt: a.createdAt.toISOString(),
  };
}

export class AnnotationService {
  constructor(private prisma: PrismaClient) {}

  /** Lista todas as anotações ativas (não apagadas) de um documento. */
  async listByDocument(documentId: string): Promise<AnnotationDTO[]> {
    const rows = await this.prisma.annotation.findMany({
      where: { documentId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: { user: { select: { name: true } } },
    });
    return rows.map(toDTO);
  }

  async create(
    documentId: string,
    userId: string,
    input: CreateAnnotationInput,
  ): Promise<AnnotationDTO> {
    const created = await this.prisma.annotation.create({
      data: {
        documentId,
        userId,
        pageNumber: input.pageNumber,
        toolType: input.toolType,
        color: input.color,
        strokeWidth: input.strokeWidth,
        opacity: input.opacity,
        pointsJson: input.points as unknown as Prisma.InputJsonValue,
      },
      include: { user: { select: { name: true } } },
    });
    return toDTO(created);
  }

  /**
   * Apaga (soft-delete) uma anotação.
   * Usuário comum só pode apagar a própria; admin pode apagar qualquer uma.
   * Retorna o id apagado ou null se não permitido / inexistente.
   */
  async softDelete(
    documentId: string,
    annotationId: string,
    requester: { id: string; role: 'ADMIN' | 'USER' },
  ): Promise<string | null> {
    const annotation = await this.prisma.annotation.findFirst({
      where: { id: annotationId, documentId, deletedAt: null },
    });
    if (!annotation) return null;
    if (requester.role !== 'ADMIN' && annotation.userId !== requester.id) {
      return null;
    }
    await this.prisma.annotation.update({
      where: { id: annotationId },
      data: { deletedAt: new Date() },
    });
    return annotationId;
  }

  /** Desfaz a última anotação ativa do próprio usuário no documento. */
  async undoLast(documentId: string, userId: string): Promise<string | null> {
    const last = await this.prisma.annotation.findFirst({
      where: { documentId, userId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!last) return null;
    await this.prisma.annotation.update({
      where: { id: last.id },
      data: { deletedAt: new Date() },
    });
    return last.id;
  }
}
