/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { AccountStore } from './src/server/store.ts';
import type { PresenceInfo } from './src/server/store.ts';
import type { RoomSettings } from './src/types/game.ts';
import { DEFAULT_PERMISSIONS } from './src/types/game.ts';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_COOKIE = 'wb_session';

interface LiveRoom {
  code: string;
  hostId: string;
  worldName: string;
  maxPlayers: number;
  settings: RoomSettings;
  peers: Set<string>;
}

const store = new AccountStore();
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Live WebSocket presence & P2P signaling state
const userSockets = new Map<string, Set<WebSocket>>();
const socketUser = new Map<WebSocket, string>();
const rooms = new Map<string, LiveRoom>();
const userRoom = new Map<string, string>(); // userId -> roomCode
const disconnectGraceTimers = new Map<string, ReturnType<typeof setTimeout>>();
let standaloneBuildPromise: Promise<string> | null = null;

function getPresence(userId: string): PresenceInfo {
  const sockets = userSockets.get(userId);
  const online = Boolean(sockets && sockets.size > 0);
  const rc = userRoom.get(userId) || null;
  const room = rc ? rooms.get(rc) : undefined;
  return {
    online,
    inWorldName: room ? room.worldName : null,
    roomCode: room ? room.code : null,
  };
}

function sendToUser(userId: string, msg: Record<string, unknown>): void {
  const set = userSockets.get(userId);
  if (!set || set.size === 0) return;
  const raw = JSON.stringify(msg);
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(raw);
    }
  }
}

