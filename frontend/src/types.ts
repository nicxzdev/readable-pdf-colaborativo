export type Role = 'ADMIN' | 'USER';
export type ToolType = 'PEN' | 'HIGHLIGHTER';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface DocumentSummary {
  id: string;
  title: string;
  fileUrl: string;
  totalPages: number;
  createdAt: string;
  uploader: { id: string; name: string };
}

export interface Point {
  x: number;
  y: number;
}

export interface Annotation {
  id: string;
  documentId: string;
  userId: string;
  userName: string;
  pageNumber: number;
  toolType: ToolType;
  color: string;
  strokeWidth: number;
  opacity: number;
  points: Point[];
  createdAt: string;
  /** Marcação ainda não confirmada pelo servidor (renderização otimista). */
  pending?: boolean;
  /** Id gerado no cliente para reconciliar com a confirmação do servidor. */
  clientId?: string;
}

export interface PresenceUser {
  userId: string;
  name: string;
  role: Role;
  connections: number;
}
