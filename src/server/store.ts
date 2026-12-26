/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PublicProfile, SkinArmModel } from '../types/game.ts';

export interface StoredUserRecord {
  id: string;
  handle: string;
  name: string;
  bio: string;
  profilePhoto: string;
  skinDataUrl: string;
  skinModel: SkinArmModel;
  passwordSalt: string;
  passwordHash: string;
  friends: string[];
  incomingRequests: Array<{ fromId: string; createdAt: number }>;
  outgoingRequests: Array<{ toId: string; createdAt: number }>;
  createdAt: number;
  updatedAt: number;
}

interface PersistedDb {
  users: Record<string, StoredUserRecord>;
  handleIndex: Record<string, string>;
  sessions: Record<string, { userId: string; createdAt: number }>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'worldblock-accounts.json');

const ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function normalizeHandle(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

export function isValidHandle(handle: string): boolean {
  return /^[a-z0-9_]{3,20}$/.test(handle);
}

export function isValidImageDataUrl(url: string, maxLen = 1_800_000): boolean {
  if (!url) return true;
  if (url.length > maxLen) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(url);
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function verifyPassword(password: string, saltHex: string, expectedHashHex: string): boolean {
  const derived = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface PresenceInfo {
  online: boolean;
  inWorldName: string | null;
  roomCode: string | null;
}

export class AccountStore {
  private db: PersistedDb = {
    users: {},
    handleIndex: {},
    sessions: {},
  };

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      ensureDir(DATA_DIR);
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedDb>;
        if (parsed && typeof parsed === 'object') {
          this.db = {
            users: parsed.users || {},
            handleIndex: parsed.handleIndex || {},
            sessions: parsed.sessions || {},
          };
        }
      }
    } catch {
      this.db = { users: {}, handleIndex: {}, sessions: {} };
    }
  }

  private save(): void {
    ensureDir(DATA_DIR);
    const tmp = `${DB_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  }

  private generateUniqueId(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      const bytes = crypto.randomBytes(6);
      let code = 'WB-';
      for (let i = 0; i < 6; i++) {
        code += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
      }
      if (!this.db.users[code]) return code;
    }
    return `WB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }

  toPublicProfile(user: StoredUserRecord, presence?: PresenceInfo): PublicProfile {
    return {
      id: user.id,
      handle: user.handle,
      name: user.name,
      bio: user.bio || '',
      profilePhoto: user.profilePhoto || '',
      skinDataUrl: user.skinDataUrl || '',
      skinModel: user.skinModel === 'slim' ? 'slim' : 'classic',
      online: presence?.online ?? false,
      inWorldName: presence?.inWorldName ?? null,
      roomCode: presence?.roomCode ?? null,
    };
  }

  getUserById(id: string): StoredUserRecord | null {
    const key = String(id || '').trim().toUpperCase();
    return this.db.users[key] || null;
  }

  findUserByIdentifier(identifier: string): StoredUserRecord | null {
    const raw = String(identifier || '').trim();
    if (!raw) return null;
    const upper = raw.toUpperCase();
    if (this.db.users[upper]) return this.db.users[upper];
    const h = normalizeHandle(raw);
    const uid = this.db.handleIndex[h];
    return uid ? this.db.users[uid] || null : null;
  }

  register(input: {
    name: string;
    handle: string;
    password: string;
    profilePhoto?: string;
    skinDataUrl?: string;
    skinModel?: SkinArmModel;
  }): { token: string; user: StoredUserRecord } {
    const name = String(input.name || '').trim().slice(0, 28);
    const handle = normalizeHandle(input.handle);
    const password = String(input.password || '');

    if (name.length < 2) {
      throw new Error('O nome de exibição precisa ter pelo menos 2 caracteres.');
    }
    if (!isValidHandle(handle)) {
      throw new Error('O @ precisa ter 3 a 20 caracteres (apenas letras minúsculas, números ou _).');
    }
    if (this.db.handleIndex[handle]) {
      throw new Error(`O @${handle} já está em uso. Escolha outro @ único.`);
    }
    if (password.length < 4 || password.length > 128) {
      throw new Error('A senha precisa ter entre 4 e 128 caracteres.');
    }
    const profilePhoto = String(input.profilePhoto || '');
    const skinDataUrl = String(input.skinDataUrl || '');
    if (!isValidImageDataUrl(profilePhoto) || !isValidImageDataUrl(skinDataUrl)) {
      throw new Error('Imagem inválida ou acima do tamanho permitido.');
    }

    const id = this.generateUniqueId();
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);
    const now = Date.now();

    const user: StoredUserRecord = {
      id,
      handle,
      name,
      bio: 'Explorador de World Block',
      profilePhoto,
      skinDataUrl,
      skinModel: input.skinModel === 'slim' ? 'slim' : 'classic',
      passwordSalt: salt,
      passwordHash,
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      createdAt: now,
      updatedAt: now,
    };

    this.db.users[id] = user;
    this.db.handleIndex[handle] = id;

    const token = crypto.randomBytes(32).toString('hex');
    this.db.sessions[token] = { userId: id, createdAt: now };
    this.save();

    return { token, user };
  }

  login(identifier: string, password: string): { token: string; user: StoredUserRecord } {
    const user = this.findUserByIdentifier(identifier);
    if (!user || !verifyPassword(String(password || ''), user.passwordSalt, user.passwordHash)) {
      throw new Error('Conta ou senha inválida.');
    }
    const token = crypto.randomBytes(32).toString('hex');
    this.db.sessions[token] = { userId: user.id, createdAt: Date.now() };
    this.save();
    return { token, user };
  }

  getUserByToken(token: string | null | undefined): StoredUserRecord | null {
    if (!token) return null;
    const sess = this.db.sessions[token];
    if (!sess) return null;
    return this.db.users[sess.userId] || null;
  }

  logout(token: string | null | undefined): void {
    if (!token) return;
    if (this.db.sessions[token]) {
      delete this.db.sessions[token];
      this.save();
    }
  }

  updateProfile(
    userId: string,
    patch: {
      name?: string;
      bio?: string;
      profilePhoto?: string;
      skinDataUrl?: string;
      skinModel?: SkinArmModel;
    },
  ): StoredUserRecord {
    const user = this.db.users[userId];
    if (!user) throw new Error('Conta não encontrada.');

    if (patch.name !== undefined) {
      const cleanName = String(patch.name).trim().slice(0, 28);
      if (cleanName.length < 2) throw new Error('Nome precisa ter pelo menos 2 caracteres.');
      user.name = cleanName;
    }
    if (patch.bio !== undefined) {
      user.bio = String(patch.bio).trim().slice(0, 140);
    }
    if (patch.profilePhoto !== undefined) {
      if (!isValidImageDataUrl(patch.profilePhoto)) throw new Error('Foto de perfil inválida.');
      user.profilePhoto = patch.profilePhoto;
    }
    if (patch.skinDataUrl !== undefined) {
      if (!isValidImageDataUrl(patch.skinDataUrl)) throw new Error('Imagem de skin inválida.');
      user.skinDataUrl = patch.skinDataUrl;
    }
    if (patch.skinModel !== undefined) {
      user.skinModel = patch.skinModel === 'slim' ? 'slim' : 'classic';
    }
    user.updatedAt = Date.now();
    this.save();
    return user;
  }

  searchUsers(query: string, excludeUserId: string, getPresence: (uid: string) => PresenceInfo): PublicProfile[] {
    const raw = String(query || '').trim();
    const qUpper = raw.toUpperCase();
    const qLower = normalizeHandle(raw);
    const out: PublicProfile[] = [];

    for (const user of Object.values(this.db.users)) {
      if (user.id === excludeUserId) continue;
      if (!raw) {
        out.push(this.toPublicProfile(user, getPresence(user.id)));
      } else if (
        user.id.includes(qUpper) ||
        user.handle.includes(qLower) ||
        user.name.toLowerCase().includes(raw.toLowerCase())
      ) {
        out.push(this.toPublicProfile(user, getPresence(user.id)));
      }
      if (out.length >= 25) break;
    }
    return out;
  }

  sendFriendRequest(fromId: string, targetIdentifier: string): { status: 'accepted' | 'pending'; target: StoredUserRecord } {
    const from = this.db.users[fromId];
    const target = this.findUserByIdentifier(targetIdentifier);
    if (!from) throw new Error('Sessão inválida.');
    if (!target) throw new Error('Jogador não encontrado pelo ID ou @.');
    if (target.id === from.id) throw new Error('Você não pode adicionar a si mesmo.');
    if (from.friends.includes(target.id)) throw new Error('Esse jogador já está na sua lista de amigos.');

    // If target already sent us a request, auto-accept!
    const existingIncoming = from.incomingRequests.find((r) => r.fromId === target.id);
    if (existingIncoming) {
      this.respondFriendRequest(from.id, target.id, true);
      return { status: 'accepted', target };
    }

    if (from.outgoingRequests.some((r) => r.toId === target.id)) {
      throw new Error('Pedido de amizade já enviado.');
    }

    const now = Date.now();
    from.outgoingRequests.push({ toId: target.id, createdAt: now });
    target.incomingRequests.push({ fromId: from.id, createdAt: now });
    this.save();
    return { status: 'pending', target };
  }

  respondFriendRequest(userId: string, fromId: string, accept: boolean): void {
    const user = this.db.users[userId];
    const other = this.db.users[fromId];
    if (!user) throw new Error('Sessão inválida.');

    user.incomingRequests = user.incomingRequests.filter((r) => r.fromId !== fromId);
    if (other) {
      other.outgoingRequests = other.outgoingRequests.filter((r) => r.toId !== userId);
    }

    if (accept && other) {
      if (!user.friends.includes(other.id)) user.friends.push(other.id);
      if (!other.friends.includes(user.id)) other.friends.push(user.id);
    }
    this.save();
  }

  removeFriend(userId: string, friendId: string): void {
    const user = this.db.users[userId];
    const other = this.db.users[friendId];
    if (!user) throw new Error('Sessão inválida.');
    user.friends = user.friends.filter((id) => id !== friendId);
    if (other) {
      other.friends = other.friends.filter((id) => id !== userId);
    }
    this.save();
  }
}
