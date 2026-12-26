/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FriendRequestItem, PublicProfile, SkinArmModel } from '../types/game.ts';
import { isStandaloneProtocol } from '../game/physics.ts';

let memoryAuthToken: string | null = null;

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token || null;
}

export interface RecentAccountSummary {
  id: string;
  handle: string;
  name: string;
  profilePhoto: string;
  skinDataUrl: string;
  skinModel: SkinArmModel;
  lastUsedAt: number;
}

const RECENT_ACCOUNTS_KEY = 'wb_recent_accounts_v1';

export function getRecentAccounts(): RecentAccountSummary[] {
  try {
    const raw = localStorage.getItem(RECENT_ACCOUNTS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as RecentAccountSummary[];
    return Array.isArray(list) ? list.filter((a) => a && a.id && a.handle) : [];
  } catch {
    return [];
  }
}

export function rememberAccount(profile: PublicProfile): void {
  try {
    const list = getRecentAccounts().filter((a) => a.id !== profile.id);
    list.unshift({
      id: profile.id,
      handle: profile.handle,
      name: profile.name,
      profilePhoto: profile.profilePhoto,
      skinDataUrl: profile.skinDataUrl,
      skinModel: profile.skinModel,
      lastUsedAt: Date.now(),
    });
    localStorage.setItem(RECENT_ACCOUNTS_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    // ignore storage errors
  }
}

export function forgetRecentAccount(id: string): void {
  try {
    const list = getRecentAccounts().filter((a) => a.id !== id);
    localStorage.setItem(RECENT_ACCOUNTS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  if (isStandaloneProtocol()) {
    throw new Error('Modo offline (arquivo HTML local): contas e servidor online exigem conexão com o servidor.');
  }
  const headers: Record<string, string> = {
    'X-Requested-With': 'WorldBlock',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Erro na requisição (${res.status})`);
  }
  return data;
}

export async function registerAccount(input: {
  name: string;
  handle: string;
  password: string;
  profilePhoto?: string;
  skinDataUrl?: string;
  skinModel?: SkinArmModel;
}): Promise<{ token: string; profile: PublicProfile }> {
  const res = await apiFetch<{ token: string; profile: PublicProfile }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  memoryAuthToken = res.token;
  rememberAccount(res.profile);
  return res;
}

export async function loginAccount(identifier: string, password: string): Promise<{ token: string; profile: PublicProfile }> {
  const res = await apiFetch<{ token: string; profile: PublicProfile }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
  memoryAuthToken = res.token;
  rememberAccount(res.profile);
  return res;
}

export async function logoutAccount(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
  } finally {
    memoryAuthToken = null;
  }
}

export async function fetchCurrentSession(): Promise<PublicProfile | null> {
  if (isStandaloneProtocol()) return null;
  try {
    const res = await apiFetch<{ authenticated?: boolean; token?: string; profile: PublicProfile | null }>('/api/auth/me');
    if (res.token) memoryAuthToken = res.token;
    if (res.profile) rememberAccount(res.profile);
    return res.profile || null;
  } catch {
    return null;
  }
}

export async function updateUserProfile(patch: {
  name?: string;
  bio?: string;
  profilePhoto?: string;
  skinDataUrl?: string;
  skinModel?: SkinArmModel;
}): Promise<PublicProfile> {
  const res = await apiFetch<{ profile: PublicProfile }>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  rememberAccount(res.profile);
  return res.profile;
}

export async function fetchFriends(): Promise<{
  friends: PublicProfile[];
  incomingRequests: FriendRequestItem[];
  outgoingRequests: Array<{ to: PublicProfile; createdAt: number }>;
}> {
  return apiFetch('/api/friends');
}

export async function searchPlayers(query: string): Promise<PublicProfile[]> {
  const res = await apiFetch<{ results: PublicProfile[] }>(`/api/friends/search?q=${encodeURIComponent(query)}`);
  return res.results;
}

export async function sendFriendRequest(target: string): Promise<{ status: 'accepted' | 'pending'; target: PublicProfile }> {
  return apiFetch('/api/friends/request', {
    method: 'POST',
    body: JSON.stringify({ target }),
  });
}

export async function respondFriendRequest(fromId: string, accept: boolean): Promise<void> {
  await apiFetch('/api/friends/respond', {
    method: 'POST',
    body: JSON.stringify({ fromId, accept }),
  });
}

export async function removeFriend(friendId: string): Promise<void> {
  await apiFetch(`/api/friends/${encodeURIComponent(friendId)}`, {
    method: 'DELETE',
  });
}
