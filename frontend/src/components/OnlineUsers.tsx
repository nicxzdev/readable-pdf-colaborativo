import type { PresenceUser } from '../types';

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

function colorFor(userId: string) {
  const colors = ['#ef4444', '#f97316', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899', '#0ea5e9'];
  let hash = 0;
  for (let i = 0; i < userId.length; i++) hash = userId.charCodeAt(i) + ((hash << 5) - hash);
  return colors[Math.abs(hash) % colors.length];
}

export default function OnlineUsers({ presence }: { presence: PresenceUser[] }) {
  return (
    <div className="flex items-center gap-2" title={presence.map((p) => p.name).join(', ')}>
      <div className="flex -space-x-2">
        {presence.slice(0, 5).map((u) => (
          <div
            key={u.userId}
            className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white shadow"
            style={{ backgroundColor: colorFor(u.userId) }}
            title={u.name}
          >
            {initials(u.name)}
          </div>
        ))}
        {presence.length > 5 && (
          <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-slate-400 text-xs font-semibold text-white">
            +{presence.length - 5}
          </div>
        )}
      </div>
      <span className="text-sm text-slate-600">
        {presence.length} {presence.length === 1 ? 'leitor online' : 'leitores online'}
      </span>
    </div>
  );
}
