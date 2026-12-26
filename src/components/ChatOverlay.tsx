/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CloudLightning, CloudRain, Feather, Send, Sun, Sunrise, Sunset, Moon, Navigation } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage, GameMode } from '../types/game.ts';

interface ChatOverlayProps {
  open: boolean;
  prefillSlash: boolean;
  messages: ChatMessage[];
  canUseCheats: boolean;
  players: Array<{ id: string; name: string; handle: string }>;
  currentMode: GameMode;
  onSend: (text: string) => void;
  onClose: () => void;
}

export function ChatOverlay({
  open,
  prefillSlash,
  messages,
  canUseCheats,
  players,
  currentMode,
  onSend,
  onClose,
}: ChatOverlayProps) {
  const [draft, setDraft] = useState('');
  const [selectedTarget, setSelectedTarget] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setDraft(prefillSlash ? '/' : '');
      setTimeout(() => {
        inputRef.current?.focus();
      }, 15);
    }
  }, [open, prefillSlash]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [messages, open]);

  useEffect(() => {
    if (players.length > 0 && !players.some((p) => p.id === selectedTarget)) {
      setSelectedTarget(players[0].id);
    }
  }, [players, selectedTarget]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (trimmed) {
      onSend(trimmed);
    }
    setDraft('');
    onClose();
  };

  const runQuickCheat = (cmd: string) => {
    onSend(cmd);
  };

  const recentWhenClosed = messages.slice(-6);

  return (
    <div
      className={`fixed bottom-24 left-3 z-30 w-[min(560px,94vw)] flex flex-col gap-1.5 ${
        open ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      {/* Message Log (Minecraft Java bottom-left style) */}
      <div
        ref={logRef}
        className={`flex flex-col gap-0.5 px-2.5 py-1.5 text-xs leading-snug mc-scroll ${
          open
            ? 'max-h-56 overflow-y-auto bg-black/75 border border-slate-700'
            : recentWhenClosed.length > 0
              ? 'max-h-40 overflow-hidden bg-black/38'
              : 'hidden'
        }`}
      >
        {(open ? messages : recentWhenClosed).map((m) => (
          <div
            key={m.id}
            className="break-words mc-shadow-text"
            style={{
              color:
                m.kind === 'error'
                  ? '#fca5a5'
                  : m.kind === 'system' || m.kind === 'command'
                    ? '#fde047'
                    : '#ffffff',
            }}
          >
            {m.kind === 'chat' ? (
              <>
                <span className="text-slate-300">&lt;</span>
                <span className="font-bold text-emerald-300">{m.senderName}</span>
                {m.senderHandle ? <span className="text-slate-400 text-[11px]"> @{m.senderHandle}</span> : null}
                <span className="text-slate-300">&gt; </span>
                <span>{m.text}</span>
              </>
            ) : (
              <span>{m.text}</span>
            )}
          </div>
        ))}
      </div>

      {/* Quick Cheats Bar (when chat open & player allowed cheats) */}
      {open && canUseCheats && (
        <div className="bg-black/82 border border-slate-700 p-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-amber-300 font-bold mr-1">TRAPAÇAS RÁPIDAS:</span>
          <button type="button" onClick={() => runQuickCheat('/time set dia')} className="mc-btn py-0.5 px-2 text-[11px]">
            <Sunrise className="w-3 h-3 text-amber-300" /> Dia
          </button>
          <button type="button" onClick={() => runQuickCheat('/time set tarde')} className="mc-btn py-0.5 px-2 text-[11px]">
            <Sunset className="w-3 h-3 text-orange-300" /> Tarde
          </button>
          <button type="button" onClick={() => runQuickCheat('/time set noite')} className="mc-btn py-0.5 px-2 text-[11px]">
            <Moon className="w-3 h-3 text-indigo-300" /> Noite
          </button>
          <button type="button" onClick={() => runQuickCheat('/weather clear')} className="mc-btn py-0.5 px-2 text-[11px]">
            <Sun className="w-3 h-3 text-yellow-300" /> Sol
          </button>
          <button type="button" onClick={() => runQuickCheat('/weather rain')} className="mc-btn py-0.5 px-2 text-[11px]">
            <CloudRain className="w-3 h-3 text-sky-300" /> Chuva
          </button>
          <button type="button" onClick={() => runQuickCheat('/weather thunder')} className="mc-btn py-0.5 px-2 text-[11px]">
            <CloudLightning className="w-3 h-3 text-purple-300" /> Tempestade
          </button>
          <button type="button" onClick={() => runQuickCheat('/fly')} className="mc-btn py-0.5 px-2 text-[11px]">
            <Feather className="w-3 h-3 text-cyan-300" /> Voar
          </button>
          <button
            type="button"
            onClick={() => runQuickCheat(currentMode === 'creative' ? '/gamemode survival' : '/gamemode creative')}
            className="mc-btn py-0.5 px-2 text-[11px]"
          >
            {currentMode === 'creative' ? 'Ir p/ Sobrevivência' : 'Ir p/ Criativo'}
          </button>

          {players.length > 0 && (
            <div className="flex items-center gap-1 ml-auto">
              <select
                value={selectedTarget}
                onChange={(e) => setSelectedTarget(e.target.value)}
                aria-label="Selecionar jogador para teleporte"
                className="mc-input py-0.5 px-1.5 text-[11px]"
              >
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (@{p.handle})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => selectedTarget && runQuickCheat(`/tp ${selectedTarget}`)}
                className="mc-btn py-0.5 px-2 text-[11px]"
              >
                <Navigation className="w-3 h-3" /> Ir até
              </button>
              <button
                type="button"
                onClick={() => selectedTarget && runQuickCheat(`/tphere ${selectedTarget}`)}
                className="mc-btn mc-btn-green py-0.5 px-2 text-[11px]"
              >
                Trazer
              </button>
            </div>
          )}
        </div>
      )}

      {/* Chat Input Line */}
      {open && (
        <form onSubmit={handleSubmit} className="flex gap-1.5">
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Mensagem ou comando (/tp, /time set dia, /weather rain, /help)..."
            className="mc-input flex-1 text-xs bg-black/88"
          />
          <button type="submit" aria-label="Enviar mensagem" className="mc-btn mc-btn-green text-xs px-3 py-1">
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      )}
    </div>
  );
}
