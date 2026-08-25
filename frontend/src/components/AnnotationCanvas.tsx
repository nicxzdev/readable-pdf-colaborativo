import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useReaderStore, toolToDrawParams } from '../store/readerStore';
import type { Annotation, Point } from '../types';
import type { CreateAnnotationPayload } from '../lib/socket';

interface Props {
  pageNumber: number;
  baseWidth: number; // largura da página do PDF na escala 1
  baseHeight: number; // altura da página do PDF na escala 1
  scale: number;
  margin: number; // margem lateral em px CSS (área extra para anotações)
  canEraseAny: boolean; // admin pode apagar qualquer marcação
  onCreate: (payload: CreateAnnotationPayload) => Annotation; // retorna a marcação otimista criada
  onDelete: (annotationId: string) => void;
}

/**
 * Camada transparente de desenho sobre uma página do PDF.
 * As coordenadas são armazenadas relativas à página (escala 1),
 * portanto funcionam em qualquer zoom/tamanho de tela.
 */
export default function AnnotationCanvas({
  pageNumber,
  baseWidth,
  baseHeight,
  scale,
  margin,
  canEraseAny,
  onCreate,
  onDelete,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<Point[] | null>(null);
  const erasedRef = useRef<Set<string>>(new Set());

  const annotations = useReaderStore((s) => s.annotations);
  const layerMode = useReaderStore((s) => s.layerMode);
  const visibleUserIds = useReaderStore((s) => s.visibleUserIds);
  const meId = useReaderStore((s) => s.meId);

  const cssWidth = baseWidth * scale + margin * 2;
  const cssHeight = baseHeight * scale;

  const visibleForPage = useMemo(() => {
    const visible = (a: Annotation) =>
      layerMode === 'all'
        ? true
        : layerMode === 'none'
          ? false
          : visibleUserIds.has(a.userId);
    return annotations.filter((a) => a.pageNumber === pageNumber && visible(a));
  }, [annotations, pageNumber, layerMode, visibleUserIds]);

  // Converte um ponto (base) para coordenadas CSS do canvas
  const toCanvas = useCallback(
    (p: Point) => ({ x: p.x * scale + margin, y: p.y * scale }),
    [scale, margin],
  );

  const drawStroke = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      points: Point[],
      color: string,
      strokeWidth: number,
      opacity: number,
    ) => {
      if (points.length === 0) return;
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(0.5, strokeWidth * scale);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const first = toCanvas(points[0]);
      if (points.length === 1) {
        // ponto único: desenha um disco
        ctx.arc(first.x, first.y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      } else {
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < points.length; i++) {
          const p = toCanvas(points[i]);
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    },
    [scale, toCanvas],
  );

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    for (const a of visibleForPage) {
      if (erasedRef.current.has(a.id)) continue;
      drawStroke(ctx, a.points, a.color, a.strokeWidth, a.opacity);
    }

    // desenho em andamento
    const current = drawingRef.current;
    if (current) {
      const state = useReaderStore.getState();
      const params = toolToDrawParams(state);
      if (params) {
        drawStroke(ctx, current, state.color, params.strokeWidth, params.opacity);
      }
    }
  }, [cssWidth, cssHeight, visibleForPage, drawStroke]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  // --- Interação ---
  const pointerToBase = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cssX = e.clientX - rect.left;
    const cssY = e.clientY - rect.top;
    return { x: (cssX - margin) / scale, y: cssY / scale };
  };

  const eraseAt = (base: Point) => {
    const state = useReaderStore.getState();
    const radiusBase = state.eraserSize / 2;
    for (const a of visibleForPage) {
      if (erasedRef.current.has(a.id)) continue;
      const erasable = canEraseAny || a.userId === meId;
      if (!erasable) continue;
      const hit = a.points.some((p) => {
        const dx = p.x - base.x;
        const dy = p.y - base.y;
        return Math.hypot(dx, dy) <= radiusBase + a.strokeWidth / 2;
      });
      if (hit) {
        erasedRef.current.add(a.id);
        state.removeAnnotation(a.id);
        onDelete(a.id);
      }
    }
    redraw();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const state = useReaderStore.getState();
    e.currentTarget.setPointerCapture(e.pointerId);
    const base = pointerToBase(e);
    if (state.tool === 'eraser') {
      eraseAt(base);
      return;
    }
    drawingRef.current = [base];
    redraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const state = useReaderStore.getState();
    if (state.tool === 'eraser') {
      if (e.buttons === 1) eraseAt(pointerToBase(e));
      return;
    }
    if (!drawingRef.current) return;
    drawingRef.current.push(pointerToBase(e));
    redraw();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const state = useReaderStore.getState();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const points = drawingRef.current;
    drawingRef.current = null;
    if (!points || points.length === 0 || state.tool === 'eraser') {
      redraw();
      return;
    }
    const params = toolToDrawParams(state);
    if (!params) {
      redraw();
      return;
    }
    onCreate({
      pageNumber,
      toolType: params.toolType,
      color: state.color,
      strokeWidth: params.strokeWidth,
      opacity: params.opacity,
      points,
    });
    // A marcação otimista já entra no store via onCreate; limpamos o desenho ao vivo.
    redraw();
  };

  const tool = useReaderStore((s) => s.tool);
  const cursor = tool === 'eraser' ? 'cell' : 'crosshair';

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishStroke}
      onPointerLeave={(e) => {
        if (drawingRef.current) finishStroke(e);
      }}
      style={{
        width: cssWidth,
        height: cssHeight,
        cursor,
        touchAction: 'none',
      }}
      className="absolute left-0 top-0 z-10"
    />
  );
}
