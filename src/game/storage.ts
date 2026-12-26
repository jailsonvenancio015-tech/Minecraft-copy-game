/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { BlockDef, KeyBinds, PerfConfig, WorldSaveData } from '../types/game.ts';
import { applyPlantDefaults, cloneDefaultRegistry } from './blocks.ts';

const DB_NAME = 'WorldBlockJavaDB';
const DB_VER = 2;

export const DEFAULT_KEYBINDS: KeyBinds = {
  perspective: 'F5',
  chat: 'KeyU',
  inventory: 'KeyE',
  fly: 'KeyF',
  collision: 'KeyV',
  buildTools: 'KeyB',
  flashlight: 'KeyL',
  debug: 'F3',
  respawn: 'KeyR',
  zoom: 'KeyC',
  hideHud: 'KeyH',
  simRender: 'KeyP',
};

export const DEFAULT_PERF_CONFIG: PerfConfig = {
  preset: 'balanced',
  shadows: false,
  shadowQuality: 'medium',
  shadowDist: 80,
  shadowBlur: 'soft',
  shadowIntensity: 1.0,
  shadowBias: -0.0004,
  shadowNBias: 0.04,
  shadowSnap: true,
  shadowEvery: 2,
  renderDist: 5,
  fog: true,
  fogDensity: 1.0,
  clouds: true,
  fov: 75,
  zoomFov: 28,
  audio: true,
  pixelRatio: 100,
  bobbing: true,
  bobIntensity: 100,
  playerSpeed: 1.0,
  jumpBlocks: 1,
  doubleJump: true,
  doubleJumpHeight: 3,
  jumpParticles: true,
  fallDamage: true,
  flyMult: 1.0,
  sprintMult: 1.0,
  gravityMult: 1.0,
  actionDelay: 120,
  autoSaveSec: 25,
  autoSprint: false,
  invertY: false,
  mouseSens: 100,
  simRender: false,
  simFarDist: 20,
  simRatio: 35,
  simStep: 4,
  simSmooth: true,
  lodRings: true,
  lodFlat: false,
  dynRes: true,
  dynTarget: 60,
  chunksPerFrame: 3,
  particleDensity: 75,
  particlesOn: true,
  particleMax: 180,
  waterOverlay: true,
  waterBubbles: true,
  waterDrown: true,
  waterClarity: 100,
  waterAirSec: 15,
  gammaDay: 1.0,
  gammaEvening: 1.0,
  gammaNight: 1.05,
  dayNightAuto: false,
  dayNightDuration: 60,
  ambientMult: 1.0,
  sunMult: 1.0,
  lightCap: 2.6,
  pointCap: 2.2,
  emissiveCap: 0.6,
  lightRange: 24,
  maxLights: 12,
  lightBrightness: 1.5,
  darknessLevel: 1.0,
  exposure: 1.0,
  toneMapMode: 0,
  rtxOn: false,
  rtxRefl: 1.0,
  hudScale: 100,
  hideHotbar: false,
  crosshairStyle: 'plus',
  crosshairColor: '#ffffff',
  crosshairSize: 24,
  crosshairOutline: true,
  showDebug: false,
  edgeSafe: true,
  airAssist: true,
  respawnGrace: 1.0,
  deathFlash: true,
  showDeathCount: true,
  menuBgMode: '3d',
  menuBgImage: '',
  keybinds: { ...DEFAULT_KEYBINDS },
};

export const PERF_PRESETS: Record<'sim' | 'potato' | 'balanced' | 'ultra' | 'cinematic', Partial<PerfConfig>> = {
  sim: {
    preset: 'sim',
    renderDist: 4,
    simRender: true,
    simFarDist: 28,
    simRatio: 35,
    simStep: 4,
    lodRings: true,
    pixelRatio: 90,
    shadows: false,
    particlesOn: true,
    clouds: true,
    rtxOn: false,
    chunksPerFrame: 4,
    dynRes: true,
  },
  potato: {
    preset: 'potato',
    renderDist: 3,
    simRender: false,
    pixelRatio: 65,
    shadows: false,
    fog: true,
    clouds: false,
    particlesOn: false,
    maxLights: 4,
    rtxOn: false,
    chunksPerFrame: 2,
    dynRes: true,
    dynTarget: 45,
  },
  balanced: {
    preset: 'balanced',
    renderDist: 5,
    simRender: false,
    pixelRatio: 100,
    shadows: false,
    shadowQuality: 'medium',
    shadowDist: 80,
    fog: true,
    clouds: true,
    particlesOn: true,
    maxLights: 12,
    rtxOn: false,
    chunksPerFrame: 3,
    dynRes: true,
    dynTarget: 60,
  },
  ultra: {
    preset: 'ultra',
    renderDist: 8,
    simRender: false,
    pixelRatio: 100,
    shadows: true,
    shadowQuality: 'high',
    shadowDist: 120,
    shadowEvery: 1,
    fog: true,
    clouds: true,
    particlesOn: true,
    maxLights: 20,
    rtxOn: true,
    rtxRefl: 1.0,
    chunksPerFrame: 4,
    dynRes: false,
  },
  cinematic: {
    preset: 'cinematic',
    renderDist: 10,
    simRender: true,
    simFarDist: 32,
    pixelRatio: 100,
    shadows: true,
    shadowQuality: 'ultra',
    shadowDist: 160,
    shadowEvery: 1,
    fog: true,
    clouds: true,
    particlesOn: true,
    maxLights: 24,
    rtxOn: true,
    rtxRefl: 1.35,
    exposure: 1.05,
    chunksPerFrame: 5,
    dynRes: false,
  },
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('saves')) db.createObjectStore('saves');
      if (!db.objectStoreNames.contains('global')) db.createObjectStore('global');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB error'));
  });
}

