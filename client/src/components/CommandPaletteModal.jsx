import React, { useEffect, useMemo, useState } from 'react';
import { Command, Search } from 'lucide-react';

export default function CommandPaletteModal({ open, onClose, actions = [] }) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        (a.hint || '').toLowerCase().includes(q)
    );
  }, [actions, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-20 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-[#d4d1c7] bg-white text-[#14161a] shadow-[0_20px_50px_-16px_rgba(20,22,26,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[#e5e3dc] bg-[#faf9f6] px-4 py-3">
          <Search className="h-4 w-4 text-[#5c616b] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Chuyển nhanh màn hình, thương hiệu hoặc chạy kịch bản..."
            className="w-full bg-transparent text-sm text-[#14161a] placeholder:text-[#858078] outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#e5e3dc] bg-white px-2 py-0.5 font-mono text-[10px] text-[#5c616b] hover:text-[#14161a] cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto thin-scroll p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-[#5c616b]">
              Không tìm thấy lệnh phù hợp với “{query}”.
            </p>
          ) : (
            filtered.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  action.onSelect();
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-[#f2f1ec] cursor-pointer"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="rounded-lg border border-[#e5e3dc] bg-[#faf9f6] px-1.5 py-0.5 font-mono text-[10px] text-[#2563eb] shrink-0">
                    {action.group}
                  </span>
                  <span className="font-medium text-[#14161a] truncate">{action.label}</span>
                </span>
                {action.shortcut && (
                  <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#858078] shrink-0">
                    <Command className="h-2.5 w-2.5" />
                    {action.shortcut}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
