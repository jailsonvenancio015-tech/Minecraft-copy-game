import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeChunkPriority,
  computeDoubleJumpVelocity,
  computeFallDamage,
  computeJumpVelocity,
  computeWaterDepthOverlay,
  isStandaloneProtocol,
} from './physics.ts';
import { DEFAULT_PERF_CONFIG, PERF_PRESETS } from './storage.ts';
import { WorldGenerator } from './worldGen.ts';
import { cloneDefaultRegistry } from './blocks.ts';

test('performance presets preserve valid ranges and distinctive tiers', () => {
  assert.ok(PERF_PRESETS.potato.renderDist! < PERF_PRESETS.ultra.renderDist!);
  assert.equal(PERF_PRESETS.sim.simRender, true);
  assert.equal(PERF_PRESETS.potato.shadows, false);
  assert.equal(PERF_PRESETS.ultra.shadows, true);
  assert.equal(PERF_PRESETS.cinematic.rtxOn, true);
  assert.ok(DEFAULT_PERF_CONFIG.waterAirSec >= 5);
});

test('jump and double-jump velocity scale cleanly with height and gravity', () => {
  const v1 = computeJumpVelocity(1, 1);
  const v2 = computeJumpVelocity(3, 1);
  const dv = computeDoubleJumpVelocity(4, 1);
  assert.ok(v2 > v1);
  assert.ok(dv > v1);
  assert.ok(computeJumpVelocity(1, 2) > v1);
});

test('fall damage triggers only above safe threshold and skips water/fly/bounce', () => {
  assert.equal(computeFallDamage(3, { fallDamageEnabled: true, flying: false, inWater: false, onBounce: false }), 0);
  assert.equal(computeFallDamage(8, { fallDamageEnabled: true, flying: false, inWater: false, onBounce: false }), 5);
  assert.equal(computeFallDamage(12, { fallDamageEnabled: true, flying: true, inWater: false, onBounce: false }), 0);
  assert.equal(computeFallDamage(12, { fallDamageEnabled: true, flying: false, inWater: true, onBounce: false }), 0);
  assert.equal(computeFallDamage(12, { fallDamageEnabled: false, flying: false, inWater: false, onBounce: false }), 0);
});

test('water overlay darkness scales with depth and clarity', () => {
  const shallow = computeWaterDepthOverlay(true, true, 1, 15, 15, 100);
  const deep = computeWaterDepthOverlay(true, true, 10, 6, 15, 100);
  const clearDeep = computeWaterDepthOverlay(true, true, 10, 6, 15, 220);
  assert.equal(shallow.active, true);
  assert.ok(deep.darknessOpacity > shallow.darknessOpacity);
  assert.ok(clearDeep.darknessOpacity < deep.darknessOpacity);
  assert.equal(deep.bubblesCount, 4);

  const surface = computeWaterDepthOverlay(false, true, 0, 15, 15, 100);
  assert.equal(surface.active, false);
  assert.equal(surface.atSurface, true);
});

test('forward-facing chunks receive higher priority than chunks behind player', () => {
  const ahead = computeChunkPriority(0, -4, 0, 0, 0, -1);
  const behind = computeChunkPriority(0, 4, 0, 0, 0, -1);
  assert.ok(ahead < behind);
});

test('custom worldGen scatter spawns custom block deterministically in biome', () => {
  const reg = cloneDefaultRegistry();
  reg[350] = {
    id: 350,
    name: 'Flor Teste WG',
    color: 0xff00ff,
    soundType: 'grass',
    transparent: true,
    cutout: true,
    passable: true,
    shape: 'cross',
    category: 'Personalizado',
    custom: true,
    worldGen: { enabled: true, mode: 'scatter', density: 100, biomes: [] },
  };
  const gen = new WorldGenerator(
    {
      seed: 12345,
      worldType: 'flat',
      biomePreference: 'plains',
      enableTrees: false,
      enableStructures: false,
      enableDecor: true,
      enableCaves: false,
      enableRavines: false,
      terrainScale: 1,
      seaLevel: 6,
    },
    reg,
  );
  const gy = gen.generateTerrainHeight(2, 2);
  const idAbove = gen.getProceduralBlockId(2, gy + 1, 2);
  assert.equal(idAbove, 350);
});

test('standalone file:// protocol helper detects offline execution', () => {
  assert.equal(isStandaloneProtocol('file:'), true);
  assert.equal(isStandaloneProtocol('http:'), false);
});
