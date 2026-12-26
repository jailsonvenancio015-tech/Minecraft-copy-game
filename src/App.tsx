/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountModal } from './components/AccountModal.tsx';
import { BlockStudioModal } from './components/BlockStudioModal.tsx';
import { BuildToolsPanel } from './components/BuildToolsPanel.tsx';
import { ChatOverlay } from './components/ChatOverlay.tsx';
import { CreativeInventoryModal } from './components/CreativeInventoryModal.tsx';
import { FriendsModal } from './components/FriendsModal.tsx';
import { GameHUD } from './components/GameHUD.tsx';
import { HostServerModal } from './components/HostServerModal.tsx';
import { PauseModal } from './components/PauseModal.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { SkinStudioModal } from './components/SkinStudioModal.tsx';
import { SurvivalUIModal } from './components/SurvivalUIModal.tsx';
import { TitleScreen } from './components/TitleScreen.tsx';
import { WorldsModal } from './components/WorldsModal.tsx';
import { WorldEngine, type HudTelemetry } from './engine/WorldEngine.ts';
import { cloneDefaultRegistry } from './game/blocks.ts';
import { DEFAULT_BUILD_CONFIG, type BuildToolConfig } from './game/buildTools.ts';
import { parseMinecraftCommand } from './game/commands.ts';
import { generatePresetSkinDataUrl, PRESET_SKINS } from './game/skin.ts';
import {
  DEFAULT_PERF_CONFIG,
  loadGlobalBlockRegistry,
  loadPerfConfig,
  loadSharedHotbar,
  loadWorldsList,
  saveGlobalBlockRegistry,
  savePerfConfig,
  saveSharedHotbar,
  saveWorld,
} from './game/storage.ts';
import { ID, newSurvivalState } from './game/survival.ts';
import { fetchCurrentSession, updateUserProfile } from './services/api.ts';
import { effectivePermissionsFor, MultiplayerClient } from './services/multiplayer.ts';
import type {
  BlockDef,
  ChatMessage,
  GameMode,
  PerfConfig,
  PlayerPermissions,
  PublicProfile,
  RemotePlayerState,
  RoomSettings,
  SkinArmModel,
  SurvivalState,
  WorldInvite,
  WorldSaveData,
} from './types/game.ts';
import { DEFAULT_PERMISSIONS, HOST_PERMISSIONS } from './types/game.ts';

type ActiveModal =
  | null
  | 'account'
  | 'skin'
  | 'friends'
  | 'worlds'
  | 'settings'
  | 'blocks'
  | 'server'
  | 'inventory';

