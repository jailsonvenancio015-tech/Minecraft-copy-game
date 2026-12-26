/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Camera, Globe, Hammer, MessageSquare, Pause } from 'lucide-react';
import type { BlockDef, CameraPerspective, ItemStack, PerfConfig } from '../types/game.ts';
import type { HudTelemetry } from '../engine/WorldEngine.ts';

interface GameHUDProps {
  hud: HudTelemetry;
  hotbar: number[];
  selectedSlot: number;
  registry: Record<number, BlockDef>;
  inv: (ItemStack | null)[];
  perf: PerfConfig;
  roomCode: string | null;
  role: 'offline' | 'host' | 'guest';
  peerCount: number;
  pingMs: number | null;
  reconnecting: boolean;
  onSelectSlot: (idx: number) => void;
  onTogglePerspective: () => void;
  onOpenChat: () => void;
  onToggleBuildTools: () => void;
  onOpenServerModal: () => void;
  onOpenPause: () => void;
}

const PERSPECTIVE_LABEL: Record<CameraPerspective, string> = {
  first: '1ª Pessoa',
  third_back: '3ª Pessoa (Costas)',
  third_front: '3ª Pessoa (Frente)',
};

export function GameHUD({
  hud,
  hotbar,
  selectedSlot,
  registry,
  inv,
  perf,
  roomCode,
  role,
  peerCount,
  pingMs,
  reconnecting,
  onSelectSlot,
  onTogglePerspective,
  onOpenChat,
  onToggleBuildTools,
  onOpenServerModal,
  onOpenPause,
}: GameHUDProps) {
  const isSurvival = hud.mode === 'survival';
  const heldBlockId = isSurvival ? (inv[selectedSlot]?.id || 0) : hotbar[selectedSlot];
  const heldDef = heldBlockId ? registry[heldBlockId] : undefined;
  const scaleFactor = Math.max(0.7, Math.min(1.4, (perf.hudScale || 100) / 100));
  const chSize = perf.crosshairSize || 24;
  const chColor = perf.crosshairColor || '#ffffff';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* V55 Underwater Screen Overlay */}
      {perf.waterOverlay && hud.waterOverlay > 0.01 && (
        <div id="water-overlay" style={{ opacity: Math.min(0.95, 0.45 + hud.waterOverlay * 0.55) }}>
          <div className="wd" style={{ opacity: hud.waterOverlay }} />
          <div id="water-rays" />
        </div>
      )}

      {/* Fire / Heal Status Vignettes */}
      {hud.onFire && <div id="fire-overlay" />}
      {hud.healing && <div id="heal-overlay" />}

      {/* Center Crosshair */}
      {!hud.hudHidden && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none hud-hideable"
          style={{
            filter: perf.crosshairOutline ? 'drop-shadow(0 0 2px #000)' : undefined,
          }}
        >
          {perf.crosshairStyle === 'dot' ? (
            <div
              className="rounded-full"
              style={{
                width: Math.max(5, Math.round(chSize * 0.3)),
                height: Math.max(5, Math.round(chSize * 0.3)),
                backgroundColor: chColor,
              }}
            />
          ) : perf.crosshairStyle === 'circle' ? (
            <div
              className="rounded-full border-2"
              style={{ width: chSize, height: chSize, borderColor: chColor }}
            />
          ) : perf.crosshairStyle === 'cross_x' ? (
            <div className="relative flex items-center justify-center" style={{ width: chSize, height: chSize }}>
              <div className="w-full h-[2px] rotate-45" style={{ backgroundColor: chColor }} />
              <div className="absolute h-full w-[2px] rotate-45" style={{ backgroundColor: chColor }} />
            </div>
          ) : perf.crosshairStyle === 'bracket' ? (
            <div
              className="flex items-center justify-between font-mono font-bold leading-none"
              style={{ width: chSize + 4, color: chColor, fontSize: Math.round(chSize * 0.85) }}
            >
              <span>[</span>
              <span>]</span>
            </div>
          ) : (
            <div className="relative flex items-center justify-center" style={{ width: chSize, height: chSize }}>
              <div className="w-full h-[2px]" style={{ backgroundColor: chColor }} />
              <div className="absolute h-full w-[2px]" style={{ backgroundColor: chColor }} />
            </div>
          )}
        </div>
      )}

      {/* Mining Progress Bar */}
      {hud.miningProgress > 0.02 && !hud.hudHidden && (
        <div className="fixed left-1/2 top-[54%] -translate-x-1/2 w-24 h-2 bg-black/75 border border-slate-500">
          <div className="h-full bg-amber-400" style={{ width: `${Math.round(hud.miningProgress * 100)}%` }} />
        </div>
      )}

      {/* Top-Left: Room Status + V55 F3 Debug + Effect Chips */}
      <div className="fixed top-3 left-3 flex flex-col gap-1.5 hud-hideable">
        {role !== 'offline' && (
          <div className="bg-slate-950/88 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-100 flex items-center gap-2">
            <Globe className={`w-3.5 h-3.5 ${reconnecting ? 'text-amber-400' : 'text-emerald-400'}`} />
            <span>
              {reconnecting
                ? 'Reconectando sala...'
                : role === 'host'
                  ? `Host Sala ${roomCode}`
                  : `Conectado Sala ${roomCode}`}
            </span>
            <span className="text-amber-300 font-mono tabular-nums">· {peerCount + 1} jog.</span>
            {pingMs !== null && (
              <span className="text-sky-300 font-mono tabular-nums">· {pingMs}ms</span>
            )}
          </div>
        )}

        {perf.showDebug && (
          <div className="bg-slate-950/85 border border-slate-800 rounded-lg px-3 py-2 text-[11px] font-mono text-slate-100 leading-relaxed space-y-0.5 tabular-nums">
            <div>
              XYZ: {hud.x} / {hud.y} / {hud.z} · FPS: {hud.fps} · Chunks: {hud.chunksLoaded}
            </div>
            <div>
              Bioma: {hud.biome} · Câmera: {PERSPECTIVE_LABEL[hud.perspective]}
              {hud.flying ? ' · Voando' : ''}
              {hud.simRenderActive ? ' · LOD Ativo' : ''}
            </div>
            <div>
              Pés: {hud.standingBlockName || 'Ar'} · Pulos: {hud.jumpsLeft}/{hud.maxJumps}
              {perf.showDeathCount ? ` · Mortes: ${hud.deaths}` : ''}
            </div>
            {hud.targetBlockName && (
              <div className="text-amber-300">
                Alvo: {hud.targetBlockName} ({hud.targetCoords})
              </div>
            )}
          </div>
        )}

        {(hud.activeEffects.length > 0 || hud.simRenderActive) && (
          <div className="flex flex-wrap gap-1.5">
            {hud.simRenderActive && <span className="effect-chip text-sky-300">LOD Simulado (P)</span>}
            {hud.activeEffects.map((eff, i) => (
              <span key={i} className="effect-chip">
                {eff}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Top-Right Compact Utility Toolbar */}
      <div className="fixed top-3 right-3 flex items-center gap-1.5 pointer-events-auto hud-hideable">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onTogglePerspective();
          }}
          className="mc-btn py-1 px-2 text-xs"
          title="Trocar Perspectiva (F5)"
        >
          <Camera className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">F5: {PERSPECTIVE_LABEL[hud.perspective]}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenChat();
          }}
          className="mc-btn py-1 px-2 text-xs"
          title="Abrir Chat e Trapaças (U)"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Chat (U)</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleBuildTools();
          }}
          className="mc-btn py-1 px-2 text-xs"
          title="Ferramentas de Construção V54 (B)"
        >
          <Hammer className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Construir (B)</span>
        </button>

        {role !== 'guest' && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenServerModal();
            }}
            className={`mc-btn py-1 px-2 text-xs ${role === 'host' ? 'mc-btn-green' : ''}`}
            title="Abrir Mapa Online / Convidar Amigos"
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{role === 'host' ? 'Online' : 'Servidor'}</span>
          </button>
        )}

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenPause();
          }}
          aria-label="Pausar jogo"
          className="mc-btn py-1 px-2 text-xs"
        >
          <Pause className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Bottom Oxygen Bubbles Bar (Survival Underwater) */}
      {isSurvival && perf.waterBubbles && hud.inWater && !hud.hudHidden && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 flex items-center gap-1 pointer-events-none">
          {Array.from({ length: 10 }).map((_, i) => {
            const filled = hud.airRatio * 10 > i;
            return (
              <span
                key={i}
                className={`w-3.5 h-3.5 rounded-full border-2 transition-opacity ${
                  filled ? 'border-sky-200 bg-sky-400/80 opacity-100' : 'border-slate-600 bg-transparent opacity-25'
                }`}
              />
            );
          })}
        </div>
      )}

      {/* Bottom Hotbar + Survival Hearts & Hunger */}
      {!perf.hideHotbar && !hud.hudHidden && (
        <div
          className="fixed bottom-3 left-1/2 flex flex-col items-center gap-1.5 pointer-events-auto hud-hideable"
          style={{ transform: `translateX(-50%) scale(${scaleFactor})`, transformOrigin: 'bottom center' }}
        >
          {heldDef && (
            <div className="bg-black/75 px-2.5 py-0.5 text-xs font-semibold text-white rounded mc-shadow-text">
              {heldDef.name}
            </div>
          )}

          {isSurvival && (
            <div className="w-full flex items-center justify-between px-1 gap-4">
              <div className="flex items-center gap-0.5" aria-label={`Vida ${hud.hp} de 20`}>
                {Array.from({ length: 10 }).map((_, i) => {
                  const full = hud.hp >= (i + 1) * 2;
                  const half = !full && hud.hp === i * 2 + 1;
                  return (
                    <span
                      key={i}
                      className={`w-3.5 h-3.5 inline-block border border-black ${
                        full ? 'bg-red-500' : half ? 'bg-amber-500' : 'bg-slate-800'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="flex items-center gap-0.5" aria-label={`Fome ${hud.food} de 20`}>
                {Array.from({ length: 10 }).map((_, i) => {
                  const full = hud.food >= (i + 1) * 2;
                  const half = !full && hud.food === i * 2 + 1;
                  return (
                    <span
                      key={i}
                      className={`w-3.5 h-3.5 inline-block border border-black ${
                        full ? 'bg-amber-600' : half ? 'bg-amber-800' : 'bg-slate-800'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          )}

          <div className="mc-panel p-1 flex items-center gap-1">
            {Array.from({ length: 8 }).map((_, idx) => {
              const stack = isSurvival ? inv[idx] : null;
              const bid = isSurvival ? (stack?.id || 0) : hotbar[idx];
              const def = bid ? registry[bid] : undefined;
              const colorHex = def ? `#${(def.color >>> 0).toString(16).padStart(6, '0').slice(-6)}` : 'transparent';
              const active = selectedSlot === idx;

              return (
                <button
                  key={idx}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectSlot(idx);
                  }}
                  aria-label={`Slot ${idx + 1}: ${def?.name || 'Vazio'}`}
                  className={`relative w-11 h-11 flex items-center justify-center cursor-pointer ${
                    active ? 'mc-slot-active' : 'mc-slot'
                  }`}
                >
                  <span className="absolute top-0.5 left-1 text-[9px] font-mono text-white mc-shadow-text">
                    {idx + 1}
                  </span>
                  {def && (
                    def.texture ? (
                      <img src={def.texture} alt={def.name} className="w-6 h-6 pixelated border border-black/70" />
                    ) : (
                      <div
                        className="w-6 h-6 border border-black/70 shadow-inner"
                        style={{ backgroundColor: colorHex }}
                        title={def.name}
                      />
                    )
                  )}
                  {isSurvival && stack && stack.n > 1 && (
                    <span className="absolute bottom-0 right-1 text-[10px] font-mono font-bold text-white mc-shadow-text">
                      {stack.n}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
