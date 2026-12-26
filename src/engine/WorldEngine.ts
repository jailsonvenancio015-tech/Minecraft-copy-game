/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  BlockDef,
  CameraPerspective,
  GameMode,
  ItemStack,
  PerfConfig,
  PublicProfile,
  RemotePlayerState,
  SurvivalState,
  TimeMode,
  WeatherMode,
  WorldConfig,
  WorldSaveData,
} from '../types/game.ts';
import {
  applyPlantDefaults,
  BLOCK_SIZE,
  blockYRangeOf,
  CHUNK_SIZE,
  cloneDefaultRegistry,
  computeBounceEffectiveHeight,
  generateBlockPatternTexture,
  makePlantTex,
  SH,
  shParts,
  shVar,
  slabStateOf,
  WORLD_MAX_Y,
} from '../game/blocks.ts';
import {
  DEFAULT_BUILD_CONFIG,
  generatePrefabCells,
  generateShapeCells,
  type BuildToolConfig,
  type GeneratedCells,
} from '../game/buildTools.ts';
import { DEFAULT_PERF_CONFIG } from '../game/storage.ts';
import {
  addToInvArray,
  dropsFor,
  generateSkyblockWorld,
  ID,
  mineInfo,
  newSurvivalState,
  registerSurvivalBlocks,
  texFor,
  tickFurnace,
} from '../game/survival.ts';
import {
  computeChunkPriority,
  computeDoubleJumpVelocity,
  computeFallDamage,
  computeJumpVelocity,
  computeWaterDepthOverlay,
} from '../game/physics.ts';
import { WorldGenerator } from '../game/worldGen.ts';
import { ChunkAtlasManager } from './ChunkMesher.ts';
import { PlayerAvatar } from './PlayerAvatar.ts';

// Pre-allocated scratch math helpers (zero GC in loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3(1, 1, 1);
const _col = new THREE.Color();

export interface HudTelemetry {
  x: number;
  y: number;
  z: number;
  biome: string;
  fps: number;
  chunksLoaded: number;
  flying: boolean;
  crouching: boolean;
  collision: boolean;
  flashlight: boolean;
  perspective: CameraPerspective;
  timeMode: TimeMode;
  weather: WeatherMode;
  pointerLocked: boolean;
  miningProgress: number; // 0..1
  inWater: boolean;
  airRatio: number; // 0..1
  waterOverlay: number; // 0..0.92
  targetBlockName: string;
  targetCoords: string;
  standingBlockName: string;
  hp: number;
  food: number;
  mode: GameMode;
  buildPending: boolean;
  buildCanUndo: boolean;
  buildCanRedo: boolean;
  jumpsLeft: number;
  maxJumps: number;
  onFire: boolean;
  healing: boolean;
  simRenderActive: boolean;
  hudHidden: boolean;
  activeEffects: string[];
  deaths: number;
}

export interface EngineCallbacks {
  onHudUpdate?: (hud: HudTelemetry) => void;
  onToast?: (text: string, tone?: 'info' | 'warn' | 'good') => void;
  onOpenContainer?: (kind: 'craft2' | 'craft3' | 'furnace' | 'chest', key: string) => void;
  onHotbarChange?: (hotbar: number[], selectedSlot: number) => void;
  onSurvivalStateChange?: (sv: SurvivalState) => void;
  onLocalBlockEdits?: (edits: Array<{ x: number; y: number; z: number; id: number; s?: string | number }>) => void;
  onPlayerStateBroadcast?: (st: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouching: boolean;
    flying: boolean;
    swingTime: number;
    vx: number;
    vy: number;
    vz: number;
  }) => void;
  onRequestTogglePerspective?: (next: CameraPerspective) => void;
  onRequestOpenChat?: (prefillSlash: boolean) => void;
  onRequestTogglePause?: () => void;
  onRequestOpenInventory?: () => void;
  onRequestToggleBuildTools?: () => void;
  onRequestAutoSave?: () => void;
  onToggleHud?: (hidden: boolean) => void;
  onPerfToggle?: (patch: Partial<PerfConfig>) => void;
  canBreak?: () => boolean;
  canPlace?: () => boolean;
  canInteract?: () => boolean;
  canUseBuildTools?: () => boolean;
}

interface StoredBlockChange {
  id: number;
  s?: string | number;
}