const INITIAL_HUD: HudTelemetry = {
  x: 0,
  y: 20,
  z: 0,
  biome: 'plains',
  fps: 60,
  chunksLoaded: 0,
  flying: false,
  crouching: false,
  collision: true,
  flashlight: false,
  perspective: 'first',
  timeMode: 0,
  weather: 'clear',
  pointerLocked: false,
  miningProgress: 0,
  inWater: false,
  airRatio: 1,
  waterOverlay: 0,
  targetBlockName: '',
  targetCoords: '',
  standingBlockName: 'Ar',
  hp: 20,
  food: 20,
  mode: 'creative',
  buildPending: false,
  buildCanUndo: false,
  buildCanRedo: false,
  jumpsLeft: 2,
  maxJumps: 2,
  onFire: false,
  healing: false,
  simRenderActive: false,
  hudHidden: false,
  activeEffects: [],
  deaths: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<WorldEngine | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);

  const [stage, setStage] = useState<'title' | 'playing' | 'paused'>('title');
  const [modal, setModal] = useState<ActiveModal>(null);
  const [survivalModal, setSurvivalModal] = useState<{
    kind: 'craft2' | 'craft3' | 'furnace' | 'chest';
    key: string;
  } | null>(null);

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [localSkinUrl, setLocalSkinUrl] = useState<string>(() => generatePresetSkinDataUrl(PRESET_SKINS[0]));
  const [localSkinModel, setLocalSkinModel] = useState<SkinArmModel>('classic');

  const [perf, setPerf] = useState<PerfConfig>(() => loadPerfConfig());
  const [registry, setRegistry] = useState<Record<number, BlockDef>>({});
  const [hotbarState, setHotbarState] = useState(() => loadSharedHotbar());
  const [worldName, setWorldName] = useState('Mundo Principal');
  const [hud, setHud] = useState<HudTelemetry>(INITIAL_HUD);
  const [survivalState, setSurvivalState] = useState<SurvivalState | null>(null);

  // Build tools UI
  const [buildToolsOpen, setBuildToolsOpen] = useState(false);
  const [buildToolsEnabled, setBuildToolsEnabled] = useState(false);
  const [buildConfig, setBuildConfig] = useState<BuildToolConfig>(DEFAULT_BUILD_CONFIG);

  const [blockStudioTab, setBlockStudioTab] = useState<'library' | 'creator' | 'plants'>('library');
  const [editingBlockId, setEditingBlockId] = useState<number | null>(null);

  // Chat & Multiplayer UI state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPrefillSlash, setChatPrefillSlash] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingInvites, setPendingInvites] = useState<WorldInvite[]>([]);
  const [mpStatus, setMpStatus] = useState<{
    wsConnected: boolean;
    role: 'offline' | 'host' | 'guest';
    roomCode: string | null;
    worldName: string | null;
    hostId: string | null;
    p2pPeers: number;
    pingMs: number | null;
    reconnecting: boolean;
  }>({
    wsConnected: false,
    role: 'offline',
    roomCode: null,
    worldName: null,
    hostId: null,
    p2pPeers: 0,
    pingMs: null,
    reconnecting: false,
  });
  const [roomSettings, setRoomSettings] = useState<RoomSettings>({
    allowCheats: true,
    maxPlayers: 8,
    defaultPermissions: { ...DEFAULT_PERMISSIONS },
    playerOverrides: {},
  });
  const [remotePeers, setRemotePeers] = useState<RemotePlayerState[]>([]);

  const [toast, setToast] = useState<{ id: number; text: string; tone: 'info' | 'warn' | 'good' } | null>(null);

  const showToast = useCallback((text: string, tone: 'info' | 'warn' | 'good' = 'info') => {
    const id = Date.now() + Math.random();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 3200);
  }, []);

  const pushChatMessage = useCallback((msg: ChatMessage) => {
    setMessages((prev) => [...prev.slice(-110), msg]);
  }, []);

  // Sync body[data-state]
  useEffect(() => {
    document.body.dataset.state = stage;
  }, [stage]);

  // Refs for callbacks used inside engine/mp without re-mounting
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const mpStatusRef = useRef(mpStatus);
  mpStatusRef.current = mpStatus;
  const roomSettingsRef = useRef(roomSettings);
  roomSettingsRef.current = roomSettings;
  const perfRef = useRef(perf);
  perfRef.current = perf;

  const myPermissions: PlayerPermissions = useMemo(() => {
    if (mpStatus.role === 'offline' || mpStatus.role === 'host') return HOST_PERMISSIONS;
    if (!profile) return DEFAULT_PERMISSIONS;
    return effectivePermissionsFor(profile.id, mpStatus.hostId, roomSettings);
  }, [mpStatus.role, mpStatus.hostId, profile, roomSettings]);

  const myPermissionsRef = useRef(myPermissions);
  myPermissionsRef.current = myPermissions;

  const startWorld = useCallback(
    (save: WorldSaveData, openOnlineAfter = false) => {
      const engine = engineRef.current;
      if (!engine) return;
      setModal(null);
      setSurvivalModal(null);
      setChatOpen(false);
      setWorldName(save.name);
      engine.loadWorld(save);
      setStage('playing');
      (document.activeElement as HTMLElement | null)?.blur?.();

      if (openOnlineAfter) {
        if (!profileRef.current) {
          showToast('Entre na sua conta para abrir este mapa online.', 'warn');
          setModal('account');
        } else {
          mpRef.current?.openHostRoom(save.name, roomSettingsRef.current);
          showToast(`Servidor online aberto para "${save.name}"!`, 'good');
        }
      }
    },
    [showToast],
  );

  const handleQuickPlay = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const forcedMode: GameMode = params.get('mode') === 'survival' ? 'survival' : 'creative';
    const saved = await loadWorldsList();
    if (saved.length > 0 && !params.get('mode')) {
      startWorld(saved[0], false);
      return;
    }
    const fresh: WorldSaveData = {
      name: forcedMode === 'survival' ? 'Sobrevivência 1' : 'Meu Mundo Java',
      savedAt: Date.now(),
      config: {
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
        sv: newSurvivalState(forcedMode),
      },
      changes: [],
      timeMode: 0,
      weather: 'clear',
    };
    await saveWorld(fresh);
    startWorld(fresh, false);
  }, [startWorld]);

  const executeCommandForActor = useCallback(
    (actorId: string, rawText: string) => {
      const engine = engineRef.current;
      const mp = mpRef.current;
      if (!engine) return;

      const isOffline = mpStatusRef.current.role === 'offline';
      const isHost = isOffline || mpStatusRef.current.role === 'host';
      const selfProfile = profileRef.current;
      const peer = mp?.peers.get(actorId);
      const actorName = actorId === (selfProfile?.id || 'local') ? (selfProfile?.name || 'Jogador') : (peer?.name || actorId);
      const actorHandle = actorId === (selfProfile?.id || 'local') ? (selfProfile?.handle || 'offline') : (peer?.handle || '');
      const actorIsHost = isOffline || actorId === mpStatusRef.current.hostId;
      const actorPerms = actorIsHost
        ? HOST_PERMISSIONS
        : effectivePermissionsFor(actorId, mpStatusRef.current.hostId, roomSettingsRef.current);

      const trimmed = rawText.trim();
      if (!trimmed) return;

      if (!trimmed.startsWith('/')) {
        const chatMsg: ChatMessage = {
          id: `${Date.now()}_${Math.random()}`,
          senderId: actorId,
          senderName: actorName,
          senderHandle: actorHandle,
          text: trimmed,
          kind: 'chat',
          timestamp: Date.now(),
        };
        pushChatMessage(chatMsg);
        if (!isOffline && isHost) mp?.broadcastChatMessage(chatMsg);
        return;
      }

      // Build list of known players in room
      const playersList = [
        {
          id: selfProfile?.id || 'local',
          name: selfProfile?.name || 'Jogador',
          handle: selfProfile?.handle || 'offline',
          x: engine.playerPos.x,
          y: engine.playerPos.y,
          z: engine.playerPos.z,
        },
        ...engine.getRemotePlayersSnapshot(),
      ];

      const action = parseMinecraftCommand(
        trimmed,
        {
          id: actorId,
          name: actorName,
          handle: actorHandle,
          isHost: actorIsHost,
          permissions: actorPerms,
        },
        playersList,
        roomSettingsRef.current.allowCheats,
      );

      const emitSystem = (text: string, kind: 'system' | 'command' | 'error' = 'command') => {
        const msg: ChatMessage = {
          id: `${Date.now()}_${Math.random()}`,
          senderId: 'server',
          senderName: 'Servidor',
          senderHandle: '',
          text,
          kind,
          timestamp: Date.now(),
        };
        pushChatMessage(msg);
        if (!isOffline && isHost && kind !== 'error') mp?.broadcastChatMessage(msg);
      };

      switch (action.type) {
        case 'error':
          emitSystem(action.message, 'error');
          break;
        case 'help':
          emitSystem(action.message, 'system');
          break;
        case 'time':
          engine.setTimeMode(action.timeMode);
          if (!isOffline && isHost) mp?.broadcastEnvSync({ timeMode: action.timeMode });
          emitSystem(`Horário alterado para ${action.label} por ${actorName}.`);
          break;
        case 'weather':
          engine.setWeather(action.weather);
          if (!isOffline && isHost) mp?.broadcastEnvSync({ weather: action.weather });
          emitSystem(`Clima alterado para ${action.label} por ${actorName}.`);
          break;
        case 'tp_player': {
          const target = playersList.find((p) => p.id === action.targetPlayerId);
          if (!target) return;
          if (action.playerId === (selfProfile?.id || 'local')) {
            engine.teleportTo(target.x, target.y, target.z);
          } else {
            mp?.sendForceTeleport(action.playerId, {
              x: target.x,
              y: target.y,
              z: target.z,
              reason: `Teletransportado até ${target.name}`,
            });
          }
          emitSystem(`${actorName} teletransportou para ${target.name}.`);
          break;
        }
        case 'tp_coords': {
          const wx = action.x * 2 + 1;
          const wy = action.y * 2;
          const wz = action.z * 2 + 1;
          if (action.playerId === (selfProfile?.id || 'local')) {
            engine.teleportTo(wx, wy, wz);
          } else {
            mp?.sendForceTeleport(action.playerId, { x: wx, y: wy, z: wz });
          }
          emitSystem(`${actorName} teletransportou para (${action.x}, ${action.y}, ${action.z}).`);
          break;
        }
        case 'tphere': {
          const dest = playersList.find((p) => p.id === actorId);
          const target = playersList.find((p) => p.id === action.targetPlayerId);
          if (!dest || !target) return;
          if (target.id === (selfProfile?.id || 'local')) {
            engine.teleportTo(dest.x, dest.y, dest.z);
          } else {
            mp?.sendForceTeleport(target.id, {
              x: dest.x,
              y: dest.y,
              z: dest.z,
              reason: `Trazido por ${actorName}`,
            });
          }
          emitSystem(`${target.name} foi trazido até ${actorName}.`);
          break;
        }
        case 'gamemode':
          engine.setSurvivalMode(action.mode);
          emitSystem(`Modo de jogo alterado para ${action.mode === 'survival' ? 'Sobrevivência' : 'Criativo'}.`);
          break;
        case 'fly': {
          const f = engine.toggleFlight();
          emitSystem(`Voo: ${f ? 'ATIVADO' : 'DESATIVADO'}.`);
          break;
        }
        case 'speed': {
          const nextPerf = { ...perf, playerSpeed: Math.max(0.5, Math.min(4, action.value)) };
          setPerf(nextPerf);
          savePerfConfig(nextPerf);
          engine.setPerfConfig(nextPerf);
          emitSystem(`Velocidade ajustada para ${nextPerf.playerSpeed}x.`);
          break;
        }
        case 'heal':
          engine.healPlayer();
          emitSystem('Vida restaurada para 20/20.');
          break;
        case 'feed':
          engine.feedPlayer();
          emitSystem('Fome restaurada para 20/20.');
          break;
        case 'clear':
          engine.clearInventory();
          emitSystem('Inventário limpo.');
          break;
        case 'kit':
          engine.giveItemOrBlock(ID.iron_pickaxe, 1);
          engine.giveItemOrBlock(ID.iron_axe, 1);
          engine.giveItemOrBlock(ID.iron_sword, 1);
          engine.giveItemOrBlock(ID.torch, 16);
          engine.giveItemOrBlock(ID.bread, 8);
          emitSystem('Kit inicial entregue!');
          break;
        case 'spawn':
          engine.respawnAtSpawn();
          emitSystem('Retornou ao ponto de spawn.');
          break;
        case 'setspawn': {
          const sp = engine.setRespawnHere();
          emitSystem(`Novo ponto de spawn definido em (${Math.round(sp.x / 2)}, ${Math.round(sp.y / 2)}, ${Math.round(sp.z / 2)}).`);
          break;
        }
        case 'save':
          void saveWorld(engine.exportWorldSave());
          emitSystem('Mundo salvo com sucesso!');
          break;
        case 'give': {
          const term = action.term.toLowerCase();
          const reg = engine.getRegistry();
          const match = Object.values(reg).find(
            (b) => String(b.id) === term || b.name.toLowerCase().includes(term) || b.svKey?.toLowerCase().includes(term),
          );
          if (!match) {
            emitSystem(`Bloco/item "${action.term}" não encontrado.`, 'error');
          } else {
            engine.giveItemOrBlock(match.id, action.amount);
            emitSystem(`Entregue ${action.amount}× ${match.name}.`);
          }
          break;
        }
        default:
          emitSystem('Comando executado.');
          break;
      }
    },
    [perf, pushChatMessage],
  );

  // Mount Three.js WorldEngine + MultiplayerClient once
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    const mp = new MultiplayerClient();
    mpRef.current = mp;

    const engine = new WorldEngine(el, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onToast: (text, tone) => showToast(text, tone),
      onOpenContainer: (kind, key) => {
        if (document.pointerLockElement) document.exitPointerLock?.();
        setSurvivalModal({ kind, key });
      },
      onHotbarChange: (hb, slot) => {
        setHotbarState({ hotbar: hb, selectedSlot: slot });
        saveSharedHotbar(hb, slot);
      },
      onSurvivalStateChange: (sv) => setSurvivalState({ ...sv }),
      onLocalBlockEdits: (edits) => {
        mp.sendBlockEdits(edits);
      },
      onPlayerStateBroadcast: (st) => {
        mp.sendLocalPlayerState(st);
      },
      onRequestTogglePerspective: (p) => {
        const labels = { first: '1ª Pessoa', third_back: '3ª Pessoa (Costas)', third_front: '3ª Pessoa (Frente)' };
        showToast(`Câmera: ${labels[p]}`, 'info');
      },
      onRequestOpenChat: (slash) => {
        if (document.pointerLockElement) document.exitPointerLock?.();
        setChatPrefillSlash(slash);
        setChatOpen(true);
      },
      onRequestTogglePause: () => {
        if (document.pointerLockElement) document.exitPointerLock?.();
        setChatOpen(false);
        setModal(null);
        setSurvivalModal(null);
        setStage((cur) => (cur === 'playing' ? 'paused' : cur === 'paused' ? 'playing' : cur));
      },
      onRequestOpenInventory: () => {
        if (document.pointerLockElement) document.exitPointerLock?.();
        const mode = engine.getSurvivalState()?.mode || 'creative';
        if (mode === 'survival') {
          setSurvivalModal({ kind: 'craft2', key: 'player' });
        } else {
          setModal((m) => (m === 'inventory' ? null : 'inventory'));
        }
      },
      onRequestToggleBuildTools: () => {
        setBuildToolsOpen((v) => !v);
      },
      onRequestAutoSave: () => {
        if (mpStatusRef.current.role !== 'guest' && engineRef.current) {
          void saveWorld(engineRef.current.exportWorldSave());
        }
      },
      onToggleHud: (hidden) => {
        showToast(hidden ? 'HUD Oculto (H)' : 'HUD Visível', 'info');
      },
      onPerfToggle: (patch) => {
        const next = { ...DEFAULT_PERF_CONFIG, ...perfRef.current, ...patch };
        setPerf(next);
        savePerfConfig(next);
        engine.setPerfConfig(next);
      },
      canBreak: () => myPermissionsRef.current.canBreak,
      canPlace: () => myPermissionsRef.current.canPlace,
      canInteract: () => myPermissionsRef.current.canInteract,
      canUseBuildTools: () => myPermissionsRef.current.canUseBuildTools,
    });

    engineRef.current = engine;
    engine.setPerfConfig(perf);
    engine.setHotbar(hotbarState.hotbar, hotbarState.selectedSlot);

    mp.setEvents({
      onStatusChange: (st) => {
        setMpStatus(st);
        setRemotePeers(Array.from(mp.peers.values()));
      },
      onInviteReceived: (inv) => {
        setPendingInvites((prev) => (prev.some((x) => x.id === inv.id) ? prev : [...prev, inv]));
        showToast(`${inv.host.name} convidou você para "${inv.worldName}"!`, 'good');
      },
      onSystemNotice: (text, isErr) => {
        showToast(text, isErr ? 'warn' : 'info');
      },
      onSettingsUpdated: (nextSet) => {
        setRoomSettings(nextSet);
        setRemotePeers(Array.from(mp.peers.values()));
      },
      onRemotePlayerState: (rp) => {
        engine.upsertRemotePlayer(rp);
        setRemotePeers(Array.from(mp.peers.values()));
      },
      onPeerJoined: (prof) => {
        showToast(`${prof.name} (@${prof.handle}) entrou no mundo!`, 'good');
        setRemotePeers(Array.from(mp.peers.values()));
      },
      onPeerLeft: (uid) => {
        engine.removeRemotePlayer(uid);
        setRemotePeers(Array.from(mp.peers.values()));
      },
      onRemoteBlockEdit: (edits) => {
        engine.applyRemoteEdits(edits);
      },
      onRemoteBlockDef: (block) => {
        const merged = { ...engine.getRegistry(), [block.id]: block };
        engine.setRegistry(merged);
        setRegistry(merged);
      },
      onChatMessage: (msg) => {
        pushChatMessage(msg);
      },
      onEnvSync: (env) => {
        if (env.timeMode !== undefined) engine.setTimeMode(env.timeMode);
        if (env.weather !== undefined) engine.setWeather(env.weather);
      },
      onForceTeleport: (pos) => {
        engine.teleportTo(pos.x, pos.y, pos.z);
        if (pos.reason) showToast(pos.reason, 'info');
      },
      onWorldSnapshot: (snap) => {
        const mergedReg = { ...engine.getRegistry() };
        for (const cb of snap.customBlocks) {
          mergedReg[cb.id] = cb;
        }
        engine.setRegistry(mergedReg);
        setRegistry(mergedReg);

        setModal(null);
        setSurvivalModal(null);
        setChatOpen(false);
        setWorldName(snap.worldName);
        setRoomSettings(snap.settings);

        engine.clearRemotePlayers();
        for (const rp of snap.players) {
          if (rp.id !== profileRef.current?.id) {
            engine.upsertRemotePlayer(rp);
          }
        }
        const dx = 3.6;
        const dz = 3.6;
        const gx = Math.floor((snap.spawn.x + dx) / 2);
        const gz = Math.floor((snap.spawn.z + dz) / 2);
        engine.loadWorld({
          name: snap.worldName,
          config: { ...snap.config, sv: snap.survivalState },
          changes: snap.changes,
          timeMode: snap.timeMode,
          weather: snap.weather,
        });
        const safe = engine.findSafeSpawn(gx, gz);
        const lookYaw = Math.atan2(safe.x - snap.spawn.x, safe.z - snap.spawn.z);
        engine.teleportTo(safe.x, safe.y, safe.z, lookYaw, -0.05);
        setStage('playing');
        showToast(`Conectado ao mundo "${snap.worldName}"!`, 'good');
      },
      onRoomClosed: (reason) => {
        engine.clearRemotePlayers();
        setRemotePeers([]);
        showToast(reason === 'kicked' ? 'Você foi removido pelo anfitrião.' : 'O anfitrião fechou o servidor.', 'warn');
        engine.setStage('title');
        setStage('title');
      },
      getHostSnapshot: () => ({
        ...engine.getHostSnapshotBase(),
        settings: roomSettingsRef.current,
      }),
      onHostValidateBlockEdits: (fromId) => {
        const p = effectivePermissionsFor(fromId, mpStatusRef.current.hostId, roomSettingsRef.current);
        return p.canBreak || p.canPlace;
      },
      onHostHandleGuestChat: (fromId, text) => {
        executeCommandForActor(fromId, text);
      },
    });

    // Load global blocks + existing account session
    void loadGlobalBlockRegistry().then((reg) => {
      engine.setRegistry(reg);
      setRegistry(reg);
    });

    void fetchCurrentSession().then((prof) => {
      if (prof) {
        setProfile(prof);
        if (prof.skinDataUrl) setLocalSkinUrl(prof.skinDataUrl);
        setLocalSkinModel(prof.skinModel);
        engine.setLocalProfile(prof);
        mp.setProfile(prof);
      } else {
        mp.connect();
      }
    });

    // Support ?autostart=1
    const qs = new URLSearchParams(window.location.search);
    if (qs.get('autostart') === '1') {
      void handleQuickPlay();
    }

    return () => {
      mp.destroy();
      engine.dispose();
      engineRef.current = null;
      mpRef.current = null;
    };
    // Mount once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync engine stage when modal/chat opens
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (stage === 'title') {
      engine.setStage('title');
    } else if (stage === 'paused' || modal !== null || survivalModal !== null || chatOpen) {
      engine.setStage('paused');
    } else {
      engine.setStage('playing');
    }
  }, [stage, modal, survivalModal, chatOpen]);

  // Enter / Space on Title Screen triggers Start (when no modal open)
  useEffect(() => {
    if (stage !== 'title' || modal !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.code === 'Space') {
        const tag = (document.activeElement as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
        e.preventDefault();
        void handleQuickPlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage, modal, handleQuickPlay]);

  const handleAuthenticated = (nextProfile: PublicProfile) => {
    setProfile(nextProfile);
    if (nextProfile.skinDataUrl) setLocalSkinUrl(nextProfile.skinDataUrl);
    setLocalSkinModel(nextProfile.skinModel);
    engineRef.current?.setLocalProfile(nextProfile);
    mpRef.current?.setProfile(nextProfile);
  };

  const handleApplySkin = async (skinDataUrl: string, model: SkinArmModel, alsoAsPhoto?: string) => {
    setLocalSkinUrl(skinDataUrl);
    setLocalSkinModel(model);
    if (profile) {
      const updated = await updateUserProfile({
        skinDataUrl,
        skinModel: model,
        ...(alsoAsPhoto ? { profilePhoto: alsoAsPhoto } : {}),
      });
      handleAuthenticated(updated);
      showToast('Skin atualizada e sincronizada em tempo real!', 'good');
    } else {
      engineRef.current?.setLocalProfile({
        id: 'OFFLINE',
        handle: 'local',
        name: 'Jogador',
        bio: '',
        profilePhoto: '',
        skinDataUrl,
        skinModel: model,
      });
      showToast('Skin aplicada ao seu avatar 3D!', 'good');
    }
  };

  const handleSaveBlock = async (block: BlockDef) => {
    const next = { ...registry, [block.id]: block };
    setRegistry(next);
    engineRef.current?.setRegistry(next);
    await saveGlobalBlockRegistry(next);
    mpRef.current?.broadcastBlockDef(block);
    showToast(`Bloco "${block.name}" salvo na Biblioteca Global!`, 'good');
  };

  const handleDeleteBlock = async (id: number) => {
    const next = { ...registry };
    delete next[id];
    setRegistry(next);
    engineRef.current?.setRegistry(next);
    await saveGlobalBlockRegistry(next);
  };

  const handleEquipBlock = (id: number) => {
    const nextHotbar = [...hotbarState.hotbar];
    nextHotbar[hotbarState.selectedSlot] = id;
    setHotbarState({ ...hotbarState, hotbar: nextHotbar });
    saveSharedHotbar(nextHotbar, hotbarState.selectedSlot);
    engineRef.current?.setHotbar(nextHotbar, hotbarState.selectedSlot);
  };

  const handleDuplicateBlock = async (b: BlockDef) => {
    let nextId = 300;
    while (registry[nextId]) nextId++;
    const copy: BlockDef = {
      ...b,
      id: nextId,
      name: `${b.name} (Cópia)`,
      custom: true,
    };
    await handleSaveBlock(copy);
    handleEquipBlock(nextId);
  };

  const handleResetRegistry = async () => {
    const base = cloneDefaultRegistry();
    setRegistry(base);
    engineRef.current?.setRegistry(base);
    await saveGlobalBlockRegistry(base);
    showToast('Biblioteca restaurada para os blocos padrão.', 'info');
  };

  const handleImportRegistry = async (incoming: Record<number, BlockDef>) => {
    const merged = { ...registry, ...incoming };
    setRegistry(merged);
    engineRef.current?.setRegistry(merged);
    await saveGlobalBlockRegistry(merged);
    showToast(`${Object.keys(incoming).length} blocos importados para a Biblioteca!`, 'good');
  };

  const handleSaveWorldNow = async () => {
    if (!engineRef.current || mpStatus.role === 'guest') return;
    await saveWorld(engineRef.current.exportWorldSave());
    showToast(`Mundo "${worldName}" salvo com sucesso!`, 'good');
  };

  const handleReturnToTitle = async () => {
    if (mpStatus.role === 'host') {
      mpRef.current?.closeRoom();
    } else if (mpStatus.role === 'guest') {
      mpRef.current?.leaveRoom();
    }
    if (mpStatus.role !== 'guest' && engineRef.current) {
      await saveWorld(engineRef.current.exportWorldSave());
    }
    engineRef.current?.clearRemotePlayers();
    setRemotePeers([]);
    setBuildToolsOpen(false);
    setChatOpen(false);
    setModal(null);
    setSurvivalModal(null);
    setStage('title');
  };

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Dedicated Isolated WebGL Canvas Container */}
      <div ref={canvasMountRef} data-testid="world-canvas-mount" className="fixed inset-0 z-0" />

      {/* Title Screen */}
      {stage === 'title' && (
        <TitleScreen
          profile={profile}
          activeSkinUrl={localSkinUrl}
          activeSkinModel={localSkinModel}
          pendingInvites={pendingInvites}
          menuBgMode={perf.menuBgMode}
          menuBgImage={perf.menuBgImage}
          globalBlockCount={Object.values(registry).filter((b) => b && b.id > 0 && !b.item).length}
          onQuickPlay={() => void handleQuickPlay()}
          onOpenWorlds={() => setModal('worlds')}
          onOpenFriends={() => setModal('friends')}
          onOpenSkinStudio={() => setModal('skin')}
          onOpenBlockStudio={() => {
            setEditingBlockId(null);
            setBlockStudioTab('creator');
            setModal('blocks');
          }}
          onOpenGlobalLibrary={() => {
            setEditingBlockId(null);
            setBlockStudioTab('library');
            setModal('blocks');
          }}
          onOpenSettings={() => setModal('settings')}
          onOpenAccount={() => setModal('account')}
          onChangeMenuBg={(mode, img) => {
            const next = {
              ...perf,
              menuBgMode: mode,
              ...(img !== undefined ? { menuBgImage: img } : {}),
            };
            setPerf(next);
            savePerfConfig(next);
            engineRef.current?.setPerfConfig(next);
          }}
          onReseedMenuBg={() => engineRef.current?.reseedMenuWorld()}
          onAcceptInvite={(inv) => {
            setPendingInvites((p) => p.filter((x) => x.id !== inv.id));
            mpRef.current?.joinRoom(inv.roomCode);
          }}
          onDismissInvite={(id) => setPendingInvites((p) => p.filter((x) => x.id !== id))}
        />
      )}

      {/* Active Gameplay HUD */}
      {stage !== 'title' && (
        <GameHUD
          hud={hud}
          hotbar={hotbarState.hotbar}
          selectedSlot={hotbarState.selectedSlot}
          registry={registry}
          inv={survivalState?.inv || []}
          perf={perf}
          roomCode={mpStatus.roomCode}
          role={mpStatus.role}
          peerCount={remotePeers.length}
          pingMs={mpStatus.pingMs}
          reconnecting={mpStatus.reconnecting}
          onSelectSlot={(idx) => {
            setHotbarState((s) => {
              saveSharedHotbar(s.hotbar, idx);
              engineRef.current?.setHotbar(s.hotbar, idx);
              return { ...s, selectedSlot: idx };
            });
          }}
          onTogglePerspective={() => {
            engineRef.current?.cyclePerspective();
          }}
          onOpenChat={() => {
            setChatPrefillSlash(false);
            setChatOpen(true);
          }}
          onToggleBuildTools={() => setBuildToolsOpen((v) => !v)}
          onOpenServerModal={() => setModal('server')}
          onOpenPause={() => setStage((s) => (s === 'playing' ? 'paused' : 'playing'))}
        />
      )}

      {/* Minecraft Java Live Chat Overlay (U / /) */}
      {stage !== 'title' && (
        <ChatOverlay
          open={chatOpen}
          prefillSlash={chatPrefillSlash}
          messages={messages}
          canUseCheats={mpStatus.role === 'offline' || mpStatus.role === 'host' || (roomSettings.allowCheats && myPermissions.canUseCheats)}
          players={remotePeers.map((p) => ({ id: p.id, name: p.name, handle: p.handle }))}
          currentMode={hud.mode}
          onSend={(text) => {
            if (mpStatus.role === 'guest') {
              mpRef.current?.sendChatMessageOrCommand(text);
            } else {
              executeCommandForActor(profile?.id || 'local', text);
            }
          }}
          onClose={() => setChatOpen(false)}
        />
      )}

      {/* Build Tools Panel (V54) */}
      {stage !== 'title' && buildToolsOpen && (
        <BuildToolsPanel
          enabled={buildToolsEnabled}
          config={buildConfig}
          canUndo={hud.buildCanUndo}
          canRedo={hud.buildCanRedo}
          hasPoint1={hud.buildPending}
          onToggleEnabled={(v) => {
            setBuildToolsEnabled(v);
            engineRef.current?.setBuildToolState(v, buildConfig);
          }}
          onChangeConfig={(cfg) => {
            setBuildConfig(cfg);
            engineRef.current?.setBuildToolState(buildToolsEnabled, cfg);
          }}
          onUndo={() => engineRef.current?.undoBuild()}
          onRedo={() => engineRef.current?.redoBuild()}
          onClearPoint={() => engineRef.current?.clearBuildPoint()}
          onClose={() => setBuildToolsOpen(false)}
        />
      )}

      {/* Pause Overlay */}
      {stage === 'paused' && !modal && !survivalModal && !chatOpen && (
        <PauseModal
          worldName={worldName}
          isOnlineHost={mpStatus.role === 'host'}
          isGuest={mpStatus.role === 'guest'}
          onResume={() => setStage('playing')}
          onSaveWorld={() => void handleSaveWorldNow()}
          onOpenHostServer={() => setModal('server')}
          onOpenFriends={() => setModal('friends')}
          onOpenSkinStudio={() => setModal('skin')}
          onOpenBlockStudio={() => setModal('blocks')}
          onOpenSettings={() => setModal('settings')}
          onReturnToTitle={() => void handleReturnToTitle()}
        />
      )}

      {/* Modals */}
      {modal === 'account' && (
        <AccountModal
          profile={profile}
          activeSkinUrl={localSkinUrl}
          activeSkinModel={localSkinModel}
          onAuthenticated={handleAuthenticated}
          onLoggedOut={() => {
            setProfile(null);
            mpRef.current?.setProfile(null);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'skin' && (
        <SkinStudioModal
          initialSkinUrl={localSkinUrl}
          initialModel={localSkinModel}
          hasAccount={Boolean(profile)}
          onApplySkin={handleApplySkin}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'friends' && (
        <FriendsModal
          profile={profile}
          activeHostRoomCode={mpStatus.role === 'host' ? mpStatus.roomCode : null}
          pendingInvites={pendingInvites}
          onOpenAccount={() => setModal('account')}
          onJoinRoomCode={(code) => {
            setModal(null);
            mpRef.current?.joinRoom(code);
          }}
          onInviteFriend={(fid) => mpRef.current?.inviteFriend(fid)}
          onAcceptInvite={(inv) => {
            setPendingInvites((p) => p.filter((x) => x.id !== inv.id));
            setModal(null);
            mpRef.current?.joinRoom(inv.roomCode);
          }}
          onDismissInvite={(id) => setPendingInvites((p) => p.filter((x) => x.id !== id))}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'worlds' && (
        <WorldsModal onPlayWorld={(save, online) => startWorld(save, online)} onClose={() => setModal(null)} />
      )}

      {modal === 'settings' && (
        <SettingsModal
          perf={perf}
          onChange={(next) => {
            setPerf(next);
            savePerfConfig(next);
            engineRef.current?.setPerfConfig(next);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'blocks' && (
        <BlockStudioModal
          registry={registry}
          initialTab={blockStudioTab}
          initialEditId={editingBlockId}
          onSaveBlock={(b) => void handleSaveBlock(b)}
          onDeleteBlock={(id) => void handleDeleteBlock(id)}
          onDuplicateBlock={(b) => void handleDuplicateBlock(b)}
          onResetRegistry={() => void handleResetRegistry()}
          onImportRegistry={(incoming) => void handleImportRegistry(incoming)}
          onEquipBlock={handleEquipBlock}
          onClose={() => {
            setEditingBlockId(null);
            setModal(null);
          }}
        />
      )}

      {modal === 'server' && (
        <HostServerModal
          worldName={worldName}
          isHostOnline={mpStatus.role === 'host'}
          roomCode={mpStatus.roomCode}
          settings={roomSettings}
          peers={remotePeers}
          p2pCount={mpStatus.p2pPeers}
          pingMs={mpStatus.pingMs}
          hasAccount={Boolean(profile)}
          onOpenAccount={() => setModal('account')}
          onToggleOnline={(open) => {
            if (open) {
              mpRef.current?.openHostRoom(worldName, roomSettings);
            } else {
              mpRef.current?.closeRoom();
            }
          }}
          onInviteById={(tid) => mpRef.current?.inviteFriend(tid)}
          onUpdateSettings={(next) => {
            setRoomSettings(next);
            mpRef.current?.updateRoomSettings(next);
          }}
          onKickPlayer={(uid) => mpRef.current?.kickPlayer(uid)}
          onTeleportHere={(uid) => executeCommandForActor(profile?.id || 'local', `/tphere ${uid}`)}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'inventory' && (
        <CreativeInventoryModal
          registry={registry}
          hotbar={hotbarState.hotbar}
          selectedSlot={hotbarState.selectedSlot}
          onAssignHotbar={(slot, bid, advance) => {
            const hb = [...hotbarState.hotbar];
            hb[slot] = bid;
            const nextSelected = advance ? (slot + 1) % 8 : hotbarState.selectedSlot;
            setHotbarState({ hotbar: hb, selectedSlot: nextSelected });
            saveSharedHotbar(hb, nextSelected);
            engineRef.current?.setHotbar(hb, nextSelected);
          }}
          onEditBlock={(bid) => {
            setEditingBlockId(bid);
            setBlockStudioTab('creator');
            setModal('blocks');
          }}
          onOpenNewBlock={(kind) => {
            setEditingBlockId(null);
            setBlockStudioTab(kind === 'plant' ? 'plants' : 'creator');
            setModal('blocks');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {survivalModal && survivalState && (
        <SurvivalUIModal
          kind={survivalModal.kind}
          containerKey={survivalModal.key}
          sv={survivalState}
          registry={registry}
          onUpdateSv={(next) => {
            setSurvivalState(next);
            if (engineRef.current) {
              const cur = engineRef.current.getSurvivalState();
              if (cur) Object.assign(cur, next);
            }
          }}
          onClose={() => setSurvivalModal(null)}
        />
      )}

      {/* Clean Transient Toast */}
      {toast && (
        <div
          className={`fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 text-xs font-bold border pointer-events-none mc-shadow-text ${
            toast.tone === 'warn'
              ? 'bg-red-950/92 border-red-500 text-red-100'
              : toast.tone === 'good'
                ? 'bg-emerald-950/92 border-emerald-400 text-emerald-100'
                : 'bg-slate-950/92 border-slate-500 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
