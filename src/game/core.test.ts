/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { cloneDefaultRegistry, computeBounceEffectiveHeight, shParts, shVar } from './blocks.ts';
import { DEFAULT_BUILD_CONFIG, generatePrefabCells, generateShapeCells } from './buildTools.ts';
import { addToInvArray, canCraftInv, craftFromInv, ID, matchCraftingGrid, mineInfo, newSurvivalState, RECIPES, registerSurvivalBlocks, smeltOf, tickFurnace } from './survival.ts';
import { WorldGenerator } from './worldGen.ts';

test('WorldGenerator produces deterministic biome and block height for same seed', () => {
  const reg = cloneDefaultRegistry();
  const cfg = {
    seed: 123456,
    worldType: 'normal' as const,
    biomePreference: 'auto',
    terrainScale: 1,
    seaLevel: 6,
    enableCaves: true,
    enableRavines: true,
    enableTrees: true,
    enableStructures: true,
    enableDecor: true,
  };
  const g1 = new WorldGenerator(cfg, reg);
  const g2 = new WorldGenerator(cfg, reg);

  for (let x = -20; x <= 20; x += 5) {
    for (let z = -20; z <= 20; z += 5) {
      assert.equal(g1.getBiome(x, z), g2.getBiome(x, z));
      assert.equal(g1.generateTerrainHeight(x, z), g2.generateTerrainHeight(x, z));
    }
  }
  assert.equal(g1.getProceduralBlockId(0, 0, 0), 1);
});

test('Bounce clearance cap prevents clipping into low ceilings', () => {
  const solidAt5 = (x: number, y: number, z: number) => x === 0 && z === 0 && y === 5;
  const effective = computeBounceEffectiveHeight(12, 0, 1, 0, solidAt5);
  assert.equal(effective, 3);
});

test('Connectable cwall/fence and stairs variants produce valid shParts boxes', () => {
  const reg = cloneDefaultRegistry();
  reg[300] = { id: 300, name: 'Cerca Teste', color: 0x8b5a2b, soundType: 'wood', transparent: true, category: 'custom', shape: 'fence' };
  const reader = (x: number, _y: number, z: number) => (x === 1 && z === 0 ? { id: 2 } : x === 0 && z === 0 ? { id: 300 } : { id: 0 });
  const v = shVar(reader, reg, 300, 0, 10, 0);
  const parts = shParts('fence', v);
  assert.ok(parts.length >= 3);
});

test('Survival crafting, furnace smelting and tool tiers behave cleanly', () => {
  const reg = cloneDefaultRegistry();
  registerSurvivalBlocks(reg);

  const st = newSurvivalState('survival');
  addToInvArray(st.inv, 40, 2, 0, reg); // 2 oak logs
  const planksRec = RECIPES.find((r) => r.res === 5);
  assert.ok(planksRec);
  assert.equal(canCraftInv(planksRec, st.inv), true);
  assert.equal(craftFromInv(planksRec, st.inv, reg), true);
  assert.equal(st.inv.find((s) => s?.id === 5)?.n, 4);

  // 2x2 crafting grid for crafting table
  const grid = [
    { id: 5, n: 1, d: 0 },
    { id: 5, n: 1, d: 0 },
    { id: 5, n: 1, d: 0 },
    { id: 5, n: 1, d: 0 },
  ];
  const tableRec = matchCraftingGrid(grid, 2);
  assert.equal(tableRec?.res, ID.crafting_table);

  // Smelting iron ore -> iron ingot
  assert.equal(smeltOf(61), ID.iron_ingot);
  const f: { i: { id: number; n: number; d: number } | null; f: { id: number; n: number; d: number } | null; o: { id: number; n: number; d: number } | null; b: number; bm: number; c: number } = {
    i: { id: 61, n: 1, d: 0 },
    f: { id: ID.coal, n: 1, d: 0 },
    o: null,
    b: 0,
    bm: 0,
    c: 0,
  };
  tickFurnace(f, 5, reg);
  assert.ok(f.b > 0);
  tickFurnace(f, 5, reg);
  assert.equal(f.o?.id, ID.iron_ingot);

  // Tool tier check: wood pickaxe cannot drop diamond ore, iron pickaxe can
  assert.equal(mineInfo(63, { id: ID.wood_pickaxe, n: 1, d: 0 }, reg).drops, false);
  assert.equal(mineInfo(63, { id: ID.iron_pickaxe, n: 1, d: 0 }, reg).drops, true);
});

test('V54 build tools generate shapes and prefabs with valid bounds', () => {
  const sphere = generateShapeCells(
    'sphere',
    { x: 0, y: 20, z: 0 },
    { x: 3, y: 20, z: 0 },
    { ...DEFAULT_BUILD_CONFIG, hollow: true },
  );
  assert.ok(sphere.cnt > 10);
  assert.ok(sphere.bb[1][1] >= 20);

  const cabin = generatePrefabCells('cabin', { x: 10, y: 12, z: 10 }, DEFAULT_BUILD_CONFIG);
  assert.ok(cabin.cnt > 40);
  assert.equal(cabin.roles?.length, cabin.cnt);
});
