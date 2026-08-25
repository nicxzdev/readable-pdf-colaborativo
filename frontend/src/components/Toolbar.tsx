import { PALETTE, useReaderStore, type Tool } from '../store/readerStore';

interface ToolbarProps {
  onUndo: () => void;
}

const tools: { id: Tool; label: string; icon: string }[] = [
  { id: 'pen', label: 'Caneta', icon: '✏️' },
  { id: 'highlighter', label: 'Marcador', icon: '🖊️' },
  { id: 'eraser', label: 'Borracha', icon: '🧽' },
];

export default function Toolbar({ onUndo }: ToolbarProps) {
  const tool = useReaderStore((s) => s.tool);
  const setTool = useReaderStore((s) => s.setTool);
  const color = useReaderStore((s) => s.color);
  const setColor = useReaderStore((s) => s.setColor);
  const penSize = useReaderStore((s) => s.penSize);
  const setPenSize = useReaderStore((s) => s.setPenSize);
  const highlighterSize = useReaderStore((s) => s.highlighterSize);
  const setHighlighterSize = useReaderStore((s) => s.setHighlighterSize);
  const eraserSize = useReaderStore((s) => s.eraserSize);
  const setEraserSize = useReaderStore((s) => s.setEraserSize);
  const scale = useReaderStore((s) => s.scale);
  const setScale = useReaderStore((s) => s.setScale);

  const sizeValue =
    tool === 'pen' ? penSize : tool === 'highlighter' ? highlighterSize : eraserSize;
  const setSizeValue =
    tool === 'pen' ? setPenSize : tool === 'highlighter' ? setHighlighterSize : setEraserSize;
  const sizeRange = tool === 'eraser' ? { min: 6, max: 60 } : { min: 1, max: 40 };

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
      {/* Ferramentas */}
      <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
        {tools.map((t) => (
          <button
            key={t.id}
            onClick={() => setTool(t.id)}
            className={`flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium transition ${
              tool === t.id ? 'bg-white text-brand-700 shadow' : 'text-slate-600 hover:bg-white/60'
            }`}
            title={t.label}
          >
            <span aria-hidden>{t.icon}</span>
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        ))}
      </div>

      {/* Cores (desabilitadas na borracha) */}
      <div className="flex items-center gap-1">
        {PALETTE.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            disabled={tool === 'eraser'}
            className={`h-6 w-6 rounded-full border-2 transition disabled:opacity-40 ${
              color === c ? 'border-slate-800 scale-110' : 'border-white'
            }`}
            style={{ backgroundColor: c }}
            title={c}
          />
        ))}
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          disabled={tool === 'eraser'}
          className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0 disabled:opacity-40"
          title="Cor personalizada"
        />
      </div>

      {/* Tamanho da ponta */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-500">Ponta</span>
        <input
          type="range"
          min={sizeRange.min}
          max={sizeRange.max}
          value={sizeValue}
          onChange={(e) => setSizeValue(Number(e.target.value))}
          className="w-24"
        />
        <span className="w-6 text-xs text-slate-600">{sizeValue}</span>
      </div>

      {/* Desfazer */}
      <button
        onClick={onUndo}
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        title="Desfazer (Ctrl+Z)"
      >
        ↶ Desfazer
      </button>

      {/* Zoom */}
      <div className="ml-auto flex items-center gap-1">
        <button
          onClick={() => setScale(scale - 0.1)}
          className="rounded-md border border-slate-300 px-2 py-1 text-sm hover:bg-slate-50"
        >
          −
        </button>
        <span className="w-12 text-center text-xs text-slate-600">{Math.round(scale * 100)}%</span>
        <button
          onClick={() => setScale(scale + 0.1)}
          className="rounded-md border border-slate-300 px-2 py-1 text-sm hover:bg-slate-50"
        >
          +
        </button>
      </div>
    </div>
  );
}
