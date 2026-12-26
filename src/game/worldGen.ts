/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { BlockDef, WorldConfig } from '../types/game.ts';
import { WORLD_MAX_Y } from './blocks.ts';
import { hash3Seed, SeededSimplex } from './noise.ts';

export const BIOME_NAMES: Record<string, string> = {
  ocean: '🌊 Oceano',
  beach: '🏖️ Praia',
  desert: '🏜️ Deserto',
  badlands: '🟥 Badlands',
  plains: '🌾 Planície',
  forest: '🌳 Floresta',
  flower_forest: '🌺 Florida',
  cherry_grove: '🌸 Cerejeiras',
  autumn: '🍂 Outono',
  bamboo: '🎋 Bambuzal',
  jungle: '🌴 Selva',
  taiga: '❄️ Taiga',
  snowy_plains: '❄️ Nevada',
  swamp: '🐸 Pântano',
  mushroom_island: '🍄 Cogumelos',
  savanna: '🌿 Savana',
  mountains: '⛰️ Montanha',
  crystal: '💎 Cristal',
  volcanic: '🔥 Vulcânico',
};

export const ALL_BIOMES_ORDER = Object.keys(BIOME_NAMES);

interface TreeSpec {
  log: number;
  leaf: number;
  minH: number;
  maxH: number;
  R: number;
  style: 'oak' | 'spruce' | 'jungle' | 'acacia' | 'baobab' | 'darkoak' | 'dead' | 'palm' | 'bamboo' | 'mushroom' | 'crystal';
}

export const TREE_SPECIES: Record<string, TreeSpec> = {
  oak: { log: 40, leaf: 50, minH: 4, maxH: 7, R: 2, style: 'oak' },
  birch: { log: 41, leaf: 51, minH: 5, maxH: 8, R: 2, style: 'oak' },
  pine: { log: 42, leaf: 52, minH: 7, maxH: 14, R: 3, style: 'spruce' },
  jungle: { log: 43, leaf: 53, minH: 10, maxH: 18, R: 3, style: 'jungle' },
  acacia: { log: 44, leaf: 54, minH: 5, maxH: 8, R: 3, style: 'acacia' },
  cherry: { log: 45, leaf: 55, minH: 5, maxH: 8, R: 2, style: 'oak' },
  baobab: { log: 46, leaf: 56, minH: 8, maxH: 12, R: 4, style: 'baobab' },
  giant: { log: 47, leaf: 57, minH: 14, maxH: 22, R: 4, style: 'darkoak' },
  dead: { log: 48, leaf: 0, minH: 4, maxH: 9, R: 0, style: 'dead' },
  palm: { log: 49, leaf: 58, minH: 7, maxH: 11, R: 3, style: 'palm' },
  bamboo: { log: 100, leaf: 110, minH: 8, maxH: 18, R: 2, style: 'bamboo' },
  mushroom: { log: 101, leaf: 111, minH: 5, maxH: 9, R: 3, style: 'mushroom' },
  redwood: { log: 102, leaf: 112, minH: 12, maxH: 24, R: 3, style: 'spruce' },
  crystal: { log: 103, leaf: 113, minH: 6, maxH: 11, R: 3, style: 'crystal' },
  petrified: { log: 104, leaf: 115, minH: 5, maxH: 10, R: 2, style: 'dead' },
  autumn: { log: 105, leaf: 114, minH: 5, maxH: 9, R: 2, style: 'oak' },
};

interface TreePlacement {
  x: number;
  z: number;
  baseY: number;
  height: number;
  logBlock: number;
  leafBlock: number;
  style: TreeSpec['style'];
  R: number;
}

interface StructureDef {
  name: string;
  biome: string[];
  size: [number, number, number];
  build: (x: number, y: number, z: number, api: StructureApi) => void;
}

interface StructureApi {
  set(x: number, y: number, z: number, id: number): void;
  fillBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number): void;
  hollowBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number): void;
  pillar(x: number, z: number, y0: number, y1: number, id: number): void;
  ring(cx: number, cz: number, r: number, y: number, id: number): void;
  floor(x0: number, z0: number, x1: number, z1: number, y: number, id: number): void;
  roofPyramid(x0: number, z0: number, x1: number, z1: number, y: number, id: number): void;
}

