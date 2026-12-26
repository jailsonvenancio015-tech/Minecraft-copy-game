/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Plus, Search, Sprout, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { BlockDef } from '../types/game.ts';

interface CreativeInventoryModalProps {
  registry: Record<number, BlockDef>;
  hotbar: number[];
  selectedSlot: number;
  onAssignHotbar: (slotIdx: number, blockId: number, advanceSlot?: boolean) => void;
  onEditBlock?: (blockId: number) => void;
  onOpenNewBlock?: (kind: 'block' | 'plant') => void;
  onClose: () => void;
}

export function CreativeInventoryModal({
  registry,
  hotbar,
  selectedSlot,
  onAssignHotbar,
  onEditBlock,
  onOpenNewBlock,
  onClose,
}: CreativeInventoryModalProps) {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('all');

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(registry)
      .filter((b) => b && b.id > 0 && !b.item)
      .filter((b) => cat === 'all' || b.category === cat)
      .filter((b) => !q || b.name.toLowerCase().includes(q) || String(b.id) === q)
      .sort((a, b) => a.id - b.id);
  }, [registry, query, cat]);

  const categories = useMemo(() => {
    const s = new Set<string>();
    for (const b of Object.values(registry)) {
      if (b && b.id > 0 && !b.item && b.category) s.add(b.category);
    }
    return ['all', ...Array.from(s)];
  }, [registry]);

  return (
    <div className="fixed inset-0 z-35 bg-black/70 flex items-center justify-center p-4">
      <div className="mc-panel w-full max-w-3xl max-h-[86vh] flex flex-col p-3.5 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 mc-font">
            INVENTÁRIO CRIATIVO · SLOT {selectedSlot + 1}
          </h2>
          <div className="flex items-center gap-1.5">
            {onOpenNewBlock && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenNewBlock('block')}
                  className="mc-btn mc-btn-green px-2.5 py-1 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> + Bloco
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewBlock('plant')}
                  className="mc-btn px-2.5 py-1 text-xs"
                >
                  <Sprout className="w-3.5 h-3.5 text-emerald-400" /> + Planta
                </button>
              </>
            )}
            <button type="button" onClick={onClose} aria-label="Fechar inventário" className="mc-btn px-2 py-1 text-xs">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar bloco por nome ou ID..."
              className="mc-input w-full pl-8 text-xs"
            />
          </div>
          <select value={cat} onChange={(e) => setCat(e.target.value)} className="mc-input text-xs">
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'all' ? 'Todas Categorias' : c}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5 overflow-y-auto mc-scroll p-1 max-h-[50vh] bg-[#8b8b8b]/40 border border-black/30">
          {items.map((b) => {
            const hex = `#${(b.color >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
            return (
              <button
                key={b.id}
                type="button"
                onClick={(e) => onAssignHotbar(selectedSlot, b.id, e.shiftKey)}
                onContextMenu={(e) => {
                  if (onEditBlock) {
                    e.preventDefault();
                    onEditBlock(b.id);
                  }
                }}
                title={`${b.name} (#${b.id}) · Shift+Clique avança slot · Botão direito edita`}
                className="mc-slot aspect-square flex flex-col items-center justify-center p-1 cursor-pointer hover:brightness-110 relative"
              >
                {b.texture ? (
                  <img src={b.texture} alt={b.name} className="w-7 h-7 pixelated border border-black/50" />
                ) : (
                  <span className="w-7 h-7 border border-black/50" style={{ backgroundColor: hex }} />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-1.5 pt-1 border-t border-slate-500">
          <div className="flex items-center justify-center gap-1">
            {hotbar.map((bid, idx) => {
              const def = registry[bid];
              const hex = def ? `#${(def.color >>> 0).toString(16).padStart(6, '0').slice(-6)}` : 'transparent';
              return (
                <div
                  key={idx}
                  className={`w-10 h-10 flex items-center justify-center ${idx === selectedSlot ? 'mc-slot-active' : 'mc-slot'}`}
                  title={def?.name || 'Vazio'}
                >
                  {def?.texture ? (
                    <img src={def.texture} alt={def.name} className="w-6 h-6 pixelated border border-black/60" />
                  ) : (
                    <span className="w-6 h-6 border border-black/60" style={{ backgroundColor: hex }} />
                  )}
                </div>
              );
            })}
          </div>
          <div className="text-[11px] text-slate-700 font-semibold">
            Clique: equipa no slot · Shift+Clique: avança slot · Botão direito: editar bloco
          </div>
        </div>
      </div>
    </div>
  );
}