async function dbGet<T>(store: 'saves' | 'global', key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function dbSet(store: 'saves' | 'global', key: string, value: unknown): Promise<boolean> {
  try {
    const db = await openDb();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

async function dbDelete(store: 'saves' | 'global', key: string): Promise<boolean> {
  try {
    const db = await openDb();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

async function dbGetAllSaves(): Promise<WorldSaveData[]> {
  try {
    const db = await openDb();
    return await new Promise<WorldSaveData[]>((resolve) => {
      const tx = db.transaction('saves', 'readonly');
      const req = tx.objectStore('saves').getAll();
      req.onsuccess = () => {
        const list = ((req.result as WorldSaveData[]) || []).filter((w) => w && w.name);
        list.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function loadWorldsList(): Promise<WorldSaveData[]> {
  return dbGetAllSaves();
}

export async function loadWorld(name: string): Promise<WorldSaveData | null> {
  return dbGet<WorldSaveData>('saves', name);
}

export async function saveWorld(world: WorldSaveData): Promise<boolean> {
  return dbSet('saves', world.name, { ...world, savedAt: Date.now() });
}

export async function deleteWorld(name: string): Promise<boolean> {
  return dbDelete('saves', name);
}

export async function loadGlobalBlockRegistry(): Promise<Record<number, BlockDef>> {
  const saved = await dbGet<Record<number, BlockDef>>('global', 'blockRegistry');
  const defaults = cloneDefaultRegistry();
  if (!saved || typeof saved !== 'object') {
    await dbSet('global', 'blockRegistry', defaults);
    return defaults;
  }
  const merged: Record<number, BlockDef> = { ...defaults, ...saved };
  applyPlantDefaults(merged);
  return merged;
}

export async function saveGlobalBlockRegistry(registry: Record<number, BlockDef>): Promise<boolean> {
  return dbSet('global', 'blockRegistry', registry);
}

const PERF_KEY = 'wb_java_perf_v1';

export function loadPerfConfig(): PerfConfig {
  try {
    const raw = localStorage.getItem(PERF_KEY);
    if (!raw) return { ...DEFAULT_PERF_CONFIG, keybinds: { ...DEFAULT_KEYBINDS } };
    const parsed = JSON.parse(raw) as Partial<PerfConfig>;
    return {
      ...DEFAULT_PERF_CONFIG,
      ...parsed,
      keybinds: { ...DEFAULT_KEYBINDS, ...(parsed.keybinds || {}) },
    };
  } catch {
    return { ...DEFAULT_PERF_CONFIG, keybinds: { ...DEFAULT_KEYBINDS } };
  }
}

export function savePerfConfig(cfg: PerfConfig): void {
  try {
    localStorage.setItem(PERF_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

const HOTBAR_KEY = 'wb_java_hotbar_v1';

export function loadSharedHotbar(): { hotbar: number[]; selectedSlot: number } {
  const fallback = { hotbar: [4, 2, 5, 9, 86, 176, 170, 14], selectedSlot: 0 };
  try {
    const raw = localStorage.getItem(HOTBAR_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as { hotbar?: number[]; selectedSlot?: number };
    if (!Array.isArray(p.hotbar) || p.hotbar.length !== 8) return fallback;
    return {
      hotbar: p.hotbar.map((n) => Number(n) || 2),
      selectedSlot: Math.max(0, Math.min(7, Number(p.selectedSlot) || 0)),
    };
  } catch {
    return fallback;
  }
}

export function saveSharedHotbar(hotbar: number[], selectedSlot: number): void {
  try {
    localStorage.setItem(HOTBAR_KEY, JSON.stringify({ hotbar: hotbar.slice(0, 8), selectedSlot }));
  } catch {
    // ignore
  }
}
