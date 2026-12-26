/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Copy, Dice5, Download, Globe, Plus, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { GameMode, TimeMode, WorldConfig, WorldSaveData } from '../types/game.ts';
import { deleteWorld, loadWorldsList, saveWorld } from '../game/storage.ts';
import { newSurvivalState } from '../game/survival.ts';
import { BIOME_NAMES } from '../game/worldGen.ts';

interface WorldsModalProps {
  onPlayWorld: (save: WorldSaveData, openOnlineAfter: boolean) => void;
  onClose: () => void;
}

const WORLD_TYPES: Array<{ id: WorldConfig['worldType']; title: string; desc: string }> = [
  { id: 'normal', title: 'Normal', desc: '19 biomas equilibrados' },
  { id: 'flat', title: 'Plano', desc: 'Terreno reto p/ construir' },
  { id: 'amplified', title: 'Amplificado', desc: 'Montanhas gigantes' },
  { id: 'skyblock', title: 'Sky Block', desc: 'Ilhas flutuantes no vazio' },
  { id: 'islands', title: 'Arquipélago', desc: 'Ilhas cercadas por mar' },
  { id: 'ocean', title: 'Oceano', desc: 'Águas profundas e recifes' },
  { id: 'caves', title: 'Cavernas', desc: 'Grutas e túneis amplos' },
  { id: 'extreme', title: 'Extremo', desc: 'Penhascos vertiginosos' },
  { id: 'underworld', title: 'Submundo', desc: 'Caverna fechada no teto' },
];

const RANDOM_NAMES = ['Vale Esmeralda', 'Terra das Nuvens', 'Pico de Diamante', 'Reino Antigo', 'Ilha Solaris', 'Costa Real', 'Horizonte Verde'];