function buildStructureCatalog(): StructureDef[] {
  const cat: StructureDef[] = [];
  const houseSizes = [3, 4, 5, 6];
  const roofs = [185, 186, 187];
  const walls = [5, 170, 171, 173, 174, 188];
  const floors = [33, 170, 171, 95];

  for (const w of houseSizes) {
    for (let j = 0; j < roofs.length; j++) {
      for (let k = 0; k < walls.length; k++) {
        const d = houseSizes[(j + k) % houseSizes.length];
        const rh = roofs[j], wl = walls[k], fl = floors[(k + j) % floors.length];
        cat.push({
          name: `Casa_${w}_${j}_${k}`,
          biome: ['plains', 'forest', 'flower_forest', 'taiga', 'autumn'],
          size: [w + 1, 10, d + 1],
          build: (_x, _y, _z, api) => {
            api.floor(0, 0, w, d, 0, fl);
            api.floor(0, 0, w, d, 1, fl);
            api.fillBox(0, 2, 0, 0, 4, d, wl);
            api.fillBox(w, 2, 0, w, 4, d, wl);
            api.fillBox(1, 2, 0, w - 1, 4, 0, wl);
            api.fillBox(1, 2, d, w - 1, 4, d, wl);
            api.fillBox(1, 2, 1, w - 1, 4, d - 1, 0);
            api.fillBox(0, 5, 0, w, 5, d, rh);
            api.roofPyramid(0, 0, w, d, 6, rh);
            api.set(Math.floor(w / 2), 2, 0, 0);
            api.set(Math.floor(w / 2), 3, 0, 0);
            api.set(1, 2, 0, 9);
            api.set(0, 2, d, 9);
            api.set(w, 2, d, 9);
            api.set(Math.floor(w / 2), 4, Math.floor(d / 2), 176);
          },
        });
      }
    }
  }

  for (const h of [6, 10, 14]) {
    for (const m of [170, 171, 95, 174]) {
      cat.push({
        name: `Torre_${h}_${m}`,
        biome: ['plains', 'mountains', 'taiga', 'badlands', 'crystal'],
        size: [5, h + 3, 5],
        build: (_x, _y, _z, api) => {
          api.fillBox(0, 0, 0, 4, 0, 4, m);
          api.hollowBox(0, 1, 0, 4, h, 4, m);
          api.fillBox(1, 1, 1, 3, h, 3, 0);
          for (let f = 3; f < h; f += 3) api.fillBox(1, f, 1, 3, f, 3, 5);
          for (let i = 0; i <= 2; i++) api.ring(2, 2, 2 - i, h + i, m);
          api.set(2, 1, 0, 0);
          api.set(2, 2, 0, 0);
          api.set(2, h, 2, 176);
        },
      });
    }
  }

  for (const s of [8, 10, 12]) {
    for (const m1 of [33, 171, 170]) {
      cat.push({
        name: `Templo_${s}_${m1}`,
        biome: ['desert', 'badlands', 'jungle', 'crystal'],
        size: [s + 2, s + 3, s + 2],
        build: (_x, _y, _z, api) => {
          const hs = Math.floor(s / 2);
          for (let lvl = 0; lvl < hs + 1; lvl++) {
            const w = hs - lvl;
            for (let dx = -w; dx <= w; dx++) {
              for (let dz = -w; dz <= w; dz++) {
                if (Math.abs(dx) === w || Math.abs(dz) === w || lvl === hs) api.set(dx + hs, lvl, dz + hs, m1);
              }
            }
          }
          api.set(hs, 0, s, 181);
          api.set(hs, 1, s, 0);
          api.set(hs, 2, s, 0);
          api.set(hs, hs, hs, 182);
        },
      });
    }
  }

  for (let v = 0; v < 4; v++) {
    cat.push({
      name: `Poco_${v}`,
      biome: ['plains', 'forest', 'taiga', 'savanna', 'desert', 'cherry_grove'],
      size: [3, 5, 3],
      build: (_x, _y, _z, api) => {
        const m = [170, 33, 171, 184][v];
        api.ring(1, 1, 1, 0, m);
        api.ring(1, 1, 1, 2, m);
        api.pillar(0, 0, 1, 2, m);
        api.pillar(2, 0, 1, 2, m);
        api.pillar(0, 2, 1, 2, m);
        api.pillar(2, 2, 1, 2, m);
        api.fillBox(0, 3, 0, 2, 3, 2, [185, 186, 187][v % 3]);
        api.set(1, 0, 1, 5);
      },
    });
  }

  for (let v = 0; v < 4; v++) {
    cat.push({
      name: `Farol_${v}`,
      biome: ['beach', 'ocean', 'plains', 'mountains'],
      size: [5, 15, 5],
      build: (_x, _y, _z, api) => {
        const h = 10 + v * 2;
        api.fillBox(0, 0, 0, 4, 0, 4, 170);
        for (let lvl = 1; lvl < h; lvl++) {
          api.ring(2, 2, 2, lvl, 170);
          if (lvl % 3 === 0) api.ring(2, 2, 2, lvl, 185);
        }
        api.fillBox(0, h, 0, 4, h, 4, 170);
        api.fillBox(1, h + 1, 1, 3, h + 1, 3, 176);
      },
    });
  }

  for (let v = 0; v < 6; v++) {
    cat.push({
      name: `Cristal_${v}`,
      biome: ['crystal', 'volcanic'],
      size: [7, 8, 7],
      build: (x, _y, z, api) => {
        const mat = [150, 151, 152, 153, 154][v % 5];
        for (let i = 0; i < 4 + v; i++) {
          const cx = ((hash3Seed(x + i, v, z + i, 19) % 6)) - 3 + 3;
          const cz = ((hash3Seed(x + i * 7, v, z + i * 13, 19) % 6)) - 3 + 3;
          const h = 2 + (hash3Seed(x + i, v * 3, z - i, 19) % 4);
          for (let yy = 0; yy < h; yy++) api.set(cx, yy, cz, mat);
        }
        api.floor(0, 0, 6, 6, 0, 97);
      },
    });
  }

  return cat;
}

