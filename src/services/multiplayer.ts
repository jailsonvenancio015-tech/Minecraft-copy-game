/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  BlockDef,
  ChatMessage,
  PlayerPermissions,
  PublicProfile,
  RemotePlayerState,
  RoomSettings,
  SurvivalState,
  TimeMode,
  WeatherMode,
  WorldConfig,
  WorldInvite,
} from '../types/game.ts';
import { DEFAULT_PERMISSIONS, HOST_PERMISSIONS } from '../types/game.ts';
import { isStandaloneProtocol } from '../game/physics.ts';
import { getAuthToken } from './api.ts';

export interface WorldSnapshotPayload {
  roomCode: string;
  worldName: string;
  config: WorldConfig;
  customBlocks: BlockDef[];
  changes: Array<[string, { id: number; s?: string | number }]>;
  timeMode: TimeMode;
  weather: WeatherMode;
  survivalState: SurvivalState | null;
  settings: RoomSettings;
  spawn: { x: number; y: number; z: number };
  players: RemotePlayerState[];
}

export interface RoomPacket {
  seq?: number;
  kind:
    | 'world:snapshot'
    | 'player:state'
    | 'block:edit'
    | 'block:batch'
    | 'block:reg-sync'
    | 'chat:msg'
    | 'chat:send'
    | 'env:sync'
    | 'tp:force'
    | 'room:settings'
    | 'profile:sync'
    | 'system:notice';
  data: unknown;
}

export interface MultiplayerEvents {
  onStatusChange?: (status: {
    wsConnected: boolean;
    role: 'offline' | 'host' | 'guest';
    roomCode: string | null;
    worldName: string | null;
    hostId: string | null;
    p2pPeers: number;
    pingMs: number | null;
    reconnecting: boolean;
  }) => void;
  onPresenceUpdate?: (profile: PublicProfile) => void;
  onFriendsChanged?: () => void;
  onFriendRequest?: (from: PublicProfile) => void;
  onInviteReceived?: (invite: WorldInvite) => void;
  onWorldSnapshot?: (snapshot: WorldSnapshotPayload) => void;
  onRemotePlayerState?: (player: RemotePlayerState) => void;
  onPeerJoined?: (profile: PublicProfile) => void;
  onPeerLeft?: (userId: string, reason: string) => void;
  onRemoteBlockEdit?: (edits: Array<{ x: number; y: number; z: number; id: number; s?: string | number }>) => void;
  onRemoteBlockDef?: (block: BlockDef) => void;
  onChatMessage?: (msg: ChatMessage) => void;
  onEnvSync?: (env: { timeMode?: TimeMode; weather?: WeatherMode }) => void;
  onForceTeleport?: (pos: { x: number; y: number; z: number; reason?: string }) => void;
  onSettingsUpdated?: (settings: RoomSettings) => void;
  onRoomClosed?: (reason: string) => void;
  onSystemNotice?: (text: string, isError?: boolean) => void;
  // Host callback to build fresh world snapshot for joining peer
  getHostSnapshot?: () => Omit<WorldSnapshotPayload, 'roomCode' | 'players'> | null;
  // Host callback when guest sends chat or command
  onHostHandleGuestChat?: (fromId: string, text: string) => void;
  // Host callback verifying guest block edit
  onHostValidateBlockEdits?: (
    fromId: string,
    edits: Array<{ x: number; y: number; z: number; id: number; s?: string | number }>,
  ) => boolean;
}

export function effectivePermissionsFor(userId: string, hostId: string | null, settings: RoomSettings): PlayerPermissions {
  if (hostId && userId === hostId) return { ...HOST_PERMISSIONS };
  const over = settings.playerOverrides[userId] || {};
  const perms: PlayerPermissions = {
    ...settings.defaultPermissions,
    ...over,
  };
  if (!settings.allowCheats) perms.canUseCheats = false;
  return perms;
}

