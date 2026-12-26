import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSkinPixels } from './skin';

test('recognizes 64x64 classic (Steve) skin when arm back pixels are opaque', () => {
  const rgba = new Uint8ClampedArray(64 * 64 * 4);
  // Paint classic right arm back (x=52..55, y=20..31) opaque
  for (let y = 20; y < 32; y++) {
    for (let x = 52; x < 56; x++) {
      const idx = (y * 64 + x) * 4;
      rgba[idx] = 120;
      rgba[idx + 1] = 80;
      rgba[idx + 2] = 60;
      rgba[idx + 3] = 255;
    }
  }
  const res = normalizeSkinPixels(64, 64, rgba);
  assert.equal(res.format, 'modern_64x64');
  assert.equal(res.detectedModel, 'classic');
  assert.equal(res.isNativeMinecraftLayout, true);
});

test('recognizes 64x64 slim (Alex) skin when x=54..55 y=20..31 is transparent', () => {
  const rgba = new Uint8ClampedArray(64 * 64 * 4);
  // Paint slim 3px arm (x=51..53, y=20..31) opaque, leaving x=54..55 alpha=0
  for (let y = 20; y < 32; y++) {
    for (let x = 51; x < 54; x++) {
      const idx = (y * 64 + x) * 4;
      rgba[idx] = 90;
      rgba[idx + 1] = 140;
      rgba[idx + 2] = 60;
      rgba[idx + 3] = 255;
    }
  }
  const res = normalizeSkinPixels(64, 64, rgba);
  assert.equal(res.format, 'modern_64x64');
  assert.equal(res.detectedModel, 'slim');
});

test('upgrades legacy 64x32 skin to 64x64 and mirrors right arm/leg to left arm/leg', () => {
  const rgba = new Uint8ClampedArray(64 * 32 * 4);
  // Set pixel on right arm front (x=44, y=20)
  const srcArmIdx = (20 * 64 + 44) * 4;
  rgba[srcArmIdx] = 200;
  rgba[srcArmIdx + 1] = 50;
  rgba[srcArmIdx + 2] = 10;
  rgba[srcArmIdx + 3] = 255;

  // Set pixel on right leg front (x=4, y=20)
  const srcLegIdx = (20 * 64 + 4) * 4;
  rgba[srcLegIdx] = 10;
  rgba[srcLegIdx + 1] = 50;
  rgba[srcLegIdx + 2] = 220;
  rgba[srcLegIdx + 3] = 255;

  const res = normalizeSkinPixels(64, 32, rgba);
  assert.equal(res.format, 'legacy_64x32');
  assert.equal(res.detectedModel, 'classic');
  assert.equal(res.rgba64.length, 64 * 64 * 4);

  // Mirrored front of left arm is at dx=32+4=36, col 0 maps from sx+4+3=47, col 3 maps from 44 -> dx=39, dy=52
  const dstArmIdx = (52 * 64 + 39) * 4;
  assert.equal(res.rgba64[dstArmIdx], 200);
  assert.equal(res.rgba64[dstArmIdx + 3], 255);

  // Mirrored front of left leg at dx=16+4+3=23, dy=52
  const dstLegIdx = (52 * 64 + 23) * 4;
  assert.equal(res.rgba64[dstLegIdx + 2], 220);
  assert.equal(res.rgba64[dstLegIdx + 3], 255);
});

test('downscales 128x128 HD skin cleanly to canonical 64x64', () => {
  const rgba = new Uint8ClampedArray(128 * 128 * 4);
  // Paint head front face (x=16..31, y=16..31 in 128x128 -> x=8..15, y=8..15 in 64x64)
  for (let y = 16; y < 32; y++) {
    for (let x = 16; x < 32; x++) {
      const idx = (y * 128 + x) * 4;
      rgba[idx] = 240;
      rgba[idx + 1] = 190;
      rgba[idx + 2] = 140;
      rgba[idx + 3] = 255;
    }
  }
  const res = normalizeSkinPixels(128, 128, rgba);
  assert.equal(res.format, 'hd_square');
  assert.equal(res.isNativeMinecraftLayout, true);
  const faceIdx = (10 * 64 + 10) * 4;
  assert.equal(res.rgba64[faceIdx], 240);
  assert.equal(res.rgba64[faceIdx + 3], 255);
});
