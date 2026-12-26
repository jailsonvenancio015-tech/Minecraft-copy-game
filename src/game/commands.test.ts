import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PERMISSIONS, HOST_PERMISSIONS } from '../types/game';
import { canUseCheatCommand, parseMinecraftCommand } from './commands';

const host = {
  id: 'WB-HOST01',
  name: 'Anfitrião',
  handle: 'host',
  isHost: true,
  permissions: HOST_PERMISSIONS,
};

const guestNoCheats = {
  id: 'WB-GUEST1',
  name: 'Maria',
  handle: 'maria_craft',
  isHost: false,
  permissions: { ...DEFAULT_PERMISSIONS, canUseCheats: false },
};

const guestWithCheats = {
  id: 'WB-GUEST2',
  name: 'Lucas',
  handle: 'lucas99',
  isHost: false,
  permissions: { ...DEFAULT_PERMISSIONS, canUseCheats: true },
};

const players = [
  { id: 'WB-HOST01', name: 'Anfitrião', handle: 'host', x: 0, y: 20, z: 0 },
  { id: 'WB-GUEST1', name: 'Maria', handle: 'maria_craft', x: 40, y: 22, z: -12 },
  { id: 'WB-GUEST2', name: 'Lucas', handle: 'lucas99', x: -10, y: 18, z: 30 },
];

test('host can always use cheats even when allowCheats=false for guests', () => {
  assert.equal(canUseCheatCommand(host, false), true);
  assert.equal(canUseCheatCommand(guestWithCheats, false), false);
  assert.equal(canUseCheatCommand(guestNoCheats, true), false);
  assert.equal(canUseCheatCommand(guestWithCheats, true), true);
});

test('parses /time set, /weather, /tp and /tphere accurately', () => {
  const t = parseMinecraftCommand('/time set noite', host, players, true);
  assert.deepEqual(t, { type: 'time', timeMode: 2, label: 'Noite' });

  const w = parseMinecraftCommand('/weather thunder', host, players, true);
  assert.deepEqual(w, { type: 'weather', weather: 'thunder', label: 'Tempestade com Raios' });

  const tp = parseMinecraftCommand('/tp @maria_craft', host, players, true);
  assert.deepEqual(tp, { type: 'tp_player', playerId: 'WB-HOST01', targetPlayerId: 'WB-GUEST1' });

  const tphere = parseMinecraftCommand('/tphere lucas', host, players, true);
  assert.deepEqual(tphere, { type: 'tphere', targetPlayerId: 'WB-GUEST2' });

  const tpCoords = parseMinecraftCommand('/tp 10 64 -20', host, players, true);
  assert.deepEqual(tpCoords, { type: 'tp_coords', playerId: 'WB-HOST01', x: 10, y: 64, z: -20 });
});

test('denies cheat commands to unauthorized guests', () => {
  const denied = parseMinecraftCommand('/weather rain', guestNoCheats, players, true);
  assert.equal(denied.type, 'error');
  assert.match((denied as { type: 'error'; message: string }).message, /permissão/i);

  const disabled = parseMinecraftCommand('/time set dia', guestWithCheats, players, false);
  assert.equal(disabled.type, 'error');
  assert.match((disabled as { type: 'error'; message: string }).message, /desativadas/i);
});
