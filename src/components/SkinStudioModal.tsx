/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Check, Sparkles, Upload, UserCheck, X } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import type { SkinArmModel } from '../types/game.ts';
import {
  extractFaceFromSkinDataUrl,
  generatePresetSkinDataUrl,
  PRESET_SKINS,
  processUploadedSkinFile,
  type SkinFormat,
} from '../game/skin.ts';
import { SkinPreviewCanvas } from './SkinPreviewCanvas.tsx';

interface SkinStudioModalProps {
  initialSkinUrl: string;
  initialModel: SkinArmModel;
  hasAccount: boolean;
  onApplySkin: (skinDataUrl: string, model: SkinArmModel, alsoAsProfilePhoto?: string) => Promise<void> | void;
  onClose: () => void;
}

const FORMAT_LABELS: Record<SkinFormat, string> = {
  modern_64x64: 'Minecraft 64×64 Moderno (2 Camadas)',
  legacy_64x32: 'Minecraft 64×32 Legado (Convertido para 64×64)',
  hd_square: 'Skin HD Proporcional (Normalizada 64×64)',
  hd_legacy: 'Skin HD Legado (Convertida para 64×64)',
  custom_image: 'Imagem Adaptada para Formato Skin 64×64',
};

export function SkinStudioModal({
  initialSkinUrl,
  initialModel,
  hasAccount,
  onApplySkin,
  onClose,
}: SkinStudioModalProps) {
  const [skinUrl, setSkinUrl] = useState(initialSkinUrl || generatePresetSkinDataUrl(PRESET_SKINS[0]));
  const [model, setModel] = useState<SkinArmModel>(initialModel);
  const [formatLabel, setFormatLabel] = useState<string>('Minecraft 64×64 Canônico');
  const [useAsPhoto, setUseAsPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const processed = await processUploadedSkinFile(file);
      setSkinUrl(processed.skinDataUrl);
      setModel(processed.model);
      setFormatLabel(FORMAT_LABELS[processed.format]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível ler a imagem da skin.');
    }
  };

  const handleSelectPreset = (idx: number) => {
    const spec = PRESET_SKINS[idx];
    if (!spec) return;
    setError('');
    setSkinUrl(generatePresetSkinDataUrl(spec));
    setModel(spec.model);
    setFormatLabel(`Skin Pronta: ${spec.name} (64×64)`);
  };

  const handleApply = async () => {
    setBusy(true);
    setError('');
    try {
      const face = useAsPhoto ? await extractFaceFromSkinDataUrl(skinUrl).catch(() => undefined) : undefined;
      await onApplySkin(skinUrl, model, face);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao aplicar skin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
      <div className="mc-dark-panel w-full max-w-3xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
          <h2 className="text-base font-bold text-amber-300 mc-font">ESTÚDIO DE SKINS MINECRAFT 3D</h2>
          <button type="button" onClick={onClose} aria-label="Fechar estúdio de skins" className="mc-btn px-2 py-1 text-xs">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto mc-scroll grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5">
          {/* Left: Live 3D Avatar Preview */}
          <div className="bg-slate-900/90 border border-slate-700 p-3 flex flex-col items-center">
            <SkinPreviewCanvas skinDataUrl={skinUrl} skinModel={model} width={210} height={260} />
            <div className="text-[11px] text-slate-300 text-center mt-2">{formatLabel}</div>
            <div className="mt-2 flex items-center gap-2">
              <img src={skinUrl} alt="Mapa 64x64 da skin" className="w-12 h-12 pixelated border border-slate-600 bg-slate-950" />
              <div className="text-[11px] text-slate-400 leading-tight">
                Textura 64×64 aplicada ao avatar 3D e sincronizada com outros jogadores.
              </div>
            </div>
          </div>

          {/* Right: Upload + Model + Presets */}
          <div className="space-y-4">
            {error && (
              <div className="bg-red-950/80 border border-red-500 text-red-200 px-3 py-2 text-xs">
                {error}
              </div>
            )}

            <div className="bg-slate-900 border border-slate-700 p-3 space-y-2">
              <div className="text-xs font-bold text-emerald-300">1. ENVIAR ARQUIVO DE SKIN (PNG MINECRAFT)</div>
              <p className="text-xs text-slate-400">
                Reconhece automaticamente skins 64×64 (2 camadas), 64×32 antigas (espelhadas) e HD (128×128 / 256×256), detectando braço Clássico (4px) ou Fino (3px).
              </p>
              <label className="mc-btn mc-btn-green text-xs cursor-pointer inline-flex">
                <Upload className="w-4 h-4" />
                Escolher Imagem PNG de Skin...
                <input type="file" accept="image/png,image/*" onChange={handleFileChange} className="hidden" />
              </label>
            </div>

            <div className="bg-slate-900 border border-slate-700 p-3 space-y-2">
              <div className="text-xs font-bold text-slate-200">2. MODELO DOS BRAÇOS</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setModel('classic')}
                  className={`mc-btn text-xs py-2 ${model === 'classic' ? 'mc-btn-green' : ''}`}
                >
                  Clássico (4px · Steve)
                </button>
                <button
                  type="button"
                  onClick={() => setModel('slim')}
                  className={`mc-btn text-xs py-2 ${model === 'slim' ? 'mc-btn-green' : ''}`}
                >
                  Fino (3px · Alex)
                </button>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-700 p-3 space-y-2">
              <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                3. SKINS PRONTAS RÁPIDAS
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PRESET_SKINS.map((spec, idx) => (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() => handleSelectPreset(idx)}
                    className="mc-btn text-xs py-1.5 justify-start"
                  >
                    <span className="w-3 h-3 border border-black shrink-0" style={{ backgroundColor: spec.shirt }} />
                    <span>{spec.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {hasAccount && (
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAsPhoto}
                  onChange={(e) => setUseAsPhoto(e.target.checked)}
                  className="accent-emerald-500"
                />
                <UserCheck className="w-4 h-4 text-emerald-400" />
                Também atualizar minha foto de perfil com o rosto desta skin
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="mc-btn text-xs px-4">
                Cancelar
              </button>
              <button type="button" disabled={busy} onClick={handleApply} className="mc-btn mc-btn-green text-sm px-5">
                <Check className="w-4 h-4" />
                {busy ? 'Aplicando...' : 'Aplicar Skin ao Avatar'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
