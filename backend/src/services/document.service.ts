import type { PrismaClient } from '@prisma/client';

export class DocumentService {
  constructor(private prisma: PrismaClient) {}

  async list() {
    return this.prisma.document.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        fileUrl: true,
        totalPages: true,
        createdAt: true,
        uploader: { select: { id: true, name: true } },
      },
    });
  }

  async getById(id: string) {
    return this.prisma.document.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        fileUrl: true,
        totalPages: true,
        createdAt: true,
        uploader: { select: { id: true, name: true } },
      },
    });
  }

  async create(data: {
    title: string;
    fileUrl: string;
    uploadedBy: string;
    totalPages: number;
  }) {
    return this.prisma.document.create({ data });
  }
}
