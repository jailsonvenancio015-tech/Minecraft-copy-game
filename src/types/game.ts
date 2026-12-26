export type CameraPerspective = 'first' | 'third_back' | 'third_front';
export type WeatherMode = 'clear' | 'rain' | 'thunder';
export type TimeMode = 0 | 1 | 2; // 0: Day, 1: Sunset/Evening, 2: Night
export type SkinArmModel = 'classic' | 'slim';
export type GameMode = 'creative' | 'survival';

export interface PlayerPermissions {
  canBreak: boolean;
  canPlace: boolean;
  canInteract: boolean;
  canUseBuildTools: boolean;
  canUseCheats: boolean;
}

export interface PublicProfile {
  id: string;           // Immutable unique ID e.g. WB-7K3M9Q
  handle: string;       // Immutable unique @handle (lowercase, no @ stored)
  name: string;         // Editable display name
  bio: string;
  profilePhoto: string; // Data URL (avatar portrait or uploaded photo)
  skinDataUrl: string;  // Canonical 64x64 Minecraft skin PNG Data URL
  skinModel: SkinArmModel;
  online?: boolean;
  inWorldName?: string | null;
  roomCode?: string | null;
}

export interface FriendRequestItem {
  from: PublicProfile;
  createdAt: number;
}

export interface WorldInvite {
  id: string;
  roomCode: string;
  worldName: string;
  host: PublicProfile;
  createdAt: number;
}

export interface RoomSettings {
  allowCheats: boolean;
  maxPlayers: number;
  defaultPermissions: PlayerPermissions;
  playerOverrides: Record<string, Partial<PlayerPermissions>>;
}

export interface RemotePlayerState {
  id: string;
  handle: string;
  name: string;
  profilePhoto: string;
  skinDataUrl: string;
  skinModel: SkinArmModel;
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
  isHost: boolean;
  permissions: PlayerPermissions;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderHandle: string;
  text: string;
  kind: 'chat' | 'system' | 'command' | 'error';
  timestamp: number;
}

export interface BlockBounceConfig {
  enabled: boolean;
  height: number;
}

export interface BlockTimedConfig {
  enabled: boolean;
  onDuration: number;
  offDuration: number;
}

export interface BlockSpeedConfig {
  enabled: boolean;
  multiplier: number;
}

export interface BlockSlowConfig {
  enabled: boolean;
  factor: number;
}

export interface BlockWindConfig {
  enabled: boolean;
  force: number;
}

export interface BlockRepelConfig {
  enabled: boolean;
  force: number;
  radius: number;
}

export interface BlockDamageConfig {
  enabled: boolean;
  amount: number;
}

export interface BlockHealConfig {
  enabled: boolean;
  amount: number;
}

export interface BlockBurnConfig {
  enabled: boolean;
  duration: number;
}

export interface BlockTeleportConfig {
  groupId: number;
  side: 1 | 2;
}

export interface BlockWorldGenConfig {
  enabled: boolean;
  mode: 'scatter' | 'surface';
  density: number;
  biomes: string[];
}

export type BlockShape = string;

export interface BlockDef {
  id: number;
  name: string;
  color: number;
  soundType: 'stone' | 'wood' | 'grass' | 'sand' | 'glass' | 'water' | 'metal' | 'crystal' | 'dirt';
  transparent: boolean;
  opacity?: number;
  category: string;
  custom?: boolean;
  editedAt?: number;
  texture?: string | null;
  texturePersistent?: boolean;
  textureType?: string;
  gradData?: { c1: string; c2: string; c3: string; style: string } | null;
  noiseData?: { c1: string; c2: string; density: number } | null;
  patData?: { style: string; c1: string; c2: string; size: number } | null;
  shape?: BlockShape;
  cutout?: boolean;
  continuous?: boolean;
  tileSize?: number;
  smooth?: boolean;
  passable?: boolean;
  slabH?: number;
  slabTop?: boolean;
  slabMode?: 'auto' | 'bottom' | 'top';
  plantJitter?: boolean;
  plantScale?: number;
  tint?: string | number;
  faces?: { top?: string | null; side?: string | null; bottom?: string | null } | null;
  worldGen?: BlockWorldGenConfig | null;
  emitLight?: boolean;
  lightColor?: string | null;
  lightIntensity?: number;
  lightRange?: number;
  emissive?: number;
  timed?: BlockTimedConfig | null;
  speed?: BlockSpeedConfig | null;
  slow?: BlockSlowConfig | null;
  wind?: BlockWindConfig | null;
  repel?: BlockRepelConfig | null;
  bounce?: BlockBounceConfig | null;
  checkpoint?: boolean;
  damage?: BlockDamageConfig | null;
  heal?: BlockHealConfig | null;
  burn?: BlockBurnConfig | null;
  teleport?: BlockTeleportConfig | null;
  // Survival fields
  svKey?: string;
  item?: boolean;
  food?: number;
  sat?: number;
  bowl?: number;
  hpGain?: number;
  toolType?: 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword' | 'shears';
  toolTier?: number;
  toolSpeed?: number;
  maxDur?: number;
  mineTool?: string;
  mineSec?: number;
  mineTier?: number;
  mineDrop?: boolean;
}

export interface ItemStack {
  id: number;
  n: number;
  d: number;
}

export type InvStack = ItemStack;

export interface FurnaceData {
  i: ItemStack | null;
  f: ItemStack | null;
  o: ItemStack | null;
  b: number;
  bm: number;
  c: number;
}

