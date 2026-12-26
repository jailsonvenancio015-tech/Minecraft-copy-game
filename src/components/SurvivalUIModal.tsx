/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Flame, Hammer, Package, X } from 'lucide-react';
import { useState } from 'react';
import type { BlockDef, ItemStack, SurvivalState } from '../types/game.ts';
import { canCraftInv, craftFromInv, RECIPES, tickFurnace } from '../game/survival.ts';

interface SurvivalUIModalProps {
  kind: 'craft2' | 'craft3' | 'furnace' | 'chest';
  containerKey: string;
  sv: SurvivalState;
  registry: Record<number, BlockDef>;
  onUpdateSv: (next: SurvivalState) => void;
  onClose: () => void;
}

export function SurvivalUIModal({
  kind,
  containerKey,
  sv,
  registry,
  onUpdateSv,
  onClose,
}: SurvivalUIModalProps) {
  const [selectedInvIdx, setSelectedInvIdx] = useState<number | null>(null);

  const cloneSv = (): SurvivalState => ({
    ...sv,
    inv: sv.inv.map((s) => (s ? { ...s } : null)),
    furn: { ...sv.furn },
    chests: { ...sv.chests },
  });

  const handleCraft = (recIdx: number) => {
    const rec = RECIPES[recIdx];
    if (!rec) return;
    const next = cloneSv();
    if (craftFromInv(rec, next.inv, registry)) {
      onUpdateSv(next);
    }
  };

  const renderItemBadge = (s: ItemStack | null) => {
    if (!s) return null;
    const def = registry[s.id];
    const hex = def ? `#${(def.color >>> 0).toString(16).padStart(6, '0').slice(-6)}` : '#777777';
    return (
      <div className="relative w-full h-full flex items-center justify-center" title={def?.name || `#${s.id}`}>
        <span className="w-6 h-6 border border-black/60" style={{ backgroundColor: hex }} />
        <span className="absolute bottom-0 right-0.5 text-[10px] font-mono font-bold text-white mc-shadow-text">
          {s.n}
        </span>
      </div>
    );
  };

  const furnace = kind === 'furnace' ? (sv.furn[containerKey] || { i: null, f: null, o: null, b: 0, bm: 0, c: 0 }) : null;
  const chest = kind === 'chest' ? (sv.chests[containerKey] || { slots: Array(27).fill(null) }) : null;

  const moveInvToFurnace = (slot: 'i' | 'f') => {
    if (selectedInvIdx === null) return;
    const next = cloneSv();
    const item = next.inv[selectedInvIdx];
    if (!item) return;
    const f = next.furn[containerKey] ? { ...next.furn[containerKey] } : { i: null, f: null, o: null, b: 0, bm: 0, c: 0 };
    if (!f[slot]) {
      f[slot] = item;
      next.inv[selectedInvIdx] = null;
    } else if (f[slot]!.id === item.id) {
      f[slot] = { ...f[slot]!, n: f[slot]!.n + item.n };
      next.inv[selectedInvIdx] = null;
    }
    tickFurnace(f, 0.1, registry);
    next.furn[containerKey] = f;
    setSelectedInvIdx(null);
    onUpdateSv(next);
  };

  const takeFurnaceOut = () => {
    if (!furnace?.o) return;
    const next = cloneSv();
    const f = { ...(next.furn[containerKey] || furnace) };
    if (f.o) {
      for (let i = 0; i < next.inv.length; i++) {
        if (!next.inv[i]) {
          next.inv[i] = f.o;
          f.o = null;
          break;
        }
      }
      next.furn[containerKey] = f;
      onUpdateSv(next);
    }
  };

  return (
    <div className="fixed inset-0 z-35 bg-black/72 flex items-center justify-center p-4">
      <div className="mc-panel w-full max-w-3xl max-h-[88vh] flex flex-col p-3 gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 mc-font flex items-center gap-2">
            {kind === 'furnace' ? <Flame className="w-4 h-4 text-orange-600" /> : kind === 'chest' ? <Package className="w-4 h-4" /> : <Hammer className="w-4 h-4" />}
            {kind === 'furnace' ? 'FORNALHA' : kind === 'chest' ? 'BAÚ DE ARMAZENAMENTO' : kind === 'craft3' ? 'BANCADA 3×3 & RECEITUÁRIO' : 'INVENTÁRIO & FABRICAÇÃO 2×2'}
          </h2>
          <button type="button" onClick={onClose} aria-label="Fechar janela survival" className="mc-btn px-2 py-1 text-xs">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto mc-scroll space-y-3">
          {(kind === 'craft2' || kind === 'craft3') && (
            <div className="bg-black/15 p-2 border border-slate-600 space-y-2">
              <div className="text-xs font-bold text-slate-900">RECEITAS DISPONÍVEIS (CLIQUE PARA FABRICAR)</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto mc-scroll">
                {RECIPES.map((rec, idx) => {
                  const resId = typeof rec.res === 'number' ? rec.res : 0;
                  const def = registry[resId];
                  const craftable = canCraftInv(rec, sv.inv);
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={!craftable}
                      onClick={() => handleCraft(idx)}
                      className={`mc-btn text-xs py-1 px-2 justify-start ${craftable ? 'mc-btn-green' : ''}`}
                    >
                      <span className="truncate">
                        {def?.name || `Item #${resId}`} ×{rec.n || 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {kind === 'furnace' && furnace && (
            <div className="bg-black/15 p-3 border border-slate-600 flex items-center justify-around gap-3 text-xs">
              <button type="button" onClick={() => moveInvToFurnace('i')} className="flex flex-col items-center gap-1 cursor-pointer">
                <span className="font-bold text-slate-900">Minério / Comida</span>
                <div className="mc-slot w-12 h-12">{renderItemBadge(furnace.i)}</div>
              </button>
              <button type="button" onClick={() => moveInvToFurnace('f')} className="flex flex-col items-center gap-1 cursor-pointer">
                <span className="font-bold text-slate-900">Combustível</span>
                <div className="mc-slot w-12 h-12">{renderItemBadge(furnace.f)}</div>
              </button>
              <div className="text-center font-bold text-orange-800">
                {furnace.b > 0 ? `Queimando ${Math.round((furnace.c / 10) * 100)}%` : 'Clique um item abaixo e clique no slot'}
              </div>
              <button type="button" onClick={takeFurnaceOut} className="flex flex-col items-center gap-1 cursor-pointer">
                <span className="font-bold text-slate-900">Resultado</span>
                <div className="mc-slot w-12 h-12">{renderItemBadge(furnace.o)}</div>
              </button>
            </div>
          )}

          {kind === 'chest' && chest && (
            <div className="grid grid-cols-9 gap-1 bg-black/15 p-2 border border-slate-600">
              {chest.slots.map((st, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    const next = cloneSv();
                    const curChest = next.chests[containerKey]
                      ? { slots: next.chests[containerKey].slots.map((s) => (s ? { ...s } : null)) }
                      : { slots: Array(27).fill(null) };
                    if (selectedInvIdx !== null) {
                      const tmp = curChest.slots[idx];
                      curChest.slots[idx] = next.inv[selectedInvIdx];
                      next.inv[selectedInvIdx] = tmp;
                      setSelectedInvIdx(null);
                    } else if (curChest.slots[idx]) {
                      for (let i = 0; i < next.inv.length; i++) {
                        if (!next.inv[i]) {
                          next.inv[i] = curChest.slots[idx];
                          curChest.slots[idx] = null;
                          break;
                        }
                      }
                    }
                    next.chests[containerKey] = curChest;
                    onUpdateSv(next);
                  }}
                  className="mc-slot aspect-square cursor-pointer"
                >
                  {renderItemBadge(st)}
                </button>
              ))}
            </div>
          )}

          {/* Player 36-Slot Inventory */}
          <div>
            <div className="text-xs font-bold text-slate-900 mb-1">SEU INVENTÁRIO (36 SLOTS)</div>
            <div className="grid grid-cols-9 gap-1">
              {sv.inv.map((st, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    if (selectedInvIdx === null) {
                      if (st) setSelectedInvIdx(idx);
                    } else if (selectedInvIdx === idx) {
                      setSelectedInvIdx(null);
                    } else {
                      const next = cloneSv();
                      const tmp = next.inv[idx];
                      next.inv[idx] = next.inv[selectedInvIdx];
                      next.inv[selectedInvIdx] = tmp;
                      setSelectedInvIdx(null);
                      onUpdateSv(next);
                    }
                  }}
                  className={`aspect-square cursor-pointer ${selectedInvIdx === idx ? 'mc-slot-active' : 'mc-slot'}`}
                >
                  {renderItemBadge(st)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
