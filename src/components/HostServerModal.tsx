/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Check, Copy, Globe, Power, Send, Shield, UserMinus, Users, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { PlayerPermissions, PublicProfile, RemotePlayerState, RoomSettings } from '../types/game.ts';
import { fetchFriends } from '../services/api.ts';

interface HostServerModalProps {
  worldName: string;
  isHostOnline: boolean;
  roomCode: string | null;
  settings: RoomSettings;
  peers: RemotePlayerState[];
  p2pCount: number;
  pingMs: number | null;
  hasAccount: boolean;
  onOpenAccount: () => void;
  onToggleOnline: (open: boolean) => void;
  onInviteById: (targetId: string) => void;
  onUpdateSettings: (next: RoomSettings) => void;
  onKickPlayer: (userId: string) => void;
  onTeleportHere: (userId: string) => void;
  onClose: () => void;
}

const PERM_LABELS: Array<{ key: keyof PlayerPermissions; label: string }> = [
  { key: 'canBreak', label: 'Quebrar' },
  { key: 'canPlace', label: 'Colocar' },
  { key: 'canInteract', label: 'Interagir' },
  { key: 'canUseBuildTools', label: 'Ferramentas' },
  { key: 'canUseCheats', label: 'Trapaças' },
];

export function HostServerModal({
  worldName,
  isHostOnline,
  roomCode,
  settings,
  peers,
  p2pCount,
  pingMs,
  hasAccount,
  onOpenAccount,
  onToggleOnline,
  onInviteById,
  onUpdateSettings,
  onKickPlayer,
  onTeleportHere,
  onClose,
}: HostServerModalProps) {
  const [inviteId, setInviteId] = useState('');
  const [friends, setFriends] = useState<PublicProfile[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!hasAccount) return;
    fetchFriends()
      .then((res) => setFriends(res.friends))
      .catch(() => {});
  }, [hasAccount, isHostOnline]);

  const handleCopyCode = () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleInviteSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!inviteId.trim()) return;
    onInviteById(inviteId.trim());
    setInviteId('');
  };

  const toggleDefaultPerm = (key: keyof PlayerPermissions) => {
    onUpdateSettings({
      ...settings,
      defaultPermissions: {
        ...settings.defaultPermissions,
        [key]: !settings.defaultPermissions[key],
      },
    });
  };

  const togglePlayerPerm = (userId: string, key: keyof PlayerPermissions) => {
    const curOver = settings.playerOverrides[userId] || {};
    const curVal = curOver[key] ?? settings.defaultPermissions[key];
    onUpdateSettings({
      ...settings,
      playerOverrides: {
        ...settings.playerOverrides,
        [userId]: {
          ...curOver,
          [key]: !curVal,
        },
      },
    });
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
      <div className="mc-dark-panel w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
          <h2 className="text-base font-bold text-emerald-400 flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-400" />
            Servidor do Anfitrião ({worldName})
          </h2>
          <button type="button" onClick={onClose} aria-label="Fechar gerenciador de servidor" className="mc-btn px-2 py-1 text-xs">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto mc-scroll space-y-4">
          {!hasAccount ? (
            <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 text-center space-y-3">
              <div className="text-xs text-slate-300">
                Para transformar este mapa offline em um servidor online e convidar amigos pelo ID único, entre na sua conta primeiro.
              </div>
              <button type="button" onClick={onOpenAccount} className="mc-btn mc-btn-green text-xs px-4 py-2">
                Entrar / Criar Conta
              </button>
            </div>
          ) : (
            <>
              {/* Online / Offline Switch & Room Code */}
              <div className="bg-slate-900 border border-slate-700 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-200">
                    ESTADO DO MAPA: {isHostOnline ? <span className="text-emerald-400">ONLINE (SEU DISPOSITIVO É O SERVIDOR)</span> : <span className="text-slate-400">OFFLINE (SOMENTE LOCAL)</span>}
                  </div>
                  {isHostOnline && roomCode && (
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                      <span className="text-slate-400">Código da Sala:</span>
                      <span className="font-mono font-bold text-amber-300 text-sm bg-slate-950 px-2 py-0.5 border border-slate-700 rounded">
                        {roomCode}
                      </span>
                      <button type="button" onClick={handleCopyCode} className="mc-btn text-xs py-0.5 px-2">
                        {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedCode ? 'Copiado!' : 'Copiar'}
                      </button>
                      <span className="text-slate-300 font-mono tabular-nums">
                        · {peers.length} conectado(s) · {p2pCount > 0 ? `P2P WebRTC (${p2pCount})` : 'Relay Rápido'}
                        {pingMs !== null ? ` · ${pingMs}ms` : ''}
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onToggleOnline(!isHostOnline)}
                  className={`mc-btn text-xs px-4 py-2 ${isHostOnline ? 'mc-btn-red' : 'mc-btn-green'}`}
                >
                  <Power className="w-4 h-4" />
                  {isHostOnline ? 'Fechar Servidor (Voltar Offline)' : 'Tornar Mapa Online'}
                </button>
              </div>

              {/* Invite Friend by Unique ID */}
              {isHostOnline && (
                <div className="bg-slate-900 border border-slate-700 p-3 space-y-2.5">
                  <div className="text-xs font-bold text-emerald-300">CONVIDAR AMIGO PELO ID ÚNICO OU @</div>
                  <form onSubmit={handleInviteSubmit} className="flex gap-2">
                    <input
                      type="text"
                      value={inviteId}
                      onChange={(e) => setInviteId(e.target.value)}
                      placeholder="Ex: WB-7K3M9Q ou @amigo"
                      className="mc-input text-xs flex-1 font-mono"
                    />
                    <button type="submit" className="mc-btn mc-btn-green text-xs px-3">
                      <Send className="w-3.5 h-3.5" />
                      Enviar Convite
                    </button>
                  </form>

                  {friends.filter((f) => f.online).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {friends
                        .filter((f) => f.online)
                        .map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => onInviteById(f.id)}
                            className="mc-btn text-xs py-1 px-2.5"
                          >
                            <Send className="w-3 h-3 text-emerald-400" />
                            Convidar {f.name} ({f.id})
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* Global Host Rules & Default Guest Permissions */}
              <div className="bg-slate-900 border border-slate-700 p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <Shield className="w-4 h-4" />
                    REGRAS DO SERVIDOR & TRAPAÇAS
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.allowCheats}
                      onChange={(e) => onUpdateSettings({ ...settings, allowCheats: e.target.checked })}
                      className="accent-emerald-500"
                    />
                    Permitir Trapaças (Cheats) para Convidados
                  </label>
                </div>

                <div>
                  <div className="text-[11px] text-slate-400 mb-1.5">PERMISSÕES PADRÃO PARA NOVOS CONVIDADOS:</div>
                  <div className="flex flex-wrap gap-3">
                    {PERM_LABELS.map((p) => (
                      <label key={p.key} className="flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.defaultPermissions[p.key]}
                          disabled={p.key === 'canUseCheats' && !settings.allowCheats}
                          onChange={() => toggleDefaultPerm(p.key)}
                          className="accent-emerald-500"
                        />
                        {p.label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {/* Connected Guests Individual Permissions */}
              <div className="bg-slate-900 border border-slate-700 p-3 space-y-2">
                <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-400" />
                  JOGADORES CONECTADOS ({peers.length})
                </div>
                {peers.length === 0 ? (
                  <div className="text-xs text-slate-400 py-2">
                    Nenhum convidado conectado no momento.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {peers.map((p) => (
                      <div key={p.id} className="bg-slate-950 border border-slate-800 p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs">
                            <span className="font-bold text-white">{p.name}</span>{' '}
                            <span className="text-emerald-300 font-mono">@{p.handle}</span>{' '}
                            <span className="text-amber-300 font-mono">({p.id})</span>
                          </div>
                          <div className="flex gap-1.5">
                            <button type="button" onClick={() => onTeleportHere(p.id)} className="mc-btn text-xs py-1 px-2">
                              Trazer até Mim
                            </button>
                            <button type="button" onClick={() => onKickPlayer(p.id)} className="mc-btn mc-btn-red text-xs py-1 px-2">
                              <UserMinus className="w-3.5 h-3.5" />
                              Expulsar
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-3">
                          {PERM_LABELS.map((perm) => (
                            <label key={perm.key} className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={p.permissions[perm.key]}
                                disabled={perm.key === 'canUseCheats' && !settings.allowCheats}
                                onChange={() => togglePlayerPerm(p.id, perm.key)}
                                className="accent-emerald-500"
                              />
                              {perm.label}
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