function keyOf(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function createProceduralAudio() {
  let ctx: AudioContext | null = null;
  const ensureCtx = () => {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  };

  const beep = (freq: number, dur: number, type: OscillatorType = 'triangle', gainVal = 0.08, endFreq?: number) => {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  };

  return {
    playStep(soundType: string) {
      const base = soundType === 'wood' ? 150 : soundType === 'stone' ? 115 : soundType === 'sand' ? 220 : 185;
      beep(base * (0.92 + Math.random() * 0.16), 0.055, 'triangle', 0.035, base * 0.6);
    },
    playBreak(soundType: string) {
      const base = soundType === 'glass' ? 520 : soundType === 'wood' ? 190 : 140;
      beep(base * (0.9 + Math.random() * 0.2), 0.09, soundType === 'glass' ? 'sine' : 'square', 0.07, 60);
    },
    playPlace(soundType: string) {
      const base = soundType === 'wood' ? 260 : soundType === 'stone' ? 195 : 230;
      beep(base, 0.075, 'triangle', 0.065, base * 1.25);
    },
    playBounce() {
      beep(210, 0.22, 'sine', 0.11, 560);
    },
    playPortal() {
      beep(340, 0.32, 'sine', 0.09, 880);
    },
    playThunder() {
      beep(68, 0.65, 'sawtooth', 0.12, 34);
    },
  };
}

function boxGeoNormalized(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): THREE.BufferGeometry {
  const sx = maxX - minX;
  const sy = maxY - minY;
  const sz = maxZ - minZ;
  const cx = (minX + maxX) * 0.5 - 0.5;
  const cy = (minY + maxY) * 0.5 - 0.5;
  const cz = (minZ + maxZ) * 0.5 - 0.5;
  const g = new THREE.BoxGeometry(sx * BLOCK_SIZE, sy * BLOCK_SIZE, sz * BLOCK_SIZE);
  g.translate(cx * BLOCK_SIZE, cy * BLOCK_SIZE, cz * BLOCK_SIZE);
  return g;
}

function shPartToGeo(part: [number, number, number, number, number, number]): THREE.BufferGeometry {
  const [sx, sy, sz, cx, cy, cz] = part;
  const g = new THREE.BoxGeometry(sx * BLOCK_SIZE, sy * BLOCK_SIZE, sz * BLOCK_SIZE);
  g.translate(cx * BLOCK_SIZE, cy * BLOCK_SIZE, cz * BLOCK_SIZE);
  return g;
}

function mergeBufferGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const idx = new Uint32Array(totalIdx);
  let vOff = 0;
  let iOff = 0;

  for (const g of geos) {
    const p = g.attributes.position.array as Float32Array;
    const n = g.attributes.normal.array as Float32Array;
    const u = g.attributes.uv.array as Float32Array;
    pos.set(p, vOff * 3);
    norm.set(n, vOff * 3);
    uv.set(u, vOff * 2);

    if (g.index) {
      const gi = g.index.array;
      for (let k = 0; k < gi.length; k++) idx[iOff + k] = gi[k] + vOff;
      iOff += gi.length;
    } else {
      const cnt = g.attributes.position.count;
      for (let k = 0; k < cnt; k++) idx[iOff + k] = k + vOff;
      iOff += cnt;
    }
    vOff += g.attributes.position.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

function makeCrossPlantGeo(scale = 1): THREE.BufferGeometry {
  const s = BLOCK_SIZE * 0.45 * scale;
  const h = BLOCK_SIZE * 0.92 * scale;
  const p1 = new THREE.PlaneGeometry(s * 2, h);
  p1.translate(0, (h - BLOCK_SIZE) * 0.5, 0);
  p1.rotateY(Math.PI / 4);

  const p2 = new THREE.PlaneGeometry(s * 2, h);
  p2.translate(0, (h - BLOCK_SIZE) * 0.5, 0);
  p2.rotateY(-Math.PI / 4);

  return mergeBufferGeometries([p1, p2]);
}

function defaultBlockCanvasTexture(def: BlockDef): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(def.color);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);

  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, 16, 16);

  // Subtle voxel shading & grain matching Minecraft block identity
  const seedBase = def.id * 97 + 13;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = Math.sin((x + seedBase) * 12.9898 + (y + seedBase) * 78.233) * 43758.5453;
      const frac = h - Math.floor(h);
      const delta = Math.round((frac - 0.5) * (def.id === 9 ? 14 : 28));
      const nr = Math.max(0, Math.min(255, r + delta));
      const ng = Math.max(0, Math.min(255, g + delta));
      const nb = Math.max(0, Math.min(255, b + delta));
      ctx.fillStyle = `rgb(${nr},${ng},${nb})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Distinctive patterns for classic blocks
  if (def.id === 4) {
    // Grass block edge hint
    ctx.fillStyle = 'rgba(130, 88, 52, 0.35)';
    ctx.fillRect(0, 11, 16, 5);
  } else if (def.id === 5 || def.id === 86) {
    // Planks
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < 16; y += 4) ctx.fillRect(0, y, 16, 1);
    ctx.fillRect(7, 0, 1, 4);
    ctx.fillRect(13, 4, 1, 4);
    ctx.fillRect(4, 8, 1, 4);
    ctx.fillRect(11, 12, 1, 4);
  } else if (def.id === 85 || def.id === 95) {
    // Bricks
    ctx.fillStyle = 'rgba(220,220,220,0.22)';
    for (let y = 0; y < 16; y += 4) ctx.fillRect(0, y, 16, 1);
    ctx.fillRect(4, 0, 1, 4);
    ctx.fillRect(12, 0, 1, 4);
    ctx.fillRect(8, 4, 1, 4);
    ctx.fillRect(2, 8, 1, 4);
    ctx.fillRect(10, 8, 1, 4);
    ctx.fillRect(6, 12, 1, 4);
  } else if (def.id === 9) {
    // Glass border & glint
    ctx.strokeStyle = 'rgba(240,252,255,0.8)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, 15, 15);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(2, 2, 3, 1);
    ctx.fillRect(2, 3, 1, 2);
  } else if (def.id >= 60 && def.id <= 64 || (def.id >= 140 && def.id <= 142)) {
    // Ore flecks
    const oreColors: Record<number, string> = {
      60: '#1b1b1b', 61: '#d8af93', 62: '#f6d645', 63: '#55f0ef',
      64: '#32e66b', 140: '#d82b2b', 141: '#2d5ce0', 142: '#d97b43',
    };
    ctx.fillStyle = oreColors[def.id] || '#ffffff';
    ctx.fillRect(3, 3, 2, 2);
    ctx.fillRect(10, 4, 3, 2);
    ctx.fillRect(5, 10, 3, 2);
    ctx.fillRect(11, 11, 2, 2);
  } else if (def.id >= 40 && def.id <= 49) {
    // Bark vertical grooves
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(2, 0, 1, 16);
    ctx.fillRect(7, 0, 1, 16);
    ctx.fillRect(12, 0, 1, 16);
  }

  return c;
}

export class WorldEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private flashLight: THREE.PointLight;
  private envMap: THREE.Texture;

  public readonly isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;
  private lastTickMs = 0;

  // Game mode & world
  private stage: 'title' | 'playing' | 'paused' = 'title';
  private registry: Record<number, BlockDef> = cloneDefaultRegistry();
  private perf: PerfConfig = { ...DEFAULT_PERF_CONFIG, keybinds: { ...DEFAULT_PERF_CONFIG.keybinds } };
  private worldName = 'Mundo Panorama';
  private worldConfig: WorldConfig = {
    seed: 202604,
    worldType: 'normal',
    biomePreference: 'auto',
    enableTrees: true,
    enableStructures: true,
    enableDecor: true,
    enableCaves: true,
    enableRavines: true,
    terrainScale: 1,
    seaLevel: 6,
    startTime: 0,
    startFlying: false,
  };
  private worldGen: WorldGenerator;
  private changes = new Map<string, StoredBlockChange>();
  private survivalState: SurvivalState | null = null;
  private timeMode: TimeMode = 0;
  private weather: WeatherMode = 'clear';

  // Chunk & mesh cache
  private atlasMesher!: ChunkAtlasManager;
  private chunkGroups = new Map<string, THREE.Group>();
  private dirtyChunks = new Set<string>();
  private geoCache = new Map<string, THREE.BufferGeometry>();
  private matCache = new Map<string, THREE.Material>();
  private texCache = new Map<string, THREE.Texture>();
  private lodGroup: THREE.Group | null = null;
  private lastLodCenterKey = '';
  private timedPhase = 0;
  private lastTimedMask = -1;
  private hasTimedBlocksInScene = false;

  // Dynamic block lights pool
  private lightPool: THREE.PointLight[] = [];

  // Sky & weather visuals
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;
  private cloudMesh: THREE.InstancedMesh | null = null;
  private sunOrb: THREE.Mesh | null = null;
  private moonOrb: THREE.Mesh | null = null;
  private thunderTimer = 4;
  private thunderFlash = 0;
  private dayNightCyclePos = 0.25;

  // Pooled 3D particle ring buffer (zero GC)
  private particleMesh: THREE.InstancedMesh | null = null;
  private particlePool: Array<{
    active: boolean;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
    color: number;
    scale: number;
  }> = [];
  private particleCursor = 0;

  // Player state
  public playerPos = new THREE.Vector3(0, 28, 0);
  public playerVel = new THREE.Vector3(0, 0, 0);
  private yaw = 0;
  private pitch = -0.15;
  private onGround = false;
  private flying = false;
  private crouching = false;
  private collisionEnabled = true;
  private flashlightOn = false;
  private perspective: CameraPerspective = 'first';
  private respawnPoint: { x: number; y: number; z: number } | null = null;
  private localAvatar: PlayerAvatar;
  private localProfile: PublicProfile | null = null;

  // Remote players
  private remoteAvatars = new Map<string, { avatar: PlayerAvatar; state: RemotePlayerState; smoothPos: THREE.Vector3 }>();

  // Input state & V55 physics trackers
  private keys = new Set<string>();
  private spaceJustPressed = false;
  private pointerLocked = false;
  private miningActive = false;
  private miningTargetKey = '';
  private miningElapsed = 0;
  private miningDuration = 0.3;
  private swingTimer = 0;
  private placeCooldown = 0;
  private hotbar: number[] = [4, 2, 5, 9, 86, 176, 170, 14];
  private selectedSlot = 0;
  private bounceCooldown = 0;
  private portalCooldown = 0;
  private damageCooldown = 0;
  private healCooldown = 0;
  private fireTimer = 0;
  private healingActiveTimer = 0;
  private jumpsLeft = 2;
  private fallStartY = 28;
  private wasInAir = false;
  private deathsCount = 0;
  private bobPhase = 0;
  private currentFov = 75;
  private zoomActive = false;
  private hudHidden = false;
  private airSeconds = 15;
  private waterOverlayAlpha = 0;
  private stepDistAccum = 0;
  private broadcastAccum = 0;
  private hudAccum = 0;
  private svTickAccum = 0;
  private autoSaveAccum = 0;
  private dynResAccum = 0;
  private dynScale = 1.0;
  private shadowFrameCounter = 0;
  private panoramaAngle = 0;

  // FPS tracking
  private fpsSamples = 0;
  private fpsTimer = 0;
  private currentFps = 60;

  // V54 Build tools & undo/redo
  private buildToolEnabled = false;
  private buildConfig: BuildToolConfig = { ...DEFAULT_BUILD_CONFIG };
  private buildP1: { x: number; y: number; z: number } | null = null;
  private buildPreviewMesh: THREE.InstancedMesh | null = null;
  private undoStack: Array<Array<{ x: number; y: number; z: number; prev: StoredBlockChange | null; next: StoredBlockChange | null }>> = [];
  private redoStack: Array<Array<{ x: number; y: number; z: number; prev: StoredBlockChange | null; next: StoredBlockChange | null }>> = [];
  private targetHighlight: THREE.LineSegments;

  private audio = createProceduralAudio();
  private callbacks: EngineCallbacks = {};

  constructor(container: HTMLElement, callbacks: EngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    registerSurvivalBlocks(this.registry);
    applyPlantDefaults(this.registry);
    this.worldGen = new WorldGenerator(this.worldConfig, this.registry);

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.perf.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMap;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(this.perf.fov, w / Math.max(1, h), 0.1, 450);

    this.hemiLight = new THREE.HemisphereLight(0xcbe8ff, 0x4b5b3e, 0.85);
    this.sunLight = new THREE.DirectionalLight(0xfff5df, 1.35);
    this.sunLight.position.set(50, 90, 40);
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.left = -48;
    this.sunLight.shadow.camera.right = 48;
    this.sunLight.shadow.camera.top = 48;
    this.sunLight.shadow.camera.bottom = -48;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 220;
    this.sunLight.shadow.bias = -0.0015;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.hemiLight, this.sunLight, this.sunLight.target);

    this.flashLight = new THREE.PointLight(0xfff2cc, 0, 28, 1.4);
    this.scene.add(this.flashLight);

    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight(0xffcf77, 0, 20, 1.6);
      pl.visible = false;
      this.lightPool.push(pl);
      this.scene.add(pl);
    }

    // Local 3D Minecraft Avatar (visible in 3rd-person F5)
    this.localAvatar = new PlayerAvatar({ showNametag: false, scale: 1.75 });
    this.localAvatar.root.visible = false;
    this.scene.add(this.localAvatar.root);

    // Block target wireframe outline
    const boxEdge = new THREE.EdgesGeometry(new THREE.BoxGeometry(BLOCK_SIZE * 1.01, BLOCK_SIZE * 1.01, BLOCK_SIZE * 1.01));
    this.targetHighlight = new THREE.LineSegments(
      boxEdge,
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.72 }),
    );
    this.targetHighlight.visible = false;
    this.scene.add(this.targetHighlight);

    this.atlasMesher = new ChunkAtlasManager(this.renderer.capabilities.getMaxAnisotropy());
    this.atlasMesher.syncRegistry(this.registry);

    this.setupSkyAndClouds();
    this.setupParticles();
    this.setupRainSystem();
    this.applyAtmosphere();

    // Generate immediate panorama terrain for Title Screen
    this.queueVisibleChunks(0, 0, 2);

    this.bindEvents();
    this.lastTickMs = performance.now();
    this.scheduleNextTick();
  }

  setCallbacks(cb: EngineCallbacks): void {
    this.callbacks = cb;
  }

  reseedMenuWorld(): void {
    if (this.stage !== 'title') return;
    this.worldConfig = {
      ...this.worldConfig,
      seed: Math.floor(Math.random() * 9000000) + 1000,
    };
    this.worldGen.setConfig(this.worldConfig, this.registry);
    this.clearAllChunks();
    this.queueVisibleChunks(0, 0, 2);
    this.processDirtyChunks(12);
  }

  setLocalProfile(profile: PublicProfile | null): void {
    this.localProfile = profile;
    if (profile) {
      this.localAvatar.setSkin(profile.skinDataUrl, profile.skinModel);
    }
  }

  setRegistry(reg: Record<number, BlockDef>): void {
    this.registry = { ...reg };
    registerSurvivalBlocks(this.registry);
    applyPlantDefaults(this.registry);
    this.worldGen.rebuildWorldGenLists(this.registry);
    this.atlasMesher.syncRegistry(this.registry, true);
    // Clear cached block materials so updated custom textures re-render cleanly
    for (const m of this.matCache.values()) m.dispose();
    this.matCache.clear();
    for (const t of this.texCache.values()) t.dispose();
    this.texCache.clear();
    this.markAllChunksDirty();
  }

  getRegistry(): Record<number, BlockDef> {
    return this.registry;
  }

  setPerfConfig(cfg: PerfConfig): void {
    const prevRender = this.perf.renderDist;
    const prevSim = this.perf.simRender;
    const prevSimFar = this.perf.simFarDist;
    const prevSimStep = this.perf.simStep;

    this.perf = { ...cfg, keybinds: { ...cfg.keybinds } };
    if (!this.zoomActive) {
      this.currentFov = this.perf.fov;
      this.camera.fov = this.perf.fov;
      this.camera.updateProjectionMatrix();
    }
    if (!this.isSoftwareGl) {
      this.dynScale = 1.0;
      this.renderer.setPixelRatio(Math.min(2, (window.devicePixelRatio || 1) * (this.perf.pixelRatio / 100)));
      this.renderer.shadowMap.enabled = this.perf.shadows;
      this.renderer.shadowMap.autoUpdate = (this.perf.shadowEvery || 1) <= 1;
      this.sunLight.castShadow = this.perf.shadows;
      const mapPx =
        this.perf.shadowQuality === 'ultra' ? 2048 : this.perf.shadowQuality === 'high' ? 1536 : this.perf.shadowQuality === 'low' ? 512 : 1024;
      if (this.sunLight.shadow.mapSize.x !== mapPx) {
        this.sunLight.shadow.mapSize.set(mapPx, mapPx);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      const d = Math.max(30, this.perf.shadowDist || 80);
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = this.perf.shadowBias ?? -0.0004;
      this.sunLight.shadow.normalBias = this.perf.shadowNBias ?? 0.04;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    if (this.cloudMesh) {
      this.cloudMesh.visible = this.perf.clouds;
    }
    if (!this.perf.simRender || prevRender !== cfg.renderDist || prevSim !== cfg.simRender || prevSimFar !== cfg.simFarDist || prevSimStep !== cfg.simStep) {
      this.lastLodCenterKey = '';
      if (!this.perf.simRender) this.clearLodRing();
    }
    this.applyAtmosphere();
    this.markAllChunksDirty();
  }

  setHotbar(hotbar: number[], selectedSlot: number): void {
    this.hotbar = hotbar.slice(0, 8);
    this.selectedSlot = Math.max(0, Math.min(7, selectedSlot));
  }

  setStage(stage: 'title' | 'playing' | 'paused'): void {
    this.stage = stage;
    if (stage !== 'playing') {
      this.keys.clear();
      this.miningActive = false;
      this.zoomActive = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
    if (stage === 'title') {
      this.localAvatar.root.visible = false;
      this.targetHighlight.visible = false;
    }
  }

  setBuildToolState(enabled: boolean, cfg?: BuildToolConfig): void {
    this.buildToolEnabled = enabled;
    if (cfg) this.buildConfig = { ...cfg };
    if (!enabled) {
      this.buildP1 = null;
      this.clearBuildPreview();
    }
  }

  clearBuildPoint(): void {
    this.buildP1 = null;
    this.clearBuildPreview();
  }

  setPerspective(mode: CameraPerspective): void {
    this.perspective = mode;
    this.localAvatar.root.visible = this.stage !== 'title' && mode !== 'first';
    this.hudAccum = 1;
    this.emitHudNow();
    this.callbacks.onRequestTogglePerspective?.(mode);
  }

  cyclePerspective(): CameraPerspective {
    const order: CameraPerspective[] = ['first', 'third_back', 'third_front'];
    const next = order[(order.indexOf(this.perspective) + 1) % order.length];
    this.setPerspective(next);
    return next;
  }

  setTimeMode(mode: TimeMode): void {
    this.timeMode = mode;
    this.hudAccum = 1;
    this.applyAtmosphere();
  }

  setWeather(w: WeatherMode): void {
    this.weather = w;
    this.hudAccum = 1;
    if (this.rainLines) {
      this.rainLines.visible = w !== 'clear';
    }
    this.applyAtmosphere();
  }

  setSurvivalMode(mode: GameMode): void {
    if (!this.survivalState) {
      this.survivalState = newSurvivalState(mode);
    } else {
      this.survivalState.mode = mode;
    }
    this.worldConfig.sv = this.survivalState;
    this.hudAccum = 1;
    this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
  }

  getSurvivalState(): SurvivalState | null {
    return this.survivalState;
  }

  giveItemOrBlock(blockOrItemId: number, amount = 1): boolean {
    if (!this.survivalState) return false;
    const left = addToInvArray(this.survivalState.inv, blockOrItemId, amount, 0, this.registry);
    this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
    return left < amount;
  }

  healPlayer(): void {
    if (!this.survivalState) return;
    this.survivalState.hp = 20;
    this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
  }

  feedPlayer(): void {
    if (!this.survivalState) return;
    this.survivalState.food = 20;
    this.survivalState.sat = 20;
    this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
  }

  clearInventory(): void {
    if (!this.survivalState) return;
    this.survivalState.inv = Array(36).fill(null);
    this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
  }

  toggleFlight(force?: boolean): boolean {
    this.flying = force !== undefined ? force : !this.flying;
    if (this.flying) this.playerVel.y = Math.max(0, this.playerVel.y);
    this.hudAccum = 1;
    return this.flying;
  }

  teleportTo(x: number, y: number, z: number, yaw?: number, pitch?: number): void {
    this.playerPos.set(x, y, z);
    this.playerVel.set(0, 0, 0);
    if (yaw !== undefined) this.yaw = yaw;
    if (pitch !== undefined) this.pitch = pitch;
  }

  respawnAtSpawn(): void {
    const sp = this.respawnPoint || this.findSafeSpawn(this.worldConfig.spawnX ?? 0, this.worldConfig.spawnZ ?? 0);
    this.teleportTo(sp.x, sp.y, sp.z);
  }

  setRespawnHere(): { x: number; y: number; z: number } {
    this.respawnPoint = {
      x: Math.round(this.playerPos.x * 10) / 10,
      y: Math.round(this.playerPos.y * 10) / 10,
      z: Math.round(this.playerPos.z * 10) / 10,
    };
    return this.respawnPoint;
  }

  getRemotePlayersSnapshot(): Array<{ id: string; name: string; handle: string; x: number; y: number; z: number }> {
    const list: Array<{ id: string; name: string; handle: string; x: number; y: number; z: number }> = [];
    for (const r of this.remoteAvatars.values()) {
      list.push({
        id: r.state.id,
        name: r.state.name,
        handle: r.state.handle,
        x: r.state.x,
        y: r.state.y,
        z: r.state.z,
      });
    }
    return list;
  }

  upsertRemotePlayer(state: RemotePlayerState): void {
    let entry = this.remoteAvatars.get(state.id);
    if (!entry) {
      const avatar = new PlayerAvatar({
        skinDataUrl: state.skinDataUrl,
        skinModel: state.skinModel,
        name: state.name,
        handle: state.handle,
        showNametag: true,
        scale: 1.75,
      });
      avatar.root.position.set(state.x, state.y, state.z);
      this.scene.add(avatar.root);
      entry = {
        avatar,
        state: { ...state },
        smoothPos: new THREE.Vector3(state.x, state.y, state.z),
      };
      this.remoteAvatars.set(state.id, entry);
    } else {
      if (entry.state.skinDataUrl !== state.skinDataUrl || entry.state.skinModel !== state.skinModel) {
        entry.avatar.setSkin(state.skinDataUrl, state.skinModel);
      }
      if (entry.state.name !== state.name || entry.state.handle !== state.handle) {
        entry.avatar.setNametag(state.name, state.handle);
      }
      entry.state = { ...state };
    }
  }

  removeRemotePlayer(userId: string): void {
    const entry = this.remoteAvatars.get(userId);
    if (!entry) return;
    this.scene.remove(entry.avatar.root);
    entry.avatar.dispose();
    this.remoteAvatars.delete(userId);
  }

  clearRemotePlayers(): void {
    for (const uid of Array.from(this.remoteAvatars.keys())) {
      this.removeRemotePlayer(uid);
    }
  }

  loadWorld(params: {
    name: string;
    config: WorldConfig;
    changes?: Array<[string, StoredBlockChange]>;
    playerPos?: { x: number; y: number; z: number; yaw: number; pitch: number; flying: boolean };
    respawnPoint?: { x: number; y: number; z: number } | null;
    timeMode?: TimeMode;
    weather?: WeatherMode;
  }): void {
    this.worldName = params.name;
    this.worldConfig = { ...params.config };
    this.changes.clear();

    if (params.changes && params.changes.length > 0) {
      for (const [k, v] of params.changes) {
        this.changes.set(k, { ...v });
      }
    }

    if (this.worldConfig.sv) {
      this.survivalState = this.worldConfig.sv;
    } else {
      this.survivalState = newSurvivalState('creative');
      this.worldConfig.sv = this.survivalState;
    }

    // Generate Skyblock floating islands if skyblock and pristine
    if (this.worldConfig.worldType === 'skyblock' && this.changes.size === 0 && this.survivalState) {
      generateSkyblockWorld(this.worldConfig.seed, this.survivalState, this.registry, (x, y, z, id) => {
        this.changes.set(keyOf(x, y, z), { id });
      });
      this.worldConfig.spawnX = 0;
      this.worldConfig.spawnZ = 0;
    }

    this.worldGen = new WorldGenerator(this.worldConfig, this.registry);
    this.clearAllChunks();
    this.undoStack = [];
    this.redoStack = [];
    this.buildP1 = null;
    this.clearBuildPreview();

    if (params.playerPos) {
      this.playerPos.set(params.playerPos.x, params.playerPos.y, params.playerPos.z);
      this.yaw = params.playerPos.yaw;
      this.pitch = params.playerPos.pitch;
      this.flying = params.playerPos.flying;
    } else {
      const sp = this.findSafeSpawn(this.worldConfig.spawnX ?? 0, this.worldConfig.spawnZ ?? 0);
      this.playerPos.set(sp.x, sp.y, sp.z);
      this.yaw = 0;
      this.pitch = -0.08;
      this.flying = Boolean(this.worldConfig.startFlying);
    }
    this.playerVel.set(0, 0, 0);
    this.respawnPoint = params.respawnPoint ?? { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z };
    this.setTimeMode(params.timeMode ?? this.worldConfig.startTime ?? 0);
    this.setWeather(params.weather ?? 'clear');

    // Immediately build spawn chunks so first paint is lush and complete
    const pcx = Math.floor(this.playerPos.x / (CHUNK_SIZE * BLOCK_SIZE));
    const pcz = Math.floor(this.playerPos.z / (CHUNK_SIZE * BLOCK_SIZE));
    this.queueVisibleChunks(pcx, pcz, Math.min(2, this.perf.renderDist));
    this.processDirtyChunks(16);

    this.setStage('playing');
    this.callbacks.onSurvivalStateChange?.({ ...this.survivalState! });
  }

  exportWorldSave(): WorldSaveData {
    return {
      name: this.worldName,
      savedAt: Date.now(),
      config: { ...this.worldConfig, sv: this.survivalState },
      changes: Array.from(this.changes.entries()),
      playerPos: {
        x: this.playerPos.x,
        y: this.playerPos.y,
        z: this.playerPos.z,
        yaw: this.yaw,
        pitch: this.pitch,
        flying: this.flying,
      },
      respawnPoint: this.respawnPoint,
      timeMode: this.timeMode,
      weather: this.weather,
    };
  }

  getHostSnapshotBase() {
    const customBlocks = Object.values(this.registry).filter((b) => b.custom || b.editedAt);
    return {
      worldName: this.worldName,
      config: { ...this.worldConfig },
      customBlocks,
      changes: Array.from(this.changes.entries()),
      timeMode: this.timeMode,
      weather: this.weather,
      survivalState: this.survivalState,
      spawn: { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z },
    };
  }

  applyRemoteEdits(edits: Array<{ x: number; y: number; z: number; id: number; s?: string | number }>): void {
    for (const e of edits) {
      this.setBlockRaw(e.x, e.y, e.z, e.id, e.s);
    }
  }

  undoBuild(): boolean {
    const batch = this.undoStack.pop();
    if (!batch) return false;
    const redoBatch: typeof batch = [];
    const netEdits: Array<{ x: number; y: number; z: number; id: number; s?: string | number }> = [];
    for (const item of batch) {
      const cur = this.getBlockEntry(item.x, item.y, item.z);
      redoBatch.push({ x: item.x, y: item.y, z: item.z, prev: cur ? { ...cur } : null, next: item.prev });
      const nid = item.prev ? item.prev.id : 0;
      const ns = item.prev?.s;
      this.setBlockRaw(item.x, item.y, item.z, nid, ns);
      netEdits.push({ x: item.x, y: item.y, z: item.z, id: nid, s: ns });
    }
    this.redoStack.push(redoBatch);
    this.callbacks.onLocalBlockEdits?.(netEdits);
    return true;
  }

  redoBuild(): boolean {
    const batch = this.redoStack.pop();
    if (!batch) return false;
    const undoBatch: typeof batch = [];
    const netEdits: Array<{ x: number; y: number; z: number; id: number; s?: string | number }> = [];
    for (const item of batch) {
      const cur = this.getBlockEntry(item.x, item.y, item.z);
      undoBatch.push({ x: item.x, y: item.y, z: item.z, prev: cur ? { ...cur } : null, next: item.next });
      const nid = item.next ? item.next.id : 0;
      const ns = item.next?.s;
      this.setBlockRaw(item.x, item.y, item.z, nid, ns);
      netEdits.push({ x: item.x, y: item.y, z: item.z, id: nid, s: ns });
    }
    this.undoStack.push(undoBatch);
    this.callbacks.onLocalBlockEdits?.(netEdits);
    return true;
  }

  findSafeSpawn(gx: number, gz: number): { x: number; y: number; z: number } {
    if (this.worldConfig.worldType === 'skyblock') {
      if (this.survivalState?.spawn) return { ...this.survivalState.spawn };
      return { x: gx * BLOCK_SIZE + BLOCK_SIZE * 0.5, y: 61 * BLOCK_SIZE + 0.5, z: gz * BLOCK_SIZE + BLOCK_SIZE * 0.5 };
    }
    for (let y = WORLD_MAX_Y - 2; y >= 2; y--) {
      const id = this.getBlockId(gx, y, gz);
      const def = this.registry[id];
      if (id > 0 && def && !def.passable && id !== 10 && id !== 12) {
        return {
          x: gx * BLOCK_SIZE + BLOCK_SIZE * 0.5,
          y: (y + 1) * BLOCK_SIZE + 0.1,
          z: gz * BLOCK_SIZE + BLOCK_SIZE * 0.5,
        };
      }
    }
    return { x: gx * BLOCK_SIZE + BLOCK_SIZE * 0.5, y: 20 * BLOCK_SIZE, z: gz * BLOCK_SIZE + BLOCK_SIZE * 0.5 };
  }

  getBlockEntry(x: number, y: number, z: number): StoredBlockChange | null {
    if (y < 0 || y >= WORLD_MAX_Y) return null;
    const k = keyOf(x, y, z);
    const ch = this.changes.get(k);
    if (ch) return ch;
    const procId = this.worldGen.getProceduralBlockId(x, y, z);
    return procId > 0 ? { id: procId } : null;
  }

  getBlockId(x: number, y: number, z: number): number {
    return this.getBlockEntry(x, y, z)?.id || 0;
  }

  private isBlockTimedActive(id: number): boolean {
    const def = this.registry[id];
    if (!def?.timed?.enabled) return true;
    const onD = Math.max(0.2, def.timed.onDuration || 2);
    const offD = Math.max(0.2, def.timed.offDuration || 2);
    const cycle = this.timedPhase % (onD + offD);
    return cycle < onD;
  }

  private isSolidForPhysics(x: number, y: number, z: number): boolean {
    const e = this.getBlockEntry(x, y, z);
    if (!e || e.id === 0) return false;
    const def = this.registry[e.id];
    if (!def || def.passable || e.id === 10 || e.id === 12) return false;
    if (def.timed?.enabled && !this.isBlockTimedActive(e.id)) return false;
    const shape = def.shape || 'full';
    if (SH[shape]?.door && (Number(e.s) & 4)) return false;
    return true;
  }

  setBlockRaw(x: number, y: number, z: number, id: number, s?: string | number): void {
    if (y < 0 || y >= WORLD_MAX_Y) return;
    const k = keyOf(x, y, z);
    const procId = this.worldGen.getProceduralBlockId(x, y, z);
    if (id === procId && (s === undefined || s === 0 || s === '')) {
      this.changes.delete(k);
    } else {
      this.changes.set(k, s !== undefined ? { id, s } : { id });
    }
    this.markVoxelAndNeighborsDirty(x, z);
  }

  private markVoxelAndNeighborsDirty(x: number, z: number): void {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    this.dirtyChunks.add(chunkKey(cx, cz));
    const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    if (lx === 0) this.dirtyChunks.add(chunkKey(cx - 1, cz));
    if (lx === CHUNK_SIZE - 1) this.dirtyChunks.add(chunkKey(cx + 1, cz));
    if (lz === 0) this.dirtyChunks.add(chunkKey(cx, cz - 1));
    if (lz === CHUNK_SIZE - 1) this.dirtyChunks.add(chunkKey(cx, cz + 1));
  }

  private markAllChunksDirty(): void {
    for (const ck of this.chunkGroups.keys()) {
      this.dirtyChunks.add(ck);
    }
  }

  private disposeChunkGroup(grp: THREE.Group): void {
    for (const child of grp.children) {
      if (child instanceof THREE.Mesh && child.userData.isMergedChunkMesh) {
        child.geometry.dispose();
      }
    }
    this.scene.remove(grp);
  }

  private clearAllChunks(): void {
    for (const grp of this.chunkGroups.values()) {
      this.disposeChunkGroup(grp);
    }
    this.chunkGroups.clear();
    this.dirtyChunks.clear();
    this.clearLodRing();
  }

  private clearLodRing(): void {
    if (this.lodGroup) {
      for (const c of this.lodGroup.children) {
        if (c instanceof THREE.Mesh) {
          c.geometry.dispose();
          if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
          else c.material.dispose();
        }
      }
      this.scene.remove(this.lodGroup);
      this.lodGroup = null;
    }
  }

  private queueVisibleChunks(pcx: number, pcz: number, rad: number): void {
    const needed = new Set<string>();
    for (let dx = -rad; dx <= rad; dx++) {
      for (let dz = -rad; dz <= rad; dz++) {
        if (dx * dx + dz * dz > rad * rad + 2) continue;
        const cx = pcx + dx;
        const cz = pcz + dz;
        const ck = chunkKey(cx, cz);
        needed.add(ck);
        if (!this.chunkGroups.has(ck)) {
          this.dirtyChunks.add(ck);
        }
      }
    }
    // Unload far chunks safely
    for (const [ck, grp] of this.chunkGroups.entries()) {
      if (!needed.has(ck)) {
        this.disposeChunkGroup(grp);
        this.chunkGroups.delete(ck);
        this.dirtyChunks.delete(ck);
      }
    }

    if (this.perf.simRender && this.stage === 'playing') {
      const lodKey = `${pcx},${pcz}:${rad}:${this.perf.simFarDist}:${this.perf.simStep}`;
      if (lodKey !== this.lastLodCenterKey) {
        this.lastLodCenterKey = lodKey;
        this.rebuildLodRing(pcx, pcz, rad);
      }
    }
  }

  private rebuildLodRing(pcx: number, pcz: number, innerRadChunks: number): void {
    this.clearLodRing();
    if (!this.perf.simRender) return;

    const farChunks = Math.max(innerRadChunks + 3, this.perf.simFarDist || 20);
    const step = Math.max(2, Math.min(8, this.perf.simStep || 4));
    const innerBlocks = innerRadChunks * CHUNK_SIZE;
    const outerBlocks = farChunks * CHUNK_SIZE;
    const centerBx = pcx * CHUNK_SIZE + CHUNK_SIZE * 0.5;
    const centerBz = pcz * CHUNK_SIZE + CHUNK_SIZE * 0.5;

    const verts: number[] = [];
    const cols: number[] = [];
    const norms: number[] = [];
    const idxs: number[] = [];
    const waterLevel = this.worldConfig.seaLevel ?? 6;
    const cellW = step * BLOCK_SIZE;

    const biomeColor = (biome: string, h: number): number => {
      if (h <= waterLevel) return 0x2563eb;
      if (biome === 'desert' || biome === 'beach') return 0xdcc48e;
      if (biome === 'badlands') return 0xb8663d;
      if (biome === 'snowy_plains' || biome === 'taiga') return 0xdbeafe;
      if (biome === 'savanna') return 0xa69b4f;
      if (biome === 'mountains') return h > 22 ? 0xe2e8f0 : 0x6b7280;
      if (biome === 'volcanic') return 0x44403c;
      if (biome === 'crystal') return 0x67e8f9;
      if (biome === 'cherry_grove') return 0xf4a4c4;
      if (biome === 'autumn') return 0xd97706;
      return 0x488e35;
    };

    for (let dx = -outerBlocks; dx <= outerBlocks; dx += step) {
      for (let dz = -outerBlocks; dz <= outerBlocks; dz += step) {
        const dist = Math.hypot(dx, dz);
        if (dist < innerBlocks - 2 || dist > outerBlocks) continue;
        const bx = Math.round(centerBx + dx);
        const bz = Math.round(centerBz + dz);
        const h = this.worldGen.generateTerrainHeight(bx, bz);
        const biome = this.worldGen.getBiome(bx, bz);
        const topY = Math.max(h, waterLevel) * BLOCK_SIZE + BLOCK_SIZE * 0.85;
        const wx0 = bx * BLOCK_SIZE;
        const wz0 = bz * BLOCK_SIZE;

        _col.setHex(biomeColor(biome, h));
        const vBase = verts.length / 3;
        verts.push(
          wx0, topY, wz0 + cellW,
          wx0 + cellW, topY, wz0 + cellW,
          wx0 + cellW, topY, wz0,
          wx0, topY, wz0,
        );
        for (let k = 0; k < 4; k++) {
          norms.push(0, 1, 0);
          cols.push(_col.r, _col.g, _col.b);
        }
        idxs.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
      }
    }

    if (idxs.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(idxs);
    geo.computeBoundingSphere();

    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    const grp = new THREE.Group();
    grp.add(mesh);
    this.lodGroup = grp;
    this.scene.add(grp);
  }

  private processDirtyChunks(budget = 3): void {
    if (this.dirtyChunks.size === 0) return;
    const pcx = Math.floor(this.playerPos.x / (CHUNK_SIZE * BLOCK_SIZE));
    const pcz = Math.floor(this.playerPos.z / (CHUNK_SIZE * BLOCK_SIZE));
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const sorted = Array.from(this.dirtyChunks).sort((a, b) => {
      const [ax, az] = a.split(',').map(Number);
      const [bx, bz] = b.split(',').map(Number);
      return (
        computeChunkPriority(ax, az, pcx, pcz, fwdX, fwdZ) -
        computeChunkPriority(bx, bz, pcx, pcz, fwdX, fwdZ)
      );
    });

    const count = Math.min(budget, sorted.length);
    for (let i = 0; i < count; i++) {
      const ck = sorted[i];
      this.dirtyChunks.delete(ck);
      const [cx, cz] = ck.split(',').map(Number);
      this.rebuildChunk(cx, cz);
    }
  }

  private getOrCreateMaterial(blockId: number, def: BlockDef): THREE.Material {
    const key = `m:${blockId}:${def.editedAt || 0}:${def.timed?.enabled ? (this.isBlockTimedActive(blockId) ? 1 : 0) : 'x'}`;
    const existing = this.matCache.get(key);
    if (existing) return existing;

    const timedOff = def.timed?.enabled && !this.isBlockTimedActive(blockId);
    const transparent = Boolean(def.transparent || def.cutout || def.shape === 'cross' || timedOff);
    const opacity = timedOff ? 0.2 : def.opacity ?? (def.transparent && !def.cutout && def.shape !== 'cross' ? 0.72 : 1);

    let tex = this.texCache.get(`t:${blockId}:${def.editedAt || 0}`);
    if (!tex) {
      let canvas: HTMLCanvasElement | null = null;
      if (def.texture && def.texture.startsWith('data:image')) {
        const img = new Image();
        const t = new THREE.Texture(img);
        t.magFilter = def.smooth ? THREE.LinearFilter : THREE.NearestFilter;
        t.minFilter = def.smooth ? THREE.LinearFilter : THREE.NearestFilter;
        t.colorSpace = THREE.SRGBColorSpace;
        img.onload = () => {
          t.needsUpdate = true;
        };
        img.src = def.texture;
        tex = t;
      } else if (def.shape === 'cross' || def.textureType === 'plant') {
        const plantKind: 'flower' | 'grass' | 'mush' =
          def.id === 31 || def.id === 32 || def.id === 69
            ? 'flower'
            : def.id === 65 || def.id === 66
              ? 'mush'
              : 'grass';
        const tintCol =
          typeof def.tint === 'string'
            ? parseInt(def.tint.replace('#', ''), 16) || def.color
            : typeof def.tint === 'number'
              ? def.tint
              : def.color;
        const uri = makePlantTex(plantKind, tintCol);
        if (uri) {
          const img = new Image();
          const t = new THREE.Texture(img);
          t.magFilter = THREE.NearestFilter;
          t.minFilter = THREE.NearestFilter;
          t.colorSpace = THREE.SRGBColorSpace;
          img.onload = () => {
            t.needsUpdate = true;
          };
          img.src = uri;
          tex = t;
        } else {
          canvas = defaultBlockCanvasTexture(def);
        }
      } else if (def.svKey) {
        const uri = texFor(def.svKey);
        if (uri) {
          const img = new Image();
          const t = new THREE.Texture(img);
          t.magFilter = THREE.NearestFilter;
          t.minFilter = THREE.NearestFilter;
          t.colorSpace = THREE.SRGBColorSpace;
          img.onload = () => {
            t.needsUpdate = true;
          };
          img.src = uri;
          tex = t;
        }
      } else if (def.patData) {
        const mode = def.patData.style === 'gradient' || def.patData.style === 'noise' ? def.patData.style : 'pattern';
        const pKind =
          def.patData.style === 'grid' || def.patData.style === 'checker' || def.patData.style === 'planks'
            ? def.patData.style
            : 'brick';
        const uri = generateBlockPatternTexture(mode, def.patData.c1, def.patData.c2, pKind);
        if (uri) {
          const img = new Image();
          const t = new THREE.Texture(img);
          t.magFilter = THREE.NearestFilter;
          t.minFilter = THREE.NearestFilter;
          t.colorSpace = THREE.SRGBColorSpace;
          img.onload = () => {
            t.needsUpdate = true;
          };
          img.src = uri;
          tex = t;
        } else {
          canvas = defaultBlockCanvasTexture(def);
        }
      } else {
        canvas = defaultBlockCanvasTexture(def);
      }

      if (!tex && canvas) {
        tex = new THREE.CanvasTexture(canvas);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
      }
      if (tex) this.texCache.set(`t:${blockId}:${def.editedAt || 0}`, tex);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex || null,
      roughness: def.id === 9 || def.id === 25 ? 0.18 : 0.86,
      metalness: def.soundType === 'metal' ? 0.55 : 0.05,
      transparent,
      opacity,
      alphaTest: def.cutout || def.shape === 'cross' ? 0.3 : 0,
      side: def.shape === 'cross' || def.cutout ? THREE.DoubleSide : THREE.FrontSide,
      emissive: def.emitLight ? new THREE.Color(def.lightColor || '#ffbb55') : new THREE.Color(0x000000),
      emissiveIntensity: def.emitLight ? (def.emissive ?? 0.75) : 0,
    });

    this.matCache.set(key, mat);
    return mat;
  }

  private getOrCreateGeometry(shape: string, variantKey: string | number, def?: BlockDef): THREE.BufferGeometry {
    const key = `${shape}:${variantKey}`;
    const existing = this.geoCache.get(key);
    if (existing) return existing;

    let geo: THREE.BufferGeometry;
    if (shape === 'cross') {
      geo = makeCrossPlantGeo(def?.plantScale ?? 1);
    } else if (shape === 'slab') {
      if (String(variantKey) === 'd') {
        geo = new THREE.BoxGeometry(BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
      } else {
        const h = def?.slabH ?? 0.5;
        const top = String(variantKey) === 't';
        geo = top ? boxGeoNormalized(0, 1 - h, 0, 1, 1, 1) : boxGeoNormalized(0, 0, 0, 1, h, 1);
      }
    } else if (shape === 'round') {
      geo = new THREE.CylinderGeometry(BLOCK_SIZE * 0.48, BLOCK_SIZE * 0.48, BLOCK_SIZE, 16);
    } else if (shape === 'sphere') {
      geo = new THREE.SphereGeometry(BLOCK_SIZE * 0.5, 16, 12);
    } else if (shape === 'dome') {
      geo = new THREE.SphereGeometry(BLOCK_SIZE * 0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
      geo.translate(0, -BLOCK_SIZE * 0.5, 0);
    } else if (shape === 'pyramid') {
      geo = new THREE.ConeGeometry(BLOCK_SIZE * 0.65, BLOCK_SIZE, 4);
      geo.rotateY(Math.PI / 4);
    } else if (SH[shape]) {
      const boxes = shParts(shape, String(variantKey));
      geo = mergeBufferGeometries(boxes.map((b) => shPartToGeo(b)));
    } else {
      geo = new THREE.BoxGeometry(BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
    }

    this.geoCache.set(key, geo);
    return geo;
  }

  private isOpaqueInAtlas = (def: BlockDef | undefined): boolean => {
    if (!def) return false;
    if (def.item || def.transparent || def.cutout) return false;
    if (def.shape && def.shape !== 'full') return false;
    if (def.smooth || def.emitLight || def.timed?.enabled) return false;
    return true;
  };

  private rebuildChunk(cx: number, cz: number): void {
    const ck = chunkKey(cx, cz);
    const old = this.chunkGroups.get(ck);
    if (old) this.disposeChunkGroup(old);

    const group = new THREE.Group();
    const shadowsEnabled = !this.isSoftwareGl && this.perf.shadows;
    const { opaqueMesh, specialCells } = this.atlasMesher.buildOpaqueTerrainMesh(
      cx,
      cz,
      this.registry,
      (wx, wy, wz) => this.getBlockId(wx, wy, wz),
      this.isOpaqueInAtlas,
      shadowsEnabled,
    );

    if (opaqueMesh) {
      opaqueMesh.userData.isMergedChunkMesh = true;
      group.add(opaqueMesh);
    }

    if (specialCells.length > 0) {
      const buckets = new Map<string, { mat: THREE.Material; geo: THREE.BufferGeometry; matrices: THREE.Matrix4[] }>();
      const reader = (rx: number, ry: number, rz: number) => this.getBlockEntry(rx, ry, rz) || { id: 0 };

      for (const cell of specialCells) {
        const { wx, wy, wz, id } = cell;
        const entry = this.getBlockEntry(wx, wy, wz);
        if (!entry || entry.id === 0) continue;
        const def = this.registry[id];
        if (!def) continue;

        if (def.timed?.enabled) this.hasTimedBlocksInScene = true;

        const shape = def.shape || 'full';
        let variantKey: string | number = 0;
        if (shape === 'slab') {
          variantKey = slabStateOf(entry.id, entry.s, def);
        } else if (SH[shape]) {
          variantKey = shVar(reader, this.registry, entry.id, wx, wy, wz);
        }

        const mat = this.getOrCreateMaterial(entry.id, def);
        const geo = this.getOrCreateGeometry(shape, variantKey, def);
        const bKey = `${entry.id}:${shape}:${variantKey}`;
        let bucket = buckets.get(bKey);
        if (!bucket) {
          bucket = { mat, geo, matrices: [] };
          buckets.set(bKey, bucket);
        }

        const mat4 = new THREE.Matrix4();
        mat4.makeTranslation(
          wx * BLOCK_SIZE + BLOCK_SIZE * 0.5,
          wy * BLOCK_SIZE + BLOCK_SIZE * 0.5,
          wz * BLOCK_SIZE + BLOCK_SIZE * 0.5,
        );
        bucket.matrices.push(mat4);
      }

      for (const bucket of buckets.values()) {
        const im = new THREE.InstancedMesh(bucket.geo, bucket.mat, bucket.matrices.length);
        im.castShadow = shadowsEnabled;
        im.receiveShadow = shadowsEnabled;
        for (let i = 0; i < bucket.matrices.length; i++) {
          im.setMatrixAt(i, bucket.matrices[i]);
        }
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        group.add(im);
      }
    }

    this.chunkGroups.set(ck, group);
    this.scene.add(group);
  }

  private setupSkyAndClouds(): void {
    // Sun & Moon orbs
    const sunGeo = new THREE.BoxGeometry(18, 18, 2);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
    this.sunOrb = new THREE.Mesh(sunGeo, sunMat);
    this.sunOrb.frustumCulled = false;

    const moonGeo = new THREE.BoxGeometry(14, 14, 2);
    const moonMat = new THREE.MeshBasicMaterial({ color: 0xdbeafe });
    this.moonOrb = new THREE.Mesh(moonGeo, moonMat);
    this.moonOrb.frustumCulled = false;
    this.scene.add(this.sunOrb, this.moonOrb);

    // 3D drifted Minecraft voxel clouds
    const count = 42;
    const cGeo = new THREE.BoxGeometry(22, 3.2, 14);
    const cMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    const im = new THREE.InstancedMesh(cGeo, cMat, count);
    im.frustumCulled = false;
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const cx = (Math.sin(i * 19.3) * 0.5 + ((i * 37) % 17) / 17 - 0.5) * 320;
      const cz = (Math.cos(i * 13.7) * 0.5 + ((i * 53) % 19) / 19 - 0.5) * 320;
      m.makeTranslation(cx, 128 + (i % 3) * 2, cz);
      im.setMatrixAt(i, m);
    }
    im.instanceMatrix.needsUpdate = true;
    this.cloudMesh = im;
    this.cloudMesh.visible = this.perf.clouds;
    this.scene.add(im);
  }

  private setupParticles(): void {
    const cap = 200;
    const geo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const im = new THREE.InstancedMesh(geo, mat, cap);
    im.frustumCulled = false;
    im.count = 0;
    this.particleMesh = im;
    this.scene.add(im);
    for (let i = 0; i < cap; i++) {
      this.particlePool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        color: 0xffffff,
        scale: 1,
      });
    }
  }

  private spawnParticles(wx: number, wy: number, wz: number, colorHex: number, count = 6, spread = 3.5): void {
    if (!this.perf.particlesOn || this.particlePool.length === 0) return;
    const scaled = Math.max(1, Math.round(count * (this.perf.particleDensity / 100)));
    const cap = Math.min(this.particlePool.length, this.perf.particleMax || 180);
    for (let i = 0; i < scaled; i++) {
      const idx = this.particleCursor % cap;
      this.particleCursor = (idx + 1) % cap;
      const p = this.particlePool[idx];
      p.active = true;
      p.x = wx + (Math.random() - 0.5) * 0.6;
      p.y = wy + (Math.random() - 0.5) * 0.6;
      p.z = wz + (Math.random() - 0.5) * 0.6;
      p.vx = (Math.random() - 0.5) * spread;
      p.vy = 1.5 + Math.random() * spread;
      p.vz = (Math.random() - 0.5) * spread;
      p.life = 0;
      p.maxLife = 0.38 + Math.random() * 0.35;
      p.color = colorHex;
      p.scale = 0.65 + Math.random() * 0.7;
    }
  }

  private updateParticles(dt: number): void {
    if (!this.particleMesh) return;
    let visCount = 0;
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.scale * (1 - p.life / p.maxLife);
      _scale.set(s, s, s);
      _quat.identity();
      _v1.set(p.x, p.y, p.z);
      _m4.compose(_v1, _quat, _scale);
      this.particleMesh.setMatrixAt(visCount, _m4);
      _col.setHex(p.color);
      this.particleMesh.setColorAt(visCount, _col);
      visCount++;
    }
    this.particleMesh.count = visCount;
    if (visCount > 0) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private setupRainSystem(): void {
    const count = 420;
    const arr = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 48;
      const ry = Math.random() * 34;
      const rz = (Math.random() - 0.5) * 48;
      arr[i * 6 + 0] = rx;
      arr[i * 6 + 1] = ry;
      arr[i * 6 + 2] = rz;
      arr[i * 6 + 3] = rx;
      arr[i * 6 + 4] = ry - 1.1;
      arr[i * 6 + 5] = rz;
    }
    this.rainPositions = arr;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xa7d0ff, transparent: true, opacity: 0.55 });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
  }

  private applyAtmosphere(): void {
    const skyColors: Record<TimeMode, number> = {
      0: 0x87ceeb,
      1: 0xf48c5b,
      2: 0x0b1026,
    };
    let skyHex = skyColors[this.timeMode];
    if (this.weather !== 'clear') {
      const c = new THREE.Color(skyHex).lerp(new THREE.Color(this.weather === 'thunder' ? 0x1e2538 : 0x5c6f82), 0.65);
      skyHex = c.getHex();
    }
    const bgColor = new THREE.Color(skyHex);
    this.scene.background = bgColor;

    if (this.perf.fog) {
      const farBase = Math.max(40, this.perf.renderDist * CHUNK_SIZE * BLOCK_SIZE * 0.92);
      const far = this.perf.simRender ? Math.max(farBase, (this.perf.simFarDist || 20) * CHUNK_SIZE * BLOCK_SIZE * 0.85) : farBase;
      const dens = Math.max(0.25, this.perf.fogDensity || 1);
      this.scene.fog = new THREE.Fog(skyHex, (far * 0.34) / dens, far);
    } else {
      this.scene.fog = null;
    }

    const sunMult = (this.timeMode === 0 ? 1.35 : this.timeMode === 1 ? 0.9 : 0.28) * (this.perf.sunMult ?? 1);
    const weatherMult = this.weather === 'thunder' ? 0.5 : this.weather === 'rain' ? 0.7 : 1.0;
    const dark = Math.max(0.2, this.perf.darknessLevel ?? 1);
    this.sunLight.intensity = sunMult * weatherMult + this.thunderFlash * 2.4;
    this.hemiLight.intensity = (this.timeMode === 2 ? 0.36 * dark : 0.85) * (this.perf.ambientMult ?? 1) * weatherMult + this.thunderFlash * 0.8;

    const gamma = this.timeMode === 0 ? this.perf.gammaDay : this.timeMode === 1 ? this.perf.gammaEvening : this.perf.gammaNight;
    this.renderer.toneMappingExposure = 1.05 * gamma * (this.perf.exposure ?? 1);

    // Position sun/moon orbs cleanly around player
    const orbitAngle = this.timeMode === 0 ? 0.45 : this.timeMode === 1 ? 1.45 : -1.1;
    const px = this.playerPos.x;
    const pz = this.playerPos.z;
    if (this.sunOrb) {
      this.sunOrb.position.set(px + Math.sin(orbitAngle) * 210, 40 + Math.cos(orbitAngle) * 190, pz - 90);
      this.sunOrb.lookAt(px, 20, pz);
      this.sunOrb.visible = this.timeMode !== 2 || this.weather === 'clear';
    }
    if (this.moonOrb) {
      this.moonOrb.position.set(px - Math.sin(orbitAngle) * 210, 40 - Math.cos(orbitAngle) * 190, pz - 90);
      this.moonOrb.lookAt(px, 20, pz);
    }
  }

  private raycastVoxel(origin: THREE.Vector3, dir: THREE.Vector3, maxDistBlocks = 7.5): {
    hit: boolean;
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    hitFracY: number;
  } {
    const step = 0.08;
    let prevX = Math.floor(origin.x / BLOCK_SIZE);
    let prevY = Math.floor(origin.y / BLOCK_SIZE);
    let prevZ = Math.floor(origin.z / BLOCK_SIZE);
    const maxLen = maxDistBlocks * BLOCK_SIZE;

    for (let d = 0.15; d <= maxLen; d += step) {
      const px = origin.x + dir.x * d;
      const py = origin.y + dir.y * d;
      const pz = origin.z + dir.z * d;
      const vx = Math.floor(px / BLOCK_SIZE);
      const vy = Math.floor(py / BLOCK_SIZE);
      const vz = Math.floor(pz / BLOCK_SIZE);

      if (vy >= 0 && vy < WORLD_MAX_Y) {
        const entry = this.getBlockEntry(vx, vy, vz);
        if (entry && entry.id > 0 && entry.id !== 10 && entry.id !== 12) {
          const def = this.registry[entry.id];
          const [ry0, ry1] = blockYRangeOf(def, vy, entry.s);
          const by0 = ry0 + BLOCK_SIZE * 0.5;
          const by1 = ry1 + BLOCK_SIZE * 0.5;
          if (py >= by0 && py <= by1) {
            return {
              hit: true,
              x: vx,
              y: vy,
              z: vz,
              nx: prevX,
              ny: prevY,
              nz: prevZ,
              hitFracY: (py - vy * BLOCK_SIZE) / BLOCK_SIZE,
            };
          }
        }
      }
      prevX = vx;
      prevY = vy;
      prevZ = vz;
    }

    return { hit: false, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, hitFracY: 0.5 };
  }

  private playerBoxesCollide(px: number, py: number, pz: number): boolean {
    if (!this.collisionEnabled) return false;
    const hw = 0.32 * BLOCK_SIZE;
    const h = (this.crouching ? 1.45 : 1.75) * BLOCK_SIZE;

    const minX = Math.floor((px - hw) / BLOCK_SIZE);
    const maxX = Math.floor((px + hw) / BLOCK_SIZE);
    const minY = Math.floor(py / BLOCK_SIZE);
    const maxY = Math.floor((py + h) / BLOCK_SIZE);
    const minZ = Math.floor((pz - hw) / BLOCK_SIZE);
    const maxZ = Math.floor((pz + hw) / BLOCK_SIZE);

    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let y = minY; y <= maxY; y++) {
          if (this.isSolidForPhysics(x, y, z)) {
            const e = this.getBlockEntry(x, y, z)!;
            const [ry0, ry1] = blockYRangeOf(this.registry[e.id], y, e.s);
            const by0 = ry0 + BLOCK_SIZE * 0.5;
            const by1 = ry1 + BLOCK_SIZE * 0.5;
            if (py < by1 - 0.01 && py + h > by0 + 0.01) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  private getHeadDirection(): THREE.Vector3 {
    _euler.set(this.pitch, this.yaw, 0, 'YXZ');
    return _v2.set(0, 0, -1).applyEuler(_euler).normalize();
  }

  private handlePrimaryAction(isClick: boolean, dt: number): void {
    if (this.callbacks.canBreak && !this.callbacks.canBreak()) {
      if (isClick) this.callbacks.onToast?.('Você não tem permissão para quebrar blocos.', 'warn');
      return;
    }

    const eyeY = this.playerPos.y + (this.crouching ? 1.25 : 1.52) * BLOCK_SIZE;
    const origin = _v1.set(this.playerPos.x, eyeY, this.playerPos.z);
    const dir = this.getHeadDirection();
    const hit = this.raycastVoxel(origin, dir, 7.5);
    if (!hit.hit) {
      this.miningTargetKey = '';
      this.miningElapsed = 0;
      return;
    }

    const entry = this.getBlockEntry(hit.x, hit.y, hit.z);
    if (!entry || entry.id === 0) return;

    const isSurvival = this.survivalState?.mode === 'survival';
    if (!isSurvival) {
      if (!isClick) return;
      this.swingTimer = 0.22;
      const def = this.registry[entry.id];
      this.audio.playBreak(def?.soundType || 'stone');
      this.spawnParticles(hit.x * BLOCK_SIZE + 1, hit.y * BLOCK_SIZE + 1, hit.z * BLOCK_SIZE + 1, def?.color ?? 0xaaaaaa, 8, 4);
      this.setBlockRaw(hit.x, hit.y, hit.z, 0);
      this.callbacks.onLocalBlockEdits?.([{ x: hit.x, y: hit.y, z: hit.z, id: 0 }]);
      return;
    }

    // Survival progressive breaking
    const heldStack = this.survivalState?.inv[this.selectedSlot] || null;
    const info = mineInfo(entry.id, heldStack, this.registry);
    if (info.time === Infinity) return;

    const tk = keyOf(hit.x, hit.y, hit.z);
    if (this.miningTargetKey !== tk) {
      this.miningTargetKey = tk;
      this.miningElapsed = 0;
      this.miningDuration = info.time;
    }
    this.miningElapsed += isClick ? Math.max(dt, 0.04) : dt;
    this.swingTimer = 0.2;

    if (this.miningElapsed >= this.miningDuration) {
      this.miningTargetKey = '';
      this.miningElapsed = 0;
      const def = this.registry[entry.id];
      this.audio.playBreak(def?.soundType || 'stone');
      this.spawnParticles(hit.x * BLOCK_SIZE + 1, hit.y * BLOCK_SIZE + 1, hit.z * BLOCK_SIZE + 1, def?.color ?? 0xaaaaaa, 10, 4.5);
      this.setBlockRaw(hit.x, hit.y, hit.z, 0);
      this.callbacks.onLocalBlockEdits?.([{ x: hit.x, y: hit.y, z: hit.z, id: 0 }]);

      if (info.drops && this.survivalState) {
        const dropped = dropsFor(entry.id, heldStack, this.registry);
        for (const [did, dn] of dropped) {
          addToInvArray(this.survivalState.inv, did, dn, 0, this.registry);
        }
        // Damage tool durability
        if (heldStack) {
          const tdef = this.registry[heldStack.id];
          if (tdef?.maxDur) {
            heldStack.d = (heldStack.d || 0) + 1;
            if (heldStack.d >= tdef.maxDur) this.survivalState.inv[this.selectedSlot] = null;
          }
        }
        this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
      }
    }
  }

  private handleSecondaryAction(): void {
    const eyeY = this.playerPos.y + (this.crouching ? 1.25 : 1.52) * BLOCK_SIZE;
    const origin = _v1.set(this.playerPos.x, eyeY, this.playerPos.z);
    const dir = this.getHeadDirection();
    const hit = this.raycastVoxel(origin, dir, 7.5);

    // 1. Check food consumption if survival & holding food
    const heldStack = this.survivalState?.inv[this.selectedSlot] || null;
    const heldId = this.survivalState?.mode === 'survival' ? (heldStack?.id || 0) : this.hotbar[this.selectedSlot];
    const heldDef = heldId ? this.registry[heldId] : undefined;

    if (!hit.hit && this.survivalState?.mode === 'survival' && heldDef?.food) {
      this.eatHeldFood();
      return;
    }

    if (!hit.hit) return;

    const targetEntry = this.getBlockEntry(hit.x, hit.y, hit.z);
    const targetDef = targetEntry ? this.registry[targetEntry.id] : undefined;
    const targetShape = targetDef?.shape || 'full';

    // 2. Interactive blocks (doors, gates, levers, lamps, benches, chests, furnaces, crafting table)
    if (targetEntry && !this.keys.has('ShiftLeft') && !this.keys.has('ShiftRight')) {
      if (targetEntry.id === ID.crafting_table) {
        this.callbacks.onOpenContainer?.('craft3', keyOf(hit.x, hit.y, hit.z));
        return;
      }
      if (targetEntry.id === ID.furnace || targetEntry.id === ID.furnace_lit) {
        this.callbacks.onOpenContainer?.('furnace', keyOf(hit.x, hit.y, hit.z));
        return;
      }
      if (targetEntry.id === ID.chest || targetEntry.id === ID.chest_big) {
        this.callbacks.onOpenContainer?.('chest', keyOf(hit.x, hit.y, hit.z));
        return;
      }
      if (SH[targetShape]?.door || SH[targetShape]?.tog) {
        if (this.callbacks.canInteract && !this.callbacks.canInteract()) {
          this.callbacks.onToast?.('Você não tem permissão para interagir com blocos.', 'warn');
          return;
        }
        const curS = Number(targetEntry.s) || 0;
        const nextS = curS ^ 4;
        this.setBlockRaw(hit.x, hit.y, hit.z, targetEntry.id, nextS);
        this.callbacks.onLocalBlockEdits?.([{ x: hit.x, y: hit.y, z: hit.z, id: targetEntry.id, s: nextS }]);
        this.audio.playPlace('wood');
        return;
      }
    }

    // 3. V54 Build Tools mode
    if (this.buildToolEnabled) {
      if (this.callbacks.canUseBuildTools && !this.callbacks.canUseBuildTools()) {
        this.callbacks.onToast?.('Ferramentas de Construção bloqueadas pelo anfitrião.', 'warn');
        return;
      }
      this.executeBuildToolPoint({ x: hit.nx, y: hit.ny, z: hit.nz }, heldId || 2);
      return;
    }

    // 4. Normal block placement
    if (this.callbacks.canPlace && !this.callbacks.canPlace()) {
      this.callbacks.onToast?.('Você não tem permissão para colocar blocos.', 'warn');
      return;
    }
    if (!heldId || !heldDef || heldDef.item) return;

    // Prevent placing inside player's own body
    const px = hit.nx * BLOCK_SIZE + BLOCK_SIZE * 0.5;
    const py = hit.ny * BLOCK_SIZE;
    const pz = hit.nz * BLOCK_SIZE + BLOCK_SIZE * 0.5;
    if (
      Math.abs(px - this.playerPos.x) < 0.72 * BLOCK_SIZE &&
      Math.abs(pz - this.playerPos.z) < 0.72 * BLOCK_SIZE &&
      py + BLOCK_SIZE > this.playerPos.y &&
      py < this.playerPos.y + 1.7 * BLOCK_SIZE &&
      !heldDef.passable
    ) {
      return;
    }

    let stateArg: string | number | undefined;
    if (heldDef.shape === 'slab') {
      if (targetEntry?.id === heldId && slabStateOf(heldId, targetEntry.s, heldDef) !== 'd') {
        this.swingTimer = 0.22;
        this.setBlockRaw(hit.x, hit.y, hit.z, heldId, 'd');
        this.callbacks.onLocalBlockEdits?.([{ x: hit.x, y: hit.y, z: hit.z, id: heldId, s: 'd' }]);
        this.audio.playPlace(heldDef.soundType);
        if (this.survivalState?.mode === 'survival' && heldStack) {
          heldStack.n -= 1;
          if (heldStack.n <= 0) this.survivalState.inv[this.selectedSlot] = null;
          this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
        }
        return;
      }
      stateArg = heldDef.slabMode === 'top' ? 't' : heldDef.slabMode === 'bottom' ? 'b' : hit.hitFracY > 0.5 ? 't' : 'b';
    } else if (heldDef.shape && SH[heldDef.shape]?.rot) {
      const deg = (((Math.round((-this.yaw * 180) / Math.PI / 90) % 4) + 4) % 4);
      stateArg = deg;
    }

    this.swingTimer = 0.22;
    this.setBlockRaw(hit.nx, hit.ny, hit.nz, heldId, stateArg);
    this.callbacks.onLocalBlockEdits?.([{ x: hit.nx, y: hit.ny, z: hit.nz, id: heldId, s: stateArg }]);
    this.audio.playPlace(heldDef.soundType);

    if (this.survivalState?.mode === 'survival' && heldStack) {
      heldStack.n -= 1;
      if (heldStack.n <= 0) this.survivalState.inv[this.selectedSlot] = null;
      this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
    }
  }

  private eatHeldFood(): void {
    if (!this.survivalState) return;
    const st = this.survivalState.inv[this.selectedSlot];
    if (!st) return;
    const def = this.registry[st.id];
    if (!def?.food) return;
    if (this.survivalState.food >= 20 && !(def.hpGain && this.survivalState.hp < 20)) return;
    this.survivalState.food = Math.min(20, this.survivalState.food + def.food);
    this.survivalState.sat = Math.min(20, this.survivalState.sat + (def.sat || def.food * 0.6));
    if (def.hpGain) this.survivalState.hp = Math.min(20, this.survivalState.hp + def.hpGain);
    st.n -= 1;
    if (st.n <= 0) this.survivalState.inv[this.selectedSlot] = def.bowl ? { id: def.bowl, n: 1, d: 0 } : null;
    this.audio.playPlace('grass');
    this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
  }

  private executeBuildToolPoint(pt: { x: number; y: number; z: number }, blockId: number): void {
    const mode = this.buildConfig.mode;
    const needsTwoPoints = !mode.startsWith('pf_');

    if (needsTwoPoints && !this.buildP1) {
      this.buildP1 = { ...pt };
      this.callbacks.onToast?.('Ponto 1 marcado! Clique com o botão direito no Ponto 2 para construir.', 'info');
      this.updateBuildPreview(pt, blockId);
      return;
    }

    const p1 = this.buildP1 || pt;
    let res: GeneratedCells;
    if (mode.startsWith('pf_')) {
      res = generatePrefabCells(mode.slice(3), pt, this.buildConfig);
    } else {
      res = generateShapeCells(mode, p1, pt, this.buildConfig);
    }

    this.buildP1 = null;
    this.clearBuildPreview();

    if (!res || res.cnt === 0) return;

    const palette = [blockId, 5, 2, 170, 85];
    const undoBatch: Array<{ x: number; y: number; z: number; prev: StoredBlockChange | null; next: StoredBlockChange | null }> = [];
    const netEdits: Array<{ x: number; y: number; z: number; id: number; s?: string | number }> = [];

    for (let i = 0; i < res.cnt; i++) {
      const bx = res.cells[i * 3];
      const by = res.cells[i * 3 + 1];
      const bz = res.cells[i * 3 + 2];
      if (by < 0 || by >= WORLD_MAX_Y) continue;
      const cur = this.getBlockEntry(bx, by, bz);
      if (this.buildConfig.replace && (!cur || cur.id === 0)) continue;

      const targetId = this.buildConfig.erase
        ? 0
        : this.buildConfig.mix
          ? palette[(i + (res.roles ? res.roles[i] : 0)) % palette.length]
          : blockId;

      if (cur?.id === targetId) continue;
      undoBatch.push({ x: bx, y: by, z: bz, prev: cur ? { ...cur } : null, next: { id: targetId } });
      this.setBlockRaw(bx, by, bz, targetId);
      netEdits.push({ x: bx, y: by, z: bz, id: targetId });
    }

    if (undoBatch.length > 0) {
      this.undoStack.push(undoBatch);
      if (this.undoStack.length > 20) this.undoStack.shift();
      this.redoStack = [];
      this.callbacks.onLocalBlockEdits?.(netEdits);
      this.audio.playPlace('stone');
      this.callbacks.onToast?.(`Construção aplicada: ${undoBatch.length} blocos.`, 'good');
    }
  }

  private clearBuildPreview(): void {
    if (this.buildPreviewMesh) {
      this.scene.remove(this.buildPreviewMesh);
      this.buildPreviewMesh.geometry.dispose();
      (this.buildPreviewMesh.material as THREE.Material).dispose();
      this.buildPreviewMesh = null;
    }
  }

  private updateBuildPreview(p2: { x: number; y: number; z: number }, _blockId: number): void {
    this.clearBuildPreview();
    if (!this.buildToolEnabled || !this.buildP1) return;
    const res = generateShapeCells(this.buildConfig.mode, this.buildP1, p2, this.buildConfig);
    if (!res || res.cnt === 0) return;

    const maxVis = Math.min(res.cnt, 900);
    const geo = new THREE.BoxGeometry(BLOCK_SIZE * 0.96, BLOCK_SIZE * 0.96, BLOCK_SIZE * 0.96);
    const mat = new THREE.MeshBasicMaterial({
      color: this.buildConfig.erase ? 0xff4455 : 0x38bdf8,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const im = new THREE.InstancedMesh(geo, mat, maxVis);
    const m = new THREE.Matrix4();
    const step = Math.max(1, Math.floor(res.cnt / maxVis));
    let idx = 0;
    for (let i = 0; i < res.cnt && idx < maxVis; i += step) {
      m.makeTranslation(
        res.cells[i * 3] * BLOCK_SIZE + BLOCK_SIZE * 0.5,
        res.cells[i * 3 + 1] * BLOCK_SIZE + BLOCK_SIZE * 0.5,
        res.cells[i * 3 + 2] * BLOCK_SIZE + BLOCK_SIZE * 0.5,
      );
      im.setMatrixAt(idx++, m);
    }
    im.count = idx;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    this.buildPreviewMesh = im;
    this.scene.add(im);
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    this.fpsSamples++;
    this.fpsTimer += dt;
    if (this.fpsTimer >= 0.6) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsTimer);
      this.fpsSamples = 0;
      this.fpsTimer = 0;
    }

    if (this.stage === 'title') {
      this.panoramaAngle += dt * 0.14;
      const r = 38;
      this.camera.position.set(Math.cos(this.panoramaAngle) * r, 34, Math.sin(this.panoramaAngle) * r);
      this.camera.lookAt(0, 14, 0);
      this.processDirtyChunks(4);
      this.renderer.render(this.scene, this.camera);
      this.scheduleNextTick();
      return;
    }

    if (this.stage === 'playing') {
      this.updateSimulation(dt);
    }

    this.updateWeatherVisuals(dt);
    this.updateParticles(dt);
    this.updateDynamicLights();
    const chunkBudget = this.isSoftwareGl ? 3 : Math.max(1, this.perf.chunksPerFrame || 3);
    this.processDirtyChunks(chunkBudget);
    this.updateCameraRig(dt);

    // Shadow refresh interval & sun tracking
    if (!this.isSoftwareGl && this.perf.shadows) {
      this.sunLight.target.position.set(this.playerPos.x, this.playerPos.y, this.playerPos.z);
      this.sunLight.position.set(this.playerPos.x + 50, this.playerPos.y + 90, this.playerPos.z + 40);
      const every = Math.max(1, this.perf.shadowEvery || 1);
      if (every > 1) {
        this.shadowFrameCounter = (this.shadowFrameCounter + 1) % every;
        this.renderer.shadowMap.needsUpdate = this.shadowFrameCounter === 0;
      }
    }

    // Dynamic resolution scaler when enabled on GPU
    if (!this.isSoftwareGl && this.perf.dynRes) {
      this.dynResAccum += dt;
      if (this.dynResAccum >= 1.5) {
        this.dynResAccum = 0;
        const target = Math.max(30, this.perf.dynTarget || 60);
        if (this.currentFps < target - 8 && this.dynScale > 0.6) {
          this.dynScale = Math.max(0.6, this.dynScale - 0.1);
          this.renderer.setPixelRatio(Math.min(2, (window.devicePixelRatio || 1) * (this.perf.pixelRatio / 100) * this.dynScale));
        } else if (this.currentFps >= target && this.dynScale < 1.0) {
          this.dynScale = Math.min(1.0, this.dynScale + 0.05);
          this.renderer.setPixelRatio(Math.min(2, (window.devicePixelRatio || 1) * (this.perf.pixelRatio / 100) * this.dynScale));
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  }

  private updateSimulation(dt: number): void {
    this.timedPhase += dt;
    this.bounceCooldown = Math.max(0, this.bounceCooldown - dt);
    this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    this.damageCooldown = Math.max(0, this.damageCooldown - dt);
    this.healCooldown = Math.max(0, this.healCooldown - dt);
    this.fireTimer = Math.max(0, this.fireTimer - dt);
    this.healingActiveTimer = Math.max(0, this.healingActiveTimer - dt);
    this.placeCooldown = Math.max(0, this.placeCooldown - dt);
    this.swingTimer = Math.max(0, this.swingTimer - dt);

    // Auto day/night cycle when enabled
    if (this.perf.dayNightAuto) {
      const dur = Math.max(20, this.perf.dayNightDuration || 60);
      this.dayNightCyclePos = (this.dayNightCyclePos + dt / dur) % 1;
      const nextTime: TimeMode =
        this.dayNightCyclePos < 0.55 ? 0 : this.dayNightCyclePos < 0.72 ? 1 : 2;
      if (nextTime !== this.timeMode) {
        this.setTimeMode(nextTime);
      }
    }

    // Periodic autosave timer
    if ((this.perf.autoSaveSec || 0) > 0) {
      this.autoSaveAccum += dt;
      if (this.autoSaveAccum >= this.perf.autoSaveSec) {
        this.autoSaveAccum = 0;
        this.callbacks.onRequestAutoSave?.();
      }
    }

    // Check timed blocks phase change (rebuilds chunks only if timed blocks are present)
    const phaseMask = Math.floor(this.timedPhase * 2);
    if (phaseMask !== this.lastTimedMask) {
      this.lastTimedMask = phaseMask;
      if (this.hasTimedBlocksInScene) {
        this.markAllChunksDirty();
      }
    }

    // Player movement
    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    this.crouching = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    const sprinting = (this.keys.has('ControlLeft') || this.perf.autoSprint) && forward > 0 && !this.crouching;
    let moveSpeed = 9.2 * this.perf.playerSpeed;
    if (sprinting) moveSpeed *= 1.38 * this.perf.sprintMult;
    if (this.crouching && !this.flying) moveSpeed *= 0.48;
    if (this.flying) moveSpeed *= 1.85 * this.perf.flyMult;

    // Standing block effects (speed / slow / bounce / portal / damage / heal / burn / wind / repel / checkpoint)
    const vx = Math.floor(this.playerPos.x / BLOCK_SIZE);
    const vyFoot = Math.floor((this.playerPos.y - 0.1) / BLOCK_SIZE);
    const vyBody = Math.floor((this.playerPos.y + 0.5) / BLOCK_SIZE);
    const vyHead = Math.floor((this.playerPos.y + 1.4) / BLOCK_SIZE);
    const vz = Math.floor(this.playerPos.z / BLOCK_SIZE);
    const underId = this.getBlockId(vx, vyFoot, vz);
    const bodyId = this.getBlockId(vx, vyBody, vz);
    const headId = this.getBlockId(vx, vyHead, vz);
    const underDef = this.registry[underId];
    const bodyDef = this.registry[bodyId];
    const inWater = bodyId === 10 || headId === 10 || underId === 10;

    const activeEffects: string[] = [];
    if (underDef?.speed?.enabled) {
      moveSpeed *= underDef.speed.multiplier || 1.6;
      activeEffects.push('Velocidade');
    }
    if (underDef?.slow?.enabled) {
      moveSpeed *= underDef.slow.factor || 0.45;
      activeEffects.push('Lentidão');
    }

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    let moveX = (-sinY * forward + cosY * strafe);
    let moveZ = (-cosY * forward - sinY * strafe);
    const len = Math.hypot(moveX, moveZ);
    if (len > 0.001) {
      moveX = (moveX / len) * moveSpeed;
      moveZ = (moveZ / len) * moveSpeed;
    }

    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, moveX, 14, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, moveZ, 14, dt);

    const maxJumps = this.perf.doubleJump ? 2 : 1;
    if (this.onGround || inWater || this.flying) {
      this.jumpsLeft = maxJumps;
    }

    if (this.flying) {
      const vert = (this.keys.has('Space') ? 1 : 0) - (this.crouching ? 1 : 0);
      this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, vert * moveSpeed * 0.9, 12, dt);
      this.wasInAir = false;
    } else if (inWater) {
      this.playerVel.y -= 9.5 * dt;
      if (this.keys.has('Space')) this.playerVel.y = 6.2;
      this.playerVel.y = THREE.MathUtils.clamp(this.playerVel.y, -5.5, 6.5);
      this.wasInAir = false;
    } else {
      this.playerVel.y -= 28 * this.perf.gravityMult * dt;
      if (this.onGround && this.keys.has('Space')) {
        this.playerVel.y = computeJumpVelocity(this.perf.jumpBlocks, this.perf.gravityMult);
        this.onGround = false;
        this.jumpsLeft = Math.max(0, maxJumps - 1);
        this.fallStartY = this.playerPos.y;
        this.wasInAir = true;
        if (this.perf.jumpParticles) {
          this.spawnParticles(this.playerPos.x, this.playerPos.y + 0.1, this.playerPos.z, 0xe2e8f0, 4, 2.2);
        }
      } else if (this.spaceJustPressed && !this.onGround && this.perf.doubleJump && this.jumpsLeft > 0) {
        this.playerVel.y = computeDoubleJumpVelocity(this.perf.doubleJumpHeight || 3, this.perf.gravityMult);
        this.jumpsLeft -= 1;
        this.fallStartY = this.playerPos.y;
        if (this.perf.jumpParticles) {
          this.spawnParticles(this.playerPos.x, this.playerPos.y + 0.1, this.playerPos.z, 0x38bdf8, 8, 3.6);
        }
      }
    }
    this.spaceJustPressed = false;

    // Wind / Repel special blocks nearby
    if (underDef?.wind?.enabled || bodyDef?.wind?.enabled) {
      const f = (underDef?.wind?.force || bodyDef?.wind?.force || 12) * 2.2;
      this.playerVel.y = Math.max(this.playerVel.y, f);
      activeEffects.push('Vento');
    }
    if (underDef?.repel?.enabled) {
      const rf = Math.min(24, underDef.repel.force || 10);
      this.playerVel.x += (Math.random() - 0.5) * 0.5;
      this.playerVel.y = Math.max(this.playerVel.y, rf * 0.75);
      activeEffects.push('Repulsão');
    }

    // Substepped collision resolution + EdgeSafe crouch ledge protection
    const nx = this.playerPos.x + this.playerVel.x * dt;
    const edgeSafeBlocksX =
      this.perf.edgeSafe &&
      this.crouching &&
      this.onGround &&
      !this.flying &&
      !this.playerBoxesCollide(nx, this.playerPos.y - 0.35, this.playerPos.z);

    if (!edgeSafeBlocksX && !this.playerBoxesCollide(nx, this.playerPos.y, this.playerPos.z)) {
      this.playerPos.x = nx;
    } else if (!edgeSafeBlocksX && this.onGround && !this.playerBoxesCollide(nx, this.playerPos.y + BLOCK_SIZE * 0.55, this.playerPos.z)) {
      this.playerPos.x = nx;
      this.playerPos.y += BLOCK_SIZE * 0.55;
    } else {
      this.playerVel.x = 0;
    }

    const nz = this.playerPos.z + this.playerVel.z * dt;
    const edgeSafeBlocksZ =
      this.perf.edgeSafe &&
      this.crouching &&
      this.onGround &&
      !this.flying &&
      !this.playerBoxesCollide(this.playerPos.x, this.playerPos.y - 0.35, nz);

    if (!edgeSafeBlocksZ && !this.playerBoxesCollide(this.playerPos.x, this.playerPos.y, nz)) {
      this.playerPos.z = nz;
    } else if (!edgeSafeBlocksZ && this.onGround && !this.playerBoxesCollide(this.playerPos.x, this.playerPos.y + BLOCK_SIZE * 0.55, nz)) {
      this.playerPos.z = nz;
      this.playerPos.y += BLOCK_SIZE * 0.55;
    } else {
      this.playerVel.z = 0;
    }

    const prevOnGround = this.onGround;
    const ny = this.playerPos.y + this.playerVel.y * dt;
    if (!this.playerBoxesCollide(this.playerPos.x, ny, this.playerPos.z)) {
      this.playerPos.y = ny;
      this.onGround = false;
      if (!prevOnGround && !this.flying && !inWater) {
        if (!this.wasInAir) {
          this.fallStartY = this.playerPos.y;
          this.wasInAir = true;
        } else if (this.playerPos.y > this.fallStartY) {
          this.fallStartY = this.playerPos.y;
        }
      }
    } else {
      if (this.playerVel.y < 0) {
        this.onGround = true;
        if (this.wasInAir && this.perf.fallDamage && !this.flying && !inWater && !underDef?.bounce?.enabled) {
          const dropBlocks = (this.fallStartY - this.playerPos.y) / BLOCK_SIZE;
          const fd = computeFallDamage(dropBlocks, {
            fallDamageEnabled: this.perf.fallDamage,
            inWater,
            flying: this.flying,
            onBounce: Boolean(underDef?.bounce?.enabled),
          });
          if (fd > 0 && this.survivalState?.mode === 'survival') {
            this.applySurvivalDamage(fd, 'Você caiu de um lugar alto.');
          }
        }
        this.wasInAir = false;
      }
      this.playerVel.y = 0;
    }

    // Special block triggers: bounce, checkpoint, heal, burn, damage, teleport
    if (underDef?.bounce?.enabled && this.bounceCooldown <= 0 && !this.flying) {
      const effH = computeBounceEffectiveHeight(
        underDef.bounce.height || 5,
        vx,
        vyFoot + 1,
        vz,
        (cx, cy, cz) => this.isSolidForPhysics(cx, cy, cz),
      );
      this.playerVel.y = Math.sqrt(2 * 28 * this.perf.gravityMult * effH * BLOCK_SIZE);
      this.bounceCooldown = 0.25;
      this.wasInAir = false;
      this.audio.playBounce();
      this.spawnParticles(this.playerPos.x, this.playerPos.y, this.playerPos.z, 0x34d399, 10, 4);
    }

    if (underDef?.checkpoint) {
      const np = { x: this.playerPos.x, y: this.playerPos.y + 0.1, z: this.playerPos.z };
      if (!this.respawnPoint || Math.hypot(np.x - this.respawnPoint.x, np.z - this.respawnPoint.z) > 2) {
        this.respawnPoint = np;
        this.callbacks.onToast?.('Checkpoint ativado!', 'good');
      }
    }

    if (underDef?.heal?.enabled || bodyDef?.heal?.enabled) {
      this.healingActiveTimer = 0.6;
      activeEffects.push('Regeneração');
      if (this.healCooldown <= 0 && this.survivalState && this.survivalState.hp < 20) {
        this.healCooldown = 0.8;
        const amt = underDef?.heal?.amount || bodyDef?.heal?.amount || 2;
        this.survivalState.hp = Math.min(20, this.survivalState.hp + amt);
        this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
      }
    }

    if (underDef?.burn?.enabled || bodyDef?.burn?.enabled || bodyId === 12) {
      this.fireTimer = Math.max(this.fireTimer, underDef?.burn?.duration || bodyDef?.burn?.duration || 3);
    }
    if (inWater && this.fireTimer > 0) {
      this.fireTimer = 0;
    }
    if (this.fireTimer > 0) {
      activeEffects.push('Chamas');
    }

    if ((underDef?.damage?.enabled || bodyDef?.damage?.enabled || bodyId === 12 || this.fireTimer > 0) && this.damageCooldown <= 0) {
      const dmg = bodyId === 12 ? 4 : underDef?.damage?.amount || bodyDef?.damage?.amount || 1;
      this.damageCooldown = 0.7;
      if (this.survivalState && this.survivalState.mode === 'survival') {
        this.applySurvivalDamage(dmg, 'Você morreu e renasceu no ponto de spawn.');
      }
    }

    if (bodyDef?.teleport && this.portalCooldown <= 0) {
      this.tryTeleportPartner(vx, vyBody, vz, bodyDef.teleport.groupId, bodyDef.teleport.side);
    }

    // Footstep SFX & bobbing
    if (this.onGround && !this.flying && len > 0.05) {
      const dist = Math.hypot(this.playerVel.x, this.playerVel.z) * dt;
      this.stepDistAccum += dist;
      this.bobPhase += dist * 2.1;
      if (this.stepDistAccum > 2.3) {
        this.stepDistAccum = 0;
        if (this.perf.audio) this.audio.playStep(underDef?.soundType || 'grass');
      }
    }

    // Mining continuous hold
    if (this.miningActive) {
      this.handlePrimaryAction(false, dt);
    }

    // Water drowning / air / V30 depth overlay
    const maxAir = Math.max(5, this.perf.waterAirSec || 15);
    if (headId === 10) {
      this.airSeconds = Math.max(0, this.airSeconds - dt);
      if (this.perf.waterDrown && this.airSeconds <= 0 && this.damageCooldown <= 0 && this.survivalState?.mode === 'survival') {
        this.damageCooldown = 1.0;
        this.applySurvivalDamage(2, 'Você se afogou e renasceu no ponto de spawn.');
      }
    } else {
      this.airSeconds = maxAir;
    }

    if (inWater && this.perf.waterOverlay) {
      let waterColsAbove = 0;
      for (let d = 1; d <= 12; d++) {
        if (this.getBlockId(vx, vyHead + d, vz) === 10) waterColsAbove++;
        else break;
      }
      const wOv = computeWaterDepthOverlay(
        headId === 10,
        inWater,
        headId === 10 ? 0.5 + waterColsAbove : 0.25,
        this.airSeconds,
        maxAir,
        this.perf.waterClarity ?? 100,
      );
      this.waterOverlayAlpha = wOv.darknessOpacity;
    } else {
      this.waterOverlayAlpha = 0;
    }

    // Survival furnace ticks (1Hz)
    this.svTickAccum += dt;
    if (this.svTickAccum >= 1 && this.survivalState) {
      this.svTickAccum = 0;
      let changed = false;
      for (const f of Object.values(this.survivalState.furn)) {
        if (tickFurnace(f, 1, this.registry)) changed = true;
      }
      if (changed) this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
    }

    // Stream visible chunks around player
    const pcx = Math.floor(this.playerPos.x / (CHUNK_SIZE * BLOCK_SIZE));
    const pcz = Math.floor(this.playerPos.z / (CHUNK_SIZE * BLOCK_SIZE));
    this.queueVisibleChunks(pcx, pcz, this.perf.renderDist);

    // Animate local avatar + remote avatars smoothly
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.localAvatar.root.position.copy(this.playerPos);
    this.localAvatar.animate(dt, {
      speed: horizSpeed,
      yaw: this.yaw,
      pitch: this.pitch,
      crouching: this.crouching,
      flying: this.flying,
      swingProgress: this.swingTimer > 0 ? 1 - this.swingTimer / 0.22 : 0,
    });

    for (const r of this.remoteAvatars.values()) {
      r.smoothPos.x = THREE.MathUtils.damp(r.smoothPos.x, r.state.x, 15, dt);
      r.smoothPos.y = THREE.MathUtils.damp(r.smoothPos.y, r.state.y, 15, dt);
      r.smoothPos.z = THREE.MathUtils.damp(r.smoothPos.z, r.state.z, 15, dt);
      r.avatar.root.position.copy(r.smoothPos);
      const rSpeed = Math.hypot(r.state.vx || 0, r.state.vz || 0);
      r.avatar.animate(dt, {
        speed: rSpeed,
        yaw: r.state.yaw,
        pitch: r.state.pitch,
        crouching: r.state.crouching,
        flying: r.state.flying,
        swingProgress: r.state.swingTime > 0 ? Math.min(1, r.state.swingTime) : 0,
      });
    }

    // Update target block highlight outline
    const eyeY = this.playerPos.y + (this.crouching ? 1.25 : 1.52) * BLOCK_SIZE;
    const hit = this.raycastVoxel(_v1.set(this.playerPos.x, eyeY, this.playerPos.z), this.getHeadDirection(), 7.5);
    let targetBlockName = '';
    let targetCoords = '';
    if (hit.hit) {
      const tid = this.getBlockId(hit.x, hit.y, hit.z);
      targetBlockName = this.registry[tid]?.name || `Bloco #${tid}`;
      targetCoords = `${hit.x}, ${hit.y}, ${hit.z}`;
      this.targetHighlight.position.set(
        hit.x * BLOCK_SIZE + BLOCK_SIZE * 0.5,
        hit.y * BLOCK_SIZE + BLOCK_SIZE * 0.5,
        hit.z * BLOCK_SIZE + BLOCK_SIZE * 0.5,
      );
      this.targetHighlight.visible = true;
    } else {
      this.targetHighlight.visible = false;
    }

    // Broadcast player state at ~20Hz
    this.broadcastAccum += dt;
    if (this.broadcastAccum >= 0.05) {
      this.broadcastAccum = 0;
      this.callbacks.onPlayerStateBroadcast?.({
        x: Math.round(this.playerPos.x * 100) / 100,
        y: Math.round(this.playerPos.y * 100) / 100,
        z: Math.round(this.playerPos.z * 100) / 100,
        yaw: Math.round(this.yaw * 1000) / 1000,
        pitch: Math.round(this.pitch * 1000) / 1000,
        crouching: this.crouching,
        flying: this.flying,
        swingTime: this.swingTimer > 0 ? 1 : 0,
        vx: Math.round(this.playerVel.x * 10) / 10,
        vy: Math.round(this.playerVel.y * 10) / 10,
        vz: Math.round(this.playerVel.z * 10) / 10,
      });
    }

    // Update React HUD at <= 10Hz
    this.hudAccum += dt;
    if (this.hudAccum >= 0.12) {
      this.hudAccum = 0;
      const standingBlockName = underDef?.name || 'Ar';
      this.emitHudNow(targetBlockName, targetCoords, inWater, standingBlockName, activeEffects);
    }
  }

  private applySurvivalDamage(dmg: number, deathMsg: string): void {
    if (!this.survivalState) return;
    this.survivalState.hp = Math.max(0, this.survivalState.hp - dmg);
    if (this.survivalState.hp <= 0) {
      this.deathsCount++;
      this.survivalState.hp = 20;
      this.survivalState.food = 20;
      this.fireTimer = 0;
      this.respawnAtSpawn();
      this.callbacks.onToast?.(deathMsg, 'warn');
    }
    this.callbacks.onSurvivalStateChange?.({ ...this.survivalState });
  }

  private emitHudNow(
    targetBlockName = '',
    targetCoords = '',
    inWater = false,
    standingBlockName = 'Ar',
    activeEffects: string[] = [],
  ): void {
    const vx = Math.floor(this.playerPos.x / BLOCK_SIZE);
    const vz = Math.floor(this.playerPos.z / BLOCK_SIZE);
    const maxAir = Math.max(5, this.perf.waterAirSec || 15);
    this.callbacks.onHudUpdate?.({
      x: vx,
      y: Math.floor(this.playerPos.y / BLOCK_SIZE),
      z: vz,
      biome: this.worldGen.getBiome(vx, vz),
      fps: this.currentFps,
      chunksLoaded: this.chunkGroups.size,
      flying: this.flying,
      crouching: this.crouching,
      collision: this.collisionEnabled,
      flashlight: this.flashlightOn,
      perspective: this.perspective,
      timeMode: this.timeMode,
      weather: this.weather,
      pointerLocked: this.pointerLocked,
      miningProgress: this.miningTargetKey ? Math.min(1, this.miningElapsed / Math.max(0.05, this.miningDuration)) : 0,
      inWater,
      airRatio: Math.max(0, Math.min(1, this.airSeconds / maxAir)),
      waterOverlay: this.waterOverlayAlpha,
      targetBlockName,
      targetCoords,
      standingBlockName,
      hp: this.survivalState?.hp ?? 20,
      food: this.survivalState?.food ?? 20,
      mode: this.survivalState?.mode ?? 'creative',
      buildPending: Boolean(this.buildP1),
      buildCanUndo: this.undoStack.length > 0,
      buildCanRedo: this.redoStack.length > 0,
      jumpsLeft: this.jumpsLeft,
      maxJumps: this.perf.doubleJump ? 2 : 1,
      onFire: this.fireTimer > 0,
      healing: this.healingActiveTimer > 0,
      simRenderActive: this.perf.simRender,
      hudHidden: this.hudHidden,
      activeEffects,
      deaths: this.deathsCount,
    });
  }

  private tryTeleportPartner(px: number, py: number, pz: number, groupId: number, mySide: 1 | 2): void {
    const targetSide: 1 | 2 = mySide === 1 ? 2 : 1;
    let best: { x: number; y: number; z: number; d: number } | null = null;
    for (const [k, ch] of this.changes.entries()) {
      const def = this.registry[ch.id];
      if (!def?.teleport || def.teleport.groupId !== groupId || def.teleport.side !== targetSide) continue;
      const [bx, by, bz] = k.split(',').map(Number);
      const d = (bx - px) ** 2 + (by - py) ** 2 + (bz - pz) ** 2;
      if (!best || d < best.d) best = { x: bx, y: by, z: bz, d };
    }
    if (best) {
      this.portalCooldown = 1.4;
      this.teleportTo(best.x * BLOCK_SIZE + BLOCK_SIZE * 0.5, (best.y + 0.1) * BLOCK_SIZE, best.z * BLOCK_SIZE + BLOCK_SIZE * 0.5);
      this.audio.playPortal();
      this.spawnParticles(this.playerPos.x, this.playerPos.y + 1, this.playerPos.z, 0xc084fc, 14, 5);
      this.callbacks.onToast?.(`Teletransportado pelo Portal #${groupId}!`, 'good');
    }
  }

  private updateCameraRig(dt = 0.016): void {
    const targetFov = this.zoomActive ? this.perf.zoomFov || 28 : this.perf.fov;
    if (Math.abs(this.currentFov - targetFov) > 0.05) {
      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 14, dt);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const bobAmp = this.perf.bobbing && this.onGround && !this.flying ? ((this.perf.bobIntensity ?? 100) / 100) * 0.065 : 0;
    const bobOffset = bobAmp > 0 ? Math.sin(this.bobPhase) * bobAmp : 0;
    const eyeY = this.playerPos.y + (this.crouching ? 1.25 : 1.52) * BLOCK_SIZE + bobOffset;
    this.flashLight.position.set(this.playerPos.x, eyeY, this.playerPos.z);
    this.flashLight.intensity = this.flashlightOn ? 2.4 : 0;

    if (this.perspective === 'first') {
      this.localAvatar.root.visible = false;
      this.camera.position.set(this.playerPos.x, eyeY, this.playerPos.z);
      _euler.set(this.pitch, this.yaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(_euler);
      return;
    }

    this.localAvatar.root.visible = this.stage !== 'title';
    const anchor = _v1.set(this.playerPos.x, eyeY, this.playerPos.z);
    const forward = this.getHeadDirection();
    // Third_back sits behind (-forward), third_front sits in front (+forward) facing player
    const camDir = _v3.copy(forward).multiplyScalar(this.perspective === 'third_back' ? -1 : 1);
    const desiredDist = 7.2;
    let safeDist = desiredDist;

    for (let d = 0.6; d <= desiredDist; d += 0.35) {
      const cx = anchor.x + camDir.x * d;
      const cy = anchor.y + camDir.y * d + 0.3;
      const cz = anchor.z + camDir.z * d;
      const gx = Math.floor(cx / BLOCK_SIZE);
      const gy = Math.floor(cy / BLOCK_SIZE);
      const gz = Math.floor(cz / BLOCK_SIZE);
      if (this.isSolidForPhysics(gx, gy, gz)) {
        safeDist = Math.max(0.8, d - 0.5);
        break;
      }
    }

    this.camera.position.set(
      anchor.x + camDir.x * safeDist,
      anchor.y + camDir.y * safeDist + 0.35,
      anchor.z + camDir.z * safeDist,
    );
    this.camera.lookAt(anchor.x, anchor.y - 0.15, anchor.z);
  }

  private updateWeatherVisuals(dt: number): void {
    if (this.weather === 'clear' || !this.rainLines || !this.rainPositions) {
      if (this.thunderFlash > 0) {
        this.thunderFlash = 0;
        this.applyAtmosphere();
      }
      return;
    }

    this.rainLines.visible = true;
    const arr = this.rainPositions;
    const fall = (this.weather === 'thunder' ? 32 : 22) * dt;
    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;

    for (let i = 0; i < arr.length; i += 6) {
      arr[i + 1] -= fall;
      arr[i + 4] -= fall;
      if (arr[i + 1] < cy - 16) {
        const nx = cx + (Math.random() - 0.5) * 48;
        const ny = cy + 16 + Math.random() * 14;
        const nz = cz + (Math.random() - 0.5) * 48;
        arr[i] = nx;
        arr[i + 1] = ny;
        arr[i + 2] = nz;
        arr[i + 3] = nx - 0.15;
        arr[i + 4] = ny - 1.25;
        arr[i + 5] = nz;
      }
    }
    this.rainLines.geometry.attributes.position.needsUpdate = true;

    if (this.weather === 'thunder') {
      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.thunderTimer = 5 + Math.random() * 9;
        this.thunderFlash = 1.0;
        if (this.perf.audio) this.audio.playThunder();
      }
      if (this.thunderFlash > 0) {
        this.thunderFlash = Math.max(0, this.thunderFlash - dt * 2.8);
        this.applyAtmosphere();
      }
    }
  }

  private updateDynamicLights(): void {
    const px = Math.floor(this.playerPos.x / BLOCK_SIZE);
    const py = Math.floor(this.playerPos.y / BLOCK_SIZE);
    const pz = Math.floor(this.playerPos.z / BLOCK_SIZE);

    const found: Array<{ x: number; y: number; z: number; col: string; dist: number; intensity: number }> = [];
    for (let dx = -10; dx <= 10; dx++) {
      for (let dz = -10; dz <= 10; dz++) {
        for (let dy = -6; dy <= 6; dy++) {
          const id = this.getBlockId(px + dx, py + dy, pz + dz);
          if (id === 0) continue;
          const def = this.registry[id];
          if (!def?.emitLight) continue;
          const dist = dx * dx + dy * dy + dz * dz;
          found.push({
            x: (px + dx) * BLOCK_SIZE + BLOCK_SIZE * 0.5,
            y: (py + dy) * BLOCK_SIZE + BLOCK_SIZE * 0.5,
            z: (pz + dz) * BLOCK_SIZE + BLOCK_SIZE * 0.5,
            col: def.lightColor || '#ffbb55',
            dist,
            intensity: def.lightIntensity ?? 1.4,
          });
        }
      }
    }
    found.sort((a, b) => a.dist - b.dist);

    for (let i = 0; i < this.lightPool.length; i++) {
      const pl = this.lightPool[i];
      const item = found[i];
      if (!item) {
        pl.visible = false;
        pl.intensity = 0;
      } else {
        pl.visible = true;
        pl.position.set(item.x, item.y, item.z);
        pl.color.set(item.col);
        pl.intensity = item.intensity * this.perf.lightBrightness;
        pl.distance = this.perf.lightRange;
      }
    }
  }

  // ---- Input Binding ----
  private onResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private takeScreenshot(): void {
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `world-block-${Date.now()}.png`;
    a.click();
    this.callbacks.onToast?.('Screenshot salva como PNG!', 'good');
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.stage !== 'playing') return;
    const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

    const kb = this.perf.keybinds;

    if (e.code === 'F2') {
      e.preventDefault();
      this.takeScreenshot();
      return;
    }
    if (e.code === kb.debug || e.key === 'F3') {
      e.preventDefault();
      this.callbacks.onPerfToggle?.({ showDebug: !this.perf.showDebug });
      return;
    }
    if (e.code === kb.perspective || e.key === 'F5') {
      e.preventDefault();
      this.cyclePerspective();
      return;
    }
    if (e.code === kb.chat) {
      e.preventDefault();
      this.callbacks.onRequestOpenChat?.(false);
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      this.callbacks.onRequestOpenChat?.(true);
      return;
    }
    if (e.code === kb.inventory) {
      e.preventDefault();
      this.callbacks.onRequestOpenInventory?.();
      return;
    }
    if (e.code === kb.buildTools) {
      e.preventDefault();
      this.callbacks.onRequestToggleBuildTools?.();
      return;
    }
    if (e.code === kb.fly) {
      e.preventDefault();
      this.toggleFlight();
      return;
    }
    if (e.code === kb.collision) {
      e.preventDefault();
      this.collisionEnabled = !this.collisionEnabled;
      this.callbacks.onToast?.(`Colisão: ${this.collisionEnabled ? 'LIGADA' : 'DESLIGADA'}`, 'info');
      return;
    }
    if (e.code === kb.flashlight) {
      e.preventDefault();
      this.flashlightOn = !this.flashlightOn;
      return;
    }
    if (e.code === kb.respawn) {
      e.preventDefault();
      this.respawnAtSpawn();
      return;
    }
    if (e.code === kb.hideHud) {
      e.preventDefault();
      this.hudHidden = !this.hudHidden;
      document.body.classList.toggle('hud-hidden', this.hudHidden);
      this.callbacks.onToggleHud?.(this.hudHidden);
      this.hudAccum = 1;
      return;
    }
    if (e.code === kb.simRender) {
      e.preventDefault();
      const nextSim = !this.perf.simRender;
      this.callbacks.onPerfToggle?.({ simRender: nextSim });
      this.callbacks.onToast?.(`Renderização Simulada (LOD): ${nextSim ? 'ON' : 'OFF'}`, 'info');
      return;
    }
    if (e.code === kb.zoom) {
      e.preventDefault();
      this.zoomActive = true;
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      this.callbacks.onRequestTogglePause?.();
      return;
    }
    if (e.key >= '1' && e.key <= '8') {
      this.selectedSlot = Number(e.key) - 1;
      this.callbacks.onHotbarChange?.(this.hotbar, this.selectedSlot);
      return;
    }
    if (e.code === 'Space' && !e.repeat) {
      this.spaceJustPressed = true;
    }

    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.code === this.perf.keybinds.zoom) {
      this.zoomActive = false;
    }
    this.keys.delete(e.code);
  };

  private onWindowBlur = () => {
    this.keys.clear();
    this.zoomActive = false;
    this.miningActive = false;
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.stage !== 'playing') return;
    if (!this.pointerLocked && (e.buttons & 1) === 0 && (e.buttons & 4) === 0) return;
    const sens = 0.0022 * (this.perf.mouseSens / 100);
    const inv = this.perf.invertY ? -1 : 1;
    this.yaw -= e.movementX * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens * inv, -1.52, 1.52);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.stage !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    if (!this.pointerLocked && document.pointerLockElement !== this.renderer.domElement) {
      this.renderer.domElement.requestPointerLock?.();
    }
    if (e.button === 0) {
      this.miningActive = true;
      this.handlePrimaryAction(true, 0.016);
    } else if (e.button === 2) {
      this.handleSecondaryAction();
    } else if (e.button === 1) {
      // Middle-click pick block
      e.preventDefault();
      const eyeY = this.playerPos.y + (this.crouching ? 1.25 : 1.52) * BLOCK_SIZE;
      const hit = this.raycastVoxel(_v1.set(this.playerPos.x, eyeY, this.playerPos.z), this.getHeadDirection(), 7.5);
      if (hit.hit) {
        const id = this.getBlockId(hit.x, hit.y, hit.z);
        if (id > 0) {
          this.hotbar[this.selectedSlot] = id;
          this.callbacks.onHotbarChange?.(this.hotbar, this.selectedSlot);
        }
      }
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.miningActive = false;
      this.miningTargetKey = '';
      this.miningElapsed = 0;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.stage !== 'playing') return;
    const dir = e.deltaY > 0 ? 1 : -1;
    this.selectedSlot = (this.selectedSlot + dir + 8) % 8;
    this.callbacks.onHotbarChange?.(this.hotbar, this.selectedSlot);
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.stage === 'playing' && e.target === this.renderer.domElement) {
      e.preventDefault();
    }
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);

    this.clearBuildPreview();
    this.clearRemotePlayers();
    this.clearAllChunks();
    this.localAvatar.dispose();
    this.atlasMesher.dispose();

    for (const g of this.geoCache.values()) g.dispose();
    for (const m of this.matCache.values()) m.dispose();
    for (const t of this.texCache.values()) t.dispose();
    this.particleMesh?.geometry.dispose();
    (this.particleMesh?.material as THREE.Material | undefined)?.dispose();
    this.cloudMesh?.geometry.dispose();
    (this.cloudMesh?.material as THREE.Material | undefined)?.dispose();
    this.sunOrb?.geometry.dispose();
    (this.sunOrb?.material as THREE.Material | undefined)?.dispose();
    this.moonOrb?.geometry.dispose();
    (this.moonOrb?.material as THREE.Material | undefined)?.dispose();
    this.rainLines?.geometry.dispose();
    (this.rainLines?.material as THREE.Material | undefined)?.dispose();
    this.targetHighlight.geometry.dispose();
    (this.targetHighlight.material as THREE.Material).dispose();
    this.envMap.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
