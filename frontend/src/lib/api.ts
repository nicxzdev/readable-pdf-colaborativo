import type { Annotation, DocumentSummary, User } from '../types';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3333';

const TOKEN_KEY = 'readable.token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function apiUrl(path: string): string {
  return `${API_URL}${path}`;
}

/** Resolve a URL de arquivo (ex.: /files/xxx.pdf) para URL absoluta. */
export function fileUrl(relative: string): string {
  if (/^https?:\/\//i.test(relative)) return relative;
  return `${API_URL}${relative}`;
}

class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(apiUrl(path), { ...options, headers });

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, (data as { message?: string }).message ?? 'Erro na requisição.', data);
  }
  return data as T;
}

export const api = {
  async login(email: string, password: string): Promise<{ token: string; user: User }> {
    return request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  async me(): Promise<{ user: User }> {
    return request('/auth/me');
  },

  async listDocuments(): Promise<{ documents: DocumentSummary[] }> {
    return request('/documents');
  },

  async getDocument(id: string): Promise<{ document: DocumentSummary }> {
    return request(`/documents/${id}`);
  },

  async listAnnotations(id: string): Promise<{ annotations: Annotation[] }> {
    return request(`/documents/${id}/annotations`);
  },

  async uploadDocument(title: string, file: File): Promise<{ document: DocumentSummary }> {
    const form = new FormData();
    if (title) form.append('title', title);
    form.append('file', file);
    return request('/documents', { method: 'POST', body: form });
  },
};

export { ApiError };
