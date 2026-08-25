import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, fileUrl, getToken } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { useReaderStore } from '../store/readerStore';
import { ReaderSocket, type CreateAnnotationPayload } from '../lib/socket';
import type { Annotation, DocumentSummary } from '../types';
import PdfViewer from '../components/PdfViewer';
import Toolbar from '../components/Toolbar';
import LayersSidebar from '../components/LayersSidebar';
import OnlineUsers from '../components/OnlineUsers';

let clientSeq = 0;
function nextClientId() {
  clientSeq += 1;
  return `c_${Date.now()}_${clientSeq}`;
}

export default function Reader() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const status = useReaderStore((s) => s.status);
  const presence = useReaderStore((s) => s.presence);
  const reset = useReaderStore((s) => s.reset);

  const [doc, setDoc] = useState<DocumentSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const socketRef = useRef<ReaderSocket | null>(null);

  // Carrega metadados do documento
  useEffect(() => {
    let cancelled = false;
    api
      .getDocument(id)
      .then(({ document }) => {
        if (!cancelled) setDoc(document);
      })
      .catch((err) => {
        if (!cancelled) setLoadError((err as Error).message);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Conecta ao WebSocket da sala do documento
  useEffect(() => {
    const token = getToken();
    if (!token || !id) return;
    reset();

    const socket = new ReaderSocket(id, token, {
      onStatus: (s) => useReaderStore.getState().setStatus(s),
      onBootstrap: (data) => {
        const st = useReaderStore.getState();
        st.setMeId(data.me.userId);
        st.setAnnotations(data.annotations);
        st.setPresence(data.presence);
      },
      onPresence: (p) => useReaderStore.getState().setPresence(p),
      onAnnotationCreated: (annotation, clientId) => {
        const st = useReaderStore.getState();
        if (clientId) st.reconcile(clientId, annotation);
        else st.addAnnotation(annotation);
      },
      onAnnotationDeleted: (annotationId) =>
        useReaderStore.getState().removeAnnotation(annotationId),
      onError: (message) => {
        setBanner(message);
        window.setTimeout(() => setBanner(null), 4000);
      },
    });
    socket.connect();
    socketRef.current = socket;

    return () => {
      socket.disconnect();
      socketRef.current = null;
      reset();
    };
  }, [id, reset]);

  // Criação otimista de marcação
  const handleCreate = useCallback(
    (payload: CreateAnnotationPayload): Annotation => {
      const clientId = nextClientId();
      const st = useReaderStore.getState();
      const optimistic: Annotation = {
        id: clientId,
        clientId,
        documentId: id,
        userId: st.meId ?? user?.id ?? 'me',
        userName: user?.name ?? 'Você',
        pageNumber: payload.pageNumber,
        toolType: payload.toolType,
        color: payload.color,
        strokeWidth: payload.strokeWidth,
        opacity: payload.opacity,
        points: payload.points,
        createdAt: new Date().toISOString(),
        pending: true,
      };
      st.addPending(optimistic);
      socketRef.current?.createAnnotation({ ...payload, clientId });
      return optimistic;
    },
    [id, user],
  );

  const handleDelete = useCallback((annotationId: string) => {
    // Ignora ids otimistas ainda não confirmados pelo servidor
    if (annotationId.startsWith('c_')) return;
    socketRef.current?.deleteAnnotation(annotationId);
  }, []);

  const handleUndo = useCallback(() => {
    socketRef.current?.undo();
  }, []);

  // Ctrl+Z para desfazer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo]);

  const statusLabel =
    status === 'online' ? 'Conectado' : status === 'connecting' ? 'Conectando…' : 'Reconectando…';
  const statusColor =
    status === 'online' ? 'bg-green-500' : status === 'connecting' ? 'bg-amber-500' : 'bg-red-500';

  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="text-red-600">{loadError}</p>
        <button onClick={() => navigate('/')} className="text-brand-600 underline">
          Voltar
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Topo fixo */}
      <header className="flex items-center gap-4 border-b border-slate-200 bg-white px-4 py-2">
        <button
          onClick={() => navigate('/')}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          ← Voltar
        </button>
        <h1 className="truncate text-lg font-semibold text-slate-900">
          {doc?.title ?? 'Carregando…'}
        </h1>
        <div className="ml-auto flex items-center gap-4">
          <OnlineUsers presence={presence} />
          <div className="flex items-center gap-1.5 text-sm text-slate-600">
            <span className={`h-2.5 w-2.5 rounded-full ${statusColor}`} />
            {statusLabel}
          </div>
        </div>
      </header>

      {banner && (
        <div className="bg-amber-50 px-4 py-2 text-sm text-amber-800">{banner}</div>
      )}

      {/* Barra de ferramentas */}
      <Toolbar onUndo={handleUndo} />

      {/* Corpo: leitor + barra lateral de camadas */}
      <div className="flex min-h-0 flex-1">
        {doc ? (
          <PdfViewer
            fileUrl={fileUrl(doc.fileUrl)}
            canEraseAny={user?.role === 'ADMIN'}
            onCreate={handleCreate}
            onDelete={handleDelete}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-slate-500">Carregando…</div>
        )}
        <LayersSidebar />
      </div>
    </div>
  );
}
