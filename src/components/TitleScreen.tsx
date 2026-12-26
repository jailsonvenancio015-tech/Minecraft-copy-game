/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Blocks,
  Copy,
  Dice5,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Layers,
  Play,
  Settings,
  Shirt,
  Trash2,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import type { PublicProfile, SkinArmModel, WorldInvite } from '../types/game.ts';
import { SkinPreviewCanvas } from './SkinPreviewCanvas.tsx';

interface TitleScreenProps {
  profile: PublicProfile | null;
  activeSkinUrl: string;
  activeSkinModel: SkinArmModel;
  pendingInvites: WorldInvite[];
  menuBgMode: '3d' | 'image';
  menuBgImage: string;
  globalBlockCount: number;
  onQuickPlay: () => void;
  onOpenWorlds: () => void;
  onOpenFriends: () => void;
  onOpenSkinStudio: () => void;
  onOpenBlockStudio: () => void;
  onOpenGlobalLibrary: () => void;
  onOpenSettings: () => void;
  onOpenAccount: () => void;
  onChangeMenuBg: (mode: '3d' | 'image', imageDataUrl?: string) => void;
  onReseedMenuBg: () => void;
  onAcceptInvite: (invite: WorldInvite) => void;
  onDismissInvite: (id: string) => void;
}

