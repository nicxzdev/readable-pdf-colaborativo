import { FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import type { DocumentSummary } from '../types';

export default function Documents() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = user?.role === 'ADMIN';

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const { documents } = await api.listDocuments();
      setDocuments(documents);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="mx-auto max-w-4xl p-6">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Textos disponíveis</h1>
          <p className="text-sm text-slate-500">
            Conectado como {user?.name} ({user?.role === 'ADMIN' ? 'administrador' : 'leitor'})
          </p>
        </div>
        <button
          onClick={() => {
            logout();
            navigate('/login');
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Sair
        </button>
      </header>

      {isAdmin && <UploadCard onUploaded={load} />}

      {loading && <p className="text-slate-500">Carregando textos…</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}

      {!loading && documents.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-500">
          Nenhum texto disponível ainda.
          {isAdmin ? ' Importe um PDF acima para começar.' : ''}
        </div>
      )}

      <ul className="grid gap-3 sm:grid-cols-2">
        {documents.map((doc) => (
          <li
            key={doc.id}
            className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <h3 className="font-semibold text-slate-900">{doc.title}</h3>
            <p className="mt-1 text-xs text-slate-500">
              {doc.totalPages} página(s) · importado em{' '}
              {new Date(doc.createdAt).toLocaleDateString('pt-BR')} · por {doc.uploader.name}
            </p>
            <button
              onClick={() => navigate(`/reader/${doc.id}`)}
              className="mt-3 self-start rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Abrir texto
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UploadCard({ onUploaded }: { onUploaded: () => void }) {
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Selecione um arquivo PDF.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      await api.uploadDocument(title, file);
      setTitle('');
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      onUploaded();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mb-6 rounded-xl border border-brand-100 bg-brand-50 p-4"
    >
      <h2 className="mb-2 font-semibold text-brand-700">Importar novo PDF (administrador)</h2>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="mb-1 block text-sm text-slate-700">Título (opcional)</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex.: Dom Casmurro"
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>
        <div className="flex-1">
          <label className="mb-1 block text-sm text-slate-700">Arquivo PDF</label>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="w-full text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={uploading}
          className="rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {uploading ? 'Enviando…' : 'Importar'}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </form>
  );
}
