/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Redo2, Undo2, X } from 'lucide-react';
import { BUILD_CATS, BUILD_MODES, PFLIST, type BuildToolConfig } from '../game/buildTools.ts';

interface BuildToolsPanelProps {
  enabled: boolean;
  config: BuildToolConfig;
  canUndo: boolean;
  canRedo: boolean;
  hasPoint1: boolean;
  onToggleEnabled: (v: boolean) => void;
  onChangeConfig: (cfg: BuildToolConfig) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClearPoint: () => void;
  onClose: () => void;
}

export function BuildToolsPanel({
  enabled,
  config,
  canUndo,
  canRedo,
  hasPoint1,
  onToggleEnabled,
  onChangeConfig,
  onUndo,
  onRedo,
  onClearPoint,
  onClose,
}: BuildToolsPanelProps) {
  const patch = (partial: Partial<BuildToolConfig>) => {
    onChangeConfig({ ...config, ...partial });
  };

  const filteredModes = BUILD_MODES.filter((m) => config.cat === 'all' || m[2] === config.cat);

  return (
    <div className="fixed right-3 top-14 z-25 w-[min(320px,92vw)] max-h-[75vh] mc-dark-panel flex flex-col text-xs">
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-700">
        <span className="font-bold text-amber-300 mc-font">FERRAMENTAS V54 (58 FORMAS + 32 PREFABS)</span>
        <button type="button" onClick={onClose} aria-label="Fechar ferramentas" className="mc-btn px-1.5 py-0.5 text-xs">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-3 overflow-y-auto mc-scroll space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onToggleEnabled(!enabled)}
            className={`mc-btn flex-1 py-1.5 ${enabled ? 'mc-btn-green' : ''}`}
          >
            {enabled ? 'Modo Construção ATIVO' : 'Ativar Pincel de Construção'}
          </button>
          <button type="button" disabled={!canUndo} onClick={onUndo} aria-label="Desfazer construção" className="mc-btn py-1.5 px-2">
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" disabled={!canRedo} onClick={onRedo} aria-label="Refazer construção" className="mc-btn py-1.5 px-2">
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {hasPoint1 && (
          <div className="bg-sky-950/80 border border-sky-500 px-2.5 py-1.5 flex items-center justify-between">
            <span className="text-sky-200">Ponto 1 marcado — clique botão direito no Ponto 2!</span>
            <button type="button" onClick={onClearPoint} className="mc-btn text-[10px] py-0.5 px-1.5">
              Limpar
            </button>
          </div>
        )}

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Categoria</label>
          <select value={config.cat} onChange={(e) => patch({ cat: e.target.value })} className="mc-input w-full text-xs">
            {BUILD_CATS.map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Forma / Estrutura</label>
          <select value={config.mode} onChange={(e) => patch({ mode: e.target.value })} className="mc-input w-full text-xs">
            {filteredModes.map(([id, , , label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
            <optgroup label="Prefabs Prontos (1 Clique)">
              {PFLIST.map(([id, , , label]) => (
                <option key={`pf_${id}`} value={`pf_${id}`}>
                  {label}
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400">Altura (h): {config.h}</label>
            <input type="range" min={1} max={32} value={config.h} onChange={(e) => patch({ h: Number(e.target.value) })} className="w-full accent-emerald-500" />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400">Espessura: {config.thick}</label>
            <input type="range" min={1} max={8} value={config.thick} onChange={(e) => patch({ thick: Number(e.target.value) })} className="w-full accent-emerald-500" />
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={config.hollow} onChange={(e) => patch({ hollow: e.target.checked })} className="accent-emerald-500" />
            Oco
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={config.replace} onChange={(e) => patch({ replace: e.target.checked })} className="accent-emerald-500" />
            Só Substituir
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={config.erase} onChange={(e) => patch({ erase: e.target.checked })} className="accent-emerald-500" />
            Apagar Área
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={config.mix} onChange={(e) => patch({ mix: e.target.checked })} className="accent-emerald-500" />
            Misturar Blocos
          </label>
        </div>
      </div>
    </div>
  );
}