function notifyFriendsPresence(userId: string): void {
  const user = store.getUserById(userId);
  if (!user) return;
  const profile = store.toPublicProfile(user, getPresence(userId));
  for (const fid of user.friends) {
    sendToUser(fid, { type: 'presence:update', profile });
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function extractToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE] || null;
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${60 * 60 * 24 * 30}`,
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function requireCustomHeader(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD') {
    next();
    return;
  }
  if (req.headers['x-requested-with'] !== 'WorldBlock') {
    res.status(403).json({ error: 'Requisição bloqueada: cabeçalho de segurança ausente.' });
    return;
  }
  next();
}

app.use('/api', requireCustomHeader);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, onlineUsers: userSockets.size });
});

async function ensureStandaloneBundle(): Promise<string> {
  const standalonePath = path.resolve(process.cwd(), 'dist', 'world-block-completo.html');
  const scriptPath = path.resolve(process.cwd(), 'scripts', 'build-standalone.mjs');
  let needsBuild = !fs.existsSync(standalonePath);
  if (!needsBuild) {
    try {
      const outMtime = fs.statSync(standalonePath).mtimeMs;
      const watchFiles = [
        path.resolve(process.cwd(), 'src', 'App.tsx'),
        path.resolve(process.cwd(), 'src', 'engine', 'WorldEngine.ts'),
        path.resolve(process.cwd(), 'index.html'),
        scriptPath,
      ];
      for (const wf of watchFiles) {
        if (fs.existsSync(wf) && fs.statSync(wf).mtimeMs > outMtime) {
          needsBuild = true;
          break;
        }
      }
    } catch {
      needsBuild = true;
    }
  }
  if (!needsBuild) return standalonePath;
  if (!standaloneBuildPromise) {
    standaloneBuildPromise = execFileAsync(process.execPath, [scriptPath], { cwd: process.cwd() })
      .then(() => standalonePath)
      .finally(() => {
        standaloneBuildPromise = null;
      });
  }
  return standaloneBuildPromise;
}

app.get('/api/download-game', async (_req, res) => {
  try {
    const filePath = await ensureStandaloneBundle();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="world-block-completo.html"');
    res.sendFile(filePath);
  } catch (err) {
    console.error('Standalone export failed:', err);
    res.status(500).json({ error: 'Falha ao gerar o arquivo HTML completo do jogo.' });
  }
});

app.post('/api/auth/register', (req, res) => {
  try {
    const body = req.body || {};
    const { token, user } = store.register({
      name: String(body.name || ''),
      handle: String(body.handle || ''),
      password: String(body.password || ''),
      profilePhoto: typeof body.profilePhoto === 'string' ? body.profilePhoto : '',
      skinDataUrl: typeof body.skinDataUrl === 'string' ? body.skinDataUrl : '',
      skinModel: body.skinModel === 'slim' ? 'slim' : 'classic',
    });
    setSessionCookie(req, res, token);
    res.json({
      token,
      profile: store.toPublicProfile(user, getPresence(user.id)),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao criar conta.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const body = req.body || {};
    const { token, user } = store.login(String(body.identifier || ''), String(body.password || ''));
    setSessionCookie(req, res, token);
    res.json({
      token,
      profile: store.toPublicProfile(user, getPresence(user.id)),
    });
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'Credenciais inválidas.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractToken(req);
  store.logout(token);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const token = extractToken(req);
  const user = store.getUserByToken(token);
  if (!user) {
    res.json({ authenticated: false, profile: null });
    return;
  }
  res.json({
    authenticated: true,
    token,
    profile: store.toPublicProfile(user, getPresence(user.id)),
  });
});

app.put('/api/profile', (req, res) => {
  const user = store.getUserByToken(extractToken(req));
  if (!user) {
    res.status(401).json({ error: 'Faça login para editar seu perfil.' });
    return;
  }
  const body = req.body || {};
  if ('handle' in body || 'id' in body) {
    res.status(400).json({ error: 'O ID e o @ da conta são permanentes e não podem ser modificados.' });
    return;
  }
  try {
    const updated = store.updateProfile(user.id, {
      name: typeof body.name === 'string' ? body.name : undefined,
      bio: typeof body.bio === 'string' ? body.bio : undefined,
      profilePhoto: typeof body.profilePhoto === 'string' ? body.profilePhoto : undefined,
      skinDataUrl: typeof body.skinDataUrl === 'string' ? body.skinDataUrl : undefined,
      skinModel: body.skinModel === 'slim' || body.skinModel === 'classic' ? body.skinModel : undefined,
    });
    const profile = store.toPublicProfile(updated, getPresence(updated.id));

    // Propagate instantly to friends and any players in the same multiplayer room
    notifyFriendsPresence(updated.id);
    const rc = userRoom.get(updated.id);
    if (rc) {
      const room = rooms.get(rc);
      if (room) {
        for (const pid of room.peers) {
          if (pid !== updated.id) {
            sendToUser(pid, { type: 'room:profile-updated', profile });
          }
        }
      }
    }

    res.json({ profile });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao atualizar perfil.' });
  }
});

app.get('/api/friends', (req, res) => {
  const user = store.getUserByToken(extractToken(req));
  if (!user) {
    res.status(401).json({ error: 'Faça login para gerenciar amigos.' });
    return;
  }

  const friends = user.friends
    .map((fid) => store.getUserById(fid))
    .filter((u): u is NonNullable<typeof u> => Boolean(u))
    .map((u) => store.toPublicProfile(u, getPresence(u.id)));

  const incomingRequests = user.incomingRequests
    .map((r) => {
      const from = store.getUserById(r.fromId);
      if (!from) return null;
      return { from: store.toPublicProfile(from, getPresence(from.id)), createdAt: r.createdAt };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const outgoingRequests = user.outgoingRequests
    .map((r) => {
      const to = store.getUserById(r.toId);
      if (!to) return null;
      return { to: store.toPublicProfile(to, getPresence(to.id)), createdAt: r.createdAt };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  res.json({ friends, incomingRequests, outgoingRequests });
});

app.get('/api/friends/search', (req, res) => {
  const user = store.getUserByToken(extractToken(req));
  if (!user) {
    res.status(401).json({ error: 'Faça login para buscar jogadores.' });
    return;
  }
  const q = String(req.query.q || '');
  const results = store.searchUsers(q, user.id, getPresence);
  res.json({ results });
});

app.post('/api/friends/request', (req, res) => {
  const user = store.getUserByToken(extractToken(req));
  if (!user) {
    res.status(401).json({ error: 'Faça login para enviar pedidos.' });
    return;
  }
  try {
    const targetIdentifier = String((req.body || {}).target || '');
    const { status, target } = store.sendFriendRequest(user.id, targetIdentifier);
    const fromProfile = store.toPublicProfile(user, getPresence(user.id));

    if (status === 'accepted') {
      sendToUser(target.id, { type: 'friends:updated' });
      sendToUser(user.id, { type: 'friends:updated' });
    } else {
      sendToUser(target.id, { type: 'friends:request', from: fromProfile });
    }
    res.json({ status, target: store.toPublicProfile(target, getPresence(target.id)) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao enviar pedido.' });
  }
});

app.post('/api/friends/respond', (req, res) => {
  const user = store.getUserByToken(extractToken(req));
  if (!user) {
    res.status(401).json({ error: 'Faça login para responder.' });
    return;
  }
  try {
    const body = req.body || {};
    const fromId = String(body.fromId || '').trim().toUpperCase();
    const accept = Boolean(body.accept);
    store.respondFriendRequest(user.id, fromId, accept);
    sendToUser(fromId, { type: 'friends:updated' });
    sendToUser(user.id, { type: 'friends:updated' });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao responder.' });
  }
});

app.delete('/api/friends/:friendId', (req, res) => {
  const user = store.getUserByToken(extractToken(req));
  if (!user) {
    res.status(401).json({ error: 'Faça login para remover amigo.' });
    return;
  }
  const friendId = String(req.params.friendId || '').trim().toUpperCase();
  store.removeFriend(user.id, friendId);
  sendToUser(friendId, { type: 'friends:updated' });
  sendToUser(user.id, { type: 'friends:updated' });
  res.json({ ok: true });
});

function createRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 40; i++) {
    const b = crypto.randomBytes(6);
    let code = '';
    for (let j = 0; j < 6; j++) code += chars[b[j] % chars.length];
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function removeUserFromRoom(userId: string, reason = 'left'): void {
  const rc = userRoom.get(userId);
  if (!rc) return;
  const room = rooms.get(rc);
  userRoom.delete(userId);
  if (!room) return;

  if (room.hostId === userId) {
    // Host closed or disconnected -> close room for all peers
    for (const pid of room.peers) {
      if (pid !== userId) {
        userRoom.delete(pid);
        sendToUser(pid, { type: 'room:closed', roomCode: rc, reason });
        notifyFriendsPresence(pid);
      }
    }
    rooms.delete(rc);
  } else {
    room.peers.delete(userId);
    for (const pid of room.peers) {
      sendToUser(pid, { type: 'room:peer-left', roomCode: rc, userId, reason });
    }
  }
  notifyFriendsPresence(userId);
}

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/ws', 'http://localhost');
  const queryToken = url.searchParams.get('token');
  const cookies = parseCookies(req.headers.cookie);
  const initialToken = queryToken || cookies[SESSION_COOKIE] || null;

  const bindUser = (token: string | null) => {
    const user = store.getUserByToken(token);
    if (!user) return null;

    const prevId = socketUser.get(ws);
    if (prevId && prevId !== user.id) {
      userSockets.get(prevId)?.delete(ws);
    }

    const pendingTimer = disconnectGraceTimers.get(user.id);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      disconnectGraceTimers.delete(user.id);
    }

    socketUser.set(ws, user.id);
    if (!userSockets.has(user.id)) userSockets.set(user.id, new Set());
    userSockets.get(user.id)!.add(ws);

    const profile = store.toPublicProfile(user, getPresence(user.id));
    ws.send(JSON.stringify({ type: 'auth:ok', profile }));
    notifyFriendsPresence(user.id);
    return user;
  };

  if (initialToken) {
    bindUser(initialToken);
  }

  ws.on('message', (rawBuf) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(rawBuf));
    } catch {
      return;
    }

    const type = String(msg.type || '');
    if (type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', ts: typeof msg.ts === 'number' ? msg.ts : Date.now(), t: Date.now() }));
      return;
    }

    if (type === 'auth') {
      const user = bindUser(typeof msg.token === 'string' ? msg.token : null);
      if (!user) {
        ws.send(JSON.stringify({ type: 'auth:error', error: 'Sessão inválida.' }));
      }
      return;
    }

    const uid = socketUser.get(ws);
    if (!uid) {
      ws.send(JSON.stringify({ type: 'error', error: 'Faça login primeiro.' }));
      return;
    }
    const me = store.getUserById(uid);
    if (!me) return;

    if (type === 'room:open') {
      const prevCode = userRoom.get(uid);
      if (prevCode) {
        const existing = rooms.get(prevCode);
        if (existing && existing.hostId === uid) {
          existing.worldName = String(msg.worldName || existing.worldName).slice(0, 48);
          if (msg.settings && typeof msg.settings === 'object') {
            existing.settings = msg.settings as RoomSettings;
          }
          ws.send(JSON.stringify({ type: 'room:opened', roomCode: existing.code, worldName: existing.worldName, settings: existing.settings }));
          notifyFriendsPresence(uid);
          return;
        }
        removeUserFromRoom(uid);
      }

      const code = createRoomCode();
      const worldName = String(msg.worldName || 'Meu Mundo').slice(0, 48);
      const settings: RoomSettings = (msg.settings && typeof msg.settings === 'object')
        ? (msg.settings as RoomSettings)
        : {
            allowCheats: true,
            maxPlayers: 8,
            defaultPermissions: { ...DEFAULT_PERMISSIONS },
            playerOverrides: {},
          };
      const room: LiveRoom = {
        code,
        hostId: uid,
        worldName,
        maxPlayers: Math.max(2, Math.min(16, Number(settings.maxPlayers) || 8)),
        settings,
        peers: new Set([uid]),
      };
      rooms.set(code, room);
      userRoom.set(uid, code);
      ws.send(JSON.stringify({ type: 'room:opened', roomCode: code, worldName, settings }));
      notifyFriendsPresence(uid);
      return;
    }

    if (type === 'room:close') {
      removeUserFromRoom(uid, 'closed');
      ws.send(JSON.stringify({ type: 'room:closed', reason: 'self' }));
      return;
    }

    if (type === 'room:invite') {
      const rc = userRoom.get(uid);
      const room = rc ? rooms.get(rc) : undefined;
      if (!room || room.hostId !== uid) {
        ws.send(JSON.stringify({ type: 'error', error: 'Abra seu mundo online antes de convidar amigos.' }));
        return;
      }
      const target = store.findUserByIdentifier(String(msg.targetId || ''));
      if (!target) {
        ws.send(JSON.stringify({ type: 'error', error: 'Jogador não encontrado para convidar.' }));
        return;
      }
      const targetOnline = (userSockets.get(target.id)?.size || 0) > 0;
      if (!targetOnline) {
        ws.send(JSON.stringify({ type: 'error', error: `${target.name} está offline no momento.` }));
        return;
      }
      sendToUser(target.id, {
        type: 'room:invited',
        invite: {
          id: crypto.randomBytes(6).toString('hex'),
          roomCode: room.code,
          worldName: room.worldName,
          host: store.toPublicProfile(me, getPresence(uid)),
          createdAt: Date.now(),
        },
      });
      ws.send(JSON.stringify({ type: 'room:invite-sent', targetName: target.name, targetId: target.id }));
      return;
    }

    if (type === 'room:join') {
      const rc = String(msg.roomCode || '').trim().toUpperCase();
      const room = rooms.get(rc);
      if (!room) {
        ws.send(JSON.stringify({ type: 'room:join-error', error: 'Sala não encontrada ou o anfitrião já fechou o mundo.' }));
        return;
      }
      if (room.hostId === uid) {
        ws.send(JSON.stringify({ type: 'room:join-error', error: 'Você já é o anfitrião desta sala.' }));
        return;
      }
      if (room.peers.size >= room.maxPlayers && !room.peers.has(uid)) {
        ws.send(JSON.stringify({ type: 'room:join-error', error: 'A sala está lotada.' }));
        return;
      }

      const prevRc = userRoom.get(uid);
      if (prevRc && prevRc !== rc) {
        removeUserFromRoom(uid);
      }

      room.peers.add(uid);
      userRoom.set(uid, rc);

      const hostUser = store.getUserById(room.hostId);
      const guestProfile = store.toPublicProfile(me, getPresence(uid));
      const peerProfiles = Array.from(room.peers)
        .filter((pid) => pid !== uid)
        .map((pid) => {
          const pu = store.getUserById(pid);
          return pu ? store.toPublicProfile(pu, getPresence(pid)) : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      ws.send(JSON.stringify({
        type: 'room:joined',
        roomCode: rc,
        worldName: room.worldName,
        hostId: room.hostId,
        hostProfile: hostUser ? store.toPublicProfile(hostUser, getPresence(room.hostId)) : null,
        settings: room.settings,
        peers: peerProfiles,
      }));

      for (const pid of room.peers) {
        if (pid !== uid) {
          sendToUser(pid, {
            type: 'room:peer-joined',
            roomCode: rc,
            profile: guestProfile,
          });
        }
      }
      notifyFriendsPresence(uid);
      return;
    }

    if (type === 'room:leave') {
      removeUserFromRoom(uid, 'left');
      return;
    }

    if (type === 'room:rejoin') {
      const rc = String(msg.roomCode || '').trim().toUpperCase();
      if (!rc) {
        ws.send(JSON.stringify({ type: 'room:rejoin-error', error: 'Código de sala inválido.' }));
        return;
      }
      const existing = rooms.get(rc);
      if (existing) {
        if (existing.hostId === uid) {
          userRoom.set(uid, rc);
          ws.send(JSON.stringify({ type: 'room:opened', roomCode: existing.code, worldName: existing.worldName, settings: existing.settings }));
          notifyFriendsPresence(uid);
          return;
        }
        if (!existing.peers.has(uid) && existing.peers.size >= existing.maxPlayers) {
          ws.send(JSON.stringify({ type: 'room:rejoin-error', error: 'A sala está lotada.' }));
          return;
        }
        existing.peers.add(uid);
        userRoom.set(uid, rc);
        const hostUser = store.getUserById(existing.hostId);
        const guestProfile = store.toPublicProfile(me, getPresence(uid));
        const peerProfiles = Array.from(existing.peers)
          .filter((pid) => pid !== uid)
          .map((pid) => {
            const pu = store.getUserById(pid);
            return pu ? store.toPublicProfile(pu, getPresence(pid)) : null;
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        ws.send(JSON.stringify({
          type: 'room:joined',
          roomCode: rc,
          worldName: existing.worldName,
          hostId: existing.hostId,
          hostProfile: hostUser ? store.toPublicProfile(hostUser, getPresence(existing.hostId)) : null,
          settings: existing.settings,
          peers: peerProfiles,
        }));
        for (const pid of existing.peers) {
          if (pid !== uid) {
            sendToUser(pid, {
              type: 'room:peer-joined',
              roomCode: rc,
              profile: guestProfile,
            });
          }
        }
        notifyFriendsPresence(uid);
        return;
      }

      if (msg.role === 'host') {
        const worldName = String(msg.worldName || 'Meu Mundo').slice(0, 48);
        const settings: RoomSettings = (msg.settings && typeof msg.settings === 'object')
          ? (msg.settings as RoomSettings)
          : {
              allowCheats: true,
              maxPlayers: 8,
              defaultPermissions: { ...DEFAULT_PERMISSIONS },
              playerOverrides: {},
            };
        const room: LiveRoom = {
          code: rc,
          hostId: uid,
          worldName,
          maxPlayers: Math.max(2, Math.min(16, Number(settings.maxPlayers) || 8)),
          settings,
          peers: new Set([uid]),
        };
        rooms.set(rc, room);
        userRoom.set(uid, rc);
        ws.send(JSON.stringify({ type: 'room:opened', roomCode: rc, worldName, settings }));
        notifyFriendsPresence(uid);
        return;
      }

      ws.send(JSON.stringify({ type: 'room:rejoin-error', error: 'A sala expirou ou foi fechada pelo anfitrião.' }));
      return;
    }

    if (type === 'room:kick') {
      const rc = userRoom.get(uid);
      const room = rc ? rooms.get(rc) : undefined;
      if (!room || room.hostId !== uid) return;
      const targetId = String(msg.targetId || '').trim().toUpperCase();
      if (!targetId || targetId === uid || !room.peers.has(targetId)) return;
      room.peers.delete(targetId);
      userRoom.delete(targetId);
      sendToUser(targetId, { type: 'room:kicked', roomCode: rc });
      for (const pid of room.peers) {
        sendToUser(pid, { type: 'room:peer-left', roomCode: rc, userId: targetId, reason: 'kicked' });
      }
      notifyFriendsPresence(targetId);
      return;
    }

    if (type === 'room:settings') {
      const rc = userRoom.get(uid);
      const room = rc ? rooms.get(rc) : undefined;
      if (!room || room.hostId !== uid) return;
      if (msg.settings && typeof msg.settings === 'object') {
        room.settings = msg.settings as RoomSettings;
        for (const pid of room.peers) {
          if (pid !== uid) {
            sendToUser(pid, { type: 'room:settings-updated', settings: room.settings });
          }
        }
      }
      return;
    }

    if (type === 'rtc:signal') {
      const rc = userRoom.get(uid);
      const room = rc ? rooms.get(rc) : undefined;
      if (!room) return;
      const toId = String(msg.toId || '').trim().toUpperCase();
      if (!toId || !room.peers.has(toId)) return;
      sendToUser(toId, {
        type: 'rtc:signal',
        fromId: uid,
        signal: msg.signal,
      });
      return;
    }

    if (type === 'room:packet') {
      const rc = userRoom.get(uid);
      const room = rc ? rooms.get(rc) : undefined;
      if (!room) return;
      const toId = typeof msg.toId === 'string' && msg.toId ? msg.toId.trim().toUpperCase() : null;
      const packet = {
        type: 'room:packet',
        fromId: uid,
        payload: msg.payload,
      };
      if (toId) {
        if (room.peers.has(toId)) {
          sendToUser(toId, packet);
        }
      } else {
        for (const pid of room.peers) {
          if (pid !== uid) {
            sendToUser(pid, packet);
          }
        }
      }
    }
  });

  ws.on('close', () => {
    const uid = socketUser.get(ws);
    socketUser.delete(ws);
    if (!uid) return;
    const set = userSockets.get(uid);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        userSockets.delete(uid);
        const existingTimer = disconnectGraceTimers.get(uid);
        if (existingTimer) clearTimeout(existingTimer);
        const timer = setTimeout(() => {
          disconnectGraceTimers.delete(uid);
          if ((userSockets.get(uid)?.size || 0) === 0) {
            removeUserFromRoom(uid, 'disconnect');
            notifyFriendsPresence(uid);
          }
        }, 10000);
        disconnectGraceTimers.set(uid, timer);
      }
    }
  });
});

server.on('upgrade', (request, socket, head) => {
  const pathname = new URL(request.url || '/', 'http://localhost').pathname;
  if (pathname === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  } else if (IS_PROD) {
    socket.destroy();
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`World Block Java Edition server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
