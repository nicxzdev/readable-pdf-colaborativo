import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
// Worker do PDF.js empacotado pelo Vite
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useReaderStore } from '../store/readerStore';
import AnnotationCanvas from './AnnotationCanvas';
import type { Annotation } from '../types';
import type { CreateAnnotationPayload } from '../lib/socket';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

interface PdfViewerProps {
  fileUrl: string;
  canEraseAny: boolean;
  onCreate: (payload: CreateAnnotationPayload) => Annotation;
  onDelete: (annotationId: string) => void;
}

export default function PdfViewer({ fileUrl, canEraseAny, onCreate, onDelete }: PdfViewerProps) {
  const scale = useReaderStore((s) => s.scale);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const task = pdfjsLib.getDocument({
      url: fileUrl,
      // Assets copiados de pdfjs-dist para public/ (ver README) — necessários para
      // renderizar fontes padrão (Helvetica/Times/Courier) e textos com CMaps (CJK).
      cMapUrl: '/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/standard_fonts/',
    });
    task.promise
      .then((doc) => {
        if (cancelled) return;
        setPdf(doc);
        setNumPages(doc.numPages);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError('Não foi possível carregar o PDF.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
      task.destroy();
    };
  }, [fileUrl]);

  if (loading) {
    return <div className="flex flex-1 items-center justify-center text-slate-500">Carregando PDF…</div>;
  }
  if (error) {
    return <div className="flex flex-1 items-center justify-center text-red-600">{error}</div>;
  }

  return (
    <div className="reader-surface flex-1 overflow-auto">
      <div className="mx-auto flex w-fit flex-col items-center py-8">
        {Array.from({ length: numPages }).map((_, i) => (
          <div key={i} className="flex flex-col items-center">
            {i > 0 && <div className="page-separator my-6 w-full" />}
            <PdfPage
              pdf={pdf}
              pageNumber={i + 1}
              scale={scale}
              canEraseAny={canEraseAny}
              onCreate={onCreate}
              onDelete={onDelete}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

interface PdfPageProps {
  pdf: PDFDocumentProxy | null;
  pageNumber: number;
  scale: number;
  canEraseAny: boolean;
  onCreate: (payload: CreateAnnotationPayload) => Annotation;
  onDelete: (annotationId: string) => void;
}

function PdfPage({ pdf, pageNumber, scale, canEraseAny, onCreate, onDelete }: PdfPageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    let localTask: RenderTask | null = null;

    (async () => {
      try {
        // pdf.js não permite dois renders simultâneos no mesmo canvas.
        // Aguarda o render anterior cancelar/terminar antes de iniciar outro
        // (essencial com StrictMode e ao trocar de escala).
        const prev = renderTaskRef.current;
        if (prev) {
          prev.cancel();
          try {
            await prev.promise;
          } catch {
            /* cancelado */
          }
        }
        if (cancelled) return;

        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        setDims({ w: baseViewport.width, h: baseViewport.height });

        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale: scale * dpr });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${baseViewport.width * scale}px`;
        canvas.style.height = `${baseViewport.height * scale}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        localTask = page.render({ canvasContext: ctx, viewport });
        renderTaskRef.current = localTask;
        await localTask.promise;
      } catch {
        /* render cancelado (troca de escala/desmontagem) — ignorar */
      } finally {
        if (renderTaskRef.current === localTask) renderTaskRef.current = null;
      }
    })();

    return () => {
      cancelled = true;
      localTask?.cancel();
    };
  }, [pdf, pageNumber, scale]);

  const cssW = (dims?.w ?? 612) * scale;
  const cssH = (dims?.h ?? 792) * scale;
  // Margens laterais ampliadas para anotações
  const margin = Math.round(Math.max(48, Math.min(220, cssW * 0.35)));

  return (
    <div className="relative" style={{ width: cssW + margin * 2, height: cssH }}>
      {/* Página do PDF (nunca editada diretamente) */}
      <canvas
        ref={canvasRef}
        className="absolute top-0 bg-white shadow-md"
        style={{ left: margin }}
      />
      {/* Camada transparente de marcações por cima */}
      {dims && (
        <AnnotationCanvas
          pageNumber={pageNumber}
          baseWidth={dims.w}
          baseHeight={dims.h}
          scale={scale}
          margin={margin}
          canEraseAny={canEraseAny}
          onCreate={onCreate}
          onDelete={onDelete}
        />
      )}
      {/* Rótulo da página */}
      <div
        className="pointer-events-none absolute top-1 z-20 rounded bg-slate-900/50 px-1.5 py-0.5 text-[10px] text-white"
        style={{ left: margin + 6 }}
      >
        {pageNumber}
      </div>
    </div>
  );
}