const STRUCTURE_CATALOG = buildStructureCatalog();

export interface WgRule {
  id: number;
  d: number;
  biomes: Set<string> | null;
}

export class WorldGenerator {
  public config: WorldConfig;
  private simplex: SeededSimplex;
  private simplexCave: SeededSimplex;
  private simplexRavine: SeededSimplex;
  private biomeCache = new Map<string, string>();
  private heightCache = new Map<string, number>();
  private treeCellCache = new Map<string, TreePlacement | null>();
  private structureCellCache = new Map<string, { def: StructureDef; x: number; y: number; z: number } | null>();
  private structureBlockCache = new Map<string, Map<string, number>>();
  private wgScatter: WgRule[] = [];
  private wgSurface: WgRule[] = [];

  constructor(config: WorldConfig, registry?: Record<number, BlockDef>) {
    this.config = { ...config };
    this.simplex = new SeededSimplex(config.seed);
    this.simplexCave = new SeededSimplex((config.seed + 7777) | 0);
    this.simplexRavine = new SeededSimplex((config.seed + 19191) | 0);
    if (registry) this.rebuildWorldGenLists(registry);
  }

  setConfig(config: WorldConfig, registry?: Record<number, BlockDef>): void {
    const seedChanged = config.seed !== this.config.seed;
    this.config = { ...config };
    if (seedChanged) {
      this.simplex = new SeededSimplex(config.seed);
      this.simplexCave = new SeededSimplex((config.seed + 7777) | 0);
      this.simplexRavine = new SeededSimplex((config.seed + 19191) | 0);
    }
    this.clearCaches();
    if (registry) this.rebuildWorldGenLists(registry);
  }

  clearCaches(): void {
    this.biomeCache.clear();
    this.heightCache.clear();
    this.treeCellCache.clear();
    this.structureCellCache.clear();
    this.structureBlockCache.clear();
  }

  rebuildWorldGenLists(registry: Record<number, BlockDef>): void {
    this.wgScatter = [];
    this.wgSurface = [];
    for (const k of Object.keys(registry)) {
      const r = registry[Number(k)];
      const w = r?.worldGen;
      if (!w || !w.enabled) continue;
      const rule: WgRule = {
        id: Number(k),
        d: Math.max(1, Math.min(100, w.density || 10)) / 100,
        biomes: w.biomes && w.biomes.length ? new Set(w.biomes) : null,
      };
      if (w.mode === 'surface') this.wgSurface.push(rule);
      else this.wgScatter.push(rule);
    }
  }

  getBiome(x: number, z: number): string {
    if (this.config.biomePreference && this.config.biomePreference !== 'auto') {
      return this.config.biomePreference;
    }
    const key = `${x | 0},${z | 0}`;
    const c = this.biomeCache.get(key);
    if (c !== undefined) return c;

    const temp = this.simplex.noise2D(x * 0.0035, z * 0.0035);
    const humid = this.simplex.noise2D(x * 0.0045 + 900, z * 0.0045 + 900);
    const cont = this.simplex.noise2D(x * 0.0012 + 200, z * 0.0012 + 200);
    const magic = this.simplex.noise2D(x * 0.006 + 5000, z * 0.006 + 5000);

    let r = 'plains';
    if (cont < -0.62) r = 'ocean';
    else if (cont < -0.4) r = 'beach';
    else if (temp > 0.35 && humid < 0.05) r = magic > 0.55 ? 'badlands' : 'desert';
    else if (temp < -0.42) r = 'snowy_plains';
    else if (temp < -0.32) r = 'taiga';
    else if (humid > 0.5 && temp > -0.1 && temp < 0.25) r = 'swamp';
    else if (humid > 0.35 && temp > 0.1 && temp < 0.4 && magic > 0.55) r = 'mushroom_island';
    else if (humid > 0.4 && temp > -0.15 && temp < 0.35 && magic > 0.45) r = 'cherry_grove';
    else if (humid > 0.3 && temp > 0.05 && temp < 0.35) r = 'flower_forest';
    else if (temp < -0.2 && humid > 0.1) r = 'autumn';
    else if (humid > 0.55 && temp > 0.2 && magic > 0.6) r = 'bamboo';
    else if (magic > 0.7 && cont > 0.3) r = 'crystal';
    else if (temp > 0.6 && humid < -0.3) r = 'volcanic';
    else if (humid > 0.22 && temp > -0.2) r = 'forest';
    else if (temp > 0.28 && humid > 0 && humid < 0.25) r = 'savanna';
    else if (temp > 0.15 && humid > 0.25) r = 'jungle';
    else if (temp < -0.15) r = 'mountains';

    if (this.biomeCache.size > 30000) this.biomeCache.clear();
    this.biomeCache.set(key, r);
    return r;
  }

