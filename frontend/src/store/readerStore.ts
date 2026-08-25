import { create } from 'zustand';
import type { Annotation, PresenceUser, ToolType } from '../types';
import type { ConnectionStatus } from '../lib/socket';

export type Tool = 'pen' | 'highlighter' | 'eraser';
export type LayerMode = 'all' | 'none' | 'custom';

export const PALETTE = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#111827',
];

interface ReaderState {
  // Identidade / conexão
  meId: string | null;
  status: ConnectionStatus;
  presence: PresenceUser[];

  // Marcações
  annotations: Annotation[];

  // Ferramentas
  tool: Tool;
  color: string;
  penSize: number;
  highlighterSize: number;
  eraserSize: number;

  // Zoom
  scale: number;

  // Camadas de visualização
  layerMode: LayerMode;
  visibleUserIds: Set<string>;

  // Setters de conexão / dados
  setStatus: (s: ConnectionStatus) => void;
  setMeId: (id: string) => void;
  setPresence: (p: PresenceUser[]) => void;
  setAnnotations: (a: Annotation[]) => void;
  addAnnotation: (a: Annotation) => void;
  addPending: (a: Annotation) => void;
  reconcile: (clientId: string, confirmed: Annotation) => void;
  removeAnnotation: (id: string) => void;

  // Setters de ferramentas
  setTool: (t: Tool) => void;
  setColor: (c: string) => void;
  setPenSize: (n: number) => void;
  setHighlighterSize: (n: number) => void;
  setEraserSize: (n: number) => void;
  setScale: (n: number) => void;

  // Camadas
  setLayerMode: (m: LayerMode) => void;
  toggleUserLayer: (userId: string) => void;
  showOnlyMine: () => void;
  isAnnotationVisible: (a: Annotation) => boolean;

  reset: () => void;
}

export const useReaderStore = create<ReaderState>((set, get) => ({
  meId: null,
  status: 'connecting',
  presence: [],
  annotations: [],

  tool: 'pen',
  color: PALETTE[4],
  penSize: 3,
  highlighterSize: 16,
  eraserSize: 20,
  scale: 1.2,

  layerMode: 'all',
  visibleUserIds: new Set<string>(),

  setStatus: (status) => set({ status }),
  setMeId: (meId) => set({ meId }),
  setPresence: (presence) => set({ presence }),

  setAnnotations: (annotations) => set({ annotations }),

  addAnnotation: (a) =>
    set((state) => {
      if (state.annotations.some((x) => x.id === a.id)) return state;
      return { annotations: [...state.annotations, a] };
    }),

  addPending: (a) => set((state) => ({ annotations: [...state.annotations, a] })),

  reconcile: (clientId, confirmed) =>
    set((state) => {
      const idx = state.annotations.findIndex((x) => x.clientId === clientId);
      if (idx === -1) {
        if (state.annotations.some((x) => x.id === confirmed.id)) return state;
        return { annotations: [...state.annotations, confirmed] };
      }
      const next = state.annotations.slice();
      next[idx] = confirmed;
      return { annotations: next };
    }),

  removeAnnotation: (id) =>
    set((state) => ({ annotations: state.annotations.filter((a) => a.id !== id) })),

  setTool: (tool) => set({ tool }),
  setColor: (color) => set({ color }),
  setPenSize: (penSize) => set({ penSize }),
  setHighlighterSize: (highlighterSize) => set({ highlighterSize }),
  setEraserSize: (eraserSize) => set({ eraserSize }),
  setScale: (scale) => set({ scale: Math.min(3, Math.max(0.5, scale)) }),

  setLayerMode: (layerMode) => set({ layerMode }),

  toggleUserLayer: (userId) =>
    set((state) => {
      const next = new Set(state.visibleUserIds);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return { layerMode: 'custom', visibleUserIds: next };
    }),

  showOnlyMine: () =>
    set((state) => ({
      layerMode: 'custom',
      visibleUserIds: new Set(state.meId ? [state.meId] : []),
    })),

  isAnnotationVisible: (a) => {
    const { layerMode, visibleUserIds } = get();
    if (layerMode === 'all') return true;
    if (layerMode === 'none') return false;
    return visibleUserIds.has(a.userId);
  },

  reset: () =>
    set({
      meId: null,
      status: 'connecting',
      presence: [],
      annotations: [],
      layerMode: 'all',
      visibleUserIds: new Set<string>(),
    }),
}));

/** Ferramenta ativa -> parâmetros de desenho. */
export function toolToDrawParams(state: ReaderState): {
  toolType: ToolType;
  strokeWidth: number;
  opacity: number;
} | null {
  if (state.tool === 'pen') {
    return { toolType: 'PEN', strokeWidth: state.penSize, opacity: 1 };
  }
  if (state.tool === 'highlighter') {
    return { toolType: 'HIGHLIGHTER', strokeWidth: state.highlighterSize, opacity: 0.35 };
  }
  return null; // eraser não cria marcação
}
