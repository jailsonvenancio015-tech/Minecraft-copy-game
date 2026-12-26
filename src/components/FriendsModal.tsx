/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Check, LogIn, Search, Send, User, UserCheck, UserMinus, UserPlus, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { FriendRequestItem, PublicProfile, WorldInvite } from '../types/game.ts';
import {
  fetchFriends,
  removeFriend,
  respondFriendRequest,
  searchPlayers,
  sendFriendRequest,
} from '../services/api.ts';

interface FriendsModalProps {
  profile: PublicProfile | null;
  activeHostRoomCode: string | null;
  pendingInvites: WorldInvite[];
  onOpenAccount: () => void;
  onJoinRoomCode: (code: string) => void;
  onInviteFriend: (friendId: string) => void;
  onAcceptInvite: (invite: WorldInvite) => void;
  onDismissInvite: (id: string) => void;
  onClose: () => void;
}

export function FriendsModal({
  profile,
  activeHostRoomCode,
  pendingInvites,
  onOpenAccount,
  onJoinRoomCode,
  onInviteFriend,
  onAcceptInvite,
  onDismissInvite,
  onClose,
}: FriendsModalProps) {
  const [friends, setFriends] = useState<PublicProfile[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicProfile[]>([]);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadList = useCallback(async () => {
    if (!profile) return;
    try {
      const data = await fetchFriends();
      setFriends(data.friends);
      setIncoming(data.incomingRequests);
    } catch {
      // ignore
    }
  }, [profile]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!profile) return;
    try {
      const list = await searchPlayers(searchQuery);
      setSearchResults(list);
      if (list.length === 0) setMsg('Nenhum jogador encontrado com esse ID ou @.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Erro ao buscar jogador.');
    }
  };

  const handleAddFriend = async (target: string) => {
    setErr('');
    setMsg('');
    try {
      const res = await sendFriendRequest(target);
      setMsg(
        res.status === 'accepted'
          ? `${res.target.name} agora é seu amigo!`
          : `Pedido de amizade enviado para ${res.target.name} (${res.target.id}).`,
      );
      await loadList();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Não foi possível enviar pedido.');
    }
  };

  const handleRespond = async (fromId: string, accept: boolean) => {
    try {
      await respondFriendRequest(fromId, accept);
      await loadList();
    } catch {
      // ignore
    }
  };

  const handleRemove = async (fid: string) => {
    try {
      await removeFriend(fid);
      await loadList();
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
      <div className="mc-dark-panel w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
          <h2 className="text-base font-bold text-amber-300 mc-font">MULTIJOGADOR & AMIGOS</h2>
          <button type="button" onClick={onClose} aria-label="Fechar amigos" className="mc-btn px-2 py-1 text-xs">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto mc-scroll space-y-4">
          {!profile ? (
            <div className="bg-slate-900 border border-slate-700 p-5 text-center space-y-3">
              <div className="text-sm text-slate-200 font-semibold">
                Entre ou crie uma conta gratuita para ganhar seu ID único (WB-XXXXXX), adicionar amigos e jogar online no mundo deles!
              </div>
              <button type="button" onClick={onOpenAccount} className="mc-btn mc-btn-green text-sm px-5 py-2">
                <User className="w-4 h-4" />
                Entrar / Criar Minha Conta
              </button>
            </div>
          ) : (
            <>
              {/* Quick Join by Room Code */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (roomCodeInput.trim()) onJoinRoomCode(roomCodeInput.trim());
                }}
                className="bg-slate-900 border border-slate-700 p-3 flex flex-wrap items-center gap-2"
              >
                <span className="text-xs font-bold text-emerald-300 shrink-0">ENTRAR EM SALA POR CÓDIGO:</span>
                <input
                  type="text"
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  placeholder="Ex: A7K9M2"
                  className="mc-input text-xs font-mono flex-1 min-w-[140px]"
                />
                <button type="submit" className="mc-btn mc-btn-green text-xs py-1.5 px-3">
                  <LogIn className="w-3.5 h-3.5" />
                  Conectar no Mundo
                </button>
              </form>

              {/* Pending World Invites */}
              {pendingInvites.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-amber-300">CONVITES DE MUNDO RECEBIDOS</div>
                  {pendingInvites.map((inv) => (
                    <div key={inv.id} className="bg-emerald-950/50 border border-emerald-500 p-2.5 flex items-center justify-between gap-3">
                      <div className="text-xs">
                        <span className="font-bold text-white">{inv.host.name}</span>{' '}
                        <span className="text-emerald-300 font-mono">(@{inv.host.handle})</span> convidou você para{' '}
                        <span className="font-bold text-amber-300">{inv.worldName}</span>
                      </div>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => onAcceptInvite(inv)} className="mc-btn mc-btn-green text-xs py-1 px-2.5">
                          Entrar Agora
                        </button>
                        <button type="button" onClick={() => onDismissInvite(inv.id)} className="mc-btn text-xs py-1 px-2">
                          Recusar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {err && <div className="bg-red-950/80 border border-red-500 text-red-200 px-3 py-2 text-xs">{err}</div>}
              {msg && <div className="bg-emerald-950/80 border border-emerald-500 text-emerald-200 px-3 py-2 text-xs">{msg}</div>}

              {/* Search Player by WB-XXXXXX ID or @handle */}
              <div className="bg-slate-900 border border-slate-700 p-3 space-y-2.5">
                <div className="text-xs font-bold text-slate-200">
                  ENCONTRAR AMIGOS POR ID ÚNICO (<span className="text-amber-300 font-mono">WB-XXXXXX</span>) OU <span className="text-emerald-300 font-mono">@</span>
                </div>
                <form onSubmit={handleSearch} className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Digite WB-XXXXXX, @handle ou nome..."
                    className="mc-input text-xs flex-1"
                  />
                  <button type="submit" className="mc-btn text-xs px-3">
                    <Search className="w-3.5 h-3.5" />
                    Buscar
                  </button>
                </form>

                {searchResults.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {searchResults.map((u) => {
                      const alreadyFriend = friends.some((f) => f.id === u.id);
                      return (
                        <div key={u.id} className="bg-slate-950 border border-slate-800 p-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            {u.profilePhoto ? (
                              <img src={u.profilePhoto} alt={u.name} className="w-8 h-8 pixelated border border-slate-600" />
                            ) : (
                              <div className="w-8 h-8 bg-slate-800 border border-slate-600" />
                            )}
                            <div className="text-xs">
                              <div className="font-bold text-white">
                                {u.name} <span className="text-emerald-300 font-mono">@{u.handle}</span>
                              </div>
                              <div className="text-[11px] text-amber-300 font-mono">{u.id}</div>
                            </div>
                          </div>
                          {alreadyFriend ? (
                            <span className="text-xs text-emerald-400 flex items-center gap-1">
                              <UserCheck className="w-3.5 h-3.5" /> Já é amigo
                            </span>
                          ) : (
                            <button type="button" onClick={() => handleAddFriend(u.id)} className="mc-btn mc-btn-green text-xs py-1 px-2.5">
                              <UserPlus className="w-3.5 h-3.5" />
                              Adicionar
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Incoming Friend Requests */}
              {incoming.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-amber-300">PEDIDOS DE AMIZADE ({incoming.length})</div>
                  {incoming.map((req) => (
                    <div key={req.from.id} className="bg-slate-900 border border-slate-700 p-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        {req.from.profilePhoto ? (
                          <img src={req.from.profilePhoto} alt={req.from.name} className="w-8 h-8 pixelated border border-slate-600" />
                        ) : (
                          <div className="w-8 h-8 bg-slate-800 border border-slate-600" />
                        )}
                        <div className="text-xs">
                          <div className="font-bold text-white">
                            {req.from.name} <span className="text-emerald-300 font-mono">@{req.from.handle}</span>
                          </div>
                          <div className="text-[11px] text-amber-300 font-mono">{req.from.id}</div>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => handleRespond(req.from.id, true)} className="mc-btn mc-btn-green text-xs py-1 px-2.5">
                          <Check className="w-3.5 h-3.5" /> Aceitar
                        </button>
                        <button type="button" onClick={() => handleRespond(req.from.id, false)} className="mc-btn mc-btn-red text-xs py-1 px-2">
                          Recusar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Friends List */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-200">MEUS AMIGOS ({friends.length})</div>
                {friends.length === 0 ? (
                  <div className="text-xs text-slate-400 bg-slate-900 border border-slate-800 p-4 text-center">
                    Nenhum amigo adicionado ainda. Busque pelo ID único (WB-XXXXXX) ou @ acima!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {friends.map((f) => (
                      <div key={f.id} className="bg-slate-900 border border-slate-700 p-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          {f.profilePhoto ? (
                            <img src={f.profilePhoto} alt={f.name} className="w-9 h-9 pixelated border border-slate-600" />
                          ) : (
                            <div className="w-9 h-9 bg-slate-800 border border-slate-600" />
                          )}
                          <div className="text-xs leading-tight">
                            <div className="font-bold text-white flex items-center gap-2">
                              <span>{f.name}</span>
                              <span className="text-emerald-300 font-mono">@{f.handle}</span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                              <span className="text-amber-300 font-mono">{f.id}</span>
                              <span>·</span>
                              {f.roomCode ? (
                                <span className="text-emerald-300 font-semibold">Jogando: {f.inWorldName}</span>
                              ) : f.online ? (
                                <span className="text-sky-300">Online</span>
                              ) : (
                                <span className="text-slate-500">Offline</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {activeHostRoomCode && f.online && (
                            <button
                              type="button"
                              onClick={() => onInviteFriend(f.id)}
                              className="mc-btn mc-btn-green text-xs py-1 px-2.5"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Convidar
                            </button>
                          )}
                          {f.roomCode && (
                            <button
                              type="button"
                              onClick={() => onJoinRoomCode(f.roomCode!)}
                              className="mc-btn mc-btn-green text-xs py-1 px-2.5"
                            >
                              <LogIn className="w-3.5 h-3.5" />
                              Entrar no Mundo
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemove(f.id)}
                            aria-label={`Remover amigo ${f.name}`}
                            className="mc-btn mc-btn-red text-xs py-1 px-2"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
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