  generateTerrainHeight(x: number, z: number): number {
    if (this.config.worldType === 'flat') return 8;
    if (this.config.worldType === 'skyblock') return 1;
    const key = `${x | 0},${z | 0}`;
    const c = this.heightCache.get(key);
    if (c !== undefined) return c;

    const biome = this.getBiome(x, z);
    let base = 8, amp = 5;
    switch (biome) {
      case 'ocean': base = 2; amp = 3; break;
      case 'beach': base = 5; amp = 2; break;
      case 'desert': base = 7; amp = 4; break;
      case 'badlands': base = 12; amp = 10; break;
      case 'plains': base = 9; amp = 3; break;
      case 'forest': base = 10; amp = 5; break;
      case 'flower_forest': base = 10; amp = 4; break;
      case 'cherry_grove': base = 10; amp = 4; break;
      case 'autumn': base = 10; amp = 5; break;
      case 'bamboo': base = 10; amp = 4; break;
      case 'jungle': base = 11; amp = 6; break;
      case 'taiga': base = 10; amp = 6; break;
      case 'snowy_plains': base = 9; amp = 4; break;
      case 'swamp': base = 5; amp = 2; break;
      case 'mushroom_island': base = 8; amp = 5; break;
      case 'savanna': base = 9; amp = 4; break;
      case 'mountains': base = 18; amp = 22; break;
      case 'crystal': base = 12; amp = 10; break;
      case 'volcanic': base = 14; amp = 16; break;
    }

    amp *= this.config.terrainScale || 1;
    const n1 = this.simplex.noise2D(x * 0.018, z * 0.018);
    const n2 = this.simplex.noise2D(x * 0.045, z * 0.045) * 0.5;
    const n3 = this.simplex.noise2D(x * 0.12, z * 0.12) * 0.18;
    let h = base + (n1 + n2 + n3) * amp;

    if (this.config.worldType === 'amplified') h = base + (n1 + n2 + n3) * amp * 1.8;
    else if (this.config.worldType === 'ocean') h = 3 + (n1 + n2) * 2;
    else if (this.config.worldType === 'islands') {
      const inz = this.simplex.noise2D(x * 0.008, z * 0.008);
      h = 4 + Math.max(0, inz) * 35 + (n1 + n2 + n3) * 3;
    } else if (this.config.worldType === 'caves') {
      h = base + (n1 + n2 + n3) * amp + this.simplex.noise2D(x * 0.08, z * 0.08) * 4;
    } else if (this.config.worldType === 'extreme') {
      h = base + (n1 * 1.5 + n2 + n3) * amp * 2.0;
    } else if (this.config.worldType === 'underworld') {
      h = base + 2 + (n1 + n2) * 2;
    }

    const r = Math.floor(Math.max(1, h));
    if (this.heightCache.size > 150000) this.heightCache.clear();
    this.heightCache.set(key, r);
    return r;
  }

  private hash2(x: number, z: number): number {
    return hash3Seed(x, 0, z, this.config.seed);
  }

  private hash2s(x: number, z: number, salt: number): number {
    return hash3Seed(x, salt, z, this.config.seed);
  }

  private isCaveAir(x: number, y: number, z: number): boolean {
    if (!this.config.enableCaves || y < 2 || y > 60) return false;
    const n1 = this.simplexCave.noise3D(x * 0.04, y * 0.06, z * 0.04);
    if (n1 > 0.68 || (y < 25 && n1 > 0.62)) return true;
    const n2 = this.simplexCave.noise3D(x * 0.055 + 777, y * 0.065 + 777, z * 0.055 + 777);
    const n3 = this.simplexCave.noise3D(x * 0.055 + 1777, y * 0.065 + 1777, z * 0.055 + 1777);
    if (Math.abs(n2) < 0.05 && Math.abs(n3) < 0.05) return true;
    if (y < 20 && this.simplexCave.noise3D(x * 0.02 + 9000, y * 0.03 + 9000, z * 0.02 + 9000) > 0.6) return true;
    return false;
  }

