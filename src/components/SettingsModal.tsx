/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Download, Gamepad2, Monitor, RotateCcw, Shield, Sun, X } from 'lucide-react';
import { useState } from 'react';
import type { KeyBinds, PerfConfig, PerfPresetId } from '../types/game.ts';
import { isStandaloneProtocol } from '../game/physics.ts';
import { DEFAULT_KEYBINDS, DEFAULT_PERF_CONFIG, PERF_PRESETS } from '../game/storage.ts';

interface SettingsModalProps {
  perf: PerfConfig;
  onChange: (next: PerfConfig) => void;
  onClose: () => void;
}

const KEY_LABELS: Array<{ key: keyof KeyBinds; label: string }> = [
  { key: 'perspective', label: 'Trocar Perspectiva (1ª / 3ª Pessoa)' },
  { key: 'chat', label: 'Abrir Chat & Trapaças' },
  { key: 'inventory', label: 'Inventário / Crafting' },
  { key: 'fly', label: 'Ativar / Desativar Voo' },
  { key: 'collision', label: 'Alternar Colisão (Noclip)' },
  { key: 'buildTools', label: 'Ferramentas de Construção V54' },
  { key: 'flashlight', label: 'Lanterna do Jogador' },
  { key: 'debug', label: 'Painel Debug F3' },
  { key: 'respawn', label: 'Voltar ao Ponto de Spawn' },
  { key: 'zoom', label: 'Zoom da Câmera (Segurar)' },
  { key: 'hideHud', label: 'Ocultar / Mostrar HUD' },
  { key: 'simRender', label: 'Alternar Render Simulada (LOD)' },
];

const PRESET_LIST: Array<{ id: Exclude<PerfPresetId, 'custom'>; label: string; desc: string }> = [
  { id: 'sim', label: 'Simulada', desc: 'Horizonte LOD estendido' },
  { id: 'potato', label: 'Batata', desc: 'Máximo FPS em notebooks' },
  { id: 'balanced', label: 'Equilibrado', desc: 'Qualidade & desempenho' },
  { id: 'ultra', label: 'Ultra', desc: 'Sombras & RTX' },
  { id: 'cinematic', label: 'Cinema', desc: 'Fidelidade máxima' },
];