export function TitleScreen({
  profile,
  activeSkinUrl,
  activeSkinModel,
  pendingInvites,
  menuBgMode,
  menuBgImage,
  globalBlockCount,
  onQuickPlay,
  onOpenWorlds,
  onOpenFriends,
  onOpenSkinStudio,
  onOpenBlockStudio,
  onOpenGlobalLibrary,
  onOpenSettings,
  onOpenAccount,
  onChangeMenuBg,
  onReseedMenuBg,
  onAcceptInvite,
  onDismissInvite,
}: TitleScreenProps) {
  const [copiedId, setCopiedId] = useState(false);
  const [bgDrawerOpen, setBgDrawerOpen] = useState(false);

  const handleCopyId = () => {
    if (!profile?.id) return;
    navigator.clipboard?.writeText(profile.id).catch(() => {});
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handleBgImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas');
        const maxW = 1920;
        const scale = im.width > maxW ? maxW / im.width : 1;
        c.width = Math.round(im.width * scale);
        c.height = Math.round(im.height * scale);
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(im, 0, 0, c.width, c.height);
        onChangeMenuBg('image', c.toDataURL('image/jpeg', 0.88));
        setBgDrawerOpen(false);
      };
      im.src = String(fr.result || '');
    };
    fr.readAsDataURL(file);
  };

  return (
    <>
      {menuBgMode === 'image' && menuBgImage && (
        <img
          src={menuBgImage}
          alt="Fundo personalizado do menu"
          className="fixed inset-0 w-full h-full object-cover z-[1] pointer-events-none"
        />
      )}
      <div className="menu-vig" />

      <div className="fixed inset-0 z-20 flex flex-col justify-between p-5 md:p-8 pointer-events-none">
        {/* Top Row: V49/V55 Wordmark (Left) + Account Card (Right) */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="pointer-events-none select-none">
            <h1 className="text-4xl sm:text-6xl font-black text-transparent bg-clip-text bg-gradient-to-b from-emerald-300 to-green-600 drop-shadow-[0_6px_10px_rgba(0,0,0,0.85)] tracking-wide">
              WORLD BLOCK
            </h1>
            <p className="text-[11px] sm:text-xs text-emerald-300 font-bold tracking-[0.28em] uppercase mt-1 drop-shadow">
              Java Edition · Mundos Offline + Host P2P ao Vivo
            </p>
          </div>

          <div className="flex flex-col items-end gap-2 pointer-events-auto">
            {profile ? (
              <div className="bg-slate-900/92 border border-slate-700 rounded-xl px-3.5 py-2.5 flex items-center gap-3 shadow-xl">
                {profile.profilePhoto ? (
                  <img
                    src={profile.profilePhoto}
                    alt={profile.name}
                    className="w-10 h-10 rounded-lg border border-slate-500 object-cover pixelated bg-slate-800"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg border border-slate-500 bg-slate-800 flex items-center justify-center">
                    <User className="w-5 h-5 text-slate-300" />
                  </div>
                )}
                <div className="leading-tight">
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    <span>{profile.name}</span>
                    <span className="text-xs font-mono text-emerald-300">@{profile.handle}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyId}
                    className="text-[11px] font-mono text-amber-300 hover:text-amber-200 flex items-center gap-1 mt-0.5 cursor-pointer"
                    title="Copiar seu ID único para convidar amigos"
                  >
                    <span>ID: {profile.id}</span>
                    <Copy className="w-3 h-3" />
                    {copiedId && <span className="text-emerald-300 ml-1">Copiado!</span>}
                  </button>
                </div>
                <button type="button" onClick={onOpenAccount} className="mc-btn text-xs py-1.5 px-3">
                  Conta
                </button>
              </div>
            ) : (
              <button type="button" onClick={onOpenAccount} className="mbtn !w-auto !px-4 !py-2.5 !bg-emerald-700/90 !border-emerald-400">
                <User className="w-4 h-4 text-emerald-200" />
                <span>Entrar / Criar Conta</span>
              </button>
            )}

            {/* Incoming Live Invites */}
            {pendingInvites.map((inv) => (
              <div key={inv.id} className="bg-slate-900/95 border border-emerald-500 rounded-xl px-3.5 py-2 flex items-center gap-3 shadow-xl max-w-md">
                <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="text-xs">
                  <span className="font-bold text-white">{inv.host.name}</span>{' '}
                  <span className="text-slate-300">convidou para</span>{' '}
                  <span className="font-bold text-amber-300">{inv.worldName}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button type="button" onClick={() => onAcceptInvite(inv)} className="mc-btn mc-btn-green text-xs py-1 px-2.5">
                    Entrar
                  </button>
                  <button type="button" onClick={() => onDismissInvite(inv.id)} className="mc-btn text-xs py-1 px-2">
                    Ignorar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Row: V49/V55 Main Stack (Left) + Live 3D Avatar Card (Right) */}
        <div className="flex flex-col md:flex-row items-stretch md:items-end justify-between gap-6">
          {/* Bottom-Left Menu Stack */}
          <div className="w-full max-w-[330px] flex flex-col gap-2 pointer-events-auto">
            {bgDrawerOpen && (
              <div className="bg-slate-900/95 border border-slate-600 rounded-xl p-3 flex flex-col gap-1.5 shadow-2xl mb-1">
                <div className="text-[11px] font-bold text-emerald-300 uppercase tracking-wider mb-0.5">
                  Fundo do Menu
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChangeMenuBg('3d');
                    setBgDrawerOpen(false);
                  }}
                  className={`qchip justify-start ${menuBgMode === '3d' ? 'active' : ''}`}
                >
                  <Globe className="w-3.5 h-3.5" /> Panorama 3D ao Vivo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeMenuBg('3d');
                    onReseedMenuBg();
                  }}
                  className="qchip justify-start"
                >
                  <Dice5 className="w-3.5 h-3.5" /> Trocar Cenário 3D Aleatório
                </button>
                <label className="qchip justify-start cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Usar Imagem Personalizada
                  <input type="file" accept="image/*" onChange={handleBgImageUpload} className="hidden" />
                </label>
                {menuBgImage && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeMenuBg('3d', '');
                      setBgDrawerOpen(false);
                    }}
                    className="qchip justify-start text-red-300 border-red-800/60"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remover Imagem
                  </button>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <button type="button" onClick={onOpenWorlds} className="mbtn main flex-1">
                <Gamepad2 className="w-5 h-5 shrink-0" />
                <span>Jogar meus Mundos</span>
              </button>
              <button
                type="button"
                data-start="true"
                onClick={onQuickPlay}
                title="Entrada rápida no último mundo"
                className="mbtn !w-auto !px-3.5 !bg-slate-800/95 !border-emerald-500/60"
              >
                <Play className="w-4 h-4 fill-current text-emerald-400" />
              </button>
            </div>

            <button type="button" onClick={onOpenFriends} className="mbtn">
              <Users className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Multijogador & Amigos</span>
              <small className="ml-auto text-[11px] text-slate-400 font-normal">ID / Sala</small>
            </button>

            <button type="button" onClick={onOpenBlockStudio} className="mbtn">
              <Blocks className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Criar Bloco / Planta / Laje</span>
            </button>

            <button type="button" onClick={onOpenGlobalLibrary} className="mbtn">
              <Layers className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Biblioteca Global</span>
              <small className="ml-auto text-[11px] font-mono text-slate-400 tabular-nums">{globalBlockCount} blocos</small>
            </button>

            <button type="button" onClick={onOpenSkinStudio} className="mbtn">
              <Shirt className="w-4 h-4 text-purple-400 shrink-0" />
              <span>Estúdio de Skins 3D</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setBgDrawerOpen((v) => !v)} className="mbtn !py-2.5 !px-3 !text-xs">
                <ImageIcon className="w-4 h-4 text-cyan-300 shrink-0" />
                <span className="truncate">Fundo do Menu</span>
              </button>
              <button type="button" onClick={onOpenSettings} className="mbtn !py-2.5 !px-3 !text-xs">
                <Settings className="w-4 h-4 text-slate-300 shrink-0" />
                <span className="truncate">Configurações</span>
              </button>
            </div>
          </div>

          {/* Bottom-Right Live 3D Avatar Preview Card */}
          <div className="bg-slate-900/92 border border-slate-700 rounded-2xl p-3.5 flex flex-col items-center pointer-events-auto shadow-2xl self-end">
            <div className="w-full flex items-center justify-between text-xs mb-1 gap-4">
              <span className="font-bold text-emerald-300">Seu Avatar 3D</span>
              <span className="text-[11px] text-slate-400 font-mono">
                {activeSkinModel === 'slim' ? 'Fino 3px' : 'Clássico 4px'}
              </span>
            </div>
            <SkinPreviewCanvas skinDataUrl={activeSkinUrl} skinModel={activeSkinModel} width={205} height={225} />
            <div className="text-xs text-slate-300 mt-1 text-center font-medium">
              {profile ? `${profile.name} · @${profile.handle}` : 'Jogador Offline'}
            </div>
            <button type="button" onClick={onOpenSkinStudio} className="mc-btn w-full mt-2 py-1.5 text-xs">
              <Shirt className="w-3.5 h-3.5" />
              Trocar / Enviar Skin PNG
            </button>
          </div>
        </div>

        {/* Quiet Bottom Key Hint */}
        <div className="hidden sm:flex items-center justify-between text-[11px] text-slate-300/85 mt-3 pointer-events-none">
          <span>WASD Mover · Espaço Pular (2x) · F Voar · F5 Perspectiva · U Chat · P LOD · C Zoom · H Ocultar HUD</span>
          <span>Offline-First · Arquivo HTML Baixável em Configurações</span>
        </div>
      </div>
    </>
  );
}