  private isRavineAir(x: number, y: number, z: number): boolean {
    if (!this.config.enableRavines || y < 4 || y > 70) return false;
    const rn1 = this.simplexRavine.noise2D(x * 0.005, z * 0.005);
    if (Math.abs(rn1) > 0.05) return false;
    const w = this.simplexRavine.noise2D(x * 0.02, z * 0.02) * 0.05;
    if (Math.abs(rn1 - w) > 0.02) return false;
    const depth = this.simplexRavine.noise2D(x * 0.008 + 500, z * 0.008 + 500);
    const topY = Math.min(65, 25 + Math.floor(depth * 25));
    return y <= topY && y >= 4;
  }

  private pickTreeTypeForBiome(biome: string, h: number): string | null {
    const r = (h >> 18) % 100;
    switch (biome) {
      case 'forest': return r < 25 ? 'oak' : r < 45 ? 'birch' : r < 62 ? 'pine' : r < 78 ? 'giant' : r < 90 ? 'autumn' : 'oak';
      case 'autumn': return r < 40 ? 'autumn' : r < 70 ? 'oak' : 'birch';
      case 'plains': return r < 85 ? 'oak' : 'giant';
      case 'taiga': return r < 55 ? 'pine' : r < 85 ? 'birch' : 'pine';
      case 'jungle': return r < 55 ? 'jungle' : r < 75 ? 'giant' : 'jungle';
      case 'bamboo': return 'bamboo';
      case 'swamp': return r < 80 ? 'oak' : 'mushroom';
      case 'savanna': return 'acacia';
      case 'mountains': return r < 70 ? 'pine' : 'oak';
      case 'cherry_grove': return r < 80 ? 'cherry' : 'oak';
      case 'flower_forest': return r < 50 ? 'oak' : r < 80 ? 'birch' : 'cherry';
      case 'mushroom_island': return r < 50 ? 'giant' : 'mushroom';
      case 'beach': return r < 40 ? 'palm' : 'oak';
      case 'badlands': return 'dead';
      case 'snowy_plains': return r < 60 ? 'pine' : 'birch';
      case 'desert': return r < 25 ? 'dead' : null;
      case 'ocean': return null;
      case 'crystal': return r < 60 ? 'crystal' : 'petrified';
      case 'volcanic': return 'dead';
      default: return 'oak';
    }
  }

  private biomeTreeDensity(biome: string): number {
    switch (biome) {
      case 'forest': return 0.75;
      case 'plains': return 0.1;
      case 'taiga': return 0.6;
      case 'jungle': return 0.8;
      case 'swamp': return 0.3;
      case 'savanna': return 0.18;
      case 'mountains': return 0.18;
      case 'cherry_grove': return 0.55;
      case 'flower_forest': return 0.45;
      case 'mushroom_island': return 0.3;
      case 'beach': return 0.05;
      case 'badlands': return 0.06;
      case 'snowy_plains': return 0.2;
      case 'desert': return 0.03;
      case 'ocean': return 0;
      case 'crystal': return 0.4;
      case 'volcanic': return 0.05;
      case 'bamboo': return 0.85;
      case 'autumn': return 0.7;
      default: return 0.45;
    }
  }

  private getTreeInCell(cellX: number, cellZ: number): TreePlacement | null {
    const ck = `${cellX}:${cellZ}`;
    if (this.treeCellCache.has(ck)) return this.treeCellCache.get(ck) ?? null;

    const CELL = 13;
    const cxp = cellX * CELL + 6;
    const czp = cellZ * CELL + 6;
    const biome = this.getBiome(cxp, czp);
    const density = this.biomeTreeDensity(biome);
    if (density === 0) {
      this.treeCellCache.set(ck, null);
      return null;
    }
    const h = this.hash2(cellX, cellZ);
    if ((h % 1000) / 1000 > density) {
      this.treeCellCache.set(ck, null);
      return null;
    }
    const ox = ((h >> 10) % CELL) - 6;
    const oz = ((h >> 14) % CELL) - 6;
    const tx = cxp + ox;
    const tz = czp + oz;
    const species = this.pickTreeTypeForBiome(biome, h);
    if (!species) {
      this.treeCellCache.set(ck, null);
      return null;
    }
    const T = TREE_SPECIES[species];
    const sizeRoll = ((h >> 20) % 100) / 100;
    const sizeMult = sizeRoll < 0.3 ? 0.8 : sizeRoll < 0.75 ? 1.0 : sizeRoll < 0.94 ? 1.2 : 1.4;
    const hVar = ((h >> 24) % 1000) / 1000;
    const baseH = T.minH + Math.floor(hVar * (T.maxH - T.minH + 1));
    const height = Math.max(3, Math.floor(baseH * sizeMult));
    const groundY = this.generateTerrainHeight(tx, tz);
    if (groundY < 5 || this.getBiome(tx, tz) === 'ocean') {
      this.treeCellCache.set(ck, null);
      return null;
    }
    const res: TreePlacement = {
      x: tx,
      z: tz,
      baseY: groundY + 1,
      height,
      logBlock: T.log,
      leafBlock: T.leaf,
      style: T.style,
      R: T.R,
    };
    this.treeCellCache.set(ck, res);
    return res;
  }

