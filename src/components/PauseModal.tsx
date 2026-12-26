/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Globe, Home, PaintBucket, Play, Save, Settings, Shirt, Users } from 'lucide-react';

interface PauseModalProps {
  worldName: string;
  isOnlineHost: boolean;
  isGuest: boolean;
  onResume: () => void;
  onSaveWorld: () => void;
  onOpenHostServer: () => void;
  onOpenFriends: () => void;
  onOpenSkinStudio: () => void;
  onOpenBlockStudio: () => void;
  onOpenSettings: () => void;
  onReturnToTitle: () => void;
}

export function PauseModal({
  worldName,
  isOnlineHost,
  isGuest,
  onResume,
  onSaveWorld,
  onOpenHostServer,
  onOpenFriends,
  onOpenSkinStudio,
  onOpenBlockStudio,
  onOpenSettings,
  onReturnToTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 bg-black/68 flex items-center justify-center p-4">
      <div className="mc-dark-panel w-full max-w-md p-5 flex flex-col gap-3">
        <div className="text-center mb-1">
          <h2 className="text-lg font-bold text-amber-300 mc-font mc-shadow-text">JOGO PAUSADO</h2>
          <p className="text-xs text-slate-400">{worldName}</p>
        </div>

        <button type="button" data-start="true" onClick={onResume} className="mc-btn mc-btn-green w-full py-2.5 text-sm">
          <Play className="w-4 h-4 fill-current" />
          Voltar ao Jogo
        </button>

        {!isGuest && (
          <button type="button" onClick={onOpenHostServer} className="mc-btn w-full py-2 text-sm">
            <Globe className="w-4 h-4 text-emerald-400" />
            {isOnlineHost ? 'Gerenciar Servidor Online' : 'Tornar Mapa Online / Convidar'}
          </button>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={onOpenFriends} className="mc-btn py-2 text-xs">
            <Users className="w-4 h-4" />
            Amigos
          </button>
          <button type="button" onClick={onOpenSkinStudio} className="mc-btn py-2 text-xs">
            <Shirt className="w-4 h-4" />
            Trocar Skin
          </button>
          <button type="button" onClick={onOpenBlockStudio} className="mc-btn py-2 text-xs">
            <PaintBucket className="w-4 h-4" />
            Blocos
          </button>
          <button type="button" onClick={onOpenSettings} className="mc-btn py-2 text-xs">
            <Settings className="w-4 h-4" />
            Opções
          </button>
        </div>

        {!isGuest && (
          <button type="button" onClick={onSaveWorld} className="mc-btn w-full py-2 text-xs">
            <Save className="w-4 h-4 text-sky-300" />
            Salvar Mundo Agora
          </button>
        )}

        <button type="button" onClick={onReturnToTitle} className="mc-btn mc-btn-red w-full py-2 text-xs mt-1">
          <Home className="w-4 h-4" />
          Salvar e Sair para o Menu Inicial
        </button>
      </div>
    </div>
  );
}