interface PeerConnEntry {
  pc: RTCPeerConnection;
  reliableDc: RTCDataChannel | null;
  fastDc: RTCDataChannel | null;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private wsConnected = false;
  private destroyed = false;

  public role: 'offline' | 'host' | 'guest' = 'offline';
  public roomCode: string | null = null;
  public worldName: string | null = null;
  public hostId: string | null = null;
  public myProfile: PublicProfile | null = null;
  public settings: RoomSettings = {
    allowCheats: true,
    maxPlayers: 8,
    defaultPermissions: { ...DEFAULT_PERMISSIONS },
    playerOverrides: {},
  };

  private pingMs: number | null = null;
  private reconnecting = false;
  private reconnectAttempt = 0;
  private manualLeave = false;
  private lastRejoinRoom: { code: string; role: 'host' | 'guest'; worldName: string | null } | null = null;

  public peers = new Map<string, RemotePlayerState>();
  private rtcPeers = new Map<string, PeerConnEntry>();
  private seenSeq = new Map<string, number>();
  private localSeq = 0;
  private events: MultiplayerEvents = {};

  setEvents(events: MultiplayerEvents): void {
    this.events = events;
  }

  setProfile(profile: PublicProfile | null): void {
    this.myProfile = profile;
    if (profile) {
      if (this.wsConnected) {
        const tok = getAuthToken();
        if (tok) this.sendWs({ type: 'auth', token: tok });
      } else {
        this.connect();
      }
      if (this.roomCode && this.wsConnected) {
        this.broadcastPacket({
          kind: 'profile:sync',
          data: profile,
        });
      }
    }
  }