  private getBlockInTree(tree: TreePlacement, x: number, y: number, z: number): number {
    const dx = x - tree.x;
    const dz = z - tree.z;
    const dy = y - tree.baseY;
    const topTrunk = tree.height - 1;

    if (tree.style === 'darkoak' && (dx === 0 || dx === 1) && (dz === 0 || dz === 1) && dy >= 0 && dy < tree.height) return tree.logBlock;
    if (tree.style === 'baobab' && dy >= 0 && dy < Math.min(4, tree.height) && Math.abs(dx) <= 1 && Math.abs(dz) <= 1) return tree.logBlock;
    if (dx === 0 && dz === 0 && dy >= 0 && dy < tree.height) return tree.logBlock;
    if (tree.leafBlock === 0) return 0;

    const relY = dy - topTrunk;
    const ax = Math.abs(dx);
    const az = Math.abs(dz);
    const R = tree.R;
    const inLayer = (r: number, cut: boolean) => ax <= r && az <= r && !(cut && ax === r && az === r);

    let inCanopy = false;
    switch (tree.style) {
      case 'oak':
        if (relY === -2 || relY === -1) inCanopy = inLayer(R, true);
        else if (relY === 0) inCanopy = (ax <= 1 && az <= 1) || (ax === 2 && az === 0) || (ax === 0 && az === 2);
        else if (relY === 1) inCanopy = ax <= 1 && az <= 1 && !(ax === 1 && az === 1);
        else if (relY === 2) inCanopy = ax + az <= 1;
        break;
      case 'spruce': {
        if (relY === 1) inCanopy = ax === 0 && az === 0;
        else if (relY <= 0) {
          const depth = -relY;
          if (depth <= tree.height - 1) {
            const layerR = Math.min(R, Math.floor(depth / 2));
            inCanopy = inLayer(depth % 2 === 0 ? layerR : Math.max(0, layerR - 1), true);
          }
        }
        break;
      }
      case 'jungle': {
        if (relY >= -4 && relY <= 1) {
          const r = relY <= -2 ? R : relY === -1 ? R - 1 : relY === 0 ? Math.max(1, R - 2) : 1;
          inCanopy = inLayer(r, true);
        }
        break;
      }
      case 'acacia':
        if (relY === 0 || relY === 1) inCanopy = inLayer(R, true);
        else if (relY === -1) inCanopy = inLayer(R, false);
        break;
      case 'baobab':
        if (relY === -2 || relY === -1) inCanopy = inLayer(R, true);
        else if (relY === 0) inCanopy = inLayer(R - 1, true);
        else if (relY === 1) inCanopy = inLayer(R - 2, true);
        else if (relY === 2) inCanopy = inLayer(1, true);
        break;
      case 'darkoak':
        if (relY === -3 || relY === -2) inCanopy = inLayer(R + 1, true);
        else if (relY === -1 || relY === 0) inCanopy = inLayer(R, true);
        else if (relY === 1) inCanopy = inLayer(R - 1, true);
        else if (relY === 2) inCanopy = inLayer(R - 2, true);
        break;
      case 'palm':
        if (relY === 0 || relY === -1) inCanopy = (ax === 0 && az <= R) || (az === 0 && ax <= R) || (ax <= 1 && az <= 1);
        break;
      case 'bamboo':
        if (relY >= 0 && relY <= 3) inCanopy = inLayer(relY % 2 === 0 ? 1 : 2, true);
        break;
      case 'mushroom':
        if (relY >= -1 && relY <= 1) inCanopy = inLayer(R, true);
        break;
      case 'crystal': {
        const dist = ax + az;
        if (relY >= -2 && relY <= 2 && dist <= R + 1) {
          inCanopy = relY === 2 ? dist <= 1 : relY === 1 ? dist <= 2 : dist <= R;
        }
        break;
      }
      default:
        inCanopy = false;
    }

    return inCanopy ? tree.leafBlock : 0;
  }