export interface SurvivalState {
  v: number;
  mode: GameMode;
  hp: number;
  food: number;
  sat: number;
  exh: number;
  inv: (ItemStack | null)[];
  off: ItemStack | null;
  spawn: { x: number; y: number; z: number } | null;
  bed: [number, number, number] | null;
  chests: Record<string, { slots: (ItemStack | null)[] }>;
  pairs: Record<string, string>;
  furn: Record<string, FurnaceData>;
  comp: Record<string, number>;
  grow: Record<string, { k: string; t?: string; due: number; dry?: number }>;
  fl: Record<string, number>;
  t: number;
  rules: {
    keep: boolean;
    fluids: boolean;
    growth: number;
    hunger: boolean;
    dmg: boolean;
  };
  cHot: number[] | null;
  islands: { n: string; t: string; x: number; y: number; z: number }[];
  _reg?: number;
  _gt?: number;
  _h?: number;
}

export interface WorldConfig {
  seed: number;
  worldType: 'normal' | 'flat' | 'amplified' | 'ocean' | 'islands' | 'caves' | 'extreme' | 'underworld' | 'skyblock';
  biomePreference: string;
  enableTrees: boolean;
  enableStructures: boolean;
  enableDecor: boolean;
  enableCaves: boolean;
  enableRavines: boolean;
  terrainScale: number;
  seaLevel: number;
  startTime?: TimeMode;
  startFlying?: boolean;
  spawnX?: number;
  spawnZ?: number;
  sv?: SurvivalState | null;
}

export interface WorldSaveData {
  name: string;
  savedAt: number;
  lastPlayed?: number;
  config: WorldConfig;
  changes: [string, { id: number; s?: string | number }][];
  playerPos?: { x: number; y: number; z: number; yaw: number; pitch: number; flying: boolean };
  respawnPoint?: { x: number; y: number; z: number } | null;
  timeMode?: TimeMode;
  weather?: WeatherMode;
}

export type SavedWorldRecord = WorldSaveData;

export interface KeyBinds {
  perspective: string;
  chat: string;
  inventory: string;
  fly: string;
  collision: string;
  buildTools: string;
  flashlight: string;
  debug: string;
  respawn: string;
  zoom: string;
  hideHud: string;
  simRender: string;
}

export interface FriendEntry extends PublicProfile {
  addedAt?: number;
}

export type PerfPresetId = 'sim' | 'potato' | 'balanced' | 'ultra' | 'cinematic' | 'custom';

export interface PerfConfig {
  preset: PerfPresetId;
  shadows: boolean;
  shadowQuality: 'low' | 'medium' | 'high' | 'ultra';
  shadowDist: number;
  shadowBlur: 'basic' | 'pcf' | 'soft' | 'smooth';
  shadowIntensity: number;
  shadowBias: number;
  shadowNBias: number;
  shadowSnap: boolean;
  shadowEvery: number;
  renderDist: number;
  fog: boolean;
  fogDensity: number;
  clouds: boolean;
  fov: number;
  zoomFov: number;
  audio: boolean;
  pixelRatio: number;
  bobbing: boolean;
  bobIntensity: number;
  playerSpeed: number;
  jumpBlocks: number;
  doubleJump: boolean;
  doubleJumpHeight: number;
  jumpParticles: boolean;
  fallDamage: boolean;
  flyMult: number;
  sprintMult: number;
  gravityMult: number;
  actionDelay: number;
  autoSaveSec: number;
  autoSprint: boolean;
  invertY: boolean;
  mouseSens: number;
  simRender: boolean;
  simFarDist: number;
  simRatio: number;
  simStep: number;
  simSmooth: boolean;
  lodRings: boolean;
  lodFlat: boolean;
  dynRes: boolean;
  dynTarget: number;
  chunksPerFrame: number;
  particleDensity: number;
  particlesOn: boolean;
  particleMax: number;
  waterOverlay: boolean;
  waterBubbles: boolean;
  waterDrown: boolean;
  waterClarity: number;
  waterAirSec: number;
  gammaDay: number;
  gammaEvening: number;
  gammaNight: number;
  dayNightAuto: boolean;
  dayNightDuration: number;
  ambientMult: number;
  sunMult: number;
  lightCap: number;
  pointCap: number;
  emissiveCap: number;
  lightRange: number;
  maxLights: number;
  lightBrightness: number;
  darknessLevel: number;
  exposure: number;
  toneMapMode: 0 | 1 | 2 | 3 | 4;
  rtxOn: boolean;
  rtxRefl: number;
  hudScale: number;
  hideHotbar: boolean;
  crosshairStyle: string;
  crosshairColor: string;
  crosshairSize: number;
  crosshairOutline: boolean;
  showDebug: boolean;
  edgeSafe: boolean;
  airAssist: boolean;
  respawnGrace: number;
  deathFlash: boolean;
  showDeathCount: boolean;
  menuBgMode: '3d' | 'image';
  menuBgImage: string;
  keybinds: KeyBinds;
}

export const DEFAULT_PERMISSIONS: PlayerPermissions = {
  canBreak: true,
  canPlace: true,
  canInteract: true,
  canUseBuildTools: true,
  canUseCheats: false,
};

export const HOST_PERMISSIONS: PlayerPermissions = {
  canBreak: true,
  canPlace: true,
  canInteract: true,
  canUseBuildTools: true,
  canUseCheats: true,
};