export function WorldsModal({ onPlayWorld, onClose }: WorldsModalProps) {
  const [worlds, setWorlds] = useState<WorldSaveData[]>([]);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'seed'>('recent');
  const [tab, setTab] = useState<'basic' | 'terrain' | 'gen' | 'game'>('basic');

  // Creator form state
  const [name, setName] = useState('Novo Mundo');
  const [mode, setMode] = useState<GameMode>('creative');
  const [worldType, setWorldType] = useState<WorldConfig['worldType']>('normal');
  const [biomePreference, setBiomePreference] = useState('auto');
  const [seedText, setSeedText] = useState(() => String(Math.floor(Math.random() * 90000000)));
  const [terrainScale, setTerrainScale] = useState(100);
  const [seaLevel, setSeaLevel] = useState(6);
  const [enableCaves, setEnableCaves] = useState(true);
  const [enableRavines, setEnableRavines] = useState(true);
  const [enableTrees, setEnableTrees] = useState(true);
  const [enableStructures, setEnableStructures] = useState(true);
  const [enableDecor, setEnableDecor] = useState(true);
  const [startTime, setStartTime] = useState<TimeMode>(0);
  const [spawnX, setSpawnX] = useState(4);
  const [spawnZ, setSpawnZ] = useState(4);
  const [startFlying, setStartFlying] = useState(false);
  const [copiedSeed, setCopiedSeed] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    const list = await loadWorldsList();
    setWorlds(list);
    if (list.length > 0 && !selectedName) setSelectedName(list[0].name);
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredWorlds = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = worlds.filter(
      (w) => !q || w.name.toLowerCase().includes(q) || String(w.config.seed).includes(q) || w.config.worldType.includes(q),
    );
    if (sortBy === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (sortBy === 'seed') list.sort((a, b) => a.config.seed - b.config.seed);
    else list.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    return list;
  }, [worlds, search, sortBy]);

  const applyTemplate = (tpl: 'classic' | 'islands' | 'peaks' | 'desert' | 'creative' | 'hard') => {
    if (tpl === 'classic') {
      setWorldType('normal');
      setBiomePreference('auto');
      setTerrainScale(100);
      setSeaLevel(6);
      setEnableTrees(true);
      setEnableStructures(true);
      setEnableDecor(true);
      setEnableCaves(true);
      setEnableRavines(true);
      setMode('creative');
    } else if (tpl === 'islands') {
      setWorldType('islands');
      setBiomePreference('auto');
      setTerrainScale(100);
      setSeaLevel(8);
      setEnableTrees(true);
      setEnableStructures(true);
    } else if (tpl === 'peaks') {
      setWorldType('amplified');
      setBiomePreference('mountains');
      setTerrainScale(170);
      setSeaLevel(6);
      setEnableCaves(true);
      setEnableRavines(true);
    } else if (tpl === 'desert') {
      setWorldType('normal');
      setBiomePreference('desert');
      setTerrainScale(90);
      setSeaLevel(5);
      setEnableTrees(false);
      setEnableStructures(true);
    } else if (tpl === 'creative') {
      setWorldType('flat');
      setBiomePreference('plains');
      setTerrainScale(60);
      setSeaLevel(4);
      setEnableTrees(false);
      setEnableStructures(false);
      setEnableDecor(false);
      setEnableCaves(false);
      setEnableRavines(false);
      setMode('creative');
      setStartFlying(true);
    } else if (tpl === 'hard') {
      setWorldType('extreme');
      setBiomePreference('volcanic');
      setTerrainScale(160);
      setSeaLevel(6);
      setMode('survival');
      setStartTime(2);
    }
  };

  const resetFormDefaults = () => {
    setName('Novo Mundo');
    setMode('creative');
    setWorldType('normal');
    setBiomePreference('auto');
    setSeedText(String(Math.floor(Math.random() * 90000000)));
    setTerrainScale(100);
    setSeaLevel(6);
    setEnableCaves(true);
    setEnableRavines(true);
    setEnableTrees(true);
    setEnableStructures(true);
    setEnableDecor(true);
    setStartTime(0);
    setSpawnX(4);
    setSpawnZ(4);
    setStartFlying(false);
  };

  const handleCreate = async (openOnline: boolean) => {
    const cleanName = name.trim() || `Mundo ${Date.now() % 10000}`;
    const numSeed =
      Number(seedText) || Math.abs(seedText.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7)) || Math.floor(Math.random() * 999999);
    const config: WorldConfig = {
      seed: numSeed,
      worldType,
      biomePreference,
      enableTrees,
      enableStructures,
      enableDecor,
      enableCaves,
      enableRavines,
      terrainScale: terrainScale / 100,
      seaLevel,
      startTime,
      startFlying: mode === 'creative' && startFlying,
      spawnX,
      spawnZ,
      sv: newSurvivalState(mode),
    };
    const save: WorldSaveData = {
      name: cleanName,
      savedAt: Date.now(),
      config,
      changes: [],
      timeMode: startTime,
      weather: 'clear',
    };
    await saveWorld(save);
    onPlayWorld(save, openOnline);
  };

  const handleExport = (w: WorldSaveData) => {
    const blob = new Blob([JSON.stringify(w, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${w.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.mcworld.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fr = new FileReader();
    fr.onload = async () => {
      try {
        const parsed = JSON.parse(String(fr.result || '')) as WorldSaveData;
        if (!parsed?.name || !parsed?.config) return;
        await saveWorld(parsed);
        await refresh();
      } catch {
        // ignore invalid json
      }
    };
    fr.readAsText(file);
  };

  // V55 Keyboard shortcuts inside Worlds Modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.altKey && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        const tabs: Array<typeof tab> = ['basic', 'terrain', 'gen', 'game'];
        setTab(tabs[Number(e.key) - 1]);
        return;
      }
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault();
        void handleCreate(false);
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (filteredWorlds.length === 0) return;
        const idx = filteredWorlds.findIndex((w) => w.name === selectedName);
        const nextIdx = e.key === 'ArrowDown' ? Math.min(filteredWorlds.length - 1, idx + 1) : Math.max(0, idx - 1);
        setSelectedName(filteredWorlds[nextIdx].name);
      } else if (e.key === 'Enter' && selectedName) {
        const w = filteredWorlds.find((x) => x.name === selectedName);
        if (w) onPlayWorld(w, false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-3 md:p-6">
      <div className="mc-dark-panel w-full max-w-[1140px] max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-700 bg-slate-950/60">
          <div>
            <h2 className="text-xl font-black text-emerald-400">Mundos</h2>
            <p className="text-xs text-slate-400">Jogue um mundo salvo à esquerda ou crie um novo à direita</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="mc-btn text-xs cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Importar .json
              <input type="file" accept=".json,.mcworld,application/json" onChange={handleImport} className="hidden" />
            </label>
            <button type="button" onClick={onClose} aria-label="Voltar" className="mc-btn text-xs px-3">
              <X className="w-4 h-4" /> Voltar
            </button>
          </div>
        </div>

        {/* Dual Pane Body */}
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] flex-1 min-h-0 overflow-hidden">
          {/* Left Pane: Saved Worlds List */}
          <section className="flex flex-col gap-2.5 p-4 border-b lg:border-b-0 lg:border-r border-slate-700/80 min-h-0 max-h-[38vh] lg:max-h-none bg-slate-950/35">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
                Seus Mundos ({filteredWorlds.length})
              </h3>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar mundo ou seed..."
                  className="mc-input w-full pl-8 py-1.5 text-xs"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'recent' | 'name' | 'seed')}
                className="mc-input py-1.5 text-xs"
              >
                <option value="recent">Recentes</option>
                <option value="name">Nome</option>
                <option value="seed">Seed</option>
              </select>
            </div>

            <div className="flex-1 overflow-y-auto mc-scroll space-y-2 pr-1">
              {filteredWorlds.length === 0 ? (
                <div className="text-xs text-slate-400 text-center p-6 border border-slate-800 rounded-xl bg-slate-900/60">
                  {worlds.length === 0 ? 'Nenhum mundo salvo ainda. Crie um novo ao lado!' : 'Nenhum mundo encontrado.'}
                </div>
              ) : (
                filteredWorlds.map((w) => {
                  const selected = selectedName === w.name;
                  return (
                    <div
                      key={w.name}
                      onClick={() => setSelectedName(w.name)}
                      onDoubleClick={() => onPlayWorld(w, false)}
                      className={`p-3 rounded-xl border transition-colors cursor-pointer ${
                        selected ? 'bg-slate-800/95 border-emerald-500' : 'bg-slate-900/90 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-white truncate">{w.name}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                            {w.config.sv?.mode === 'survival' ? 'Sobrevivência' : 'Criativo'} · {w.config.worldType} · Seed {w.config.seed}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                            {w.changes?.length || 0} blocos alterados · {new Date(w.savedAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                        <button type="button" onClick={() => onPlayWorld(w, false)} className="mc-btn mc-btn-green text-xs py-1 px-2.5">
                          Jogar Offline
                        </button>
                        <button type="button" onClick={() => onPlayWorld(w, true)} className="mc-btn text-xs py-1 px-2">
                          <Globe className="w-3 h-3 text-emerald-400" /> Online
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleExport(w);
                          }}
                          aria-label={`Exportar ${w.name}`}
                          className="mc-btn text-xs py-1 px-2"
                        >
                          <Download className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await deleteWorld(w.name);
                            await refresh();
                          }}
                          aria-label={`Excluir ${w.name}`}
                          className="mc-btn mc-btn-red text-xs py-1 px-2 ml-auto"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Right Pane: 4-Tab World Creator */}
          <section className="flex flex-col min-h-0">
            {/* Tabs */}
            <div className="flex flex-wrap gap-1.5 px-4 pt-3 pb-2 border-b border-slate-800">
              <button type="button" onClick={() => setTab('basic')} className={`qchip ${tab === 'basic' ? 'active' : ''}`}>
                Básico
              </button>
              <button type="button" onClick={() => setTab('terrain')} className={`qchip ${tab === 'terrain' ? 'active' : ''}`}>
                Terreno
              </button>
              <button type="button" onClick={() => setTab('gen')} className={`qchip ${tab === 'gen' ? 'active' : ''}`}>
                Geração
              </button>
              <button type="button" onClick={() => setTab('game')} className={`qchip ${tab === 'game' ? 'active' : ''}`}>
                Jogo & Spawn
              </button>
            </div>

            {/* Tab Panes */}
            <div className="flex-1 overflow-y-auto mc-scroll p-4 space-y-4 text-xs">
              {tab === 'basic' && (
                <>
                  <div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase mb-1.5">Modelos Rápidos</div>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => applyTemplate('classic')} className="qchip">Clássico</button>
                      <button type="button" onClick={() => applyTemplate('islands')} className="qchip">Ilhas</button>
                      <button type="button" onClick={() => applyTemplate('peaks')} className="qchip">Montanhas Épicas</button>
                      <button type="button" onClick={() => applyTemplate('desert')} className="qchip">Deserto</button>
                      <button type="button" onClick={() => applyTemplate('creative')} className="qchip">Criativo Plano</button>
                      <button type="button" onClick={() => applyTemplate('hard')} className="qchip">Desafio Extremo</button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="wb-w-name" className="block font-semibold text-slate-300 mb-1">Nome do Mundo</label>
                      <div className="flex gap-1.5">
                        <input
                          id="wb-w-name"
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="mc-input flex-1 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setName(RANDOM_NAMES[Math.floor(Math.random() * RANDOM_NAMES.length)])}
                          title="Nome aleatório"
                          className="mc-btn px-2.5"
                        >
                          <Dice5 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="wb-w-seed" className="block font-semibold text-slate-300 mb-1">Seed (Número ou Texto)</label>
                      <div className="flex gap-1.5">
                        <input
                          id="wb-w-seed"
                          type="text"
                          value={seedText}
                          onChange={(e) => setSeedText(e.target.value)}
                          className="mc-input flex-1 text-sm font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setSeedText(String(Math.floor(Math.random() * 99999999)))}
                          title="Nova seed aleatória"
                          className="mc-btn px-2.5"
                        >
                          <Dice5 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(seedText).catch(() => {});
                            setCopiedSeed(true);
                            setTimeout(() => setCopiedSeed(false), 1200);
                          }}
                          title="Copiar seed"
                          className="mc-btn px-2.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {copiedSeed && <span className="text-[10px] text-emerald-400">Seed copiada!</span>}
                    </div>
                  </div>

                  <div>
                    <div className="font-semibold text-slate-300 mb-1.5">Tipo de Mundo (9 Geradores)</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {WORLD_TYPES.map((wt) => (
                        <button
                          key={wt.id}
                          type="button"
                          onClick={() => setWorldType(wt.id)}
                          className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            worldType === wt.id
                              ? 'bg-emerald-950/70 border-emerald-400 text-white'
                              : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="font-bold text-xs">{wt.title}</div>
                          <div className="text-[10px] text-slate-400">{wt.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {tab === 'terrain' && (
                <div className="space-y-4">
                  <div>
                    <label htmlFor="wb-w-biome" className="block font-semibold text-slate-300 mb-1">Bioma Principal</label>
                    <select
                      id="wb-w-biome"
                      value={biomePreference}
                      onChange={(e) => setBiomePreference(e.target.value)}
                      className="mc-input w-full text-sm"
                    >
                      <option value="auto">Automático (Todos os 19 Biomas)</option>
                      {Object.entries(BIOME_NAMES).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="font-semibold text-slate-300">Relevo (Altura do Terreno)</span>
                      <span className="font-mono text-emerald-400 tabular-nums">{terrainScale}%</span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={220}
                      step={10}
                      value={terrainScale}
                      onChange={(e) => setTerrainScale(Number(e.target.value))}
                      className="w-full accent-emerald-500"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="font-semibold text-slate-300">Nível do Mar</span>
                      <span className="font-mono text-emerald-400 tabular-nums">{seaLevel}</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={14}
                      step={1}
                      value={seaLevel}
                      onChange={(e) => setSeaLevel(Number(e.target.value))}
                      className="w-full accent-emerald-500"
                    />
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <label className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between cursor-pointer">
                      <div>
                        <div className="font-bold text-white">Cavernas</div>
                        <div className="text-[11px] text-slate-400">Túneis e salões subterrâneos</div>
                      </div>
                      <input type="checkbox" checked={enableCaves} onChange={(e) => setEnableCaves(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
                    </label>
                    <label className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between cursor-pointer">
                      <div>
                        <div className="font-bold text-white">Desfiladeiros</div>
                        <div className="text-[11px] text-slate-400">Fendas profundas no relevo</div>
                      </div>
                      <input type="checkbox" checked={enableRavines} onChange={(e) => setEnableRavines(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
                    </label>
                  </div>
                </div>
              )}

              {tab === 'gen' && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <label className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="font-bold text-white">Árvores (16 Espécies)</div>
                      <div className="text-[11px] text-slate-400">Florestas, cerejeiras e baobás</div>
                    </div>
                    <input type="checkbox" checked={enableTrees} onChange={(e) => setEnableTrees(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
                  </label>
                  <label className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="font-bold text-white">Estruturas & Vilas</div>
                      <div className="text-[11px] text-slate-400">Cabanas, pirâmides e portais</div>
                    </div>
                    <input type="checkbox" checked={enableStructures} onChange={(e) => setEnableStructures(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
                  </label>
                  <label className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="font-bold text-white">Decoração Natural</div>
                      <div className="text-[11px] text-slate-400">Flores, cogumelos e grama alta</div>
                    </div>
                    <input type="checkbox" checked={enableDecor} onChange={(e) => setEnableDecor(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
                  </label>
                </div>
              )}

              {tab === 'game' && (
                <div className="space-y-4">
                  <div>
                    <label htmlFor="wb-w-mode" className="block font-semibold text-slate-300 mb-1">Modo de Jogo</label>
                    <select
                      id="wb-w-mode"
                      value={mode}
                      onChange={(e) => setMode(e.target.value as GameMode)}
                      className="mc-input w-full text-sm"
                    >
                      <option value="creative">Criativo (Voo & Blocos Ilimitados)</option>
                      <option value="survival">Sobrevivência (Craft, Fornalha, Fome & Vidas)</option>
                    </select>
                  </div>

                  <div>
                    <div className="font-semibold text-slate-300 mb-1.5">Horário Inicial</div>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        [0, 'Dia'],
                        [1, 'Tarde'],
                        [2, 'Noite'],
                      ] as const).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setStartTime(val)}
                          className={`py-2 rounded-lg border font-bold cursor-pointer ${
                            startTime === val ? 'bg-emerald-800/80 border-emerald-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Spawn X</label>
                      <input type="number" value={spawnX} onChange={(e) => setSpawnX(Number(e.target.value))} className="mc-input w-full text-sm font-mono" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Spawn Z</label>
                      <input type="number" value={spawnZ} onChange={(e) => setSpawnZ(Number(e.target.value))} className="mc-input w-full text-sm font-mono" />
                    </div>
                  </div>

                  <label className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="font-bold text-white">Começar Voando</div>
                      <div className="text-[11px] text-slate-400">Modo voo ativado ao entrar (Criativo)</div>
                    </div>
                    <input type="checkbox" checked={startFlying} onChange={(e) => setStartFlying(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
                  </label>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="border-t border-slate-800 bg-slate-950/60 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={resetFormDefaults} className="mc-btn text-xs">
                <RotateCcw className="w-3.5 h-3.5" /> Padrão
              </button>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void handleCreate(false)} className="mc-btn mc-btn-green text-xs px-4 py-2">
                  <Plus className="w-4 h-4" /> Criar & Jogar Offline
                </button>
                <button type="button" onClick={() => void handleCreate(true)} className="mc-btn text-xs px-4 py-2">
                  <Globe className="w-4 h-4 text-emerald-400" /> Criar & Abrir Online
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