export function SettingsModal({ perf, onChange, onClose }: SettingsModalProps) {
  const [tab, setTab] = useState<'game' | 'graphics' | 'light' | 'shadows'>('game');
  const [listeningKey, setListeningKey] = useState<keyof KeyBinds | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState('');

  const patch = (partial: Partial<PerfConfig>) => {
    onChange({ ...perf, preset: 'custom', ...partial });
  };

  const applyPreset = (presetId: Exclude<PerfPresetId, 'custom'>) => {
    onChange({
      ...perf,
      ...PERF_PRESETS[presetId],
      preset: presetId,
    });
  };

  const handleCaptureKey = (k: keyof KeyBinds) => {
    setListeningKey(k);
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      window.removeEventListener('keydown', handler, true);
      setListeningKey(null);
      if (e.code === 'Escape') return;
      onChange({
        ...perf,
        keybinds: {
          ...perf.keybinds,
          [k]: e.code,
        },
      });
    };
    window.addEventListener('keydown', handler, true);
  };

  const handleDownloadGame = async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadMsg('');
    try {
      if (isStandaloneProtocol()) {
        const html = `<!doctype html>\n${document.documentElement.outerHTML}`;
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'world-block-completo.html';
        a.click();
        URL.revokeObjectURL(url);
        setDownloadMsg('Arquivo HTML completo salvo!');
      } else {
        const res = await fetch('/api/download-game');
        if (!res.ok) throw new Error('Falha ao compilar o arquivo completo.');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'world-block-completo.html';
        a.click();
        URL.revokeObjectURL(url);
        setDownloadMsg('Download de world-block-completo.html iniciado!');
      }
    } catch (err) {
      setDownloadMsg(err instanceof Error ? err.message : 'Erro ao baixar arquivo do jogo.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-3 md:p-6">
      <div className="mc-dark-panel w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-700 bg-slate-950/60">
          <div>
            <h2 className="text-lg font-black text-emerald-400">Configurações</h2>
            <p className="text-[11px] text-slate-400">Desempenho, física, luz, sombras, atalhos e exportação offline</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar configurações" className="mc-btn px-2.5 py-1 text-xs">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 5 Preset Pills */}
        <div className="px-5 py-3 border-b border-slate-800 bg-slate-900/70">
          <div className="text-[11px] font-bold text-amber-300 uppercase tracking-wider mb-2">
            Perfis Rápidos de Desempenho
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {PRESET_LIST.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={`p-2 rounded-lg border text-left cursor-pointer transition-colors ${
                  perf.preset === p.id
                    ? 'bg-emerald-900/75 border-emerald-400 text-white'
                    : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="font-bold text-xs">{p.label}</div>
                <div className="text-[10px] text-slate-400 truncate">{p.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* 4 Tabs */}
        <div className="flex flex-wrap gap-2 px-5 py-2.5 border-b border-slate-800">
          <button type="button" onClick={() => setTab('game')} className={`qchip ${tab === 'game' ? 'active' : ''}`}>
            <Gamepad2 className="w-3.5 h-3.5" /> Jogo & Controles
          </button>
          <button type="button" onClick={() => setTab('graphics')} className={`qchip ${tab === 'graphics' ? 'active' : ''}`}>
            <Monitor className="w-3.5 h-3.5" /> Gráficos & Água
          </button>
          <button type="button" onClick={() => setTab('light')} className={`qchip ${tab === 'light' ? 'active' : ''}`}>
            <Sun className="w-3.5 h-3.5" /> Luz & Atmosfera
          </button>
          <button type="button" onClick={() => setTab('shadows')} className={`qchip ${tab === 'shadows' ? 'active' : ''}`}>
            <Shield className="w-3.5 h-3.5" /> Sombras
          </button>
        </div>

        <div className="p-5 overflow-y-auto mc-scroll space-y-4 text-xs flex-1">
          {tab === 'game' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-slate-900/75 border border-slate-800 rounded-xl p-3.5">
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Velocidade Base</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.playerSpeed.toFixed(1)}x</span>
                  </div>
                  <input type="range" min={0.5} max={3} step={0.1} value={perf.playerSpeed} onChange={(e) => patch({ playerSpeed: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Multiplicador Voo</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.flyMult.toFixed(1)}x</span>
                  </div>
                  <input type="range" min={0.5} max={3} step={0.1} value={perf.flyMult} onChange={(e) => patch({ flyMult: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Gravidade</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.gravityMult.toFixed(1)}x</span>
                  </div>
                  <input type="range" min={0.3} max={2.5} step={0.1} value={perf.gravityMult} onChange={(e) => patch({ gravityMult: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Altura do Pulo (blocos)</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.jumpBlocks}</span>
                  </div>
                  <input type="range" min={1} max={6} step={0.5} value={perf.jumpBlocks} onChange={(e) => patch({ jumpBlocks: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Altura Pulo Duplo</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.doubleJumpHeight}</span>
                  </div>
                  <input type="range" min={1} max={10} step={0.5} value={perf.doubleJumpHeight} onChange={(e) => patch({ doubleJumpHeight: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Sensibilidade Mouse</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.mouseSens}%</span>
                  </div>
                  <input type="range" min={25} max={250} step={5} value={perf.mouseSens} onChange={(e) => patch({ mouseSens: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Escala do HUD</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.hudScale}%</span>
                  </div>
                  <input type="range" min={70} max={140} step={5} value={perf.hudScale} onChange={(e) => patch({ hudScale: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Autosalvamento (seg)</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.autoSaveSec}s</span>
                  </div>
                  <input type="range" min={0} max={120} step={5} value={perf.autoSaveSec} onChange={(e) => patch({ autoSaveSec: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Cadência Quebra/Coloca (ms)</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.actionDelay}ms</span>
                  </div>
                  <input type="range" min={40} max={300} step={10} value={perf.actionDelay} onChange={(e) => patch({ actionDelay: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-900/75 border border-slate-800 rounded-xl p-3.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.doubleJump} onChange={(e) => patch({ doubleJump: e.target.checked })} className="accent-emerald-500" />
                  Pulo Duplo no Ar
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.fallDamage} onChange={(e) => patch({ fallDamage: e.target.checked })} className="accent-emerald-500" />
                  Dano de Queda
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.edgeSafe} onChange={(e) => patch({ edgeSafe: e.target.checked })} className="accent-emerald-500" />
                  Borda Segura (Shift)
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.autoSprint} onChange={(e) => patch({ autoSprint: e.target.checked })} className="accent-emerald-500" />
                  Corrida Automática
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.invertY} onChange={(e) => patch({ invertY: e.target.checked })} className="accent-emerald-500" />
                  Inverter Eixo Y
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.audio} onChange={(e) => patch({ audio: e.target.checked })} className="accent-emerald-500" />
                  Efeitos Sonoros
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.showDebug} onChange={(e) => patch({ showDebug: e.target.checked })} className="accent-emerald-500" />
                  Mostrar Painel F3
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.hideHotbar} onChange={(e) => patch({ hideHotbar: e.target.checked })} className="accent-emerald-500" />
                  Ocultar Hotbar
                </label>
              </div>

              {/* Crosshair customization */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-900/75 border border-slate-800 rounded-xl p-3.5 items-end">
                <div>
                  <label className="block text-slate-300 mb-1">Estilo da Mira</label>
                  <select value={perf.crosshairStyle} onChange={(e) => patch({ crosshairStyle: e.target.value })} className="mc-input w-full">
                    <option value="plus">Cruz (+)</option>
                    <option value="dot">Ponto (•)</option>
                    <option value="circle">Círculo (○)</option>
                    <option value="cross_x">X Diagnonal (✕)</option>
                    <option value="bracket">Colchetes ([ ])</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Cor da Mira</label>
                  <input type="color" value={perf.crosshairColor} onChange={(e) => patch({ crosshairColor: e.target.value })} className="h-9 w-full bg-black border border-slate-700 rounded" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Tamanho</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.crosshairSize}px</span>
                  </div>
                  <input type="range" min={10} max={42} step={2} value={perf.crosshairSize} onChange={(e) => patch({ crosshairSize: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <label className="flex items-center gap-2 cursor-pointer pb-2">
                  <input type="checkbox" checked={perf.crosshairOutline} onChange={(e) => patch({ crosshairOutline: e.target.checked })} className="accent-emerald-500" />
                  Contorno Escuro
                </label>
              </div>

              {/* Keybinds */}
              <div className="space-y-1.5">
                <div className="font-bold text-amber-300">ATALHOS DE TECLADO (CLIQUE PARA ALTERAR)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {KEY_LABELS.map((item) => (
                    <div key={item.key} className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-200 truncate">{item.label}</span>
                      <button
                        type="button"
                        onClick={() => handleCaptureKey(item.key)}
                        className={`mc-btn font-mono text-[11px] py-1 px-2.5 shrink-0 ${listeningKey === item.key ? 'mc-btn-green' : ''}`}
                      >
                        {listeningKey === item.key ? 'Tecla...' : perf.keybinds[item.key]}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'graphics' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-900/75 border border-slate-800 rounded-xl p-3.5">
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Distância de Render (Chunks)</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.renderDist}</span>
                  </div>
                  <input type="range" min={2} max={12} step={1} value={perf.renderDist} onChange={(e) => patch({ renderDist: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Chunks por Frame</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.chunksPerFrame}</span>
                  </div>
                  <input type="range" min={1} max={8} step={1} value={perf.chunksPerFrame} onChange={(e) => patch({ chunksPerFrame: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Campo de Visão (FOV)</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.fov}°</span>
                  </div>
                  <input type="range" min={55} max={110} step={1} value={perf.fov} onChange={(e) => patch({ fov: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>FOV no Zoom (Tecla C)</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.zoomFov}°</span>
                  </div>
                  <input type="range" min={12} max={50} step={2} value={perf.zoomFov} onChange={(e) => patch({ zoomFov: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Resolução de Render</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.pixelRatio}%</span>
                  </div>
                  <input type="range" min={50} max={100} step={5} value={perf.pixelRatio} onChange={(e) => patch({ pixelRatio: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Horizonte LOD (Distância)</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.simFarDist} ch</span>
                  </div>
                  <input type="range" min={10} max={42} step={2} value={perf.simFarDist} onChange={(e) => patch({ simFarDist: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-900/75 border border-slate-800 rounded-xl p-3.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.simRender} onChange={(e) => patch({ simRender: e.target.checked })} className="accent-emerald-500" />
                  Render Simulada (Anel LOD)
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.dynRes} onChange={(e) => patch({ dynRes: e.target.checked })} className="accent-emerald-500" />
                  Resolução Dinâmica (FPS)
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.fog} onChange={(e) => patch({ fog: e.target.checked })} className="accent-emerald-500" />
                  Neblina do Horizonte
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.clouds} onChange={(e) => patch({ clouds: e.target.checked })} className="accent-emerald-500" />
                  Nuvens 3D no Céu
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.bobbing} onChange={(e) => patch({ bobbing: e.target.checked })} className="accent-emerald-500" />
                  Balanço ao Caminhar
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.particlesOn} onChange={(e) => patch({ particlesOn: e.target.checked })} className="accent-emerald-500" />
                  Partículas 3D de Blocos
                </label>
              </div>

              {/* V30 Underwater Settings */}
              <div className="bg-slate-900/75 border border-sky-800/60 rounded-xl p-3.5 space-y-3">
                <div className="font-bold text-sky-300">Água & Submersão</div>
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={perf.waterOverlay} onChange={(e) => patch({ waterOverlay: e.target.checked })} className="accent-sky-500" />
                    Efeito de Tela Submersa
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={perf.waterBubbles} onChange={(e) => patch({ waterBubbles: e.target.checked })} className="accent-sky-500" />
                    Barra de Bolhas de Ar
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={perf.waterDrown} onChange={(e) => patch({ waterDrown: e.target.checked })} className="accent-sky-500" />
                    Dano por Afogamento
                  </label>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span>Clareza Debaixo d&apos;Água</span>
                      <span className="font-mono text-sky-300 tabular-nums">{perf.waterClarity}%</span>
                    </div>
                    <input type="range" min={30} max={250} step={10} value={perf.waterClarity} onChange={(e) => patch({ waterClarity: Number(e.target.value) })} className="w-full accent-sky-500" />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span>Fôlego Submerso</span>
                      <span className="font-mono text-sky-300 tabular-nums">{perf.waterAirSec}s</span>
                    </div>
                    <input type="range" min={5} max={45} step={1} value={perf.waterAirSec} onChange={(e) => patch({ waterAirSec: Number(e.target.value) })} className="w-full accent-sky-500" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'light' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-4 bg-slate-900/75 border border-slate-800 rounded-xl p-3.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.dayNightAuto} onChange={(e) => patch({ dayNightAuto: e.target.checked })} className="accent-amber-500" />
                  Ciclo Dia / Tarde / Noite Automático
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.rtxOn} onChange={(e) => patch({ rtxOn: e.target.checked })} className="accent-amber-500" />
                  Modo RTX+ (Reflexos de Ambiente)
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-900/75 border border-slate-800 rounded-xl p-3.5">
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Duração Ciclo Dia/Noite</span>
                    <span className="font-mono text-amber-300 tabular-nums">{perf.dayNightDuration}s</span>
                  </div>
                  <input type="range" min={20} max={300} step={10} value={perf.dayNightDuration} onChange={(e) => patch({ dayNightDuration: Number(e.target.value) })} className="w-full accent-amber-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Brilho Luzes Dinâmicas</span>
                    <span className="font-mono text-amber-300 tabular-nums">{perf.lightBrightness.toFixed(1)}x</span>
                  </div>
                  <input type="range" min={0.4} max={3.5} step={0.1} value={perf.lightBrightness} onChange={(e) => patch({ lightBrightness: Number(e.target.value) })} className="w-full accent-amber-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Máx. Pontos de Luz Ativos</span>
                    <span className="font-mono text-amber-300 tabular-nums">{perf.maxLights}</span>
                  </div>
                  <input type="range" min={2} max={32} step={1} value={perf.maxLights} onChange={(e) => patch({ maxLights: Number(e.target.value) })} className="w-full accent-amber-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Exposição</span>
                    <span className="font-mono text-amber-300 tabular-nums">{perf.exposure.toFixed(2)}</span>
                  </div>
                  <input type="range" min={0.6} max={1.8} step={0.05} value={perf.exposure} onChange={(e) => patch({ exposure: Number(e.target.value) })} className="w-full accent-amber-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Gama Dia</span>
                    <span className="font-mono text-amber-300 tabular-nums">{perf.gammaDay.toFixed(2)}</span>
                  </div>
                  <input type="range" min={0.6} max={1.6} step={0.05} value={perf.gammaDay} onChange={(e) => patch({ gammaDay: Number(e.target.value) })} className="w-full accent-amber-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Gama Noite</span>
                    <span className="font-mono text-amber-300 tabular-nums">{perf.gammaNight.toFixed(2)}</span>
                  </div>
                  <input type="range" min={0.6} max={1.6} step={0.05} value={perf.gammaNight} onChange={(e) => patch({ gammaNight: Number(e.target.value) })} className="w-full accent-amber-500" />
                </div>
              </div>
            </div>
          )}

          {tab === 'shadows' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-4 bg-slate-900/75 border border-slate-800 rounded-xl p-3.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.shadows} onChange={(e) => patch({ shadows: e.target.checked })} className="accent-emerald-500" />
                  Ativar Sombras Direcionais do Sol
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={perf.shadowSnap} onChange={(e) => patch({ shadowSnap: e.target.checked })} className="accent-emerald-500" />
                  Alinhar Pixels (Menos Cintilação)
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-900/75 border border-slate-800 rounded-xl p-3.5">
                <div>
                  <label className="block text-slate-300 mb-1">Qualidade do Mapa de Sombra</label>
                  <select value={perf.shadowQuality} onChange={(e) => patch({ shadowQuality: e.target.value as PerfConfig['shadowQuality'] })} className="mc-input w-full">
                    <option value="low">Baixa (1024px)</option>
                    <option value="medium">Média (2048px)</option>
                    <option value="high">Alta (3072px)</option>
                    <option value="ultra">Ultra (4096px)</option>
                  </select>
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Alcance da Sombra</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.shadowDist}</span>
                  </div>
                  <input type="range" min={40} max={200} step={10} value={perf.shadowDist} onChange={(e) => patch({ shadowDist: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Atualizar Sombra a Cada</span>
                    <span className="font-mono text-emerald-300 tabular-nums">{perf.shadowEvery} frame(s)</span>
                  </div>
                  <input type="range" min={1} max={6} step={1} value={perf.shadowEvery} onChange={(e) => patch({ shadowEvery: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </div>
              </div>
            </div>
          )}

          {/* Standalone HTML Download Section */}
          <div className="bg-slate-900 border border-emerald-700/60 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-emerald-300">Baixar Jogo Atualizado Completo (.html)</div>
              <div className="text-[11px] text-slate-400">
                Exporta um único arquivo HTML independente para jogar offline direto no navegador sem internet.
              </div>
              {downloadMsg && <div className="text-[11px] text-amber-300 mt-1">{downloadMsg}</div>}
            </div>
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadGame()}
              className="mc-btn mc-btn-green text-xs px-4 py-2 shrink-0"
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Gerando Arquivo...' : 'Baixar Jogo (.html)'}
            </button>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex flex-wrap justify-between items-center gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_PERF_CONFIG, keybinds: { ...DEFAULT_KEYBINDS } })}
              className="mc-btn text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurar Padrões
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadGame()}
              className="mc-btn text-xs text-emerald-300 border-emerald-700"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              {downloading ? 'Gerando...' : 'Baixar Jogo (.html)'}
            </button>
          </div>
          <button type="button" onClick={onClose} className="mc-btn mc-btn-green text-xs px-5 py-2">
            Concluído
          </button>
        </div>
      </div>
    </div>
  );
}