  private getTreeBlock(x: number, y: number, z: number): number {
    if (!this.config.enableTrees) return 0;
    const CELL = 13;
    const radius = 10;
    const cx0 = Math.floor((x - radius) / CELL);
    const cx1 = Math.floor((x + radius) / CELL);
    const cz0 = Math.floor((z - radius) / CELL);
    const cz1 = Math.floor((z + radius) / CELL);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const t = this.getTreeInCell(cx, cz);
        if (!t) continue;
        const b = this.getBlockInTree(t, x, y, z);
        if (b) return b;
      }
    }
    return 0;
  }

  private getStructureBlock(x: number, y: number, z: number): number {
    if (!this.config.enableStructures) return 0;
    const CELL = 32;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const ck = `${cx},${cz}`;
    let s = this.structureCellCache.get(ck);
    if (s === undefined) {
      const h = this.hash2s(cx, cz, 31337);
      const cxw = cx * CELL + 16;
      const czw = cz * CELL + 16;
      const biome = this.getBiome(cxw, czw);
      const candidates = STRUCTURE_CATALOG.filter((def) => def.biome.includes(biome));
      if (!candidates.length || (h % 1000) / 1000 > 0.16) {
        s = null;
      } else {
        const pick = candidates[(h >> 5) % candidates.length];
        const gy = this.generateTerrainHeight(cxw, czw);
        s = gy >= (this.config.seaLevel || 6) ? { def: pick, x: cxw, z: czw, y: gy + 1 } : null;
      }
      this.structureCellCache.set(ck, s);
    }
    if (!s) return 0;
    if (x < s.x || x >= s.x + s.def.size[0]) return 0;
    if (z < s.z || z >= s.z + s.def.size[2]) return 0;
    if (y < s.y || y >= s.y + s.def.size[1]) return 0;

    const sk = `${s.x},${s.z}`;
    let map = this.structureBlockCache.get(sk);
    if (!map) {
      map = new Map();
      const ox = s.x;
      const oz = s.z;
      const baseY = s.y;
      const set = (bx: number, by: number, bz: number, id: number) => {
        if (id) map!.set(`${bx},${by},${bz}`, id);
      };
      const api: StructureApi = {
        set: (ax, ay, az, id) => set(ox + ax, baseY + ay, oz + az, id),
        fillBox: (x0, y0, z0, x1, y1, z1, id) => {
          for (let px = x0; px <= x1; px++) for (let py = y0; py <= y1; py++) for (let pz = z0; pz <= z1; pz++) set(ox + px, baseY + py, oz + pz, id);
        },
        hollowBox: (x0, y0, z0, x1, y1, z1, id) => {
          for (let px = x0; px <= x1; px++) for (let py = y0; py <= y1; py++) for (let pz = z0; pz <= z1; pz++) {
            if (px === x0 || px === x1 || py === y0 || py === y1 || pz === z0 || pz === z1) set(ox + px, baseY + py, oz + pz, id);
          }
        },
        pillar: (ax, az, y0, y1, id) => {
          for (let py = y0; py <= y1; py++) set(ox + ax, baseY + py, oz + az, id);
        },
        ring: (rcx, rcz, r, ry, id) => {
          for (let a = 0; a < Math.PI * 2; a += Math.PI / Math.max(1, r * 4)) {
            set(ox + Math.round(rcx + Math.cos(a) * r), baseY + ry, oz + Math.round(rcz + Math.sin(a) * r), id);
          }
        },
        floor: (x0, z0, x1, z1, fy, id) => {
          for (let px = x0; px <= x1; px++) for (let pz = z0; pz <= z1; pz++) set(ox + px, baseY + fy, oz + pz, id);
        },
        roofPyramid: (x0, z0, x1, z1, py, id) => {
          let ax0 = x0, ax1 = x1, az0 = z0, az1 = z1, cy = py;
          while (ax0 <= ax1 && az0 <= az1 && cy < 20) {
            for (let px = ax0; px <= ax1; px++) for (let pz = az0; pz <= az1; pz++) {
              if (px === ax0 || px === ax1 || pz === az0 || pz === az1) set(ox + px, baseY + cy, oz + pz, id);
            }
            ax0++; ax1--; az0++; az1--; cy++;
          }
        },
      };
      s.def.build(s.x, s.y, s.z, api);
      this.structureBlockCache.set(sk, map);
    }
    return map.get(`${x},${y},${z}`) || 0;
  }

  getRawBlock(x: number, y: number, z: number): number {
    if (y < 0 || y > WORLD_MAX_Y) return 0;
    if (y === 0) return 1;
    const biome = this.getBiome(x, z);
    const terrainH = this.generateTerrainHeight(x, z);
    const waterLevel = this.config.seaLevel ?? 6;

    if (y > terrainH) return y <= waterLevel ? 10 : 0;

    if (y === terrainH) {
      for (const e of this.wgSurface) {
        if (e.biomes && !e.biomes.has(biome)) continue;
        if ((this.simplex.noise2D(x * 0.08 + e.id * 13, z * 0.08) + 1) / 2 < e.d) return e.id;
      }
      if (biome === 'ocean' || biome === 'beach') return 11;
      if (biome === 'desert' || biome === 'badlands') return 23;
      if (biome === 'snowy_plains' || biome === 'taiga') return 24;
      if (biome === 'savanna') return 26;
      if (biome === 'mountains' && terrainH > 22) return 24;
      if (biome === 'swamp') return 27;
      if (biome === 'mushroom_island') return 35;
      if (biome === 'crystal') return 155;
      if (biome === 'volcanic') return 88;
      return 4;
    }

    if (y >= terrainH - 3) {
      if (biome === 'desert') return 23;
      if (biome === 'badlands') return 33;
      if (biome === 'ocean' || y <= waterLevel) return 11;
      if (biome === 'crystal') return 155;
      if (biome === 'volcanic') return 88;
      return 3;
    }

    if (y < 70 && (this.isRavineAir(x, y, z) || this.isCaveAir(x, y, z))) return 0;

    if (y >= 1 && y <= 50) {
      const h = hash3Seed(x, y, z, this.config.seed);
      const r = (h % 1000) / 1000;
      if (y < 14 && r < 0.004) return 154;
      if (y < 18 && r < 0.006) return 63;
      if (y < 30 && r < 0.008) return 64;
      if (y < 36 && r < 0.012) return 62;
      if (y < 42 && r < 0.020) return 61;
      if (r < 0.026) return 60;
      if (y < 30 && r < 0.030) return 142;
      if (y < 24 && r < 0.038) return 140;
      if (y < 24 && r < 0.042) return 141;
      if (y < 24 && r < 0.045) return 143;
    }

    if (y <= 25) {
      const n = this.simplexCave.noise3D(x * 0.005 + 1000, y * 0.005, z * 0.005 + 1000);
      if (y < 10 && n > 0.4) return 12;
      if (y < 18 && n < -0.4) return 150 + (hash3Seed(x, y, z, this.config.seed) % 5);
      if (y < 22 && n > 0.1 && n < 0.3) return 161;
    }

    if (y < 5 && this.simplex.noise3D(x * 0.1, y * 0.1, z * 0.1) > 0.5) return 29;
    if (biome === 'swamp' && y > 3 && y < 8 && this.simplex.noise3D(x * 0.2, y * 0.2, z * 0.2) > 0.55) return 28;
    return 2;
  }

  getProceduralBlockId(x: number, y: number, z: number): number {
    if (y < 0 || y > WORLD_MAX_Y) return 0;
    if (this.config.worldType === 'skyblock') return 0;

    const sb = this.getStructureBlock(x, y, z);
    if (sb) return sb;

    const tb = this.getTreeBlock(x, y, z);
    if (tb) return tb;

    if (this.getBiome(x, z) === 'desert') {
      const CELL = 11;
      const cellX = Math.floor(x / CELL), cellZ = Math.floor(z / CELL);
      const h = this.hash2(cellX + 9999, cellZ + 9999);
      if ((h % 1000) / 1000 <= 0.35) {
        const cx = cellX * CELL + 4 + ((h >> 5) % 3);
        const cz = cellZ * CELL + 4 + ((h >> 8) % 3);
        if (x === cx && z === cz) {
          const gy = this.generateTerrainHeight(cx, cz);
          const height = 2 + ((h >> 12) % 5);
          if (y > gy && y <= gy + height) return 30;
        }
      }
    }

    if (this.config.enableDecor) {
      const biome = this.getBiome(x, z);
      const gy = this.generateTerrainHeight(x, z);
      if (y === gy + 1 && gy > 6) {
        const h = this.hash2(x + 777, z + 777);
        const r = (h % 1000) / 1000;
        if (biome === 'swamp' && r < 0.12) return (h >> 3) % 2 === 0 ? 65 : 66;
        if (biome === 'mushroom_island' && r < 0.5) return [65, 66, 129, 68][(h >> 3) % 4];
        if (biome === 'flower_forest' && r < 0.45) return [31, 32, 71, 72, 73, 120, 124, 126][(h >> 3) % 8];
        if (biome === 'plains' && r < 0.14) return [31, 32, 74, 127, 121][(h >> 3) % 5];
        if (biome === 'forest' && r < 0.1) return (h >> 3) % 2 === 0 ? 68 : 74;
        if (biome === 'cherry_grove' && r < 0.2) return 73;
        if ((biome === 'plains' || biome === 'savanna') && r < 0.15) return 70;
        if (biome === 'savanna' && r < 0.08) return 68;
        if (biome === 'taiga' && r < 0.06) return 65;
        if (biome === 'autumn' && r < 0.2) return 123;
        if (biome === 'bamboo' && r < 0.3) return 125;
        if (biome === 'crystal' && r < 0.15) return 120;
        for (const e of this.wgScatter) {
          if (e.biomes && !e.biomes.has(biome)) continue;
          if ((this.hash2s(x, z, 41 + e.id * 7919) % 1000) / 1000 < e.d) return e.id;
        }
      }
      if ((biome === 'swamp' || biome === 'jungle') && y === 6 && gy < 6) {
        if ((this.hash2s(x, z, 1234) % 1000) / 1000 <= 0.2) return 67;
      }
    }

    return this.getRawBlock(x, y, z);
  }
}
