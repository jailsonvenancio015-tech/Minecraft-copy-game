/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Check, Copy, Lock, LogOut, ShieldAlert, Upload, UserCheck, UserPlus, X } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { PublicProfile, SkinArmModel } from '../types/game.ts';
import {
  forgetRecentAccount,
  getRecentAccounts,
  loginAccount,
  logoutAccount,
  registerAccount,
  updateUserProfile,
  type RecentAccountSummary,
} from '../services/api.ts';
import { extractFaceFromSkinDataUrl } from '../game/skin.ts';

interface AccountModalProps {
  profile: PublicProfile | null;
  activeSkinUrl: string;
  activeSkinModel: SkinArmModel;
  onAuthenticated: (profile: PublicProfile) => void;
  onLoggedOut: () => void;
  onClose: () => void;
}

export function AccountModal({
  profile,
  activeSkinUrl,
  activeSkinModel,
  onAuthenticated,
  onLoggedOut,
  onClose,
}: AccountModalProps) {
  const [tab, setTab] = useState<'login' | 'register' | 'profile'>(profile ? 'profile' : 'login');
  const [recent, setRecent] = useState<RecentAccountSummary[]>(() => getRecentAccounts());

  // Login state
  const [loginId, setLoginId] = useState('');
  const [loginPass, setLoginPass] = useState('');

  // Register state
  const [regName, setRegName] = useState('');
  const [regHandle, setRegHandle] = useState('');
  const [regPass, setRegPass] = useState('');

  // Profile edit state
  const [editName, setEditName] = useState(profile?.name || '');
  const [editBio, setEditBio] = useState(profile?.bio || '');
  const [editPhoto, setEditPhoto] = useState(profile?.profilePhoto || '');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await loginAccount(loginId, loginPass);
      setRecent(getRecentAccounts());
      onAuthenticated(res.profile);
      setInfo('Conectado com sucesso!');
      setTab('profile');
      setEditName(res.profile.name);
      setEditBio(res.profile.bio);
      setEditPhoto(res.profile.profilePhoto);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao entrar.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const facePhoto = await extractFaceFromSkinDataUrl(activeSkinUrl).catch(() => '');
      const res = await registerAccount({
        name: regName,
        handle: regHandle,
        password: regPass,
        skinDataUrl: activeSkinUrl,
        skinModel: activeSkinModel,
        profilePhoto: facePhoto,
      });
      setRecent(getRecentAccounts());
      onAuthenticated(res.profile);
      setEditName(res.profile.name);
      setEditBio(res.profile.bio);
      setEditPhoto(res.profile.profilePhoto);
      setInfo(`Conta criada! Seu ID único é ${res.profile.id}.`);
      setTab('profile');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar conta.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const updated = await updateUserProfile({
        name: editName,
        bio: editBio,
        profilePhoto: editPhoto,
      });
      onAuthenticated(updated);
      setRecent(getRecentAccounts());
      setInfo('Perfil atualizado em tempo real para todos os amigos!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar perfil.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 128;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, 128, 128);
        setEditPhoto(c.toDataURL('image/png'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleUseSkinFace = async () => {
    const face = await extractFaceFromSkinDataUrl(activeSkinUrl).catch(() => '');
    if (face) setEditPhoto(face);
  };

  const handleLogout = async () => {
    await logoutAccount();
    onLoggedOut();
    setTab('login');
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
      <div className="mc-dark-panel w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
          <h2 className="text-base font-bold text-amber-300 mc-font">CONTA & PERFIL WORLD BLOCK</h2>
          <button type="button" onClick={onClose} aria-label="Fechar conta" className="mc-btn px-2 py-1 text-xs">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 px-4 pt-3 border-b border-slate-800 pb-3">
          {profile && (
            <button
              type="button"
              onClick={() => {
                setTab('profile');
                setError('');
                setInfo('');
              }}
              className={`mc-btn text-xs ${tab === 'profile' ? 'mc-btn-green' : ''}`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              Meu Perfil ({profile.id})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError('');
              setInfo('');
            }}
            className={`mc-btn text-xs ${tab === 'login' ? 'mc-btn-green' : ''}`}
          >
            Entrar / Trocar Conta
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError('');
              setInfo('');
            }}
            className={`mc-btn text-xs ${tab === 'register' ? 'mc-btn-green' : ''}`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Criar Nova Conta
          </button>
        </div>

        <div className="p-4 overflow-y-auto mc-scroll space-y-4">
          {error && (
            <div className="bg-red-950/80 border border-red-500 text-red-200 px-3 py-2 text-xs font-semibold">
              {error}
            </div>
          )}
          {info && (
            <div className="bg-emerald-950/80 border border-emerald-500 text-emerald-200 px-3 py-2 text-xs font-semibold">
              {info}
            </div>
          )}

          {tab === 'login' && (
            <div className="space-y-4">
              {recent.length > 0 && (
                <div>
                  <div className="text-xs font-bold text-slate-300 mb-2">CONTAS RECENTES NESTE COMPUTADOR</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {recent.map((acc) => (
                      <div
                        key={acc.id}
                        className="bg-slate-900 border border-slate-700 p-2 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => setLoginId(`@${acc.handle}`)}
                          className="flex items-center gap-2 text-left flex-1 cursor-pointer hover:text-amber-300"
                        >
                          {acc.profilePhoto ? (
                            <img src={acc.profilePhoto} alt={acc.name} className="w-8 h-8 pixelated border border-slate-600" />
                          ) : (
                            <div className="w-8 h-8 bg-slate-700 border border-slate-600" />
                          )}
                          <div className="text-xs leading-tight">
                            <div className="font-bold text-white">{acc.name}</div>
                            <div className="text-emerald-300 font-mono">@{acc.handle}</div>
                            <div className="text-[10px] text-amber-300 font-mono">{acc.id}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            forgetRecentAccount(acc.id);
                            setRecent(getRecentAccounts());
                          }}
                          aria-label={`Remover conta ${acc.handle} da lista`}
                          className="text-slate-400 hover:text-red-400 p-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label htmlFor="wb-login-id" className="block text-xs font-semibold text-slate-300 mb-1">
                    @Handle ou ID Único (ex: @steve ou WB-7K3M9Q)
                  </label>
                  <input
                    id="wb-login-id"
                    type="text"
                    required
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    placeholder="@usuario ou WB-XXXXXX"
                    className="mc-input w-full text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="wb-login-pass" className="block text-xs font-semibold text-slate-300 mb-1">
                    Senha
                  </label>
                  <input
                    id="wb-login-pass"
                    type="password"
                    required
                    value={loginPass}
                    onChange={(e) => setLoginPass(e.target.value)}
                    placeholder="Digite sua senha"
                    className="mc-input w-full text-sm"
                  />
                </div>
                <button type="submit" disabled={busy} className="mc-btn mc-btn-green w-full py-2 text-sm">
                  {busy ? 'Entrando...' : 'Entrar na Conta'}
                </button>
              </form>
            </div>
          )}

          {tab === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3">
              <div className="bg-amber-950/60 border border-amber-500/70 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                <span>
                  Cada conta recebe um <strong>ID único (WB-XXXXXX)</strong> e um <strong>@ permanente</strong>. O nome de exibição e foto podem ser alterados quando quiser, mas o <strong>@ não pode ser modificado</strong> depois.
                </span>
              </div>

              <div>
                <label htmlFor="wb-reg-name" className="block text-xs font-semibold text-slate-300 mb-1">
                  Nome de Exibição (aparece no chat e sobre seu avatar)
                </label>
                <input
                  id="wb-reg-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={28}
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Ex: Lucas Builder"
                  className="mc-input w-full text-sm"
                />
              </div>

              <div>
                <label htmlFor="wb-reg-handle" className="block text-xs font-semibold text-slate-300 mb-1">
                  @ Único e Permanente (letras minúsculas, números ou _)
                </label>
                <input
                  id="wb-reg-handle"
                  type="text"
                  required
                  minLength={3}
                  maxLength={20}
                  value={regHandle}
                  onChange={(e) => setRegHandle(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())}
                  placeholder="ex: lucas_craft"
                  className="mc-input w-full text-sm font-mono"
                />
              </div>

              <div>
                <label htmlFor="wb-reg-pass" className="block text-xs font-semibold text-slate-300 mb-1">
                  Senha (mínimo 4 caracteres)
                </label>
                <input
                  id="wb-reg-pass"
                  type="password"
                  required
                  minLength={4}
                  value={regPass}
                  onChange={(e) => setRegPass(e.target.value)}
                  placeholder="Crie uma senha segura"
                  className="mc-input w-full text-sm"
                />
              </div>

              <button type="submit" disabled={busy} className="mc-btn mc-btn-green w-full py-2 text-sm">
                {busy ? 'Criando Conta...' : 'Criar Conta e Gerar Meu ID Único'}
              </button>
            </form>
          )}

          {tab === 'profile' && profile && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-900/90 border border-slate-700 p-3">
                <div>
                  <div className="text-[11px] text-slate-400">ID ÚNICO DO JOGADOR (PERMANENTE)</div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="font-mono font-bold text-amber-300 text-base">{profile.id}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(profile.id).catch(() => {});
                        setCopiedId(true);
                        setTimeout(() => setCopiedId(false), 1500);
                      }}
                      className="mc-btn text-xs py-0.5 px-2"
                    >
                      {copiedId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedId ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-slate-400" />
                    @ ÚNICO (IMUTÁVEL)
                  </div>
                  <div className="font-mono font-bold text-emerald-300 text-base mt-1">@{profile.handle}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {editPhoto ? (
                  <img
                    src={editPhoto}
                    alt={editName}
                    className="w-16 h-16 border-2 border-slate-500 object-cover pixelated bg-slate-800"
                  />
                ) : (
                  <div className="w-16 h-16 border-2 border-slate-500 bg-slate-800" />
                )}
                <div className="flex flex-wrap gap-2">
                  <label className="mc-btn text-xs cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Enviar Foto de Perfil
                    <input type="file" accept="image/*" onChange={handleUploadPhoto} className="hidden" />
                  </label>
                  <button type="button" onClick={handleUseSkinFace} className="mc-btn text-xs">
                    Usar Rosto da Skin
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="wb-prof-name" className="block text-xs font-semibold text-slate-300 mb-1">
                  Nome de Exibição
                </label>
                <input
                  id="wb-prof-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={28}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mc-input w-full text-sm"
                />
              </div>

              <div>
                <label htmlFor="wb-prof-bio" className="block text-xs font-semibold text-slate-300 mb-1">
                  Biografia / Status
                </label>
                <input
                  id="wb-prof-bio"
                  type="text"
                  maxLength={140}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Ex: Construindo castelos no Survival!"
                  className="mc-input w-full text-sm"
                />
              </div>

              <div className="flex flex-wrap justify-between gap-2 pt-2">
                <button type="button" onClick={handleLogout} className="mc-btn mc-btn-red text-xs">
                  <LogOut className="w-3.5 h-3.5" />
                  Sair desta Conta
                </button>
                <button type="submit" disabled={busy} className="mc-btn mc-btn-green text-sm px-5">
                  {busy ? 'Salvando...' : 'Salvar Perfil'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
