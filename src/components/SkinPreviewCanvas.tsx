/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { SkinArmModel } from '../types/game.ts';
import { PlayerAvatar } from '../engine/PlayerAvatar.ts';

interface SkinPreviewCanvasProps {
  skinDataUrl: string;
  skinModel: SkinArmModel;
  width?: number;
  height?: number;
  className?: string;
}

export function SkinPreviewCanvas({
  skinDataUrl,
  skinModel,
  width = 210,
  height = 250,
  className = '',
}: SkinPreviewCanvasProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<PlayerAvatar | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const isSoftwareGl = (() => {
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

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
    camera.position.set(0, 1.45, 4.15);
    camera.lookAt(0, 1.05, 0);

    const key = new THREE.DirectionalLight(0xfff4df, 1.45);
    key.position.set(2.5, 4, 3.5);
    const fill = new THREE.HemisphereLight(0xcbe8ff, 0x3b4454, 0.9);
    scene.add(key, fill);

    // Subtle ground pedestal disc
    const baseGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.1, 24);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x363d4a, roughness: 0.78, metalness: 0.12 });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.05;
    scene.add(baseMesh);

    const avatar = new PlayerAvatar({
      skinDataUrl,
      skinModel,
      showNametag: false,
      scale: 1.0,
    });
    avatar.root.rotation.y = 0.28;
    scene.add(avatar.root);
    avatarRef.current = avatar;

    let yawOffset = 0.28;
    let dragging = false;
    let lastX = 0;
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 90);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!dragging) {
        yawOffset += dt * 0.45;
      }
      avatar.animate(dt, {
        speed: 0,
        yaw: Math.PI + yawOffset,
        pitch: 0.04 * Math.sin(now * 0.0018),
        crouching: false,
        flying: false,
        swingProgress: 0,
        idleSway: 0.07,
      });
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    requestRenderRef.current = () => {
      if (!disposed) renderer.render(scene, camera);
    };

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      yawOffset += dx * 0.015;
    };
    const onUp = () => {
      dragging = false;
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      avatar.dispose();
      baseGeo.dispose();
      baseMat.dispose();
      envTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // Mount once per canvas container
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  useEffect(() => {
    avatarRef.current?.setSkin(skinDataUrl, skinModel);
    requestRenderRef.current?.();
  }, [skinDataUrl, skinModel]);

  return (
    <div
      ref={mountRef}
      data-testid="skin-preview-3d"
      className={`cursor-grab active:cursor-grabbing select-none ${className}`}
      style={{ width, height }}
      title="Arraste para girar seu avatar 3D"
    />
  );
}
