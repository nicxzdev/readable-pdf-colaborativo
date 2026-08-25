import { useMemo } from 'react';
import { useReaderStore } from '../store/readerStore';

export default function LayersSidebar() {
  const annotations = useReaderStore((s) => s.annotations);
  const meId = useReaderStore((s) => s.meId);
  const layerMode = useReaderStore((s) => s.layerMode);
  const visibleUserIds = useReaderStore((s) => s.visibleUserIds);
  const setLayerMode = useReaderStore((s) => s.setLayerMode);
  const toggleUserLayer = useReaderStore((s) => s.toggleUserLayer);
  const showOnlyMine = useReaderStore((s) => s.showOnlyMine);

  // Autores que possuem marcações no documento
  const authors = useMemo(() => {
    const map = new Map<string, { userId: string; name: string; count: number }>();
    for (const a of annotations) {
      const entry = map.get(a.userId);
      if (entry) entry.count += 1;
      else map.set(a.userId, { userId: a.userId, name: a.userName || 'Sem nome', count: 1 });
    }
    return [...map.values()].sort((x, y) => x.name.localeCompare(y.name));
  }, [annotations]);

  const isChecked = (userId: string) =>
    layerMode === 'all' || (layerMode === 'custom' && visibleUserIds.has(userId));

  return (
    <aside className="flex w-64 shrink-0 flex-col gap-4 overflow-y-auto border-l border-slate-200 bg-white p-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">Camadas de marcações</h3>
        <p className="mt-0.5 text-xs text-slate-500">Escolha o que deseja visualizar.</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <button
          onClick={() => setLayerMode('all')}
          className={`rounded-lg px-3 py-1.5 text-left text-sm font-medium ${
            layerMode === 'all' ? 'bg-brand-50 text-brand-700' : 'hover:bg-slate-50'
          }`}
        >
          👁️ Todas as marcações
        </button>
        <button
          onClick={showOnlyMine}
          className={`rounded-lg px-3 py-1.5 text-left text-sm font-medium ${
            layerMode === 'custom' && visibleUserIds.size === 1 && meId && visibleUserIds.has(meId)
              ? 'bg-brand-50 text-brand-700'
              : 'hover:bg-slate-50'
          }`}
        >
          ✍️ Apenas minhas
        </button>
        <button
          onClick={() => setLayerMode('none')}
          className={`rounded-lg px-3 py-1.5 text-left text-sm font-medium ${
            layerMode === 'none' ? 'bg-brand-50 text-brand-700' : 'hover:bg-slate-50'
          }`}
        >
          🚫 Nenhuma (só o PDF)
        </button>
      </div>

      <div className="border-t border-slate-100 pt-3">
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
          Por leitor
        </h4>
        {authors.length === 0 && (
          <p className="text-xs text-slate-400">Ainda não há marcações neste texto.</p>
        )}
        <ul className="flex flex-col gap-1">
          {authors.map((author) => (
            <li key={author.userId}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={isChecked(author.userId)}
                  onChange={() => toggleUserLayer(author.userId)}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                <span className="flex-1 truncate text-sm text-slate-700">
                  {author.userId === meId ? `${author.name} (você)` : author.name}
                </span>
                <span className="text-xs text-slate-400">{author.count}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