  connect(): void {
    if (this.destroyed || typeof window === 'undefined' || isStandaloneProtocol()) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = getAuthToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    const url = `${proto}//${window.location.host}/ws${qs}`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.wsConnected = true;
        this.reconnectAttempt = 0;
        this.reconnecting = false;
        const tok = getAuthToken();
        if (tok) {
          this.sendWs({ type: 'auth', token: tok });
        }
        if (this.pingTimer) window.clearInterval(this.pingTimer);
        this.sendWs({ type: 'ping', ts: Date.now() });
        this.pingTimer = window.setInterval(() => {
          this.sendWs({ type: 'ping', ts: Date.now() });
        }, 5000);
        this.emitStatus();
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          this.handleWsMessage(msg);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        this.wsConnected = false;
        this.ws = null;
        this.pingMs = null;
        if (this.pingTimer) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        const hasActiveRoom = Boolean(this.roomCode || this.lastRejoinRoom);
        this.reconnecting = hasActiveRoom && !this.manualLeave;
        this.emitStatus();
        if (!this.destroyed) {
          if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
          const backoffMs = [1000, 2000, 4000, 6000];
          const delay = backoffMs[Math.min(backoffMs.length - 1, this.reconnectAttempt++)];
          this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
        }
      };
    } catch {
      // ignore socket errors during teardown
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.manualLeave = true;
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    this.closeAllRtc();
    this.ws?.close();
    this.ws = null;
  }

  private emitStatus(): void {
    let openRtc = 0;
    for (const p of this.rtcPeers.values()) {
      if (p.reliableDc?.readyState === 'open') openRtc++;
    }
    this.events.onStatusChange?.({
      wsConnected: this.wsConnected,
      role: this.role,
      roomCode: this.roomCode,
      worldName: this.worldName,
      hostId: this.hostId,
      p2pPeers: openRtc,
      pingMs: this.pingMs,
      reconnecting: this.reconnecting,
    });
  }

  private sendWs(msg: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  openHostRoom(worldName: string, settings?: RoomSettings): void {
    if (!this.myProfile) {
      this.events.onSystemNotice?.('Faça login em sua conta antes de abrir o servidor online.', true);
      return;
    }
    this.manualLeave = false;
    this.connect();
    if (settings) this.settings = settings;
    this.role = 'host';
    this.hostId = this.myProfile.id;
    this.worldName = worldName;
    this.sendWs({ type: 'room:open', worldName, settings: this.settings });
  }

  closeRoom(): void {
    this.manualLeave = true;
    this.sendWs({ type: 'room:close' });
    this.resetRoomState();
  }

  inviteFriend(targetId: string): void {
    this.sendWs({ type: 'room:invite', targetId });
  }

  joinRoom(roomCode: string): void {
    if (!this.myProfile) {
      this.events.onSystemNotice?.('Faça login antes de entrar no mundo de um amigo.', true);
      return;
    }
    this.manualLeave = false;
    this.connect();
    this.sendWs({ type: 'room:join', roomCode: roomCode.trim().toUpperCase() });
  }

  leaveRoom(): void {
    this.manualLeave = true;
    this.sendWs({ type: 'room:leave' });
    this.resetRoomState();
  }

  kickPlayer(targetId: string): void {
    if (this.role !== 'host') return;
    this.sendWs({ type: 'room:kick', targetId });
    this.closeRtcPeer(targetId);
    this.peers.delete(targetId);
    this.emitStatus();
  }

  updateRoomSettings(nextSettings: RoomSettings): void {
    if (this.role !== 'host') return;
    this.settings = nextSettings;
    this.forEachPeer((p) => {
      p.permissions = effectivePermissionsFor(p.id, this.hostId, nextSettings);
    });
    this.sendWs({ type: 'room:settings', settings: nextSettings });
    this.broadcastPacket({ kind: 'room:settings', data: nextSettings });
    this.events.onSettingsUpdated?.(nextSettings);
  }

  private forEachPeer(fn: (p: RemotePlayerState) => void): void {
    for (const p of this.peers.values()) fn(p);
  }

  private resetRoomState(): void {
    this.role = 'offline';
    this.roomCode = null;
    this.worldName = null;
    this.hostId = null;
    this.reconnecting = false;
    this.lastRejoinRoom = null;
    this.peers.clear();
    this.seenSeq.clear();
    this.closeAllRtc();
    this.emitStatus();
  }

  private closeAllRtc(): void {
    for (const id of Array.from(this.rtcPeers.keys())) {
      this.closeRtcPeer(id);
    }
  }

  private closeRtcPeer(peerId: string): void {
    const entry = this.rtcPeers.get(peerId);
    if (!entry) return;
    try {
      entry.reliableDc?.close();
      entry.fastDc?.close();
      entry.pc.close();
    } catch {
      // ignore
    }
    this.rtcPeers.delete(peerId);
  }

  private setupRtcPeer(peerId: string, initiator: boolean): PeerConnEntry | null {
    if (typeof RTCPeerConnection === 'undefined') return null;
    this.closeRtcPeer(peerId);

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry: PeerConnEntry = { pc, reliableDc: null, fastDc: null };
    this.rtcPeers.set(peerId, entry);

    const bindChannel = (dc: RTCDataChannel, isFast: boolean) => {
      if (isFast) entry.fastDc = dc;
      else entry.reliableDc = dc;

      dc.onopen = () => this.emitStatus();
      dc.onclose = () => this.emitStatus();
      dc.onmessage = (ev) => {
        try {
          const pkt = JSON.parse(String(ev.data)) as RoomPacket;
          this.handleIncomingPacket(peerId, pkt);
        } catch {
          // ignore
        }
      };
    };

    pc.ondatachannel = (ev) => {
      bindChannel(ev.channel, ev.channel.label === 'wb-fast');
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendWs({
          type: 'rtc:signal',
          toId: peerId,
          signal: { kind: 'ice', candidate: ev.candidate },
        });
      }
    };

    if (initiator) {
      const reliable = pc.createDataChannel('wb-reliable', { ordered: true });
      const fast = pc.createDataChannel('wb-fast', { ordered: false, maxRetransmits: 0 });
      bindChannel(reliable, false);
      bindChannel(fast, true);

      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer).then(() => offer))
        .then((offer) => {
          this.sendWs({
            type: 'rtc:signal',
            toId: peerId,
            signal: { kind: 'offer', sdp: offer },
          });
        })
        .catch(() => {
          // WebSocket fallback handles delivery automatically
        });
    }

    return entry;
  }

  private async handleRtcSignal(fromId: string, signal: Record<string, unknown>): Promise<void> {
    const kind = String(signal.kind || '');
    let entry = this.rtcPeers.get(fromId);
    if (kind === 'offer') {
      if (!entry) entry = this.setupRtcPeer(fromId, false) || undefined;
      if (!entry) return;
      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp as RTCSessionDescriptionInit));
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        this.sendWs({
          type: 'rtc:signal',
          toId: fromId,
          signal: { kind: 'answer', sdp: answer },
        });
      } catch {
        // WS fallback remains active
      }
    } else if (kind === 'answer' && entry) {
      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp as RTCSessionDescriptionInit));
      } catch {
        // ignore
      }
    } else if (kind === 'ice' && entry && signal.candidate) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(signal.candidate as RTCIceCandidateInit));
      } catch {
        // ignore
      }
    }
  }

  private sendPacketToPeer(peerId: string, pkt: RoomPacket, preferFast = false): void {
    const stamped: RoomPacket = { ...pkt, seq: ++this.localSeq };
    const rtc = this.rtcPeers.get(peerId);
    const ch = preferFast ? rtc?.fastDc : rtc?.reliableDc;
    if (ch && ch.readyState === 'open') {
      try {
        ch.send(JSON.stringify(stamped));
        return;
      } catch {
        // fallback to WS
      }
    }
    this.sendWs({
      type: 'room:packet',
      toId: peerId,
      payload: stamped,
    });
  }

  broadcastPacket(pkt: RoomPacket, preferFast = false): void {
    if (!this.roomCode) return;
    const stamped: RoomPacket = { ...pkt, seq: ++this.localSeq };
    const raw = JSON.stringify(stamped);

    let missingRtc = false;
    for (const pid of this.peers.keys()) {
      const rtc = this.rtcPeers.get(pid);
      const ch = preferFast ? rtc?.fastDc : rtc?.reliableDc;
      if (ch && ch.readyState === 'open') {
        try {
          ch.send(raw);
          continue;
        } catch {
          // fallback below
        }
      }
      missingRtc = true;
      this.sendWs({ type: 'room:packet', toId: pid, payload: stamped });
    }
    if (!missingRtc && this.peers.size === 0 && this.role === 'guest' && this.hostId) {
      this.sendWs({ type: 'room:packet', toId: this.hostId, payload: stamped });
    }
  }

  sendLocalPlayerState(state: Omit<RemotePlayerState, 'id' | 'handle' | 'name' | 'profilePhoto' | 'skinDataUrl' | 'skinModel' | 'isHost' | 'permissions'>): void {
    if (!this.roomCode || !this.myProfile) return;
    this.broadcastPacket(
      {
        kind: 'player:state',
        data: {
          ...state,
          id: this.myProfile.id,
          handle: this.myProfile.handle,
          name: this.myProfile.name,
          profilePhoto: this.myProfile.profilePhoto,
          skinDataUrl: this.myProfile.skinDataUrl,
          skinModel: this.myProfile.skinModel,
          isHost: this.role === 'host',
        },
      },
      true,
    );
  }

  sendBlockEdits(edits: Array<{ x: number; y: number; z: number; id: number; s?: string | number }>): void {
    if (!this.roomCode || edits.length === 0) return;
    this.broadcastPacket({ kind: 'block:batch', data: edits });
  }

  broadcastBlockDef(block: BlockDef): void {
    if (!this.roomCode) return;
    this.broadcastPacket({ kind: 'block:reg-sync', data: block });
  }

  sendChatMessageOrCommand(text: string): void {
    if (!this.roomCode || !this.myProfile) return;
    if (this.role === 'host') {
      this.events.onHostHandleGuestChat?.(this.myProfile.id, text);
      return;
    }
    if (this.hostId) {
      this.sendPacketToPeer(this.hostId, {
        kind: 'chat:send',
        data: { text },
      });
    }
  }

  broadcastChatMessage(msg: ChatMessage): void {
    if (!this.roomCode) return;
    this.broadcastPacket({ kind: 'chat:msg', data: msg });
  }

  broadcastEnvSync(env: { timeMode?: TimeMode; weather?: WeatherMode }): void {
    if (this.role !== 'host' || !this.roomCode) return;
    this.broadcastPacket({ kind: 'env:sync', data: env });
  }

  sendForceTeleport(targetId: string, pos: { x: number; y: number; z: number; reason?: string }): void {
    if (this.role !== 'host' || !this.roomCode) return;
    this.sendPacketToPeer(targetId, { kind: 'tp:force', data: pos });
  }

  private handleWsMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');

    if (type === 'pong') {
      if (typeof msg.ts === 'number') {
        this.pingMs = Math.max(1, Math.min(9999, Date.now() - msg.ts));
        this.emitStatus();
      }
      return;
    }

    if (type === 'auth:ok') {
      if (this.lastRejoinRoom && !this.manualLeave) {
        this.sendWs({
          type: 'room:rejoin',
          roomCode: this.lastRejoinRoom.code,
          role: this.lastRejoinRoom.role,
          worldName: this.lastRejoinRoom.worldName,
          settings: this.settings,
        });
      }
      return;
    }

    if (type === 'presence:update' && msg.profile) {
      this.events.onPresenceUpdate?.(msg.profile as PublicProfile);
      return;
    }

    if (type === 'friends:updated') {
      this.events.onFriendsChanged?.();
      return;
    }

    if (type === 'friends:request' && msg.from) {
      this.events.onFriendRequest?.(msg.from as PublicProfile);
      this.events.onFriendsChanged?.();
      return;
    }

    if (type === 'room:invited' && msg.invite) {
      this.events.onInviteReceived?.(msg.invite as WorldInvite);
      return;
    }

    if (type === 'room:invite-sent') {
      this.events.onSystemNotice?.(`Convite enviado para ${String(msg.targetName || 'amigo')}!`);
      return;
    }

    if (type === 'room:opened') {
      this.role = 'host';
      this.roomCode = String(msg.roomCode || '');
      this.worldName = String(msg.worldName || this.worldName || '');
      if (msg.settings) this.settings = msg.settings as RoomSettings;
      this.reconnecting = false;
      this.lastRejoinRoom = { code: this.roomCode, role: 'host', worldName: this.worldName };
      this.emitStatus();
      return;
    }

    if (type === 'room:joined') {
      this.role = 'guest';
      this.roomCode = String(msg.roomCode || '');
      this.worldName = String(msg.worldName || '');
      this.hostId = String(msg.hostId || '');
      if (msg.settings) this.settings = msg.settings as RoomSettings;
      this.reconnecting = false;
      this.lastRejoinRoom = { code: this.roomCode, role: 'guest', worldName: this.worldName };

      const peerProfiles = (msg.peers as PublicProfile[]) || [];
      for (const prof of peerProfiles) {
        this.upsertPeerFromProfile(prof);
      }
      this.emitStatus();
      return;
    }

    if (type === 'room:rejoin-error') {
      this.events.onSystemNotice?.(String(msg.error || 'A sala expirou após a queda de conexão.'), true);
      this.resetRoomState();
      return;
    }

    if (type === 'room:join-error' || type === 'error') {
      this.events.onSystemNotice?.(String(msg.error || 'Erro de conexão.'), true);
      return;
    }

    if (type === 'room:peer-joined' && msg.profile) {
      const profile = msg.profile as PublicProfile;
      this.upsertPeerFromProfile(profile);

      // Host creates WebRTC offer and sends full authoritative world snapshot immediately
      if (this.role === 'host' && this.roomCode) {
        this.setupRtcPeer(profile.id, true);
        const snapBase = this.events.getHostSnapshot?.();
        if (snapBase) {
          const players: RemotePlayerState[] = [];
          if (this.myProfile) {
            players.push({
              ...this.myProfile,
              x: snapBase.spawn.x,
              y: snapBase.spawn.y,
              z: snapBase.spawn.z,
              yaw: 0,
              pitch: 0,
              crouching: false,
              flying: false,
              swingTime: 0,
              vx: 0,
              vy: 0,
              vz: 0,
              isHost: true,
              permissions: { ...HOST_PERMISSIONS },
            });
          }
          for (const p of this.peers.values()) {
            if (p.id !== profile.id) players.push(p);
          }
          this.sendPacketToPeer(profile.id, {
            kind: 'world:snapshot',
            data: {
              ...snapBase,
              roomCode: this.roomCode,
              settings: this.settings,
              players,
            } satisfies WorldSnapshotPayload,
          });
        }
      }
      this.events.onPeerJoined?.(profile);
      this.emitStatus();
      return;
    }

    if (type === 'room:peer-left') {
      const uid = String(msg.userId || '');
      this.closeRtcPeer(uid);
      this.peers.delete(uid);
      this.events.onPeerLeft?.(uid, String(msg.reason || 'left'));
      this.emitStatus();
      return;
    }

    if (type === 'room:closed' || type === 'room:kicked') {
      const reason = type === 'room:kicked' ? 'kicked' : String(msg.reason || 'closed');
      if (reason !== 'self') {
        this.events.onRoomClosed?.(reason);
      }
      this.resetRoomState();
      return;
    }

    if (type === 'room:settings-updated' && msg.settings) {
      this.settings = msg.settings as RoomSettings;
      this.forEachPeer((p) => {
        p.permissions = effectivePermissionsFor(p.id, this.hostId, this.settings);
      });
      this.events.onSettingsUpdated?.(this.settings);
      return;
    }

    if (type === 'room:profile-updated' && msg.profile) {
      this.upsertPeerFromProfile(msg.profile as PublicProfile);
      return;
    }

    if (type === 'rtc:signal' && msg.fromId && msg.signal) {
      void this.handleRtcSignal(String(msg.fromId), msg.signal as Record<string, unknown>);
      return;
    }

    if (type === 'room:packet' && msg.fromId && msg.payload) {
      this.handleIncomingPacket(String(msg.fromId), msg.payload as RoomPacket);
    }
  }

  private upsertPeerFromProfile(profile: PublicProfile): RemotePlayerState {
    const existing = this.peers.get(profile.id);
    const updated: RemotePlayerState = {
      id: profile.id,
      handle: profile.handle,
      name: profile.name,
      profilePhoto: profile.profilePhoto,
      skinDataUrl: profile.skinDataUrl,
      skinModel: profile.skinModel,
      x: existing?.x ?? 0,
      y: existing?.y ?? 25,
      z: existing?.z ?? 0,
      yaw: existing?.yaw ?? 0,
      pitch: existing?.pitch ?? 0,
      crouching: existing?.crouching ?? false,
      flying: existing?.flying ?? false,
      swingTime: existing?.swingTime ?? 0,
      vx: existing?.vx ?? 0,
      vy: existing?.vy ?? 0,
      vz: existing?.vz ?? 0,
      isHost: this.hostId === profile.id,
      permissions: effectivePermissionsFor(profile.id, this.hostId, this.settings),
    };
    this.peers.set(profile.id, updated);
    this.events.onRemotePlayerState?.(updated);
    return updated;
  }

  private handleIncomingPacket(fromId: string, pkt: RoomPacket): void {
    if (!pkt || typeof pkt.kind !== 'string') return;
    if (typeof pkt.seq === 'number') {
      const key = `${fromId}:${pkt.kind === 'player:state' ? 'fast' : 'rel'}`;
      const last = this.seenSeq.get(key) || 0;
      if (pkt.seq <= last) return;
      this.seenSeq.set(key, pkt.seq);
    }

    if (pkt.kind === 'world:snapshot') {
      const snap = pkt.data as WorldSnapshotPayload;
      this.settings = snap.settings;
      for (const p of snap.players) {
        if (p.id !== this.myProfile?.id) {
          this.peers.set(p.id, p);
        }
      }
      this.events.onWorldSnapshot?.(snap);
      return;
    }

    if (pkt.kind === 'player:state') {
      const st = pkt.data as RemotePlayerState;
      if (!st || st.id === this.myProfile?.id) return;
      const prev = this.peers.get(st.id);
      const merged: RemotePlayerState = {
        ...prev,
        ...st,
        id: fromId,
        isHost: fromId === this.hostId,
        permissions: effectivePermissionsFor(fromId, this.hostId, this.settings),
      };
      this.peers.set(fromId, merged);
      this.events.onRemotePlayerState?.(merged);
      return;
    }

    if (pkt.kind === 'profile:sync') {
      const prof = pkt.data as PublicProfile;
      if (prof && fromId !== this.myProfile?.id) {
        this.upsertPeerFromProfile({ ...prof, id: fromId });
      }
      return;
    }

    if (pkt.kind === 'block:batch') {
      const edits = pkt.data as Array<{ x: number; y: number; z: number; id: number; s?: string | number }>;
      if (!Array.isArray(edits) || edits.length === 0) return;

      if (this.role === 'host') {
        const ok = this.events.onHostValidateBlockEdits ? this.events.onHostValidateBlockEdits(fromId, edits) : true;
        if (!ok) {
          this.sendPacketToPeer(fromId, {
            kind: 'system:notice',
            data: { text: 'Você não tem permissão do anfitrião para alterar blocos neste mapa.', isError: true },
          });
          return;
        }
        // Re-broadcast validated block edits to all OTHER guests
        for (const pid of this.peers.keys()) {
          if (pid !== fromId) {
            this.sendPacketToPeer(pid, { kind: 'block:batch', data: edits });
          }
        }
      }
      this.events.onRemoteBlockEdit?.(edits);
      return;
    }

    if (pkt.kind === 'block:reg-sync') {
      const def = pkt.data as BlockDef;
      if (!def || typeof def.id !== 'number') return;
      if (this.role === 'host') {
        for (const pid of this.peers.keys()) {
          if (pid !== fromId) {
            this.sendPacketToPeer(pid, { kind: 'block:reg-sync', data: def });
          }
        }
      }
      this.events.onRemoteBlockDef?.(def);
      return;
    }

    if (pkt.kind === 'chat:send') {
      if (this.role === 'host') {
        const text = String((pkt.data as { text?: string })?.text || '');
        this.events.onHostHandleGuestChat?.(fromId, text);
      }
      return;
    }

    if (pkt.kind === 'chat:msg') {
      this.events.onChatMessage?.(pkt.data as ChatMessage);
      return;
    }

    if (pkt.kind === 'env:sync') {
      this.events.onEnvSync?.(pkt.data as { timeMode?: TimeMode; weather?: WeatherMode });
      return;
    }

    if (pkt.kind === 'tp:force') {
      this.events.onForceTeleport?.(pkt.data as { x: number; y: number; z: number; reason?: string });
      return;
    }

    if (pkt.kind === 'room:settings') {
      this.settings = pkt.data as RoomSettings;
      this.forEachPeer((p) => {
        p.permissions = effectivePermissionsFor(p.id, this.hostId, this.settings);
      });
      this.events.onSettingsUpdated?.(this.settings);
      return;
    }

    if (pkt.kind === 'system:notice') {
      const n = pkt.data as { text?: string; isError?: boolean };
      if (n.text) this.events.onSystemNotice?.(n.text, Boolean(n.isError));
    }
  }
}
