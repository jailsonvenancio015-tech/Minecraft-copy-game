/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Copy, Download, Pencil, Plus, RotateCcw, Search, Sprout, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { BlockDef } from '../types/game.ts';
import {
  ALL_BIOMES_ORDER,
} from '../game/worldGen.ts';
import {
  drawBlockTextureToCanvas,
  generateBlockPatternTexture,
  makePlantTex,
  PLANT_KINDS,
  SH,
} from '../game/blocks.ts';

interface BlockStudioModalProps {
  registry: Record<number, BlockDef>;
  initialTab?: 'library' | 'creator' | 'plants';
  initialEditId?: number | null;
  onSaveBlock: (block: BlockDef) => void;
  onDeleteBlock: (id: number) => void;
  onDuplicateBlock?: (block: BlockDef) => void;
  onResetRegistry?: () => void;
  onImportRegistry?: (blocks: Record<number, BlockDef>) => void;
  onEquipBlock: (id: number) => void;
  onClose: () => void;
}

const PATTERNS: Array<{ id: string; label: string }> = [
  { id: 'brick', label: 'Tijolos' },
  { id: 'checker', label: 'Xadrez' },
  { id: 'stripes', label: 'Listras' },
  { id: 'diag', label: 'Diagonal' },
  { id: 'wood', label: 'Tábuas' },
  { id: 'stone', label: 'Pedras' },
  { id: 'tile', label: 'Azulejos' },
  { id: 'dots', label: 'Bolinhas' },
  { id: 'waves', label: 'Ondas' },
  { id: 'plates', label: 'Placas Metal' },
];

export function BlockStudioModal({
  registry,
  initialTab = 'library',
  initialEditId = null,
  onSaveBlock,
  onDeleteBlock,
  onDuplicateBlock,
  onResetRegistry,
  onImportRegistry,
  onEquipBlock,
  onClose,
}: BlockStudioModalProps) {
  const [tab, setTab] = useState<'library' | 'creator' | 'plants'>(initialTab);
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [confirmReset, setConfirmReset] = useState(false);

  // Edit existing block or create new
  const [editingId, setEditingId] = useState<number | null>(initialEditId);
  const [name, setName] = useState('Bloco Personalizado');
  const [category, setCategory] = useState('Personalizado');
  const [soundType, setSoundType] = useState<BlockDef['soundType']>('stone');
  const [appearance, setAppearance] = useState<'solid' | 'gradient' | 'noise' | 'pattern' | 'texture'>('pattern');
  const [colorHex, setColorHex] = useState('#10b981');
  const [c2Hex, setC2Hex] = useState('#1e293b');
  const [c3Hex, setC3Hex] = useState('#38bdf8');
  const [gradStyle, setGradStyle] = useState('linear-v');
  const [noiseDensity, setNoiseDensity] = useState(8);
  const [patternStyle, setPatternStyle] = useState('brick');
  const [customTexture, setCustomTexture] = useState<string | null>(null);
  const [faceTop, setFaceTop] = useState<string | null>(null);
  const [faceSide, setFaceSide] = useState<string | null>(null);
  const [faceBottom, setFaceBottom] = useState<string | null>(null);

  const [shape, setShape] = useState('full');
  const [slabH, setSlabH] = useState(0.5);
  const [slabMode, setSlabMode] = useState<'auto' | 'bottom' | 'top'>('auto');
  const [transparent, setTransparent] = useState(false);
  const [opacity, setOpacity] = useState(0.75);
  const [passable, setPassable] = useState(false);
  const [continuous, setContinuous] = useState(false);
  const [tileSize, setTileSize] = useState(1);
  const [smooth, setSmooth] = useState(false);

  // WorldGen
  const [wgEnabled, setWgEnabled] = useState(false);
  const [wgMode, setWgMode] = useState<'scatter' | 'surface'>('scatter');
  const [wgDensity, setWgDensity] = useState(10);
  const [wgBiomes, setWgBiomes] = useState<string[]>([]);

  // V55 Special mechanics
  const [emitLight, setEmitLight] = useState(false);
  const [lightColor, setLightColor] = useState('#ffd966');
  const [lightIntensity, setLightIntensity] = useState(1.6);
  const [lightRange, setLightRange] = useState(14);

  const [timedEnabled, setTimedEnabled] = useState(false);
  const [timedOn, setTimedOn] = useState(2.0);
  const [timedOff, setTimedOff] = useState(6.0);

  const [speedMult, setSpeedMult] = useState(1.0);
  const [slowFactor, setSlowFactor] = useState(1.0);
  const [windForce, setWindForce] = useState(0);
  const [repelForce, setRepelForce] = useState(0);
  const [repelRadius, setRepelRadius] = useState(4);
  const [bounceEnabled, setBounceEnabled] = useState(false);
  const [bounceHeight, setBounceHeight] = useState(6);
  const [damageAmount, setDamageAmount] = useState(0);
  const [healAmount, setHealAmount] = useState(0);
  const [burnDuration, setBurnDuration] = useState(0);
  const [checkpoint, setCheckpoint] = useState(false);
  const [teleportGroup, setTeleportGroup] = useState(0);
  const [teleportSide, setTeleportSide] = useState<1 | 2>(1);

  // Plant creator state
  const [plantName, setPlantName] = useState('Planta Mágica');
  const [plantKind, setPlantKind] = useState<'flower' | 'grass' | 'mush'>('flower');
  const [plantTint, setPlantTint] = useState('#4ade80');
  const [plantScale, setPlantScale] = useState(1.0);
  const [plantJitter, setPlantJitter] = useState(true);
  const [plantTex, setPlantTex] = useState<string | null>(null);

  const isoCanvasRef = useRef<HTMLCanvasElement>(null);

  const loadBlockIntoEditor = (b: BlockDef) => {
    setEditingId(b.id);
    setName(b.name);
    setCategory(b.category || 'Personalizado');
    setSoundType(b.soundType || 'stone');
    setShape(b.shape || 'full');
    setSlabH(b.slabH ?? 0.5);
    setSlabMode(b.slabMode || 'auto');
    setTransparent(Boolean(b.transparent));
    setOpacity(b.opacity ?? 0.75);
    setPassable(Boolean(b.passable));
    setContinuous(Boolean(b.continuous));
    setTileSize(b.tileSize || 1);
    setSmooth(Boolean(b.smooth));
    const hex = `#${(b.color >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
    setColorHex(hex);
    if (b.patData) {
      setAppearance('pattern');
      setPatternStyle(b.patData.style || 'brick');
      setColorHex(b.patData.c1 || hex);
      setC2Hex(b.patData.c2 || '#1e293b');
      setCustomTexture(null);
    } else if (b.gradData) {
      setAppearance('gradient');
      setColorHex(b.gradData.c1 || hex);
      setC2Hex(b.gradData.c2 || '#1e293b');
      setC3Hex(b.gradData.c3 || '#38bdf8');
      setGradStyle(b.gradData.style || 'linear-v');
      setCustomTexture(null);
    } else if (b.noiseData) {
      setAppearance('noise');
      setColorHex(b.noiseData.c1 || hex);
      setC2Hex(b.noiseData.c2 || '#1e293b');
      setNoiseDensity(b.noiseData.density || 8);
      setCustomTexture(null);
    } else if (b.texture) {
      setAppearance('texture');
      setCustomTexture(b.texture);
    } else {
      setAppearance('solid');
      setCustomTexture(null);
    }
    setFaceTop(b.faces?.top || null);
    setFaceSide(b.faces?.side || null);
    setFaceBottom(b.faces?.bottom || null);
    setWgEnabled(Boolean(b.worldGen?.enabled));
    setWgMode(b.worldGen?.mode || 'scatter');
    setWgDensity(b.worldGen?.density || 10);
    setWgBiomes(b.worldGen?.biomes || []);
    setEmitLight(Boolean(b.emitLight));
    setLightColor(b.lightColor || '#ffd966');
    setLightIntensity(b.lightIntensity ?? 1.6);
    setLightRange(b.lightRange ?? 14);
    setTimedEnabled(Boolean(b.timed?.enabled));
    setTimedOn(b.timed?.onDuration ?? 2);
    setTimedOff(b.timed?.offDuration ?? 6);
    setSpeedMult(b.speed?.enabled ? b.speed.multiplier : 1.0);
    setSlowFactor(b.slow?.enabled ? b.slow.factor : 1.0);
    setWindForce(b.wind?.enabled ? b.wind.force : 0);
    setRepelForce(b.repel?.enabled ? b.repel.force : 0);
    setRepelRadius(b.repel?.radius ?? 4);
    setBounceEnabled(Boolean(b.bounce?.enabled));
    setBounceHeight(b.bounce?.height ?? 6);
    setDamageAmount(b.damage?.enabled ? b.damage.amount : 0);
    setHealAmount(b.heal?.enabled ? b.heal.amount : 0);
    setBurnDuration(b.burn?.enabled ? b.burn.duration : 0);
    setCheckpoint(Boolean(b.checkpoint));
    setTeleportGroup(b.teleport?.groupId || 0);
    setTeleportSide(b.teleport?.side || 1);
    setTab('creator');
  };

  useEffect(() => {
    if (initialEditId && registry[initialEditId]) {
      loadBlockIntoEditor(registry[initialEditId]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEditId]);

  const categories = useMemo(() => {
    const set = new Set<string>(['all']);
    for (const b of Object.values(registry)) {
      if (b && b.id > 0 && !b.item && b.category) set.add(b.category);
    }
    return Array.from(set);
  }, [registry]);

  const blocksList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(registry)
      .filter((b) => b && b.id > 0 && !b.item)
      .filter((b) => catFilter === 'all' || b.category === catFilter)
      .filter((b) => !q || b.name.toLowerCase().includes(q) || String(b.id) === q)
      .sort((a, b) => (a.custom === b.custom ? a.id - b.id : a.custom ? -1 : 1));
  }, [registry, query, catFilter]);

  const customCount = useMemo(
    () => Object.values(registry).filter((b) => b && b.custom).length,
    [registry],
  );

  const previewUri = useMemo(() => {
    if (appearance === 'texture' && customTexture) return customTexture;
    if (appearance === 'solid') {
      return generateBlockPatternTexture('gradient', colorHex, colorHex, 'brick', { c3: colorHex, gradStyle: 'linear-v' });
    }
    if (appearance === 'gradient') {
      return generateBlockPatternTexture('gradient', colorHex, c2Hex, 'brick', { c3: c3Hex, gradStyle });
    }
    if (appearance === 'noise') {
      return generateBlockPatternTexture('noise', colorHex, c2Hex, 'brick', { density: noiseDensity });
    }
    return generateBlockPatternTexture('pattern', colorHex, c2Hex, patternStyle);
  }, [appearance, customTexture, colorHex, c2Hex, c3Hex, gradStyle, noiseDensity, patternStyle]);

  // Draw live Isometric 3D Block preview onto canvas
  useEffect(() => {
    const canvas = isoCanvasRef.current;
    if (!canvas || tab !== 'creator') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = 32;
    tileCanvas.height = 32;
    const tg = tileCanvas.getContext('2d')!;
    if (appearance === 'solid') {
      tg.fillStyle = colorHex;
      tg.fillRect(0, 0, 32, 32);
    } else if (appearance === 'gradient') {
      drawBlockTextureToCanvas(tg, 32, 'gradient', colorHex, c2Hex, 'brick', { c3: c3Hex, gradStyle });
    } else if (appearance === 'noise') {
      drawBlockTextureToCanvas(tg, 32, 'noise', colorHex, c2Hex, 'brick', { density: noiseDensity });
    } else if (appearance === 'pattern') {
      drawBlockTextureToCanvas(tg, 32, 'pattern', colorHex, c2Hex, patternStyle);
    }

    const renderFaces = (texImg?: CanvasImageSource) => {
      const src = texImg || tileCanvas;
      ctx.clearRect(0, 0, 120, 120);
      const hRatio = shape === 'slab' ? slabH : 1;
      const topY = 18 + (1 - hRatio) * 34;
      // Top diamond
      ctx.save();
      ctx.translate(60, topY);
      ctx.transform(1, 0.5, -1, 0.5, 0, 0);
      ctx.drawImage(src, 0, 0, 34, 34);
      ctx.restore();
      // Left face
      ctx.save();
      ctx.translate(26, topY + 17);
      ctx.transform(1, 0.5, 0, hRatio, 0, 0);
      ctx.drawImage(src, 0, 0, 34, 42);
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(0, 0, 34, 42);
      ctx.restore();
      // Right face
      ctx.save();
      ctx.translate(60, topY + 34);
      ctx.transform(1, -0.5, 0, hRatio, 0, 0);
      ctx.drawImage(src, 0, 0, 34, 42);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(0, 0, 34, 42);
      ctx.restore();
    };

    if (appearance === 'texture' && customTexture) {
      const im = new Image();
      im.onload = () => renderFaces(im);
      im.src = customTexture;
    } else {
      renderFaces();
    }
  }, [tab, appearance, customTexture, colorHex, c2Hex, c3Hex, gradStyle, noiseDensity, patternStyle, shape, slabH]);

  const applyQuickPreset = (preset: 'solid' | 'slab' | 'thin' | 'glass' | 'ghost' | 'plant' | 'glow' | 'bounce' | 'lava') => {
    setEditingId(null);
    setPassable(false);
    setTransparent(false);
    setEmitLight(false);
    setBounceEnabled(false);
    setDamageAmount(0);
    setBurnDuration(0);
    setShape('full');

    if (preset === 'solid') {
      setName('Bloco Decorativo');
      setShape('full');
      setAppearance('pattern');
    } else if (preset === 'slab') {
      setName('Laje Personalizada');
      setShape('slab');
      setSlabH(0.5);
    } else if (preset === 'thin') {
      setName('Laje Fina');
      setShape('slab');
      setSlabH(0.2);
    } else if (preset === 'glass') {
      setName('Vidro Colorido');
      setAppearance('solid');
      setColorHex('#7dd3fc');
      setTransparent(true);
      setOpacity(0.45);
      setSoundType('glass');
    } else if (preset === 'ghost') {
      setName('Bloco Fantasma');
      setPassable(true);
      setTransparent(true);
      setOpacity(0.6);
    } else if (preset === 'plant') {
      setTab('plants');
    } else if (preset === 'glow') {
      setName('Bloco Luminoso');
      setAppearance('solid');
      setColorHex('#fef08a');
      setEmitLight(true);
      setLightColor('#fef08a');
      setLightIntensity(2.2);
      setLightRange(18);
    } else if (preset === 'bounce') {
      setName('Trampolim Esmeralda');
      setAppearance('pattern');
      setColorHex('#10b981');
      setC2Hex('#064e3b');
      setBounceEnabled(true);
      setBounceHeight(10);
    } else if (preset === 'lava') {
      setName('Bloco de Perigo');
      setAppearance('noise');
      setColorHex('#ef4444');
      setC2Hex('#7f1d1d');
      setEmitLight(true);
      setLightColor('#fb923c');
      setDamageAmount(4);
      setBurnDuration(4);
    }
  };

  const readPngResized = (file: File, cb: (uri: string) => void) => {
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 32;
        c.height = 32;
        const ctx = c.getContext('2d')!;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, 32, 32);
        cb(c.toDataURL('image/png'));
      };
      img.src = String(fr.result || '');
    };
    fr.readAsDataURL(file);
  };

  const nextCustomId = () => {
    let id = 300;
    while (registry[id]) id++;
    return id;
  };

  const handleSaveBlockSubmit = (e: FormEvent) => {
    e.preventDefault();
    const id = editingId || nextCustomId();
    const numColor = parseInt(colorHex.replace('#', ''), 16) || 0x10b981;
    const isShapeObj = shape === 'cross' || shape === 'slab' || Boolean(SH[shape]);
    const def: BlockDef = {
      id,
      name: name.trim() || `Bloco #${id}`,
      color: numColor,
      soundType,
      transparent: transparent || shape === 'cross' || isShapeObj,
      opacity: transparent ? opacity : 1,
      cutout: shape === 'cross',
      passable: passable || shape === 'cross',
      category: category || 'Personalizado',
      custom: editingId ? Boolean(registry[editingId]?.custom ?? true) : true,
      editedAt: Date.now(),
      shape,
      slabH: shape === 'slab' ? slabH : undefined,
      slabMode: shape === 'slab' ? slabMode : undefined,
      continuous,
      tileSize,
      smooth,
      texture: appearance === 'texture' ? customTexture : previewUri,
      patData: appearance === 'pattern' ? { style: patternStyle, c1: colorHex, c2: c2Hex, size: 16 } : null,
      gradData: appearance === 'gradient' ? { c1: colorHex, c2: c2Hex, c3: c3Hex, style: gradStyle } : null,
      noiseData: appearance === 'noise' ? { c1: colorHex, c2: c2Hex, density: noiseDensity } : null,
      faces: faceTop || faceSide || faceBottom ? { top: faceTop, side: faceSide, bottom: faceBottom } : null,
      worldGen: wgEnabled ? { enabled: true, mode: wgMode, density: wgDensity, biomes: wgBiomes } : null,
      emitLight,
      lightColor: emitLight ? lightColor : null,
      lightIntensity: emitLight ? lightIntensity : undefined,
      lightRange: emitLight ? lightRange : undefined,
      emissive: emitLight ? parseInt(lightColor.replace('#', ''), 16) : undefined,
      timed: timedEnabled ? { enabled: true, onDuration: timedOn, offDuration: timedOff } : null,
      speed: speedMult > 1.05 ? { enabled: true, multiplier: speedMult } : null,
      slow: slowFactor < 0.95 ? { enabled: true, factor: slowFactor } : null,
      wind: windForce > 0.1 ? { enabled: true, force: windForce } : null,
      repel: repelForce > 0.1 ? { enabled: true, force: repelForce, radius: repelRadius } : null,
      bounce: bounceEnabled ? { enabled: true, height: bounceHeight } : null,
      damage: damageAmount > 0 ? { enabled: true, amount: damageAmount } : null,
      heal: healAmount > 0 ? { enabled: true, amount: healAmount } : null,
      burn: burnDuration > 0 ? { enabled: true, duration: burnDuration } : null,
      checkpoint,
      teleport: teleportGroup > 0 ? { groupId: teleportGroup, side: teleportSide } : null,
    };
    onSaveBlock(def);
    onEquipBlock(id);
    setEditingId(null);
    setTab('library');
  };

  const handleCreatePlant = (e: FormEvent) => {
    e.preventDefault();
    const id = nextCustomId();
    const numColor = parseInt(plantTint.replace('#', ''), 16) || 0x4ade80;
    const uri = plantTex || makePlantTex(plantKind, numColor);
    const def: BlockDef = {
      id,
      name: plantName.trim() || `Planta #${id}`,
      color: numColor,
      soundType: 'grass',
      transparent: true,
      cutout: true,
      passable: true,
      shape: 'cross',
      textureType: 'plant',
      texture: uri,
      tint: plantTint,
      plantScale,
      plantJitter,
      worldGen: wgEnabled ? { enabled: true, mode: 'scatter', density: wgDensity, biomes: wgBiomes } : null,
      category: 'Plantas',
      custom: true,
      editedAt: Date.now(),
    };
    onSaveBlock(def);
    onEquipBlock(id);
    setTab('library');
  };

  const handleExportRegistry = () => {
    const blob = new Blob([JSON.stringify(registry, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'world_block_global_blocks.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onImportRegistry) return;
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const parsed = JSON.parse(String(fr.result || '')) as Record<number, BlockDef>;
        if (parsed && typeof parsed === 'object') onImportRegistry(parsed);
      } catch {
        // ignore bad file
      }
    };
    fr.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-3 md:p-6">
      <div className="mc-dark-panel w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-700 bg-slate-950/60">
          <div>
            <h2 className="text-lg font-black text-emerald-400">
              {tab === 'creator' && editingId ? `Editar Bloco #${editingId}` : 'Estúdio de Blocos & Biblioteca Global'}
            </h2>
            <p className="text-[11px] text-slate-400">
              Total: <span className="tabular-nums text-slate-200">{blocksList.length}</span> · Personalizados:{' '}
              <span className="tabular-nums text-emerald-300">{customCount}</span> (salvos globalmente)
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar estúdio" className="mc-btn px-2.5 py-1 text-xs">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-slate-800">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setTab('library')} className={`qchip ${tab === 'library' ? 'active' : ''}`}>
              Biblioteca Global ({blocksList.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setTab('creator');
              }}
              className={`qchip ${tab === 'creator' ? 'active' : ''}`}
            >
              <Plus className="w-3.5 h-3.5" /> Criar Bloco / Laje / Forma
            </button>
            <button type="button" onClick={() => setTab('plants')} className={`qchip ${tab === 'plants' ? 'active' : ''}`}>
              <Sprout className="w-3.5 h-3.5" /> Criar Planta PNG
            </button>
          </div>

          {tab === 'library' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={handleExportRegistry} className="mc-btn text-xs py-1 px-2.5">
                <Download className="w-3.5 h-3.5" /> Exportar
              </button>
              {onImportRegistry && (
                <label className="mc-btn text-xs py-1 px-2.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> Importar
                  <input type="file" accept=".json,application/json" onChange={handleImportJson} className="hidden" />
                </label>
              )}
              {onResetRegistry && (
                confirmReset ? (
                  <button
                    type="button"
                    onClick={() => {
                      onResetRegistry();
                      setConfirmReset(false);
                    }}
                    className="mc-btn mc-btn-red text-xs py-1 px-2.5"
                  >
                    Confirmar Reset Padrão?
                  </button>
                ) : (
                  <button type="button" onClick={() => setConfirmReset(true)} className="mc-btn text-xs py-1 px-2.5">
                    <RotateCcw className="w-3.5 h-3.5" /> Restaurar Padrões
                  </button>
                )
              )}
            </div>
          )}
        </div>

        <div className="p-5 overflow-y-auto mc-scroll flex-1">
          {tab === 'library' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filtrar blocos por nome ou ID..."
                    className="mc-input w-full pl-8 text-xs"
                  />
                </div>
                <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="mc-input text-xs">
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c === 'all' ? 'Todas Categorias' : c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                {blocksList.slice(0, 140).map((b) => {
                  const hex = `#${(b.color >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
                  return (
                    <div key={b.id} className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onEquipBlock(b.id);
                          onClose();
                        }}
                        className="flex items-center gap-2.5 text-left flex-1 min-w-0 cursor-pointer hover:text-emerald-300"
                      >
                        {b.texture ? (
                          <img src={b.texture} alt={b.name} className="w-8 h-8 pixelated rounded border border-black shrink-0" />
                        ) : (
                          <span className="w-8 h-8 rounded border border-black shrink-0" style={{ backgroundColor: hex }} />
                        )}
                        <div className="text-xs truncate">
                          <div className="font-bold text-white truncate">{b.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                            #{b.id} {b.shape && b.shape !== 'full' ? `· ${b.shape}` : ''}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => loadBlockIntoEditor(b)}
                          title="Editar bloco"
                          className="text-slate-400 hover:text-amber-300 p-1 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {onDuplicateBlock && (
                          <button
                            type="button"
                            onClick={() => onDuplicateBlock(b)}
                            title="Duplicar bloco"
                            className="text-slate-400 hover:text-sky-300 p-1 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {b.custom && (
                          <button
                            type="button"
                            onClick={() => onDeleteBlock(b.id)}
                            aria-label={`Excluir bloco ${b.name}`}
                            className="text-slate-400 hover:text-red-400 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'creator' && (
            <form onSubmit={handleSaveBlockSubmit} className="space-y-4 text-xs">
              {/* Quick 1-click presets */}
              <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
                <div className="text-[11px] font-bold text-amber-300 uppercase mb-2">Modelos Rápidos (1 Clique)</div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => applyQuickPreset('solid')} className="qchip">Bloco</button>
                  <button type="button" onClick={() => applyQuickPreset('slab')} className="qchip">Laje</button>
                  <button type="button" onClick={() => applyQuickPreset('thin')} className="qchip">Laje Fina</button>
                  <button type="button" onClick={() => applyQuickPreset('glass')} className="qchip">Vidro</button>
                  <button type="button" onClick={() => applyQuickPreset('ghost')} className="qchip">Sem Colisão</button>
                  <button type="button" onClick={() => applyQuickPreset('plant')} className="qchip">Planta</button>
                  <button type="button" onClick={() => applyQuickPreset('glow')} className="qchip">Luz</button>
                  <button type="button" onClick={() => applyQuickPreset('bounce')} className="qchip">Trampolim</button>
                  <button type="button" onClick={() => applyQuickPreset('lava')} className="qchip">Perigo</button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-4">
                {/* Preview Column */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-col items-center gap-3 self-start">
                  <canvas ref={isoCanvasRef} width={120} height={120} className="rounded-lg bg-slate-950 border border-slate-800" />
                  {previewUri && (
                    <img src={previewUri} alt="Textura 2D" className="w-16 h-16 pixelated border border-slate-600 rounded" />
                  )}
                  <label className="mc-btn text-xs cursor-pointer w-full">
                    <Upload className="w-3.5 h-3.5" />
                    Subir Textura PNG
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) readPngResized(f, (uri) => { setCustomTexture(uri); setAppearance('texture'); });
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Form Fields */}
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Nome do Bloco</label>
                      <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="mc-input w-full" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Categoria</label>
                      <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} className="mc-input w-full" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Som</label>
                      <select value={soundType} onChange={(e) => setSoundType(e.target.value as BlockDef['soundType'])} className="mc-input w-full">
                        <option value="stone">Pedra</option>
                        <option value="wood">Madeira</option>
                        <option value="grass">Grama</option>
                        <option value="glass">Vidro</option>
                        <option value="metal">Metal</option>
                        <option value="sand">Areia</option>
                        <option value="crystal">Cristal</option>
                      </select>
                    </div>
                  </div>

                  {/* Appearance Mode */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-emerald-300">Aparência & Textura</span>
                      <select value={appearance} onChange={(e) => setAppearance(e.target.value as typeof appearance)} className="mc-input text-xs">
                        <option value="solid">Cor Sólida</option>
                        <option value="gradient">Degradê (4 estilos)</option>
                        <option value="noise">Ruído Natural</option>
                        <option value="pattern">Estilos (10 padrões)</option>
                        <option value="texture">Imagem PNG</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div>
                        <label className="block text-[10px] text-slate-400">Cor 1</label>
                        <input type="color" value={colorHex} onChange={(e) => setColorHex(e.target.value)} className="h-8 w-12 bg-black border border-slate-700 rounded" />
                      </div>
                      {appearance !== 'solid' && appearance !== 'texture' && (
                        <div>
                          <label className="block text-[10px] text-slate-400">Cor 2</label>
                          <input type="color" value={c2Hex} onChange={(e) => setC2Hex(e.target.value)} className="h-8 w-12 bg-black border border-slate-700 rounded" />
                        </div>
                      )}
                      {appearance === 'gradient' && (
                        <>
                          <div>
                            <label className="block text-[10px] text-slate-400">Cor 3</label>
                            <input type="color" value={c3Hex} onChange={(e) => setC3Hex(e.target.value)} className="h-8 w-12 bg-black border border-slate-700 rounded" />
                          </div>
                          <div className="flex-1 min-w-[130px]">
                            <label className="block text-[10px] text-slate-400">Direção</label>
                            <select value={gradStyle} onChange={(e) => setGradStyle(e.target.value)} className="mc-input w-full">
                              <option value="linear-v">Vertical</option>
                              <option value="linear-h">Horizontal</option>
                              <option value="linear-d">Diagonal</option>
                              <option value="radial">Radial</option>
                            </select>
                          </div>
                        </>
                      )}
                      {appearance === 'noise' && (
                        <div className="flex-1 min-w-[150px]">
                          <label className="block text-[10px] text-slate-400">Intensidade do Ruído: {noiseDensity}</label>
                          <input type="range" min={2} max={32} value={noiseDensity} onChange={(e) => setNoiseDensity(Number(e.target.value))} className="w-full accent-emerald-500" />
                        </div>
                      )}
                      {appearance === 'pattern' && (
                        <div className="flex-1 min-w-[160px]">
                          <label className="block text-[10px] text-slate-400">Estilo do Padrão</label>
                          <select value={patternStyle} onChange={(e) => setPatternStyle(e.target.value)} className="mc-input w-full">
                            {PATTERNS.map((p) => (
                              <option key={p.id} value={p.id}>{p.label}</option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {/* Per-face uploads */}
                    <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800">
                      <label className="qchip justify-center cursor-pointer text-[11px]">
                        Face Topo {faceTop ? '✓' : ''}
                        <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) readPngResized(f, setFaceTop); }} className="hidden" />
                      </label>
                      <label className="qchip justify-center cursor-pointer text-[11px]">
                        Face Lados {faceSide ? '✓' : ''}
                        <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) readPngResized(f, setFaceSide); }} className="hidden" />
                      </label>
                      <label className="qchip justify-center cursor-pointer text-[11px]">
                        Face Base {faceBottom ? '✓' : ''}
                        <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) readPngResized(f, setFaceBottom); }} className="hidden" />
                      </label>
                    </div>
                  </div>

                  {/* Shape & Continuous */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-semibold text-slate-300 mb-1">Forma 3D</label>
                        <select value={shape} onChange={(e) => setShape(e.target.value)} className="mc-input w-full">
                          <option value="full">Bloco Inteiro (Cubo)</option>
                          <option value="slab">Laje (Espessura Ajustável)</option>
                          <option value="cross">Planta em X (PNG sem fundo)</option>
                          {Object.entries(SH).map(([k, meta]) => (
                            <option key={k} value={k}>{meta.n}</option>
                          ))}
                        </select>
                      </div>
                      {shape === 'slab' && (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-400">Altura: {slabH.toFixed(2)}</label>
                            <input type="range" min={0.1} max={0.9} step={0.05} value={slabH} onChange={(e) => setSlabH(Number(e.target.value))} className="w-full accent-amber-500" />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400">Posição</label>
                            <select value={slabMode} onChange={(e) => setSlabMode(e.target.value as 'auto' | 'bottom' | 'top')} className="mc-input w-full">
                              <option value="auto">Automática</option>
                              <option value="bottom">Embaixo</option>
                              <option value="top">Em cima</option>
                            </select>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-4 pt-1">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} className="accent-emerald-500" />
                        Transparente
                      </label>
                      {transparent && (
                        <label className="flex items-center gap-2">
                          Opacidade:
                          <input type="range" min={0.15} max={0.95} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="w-20 accent-cyan-400" />
                        </label>
                      )}
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={passable} onChange={(e) => setPassable(e.target.checked)} className="accent-emerald-500" />
                        Atravessável
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={continuous} onChange={(e) => setContinuous(e.target.checked)} className="accent-emerald-500" />
                        Textura Contínua
                      </label>
                      {continuous && (
                        <select value={tileSize} onChange={(e) => setTileSize(Number(e.target.value))} className="mc-input py-0.5 text-xs">
                          <option value={1}>1x</option>
                          <option value={2}>2x</option>
                          <option value={4}>4x</option>
                          <option value={8}>8x</option>
                        </select>
                      )}
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={smooth} onChange={(e) => setSmooth(e.target.checked)} className="accent-emerald-500" />
                        Textura Suave
                      </label>
                    </div>
                  </div>

                  {/* WorldGen */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
                    <label className="flex items-center justify-between font-bold text-lime-300 cursor-pointer">
                      <span>Geração Natural no Mundo (Biomas)</span>
                      <input type="checkbox" checked={wgEnabled} onChange={(e) => setWgEnabled(e.target.checked)} className="accent-lime-500" />
                    </label>
                    {wgEnabled && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-2 gap-2">
                          <select value={wgMode} onChange={(e) => setWgMode(e.target.value as 'scatter' | 'surface')} className="mc-input">
                            <option value="scatter">Espalhar sobre o solo</option>
                            <option value="surface">Substituir superfície</option>
                          </select>
                          <div>
                            <label className="text-[10px] text-slate-400">Densidade: {wgDensity}%</label>
                            <input type="range" min={1} max={100} value={wgDensity} onChange={(e) => setWgDensity(Number(e.target.value))} className="w-full accent-lime-500" />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {ALL_BIOMES_ORDER.map((bKey) => {
                            const active = wgBiomes.includes(bKey);
                            return (
                              <button
                                key={bKey}
                                type="button"
                                onClick={() =>
                                  setWgBiomes((prev) => (active ? prev.filter((x) => x !== bKey) : [...prev, bKey]))
                                }
                                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer ${
                                  active ? 'bg-lime-800 border-lime-400 text-white' : 'bg-slate-950 border-slate-800 text-slate-400'
                                }`}
                              >
                                {bKey}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Special V55 Mechanics */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2.5">
                    <div className="font-bold text-amber-300">Poderes & Mecânicas Especiais V55</div>
                    <div className="flex flex-wrap gap-4">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={emitLight} onChange={(e) => setEmitLight(e.target.checked)} className="accent-amber-500" />
                        Emite Luz
                      </label>
                      {emitLight && (
                        <>
                          <input type="color" value={lightColor} onChange={(e) => setLightColor(e.target.value)} className="h-6 w-8 bg-black border border-slate-700" />
                          <span className="text-[11px] text-slate-400">Alcance {lightRange}</span>
                          <input type="range" min={2} max={48} value={lightRange} onChange={(e) => setLightRange(Number(e.target.value))} className="w-20 accent-amber-400" />
                        </>
                      )}
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={timedEnabled} onChange={(e) => setTimedEnabled(e.target.checked)} className="accent-cyan-500" />
                        Bloco Temporizado
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={checkpoint} onChange={(e) => setCheckpoint(e.target.checked)} className="accent-emerald-500" />
                        Checkpoint
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={bounceEnabled} onChange={(e) => setBounceEnabled(e.target.checked)} className="accent-emerald-500" />
                        Trampolim
                      </label>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {bounceEnabled && (
                        <div>
                          <label className="text-[10px] text-slate-400">Altura Mola</label>
                          <input type="number" min={2} max={32} value={bounceHeight} onChange={(e) => setBounceHeight(Number(e.target.value))} className="mc-input w-full" />
                        </div>
                      )}
                      {timedEnabled && (
                        <>
                          <div>
                            <label className="text-[10px] text-slate-400">Segs até Sumir</label>
                            <input type="number" step={0.5} min={0.5} max={20} value={timedOn} onChange={(e) => setTimedOn(Number(e.target.value))} className="mc-input w-full" />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-400">Segs p/ Voltar</label>
                            <input type="number" step={0.5} min={1} max={60} value={timedOff} onChange={(e) => setTimedOff(Number(e.target.value))} className="mc-input w-full" />
                          </div>
                        </>
                      )}
                      <div>
                        <label className="text-[10px] text-slate-400">Velocidade ({speedMult}x)</label>
                        <input type="number" step={0.2} min={1} max={5} value={speedMult} onChange={(e) => setSpeedMult(Number(e.target.value))} className="mc-input w-full" />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Lentidão ({slowFactor}x)</label>
                        <input type="number" step={0.1} min={0.1} max={1} value={slowFactor} onChange={(e) => setSlowFactor(Number(e.target.value))} className="mc-input w-full" />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Vento Ascendente</label>
                        <input type="number" step={0.5} min={0} max={5} value={windForce} onChange={(e) => setWindForce(Number(e.target.value))} className="mc-input w-full" />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Repulsão</label>
                        <input type="number" step={0.5} min={0} max={5} value={repelForce} onChange={(e) => setRepelForce(Number(e.target.value))} className="mc-input w-full" />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Dano</label>
                        <input type="number" min={0} max={20} value={damageAmount} onChange={(e) => setDamageAmount(Number(e.target.value))} className="mc-input w-full" />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Cura</label>
                        <input type="number" min={0} max={20} value={healAmount} onChange={(e) => setHealAmount(Number(e.target.value))} className="mc-input w-full" />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Fogo (segs)</label>
                        <input type="number" min={0} max={20} value={burnDuration} onChange={(e) => setBurnDuration(Number(e.target.value))} className="mc-input w-full" />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Portal Grupo</label>
                        <div className="flex gap-1">
                          <input type="number" min={0} max={99} value={teleportGroup} onChange={(e) => setTeleportGroup(Number(e.target.value))} className="mc-input w-full" />
                          <select value={teleportSide} onChange={(e) => setTeleportSide(Number(e.target.value) as 1 | 2)} className="mc-input">
                            <option value={1}>L1</option>
                            <option value={2}>L2</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    {editingId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setTab('library');
                        }}
                        className="mc-btn text-xs px-4"
                      >
                        Cancelar Edição
                      </button>
                    )}
                    <button type="submit" className="mc-btn mc-btn-green text-sm px-5 py-2">
                      {editingId ? 'Salvar Alterações no Bloco' : 'Salvar na Biblioteca & Equipar'}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}

          {tab === 'plants' && (
            <form onSubmit={handleCreatePlant} className="space-y-4 text-xs max-w-2xl">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Nome da Planta</label>
                  <input type="text" required value={plantName} onChange={(e) => setPlantName(e.target.value)} className="mc-input w-full" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Espécie Base</label>
                  <select value={plantKind} onChange={(e) => setPlantKind(e.target.value as 'flower' | 'grass' | 'mush')} className="mc-input w-full">
                    {Object.keys(PLANT_KINDS).map((k) => (
                      <option key={k} value={k}>
                        {k === 'flower' ? 'Flor' : k === 'mush' ? 'Cogumelo' : 'Grama / Arbusto'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Cor / Tinta</label>
                  <input type="color" value={plantTint} onChange={(e) => setPlantTint(e.target.value)} className="h-9 w-full bg-black border border-slate-700 rounded" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center bg-slate-900 border border-slate-800 rounded-xl p-3">
                <div>
                  <label className="block text-[10px] text-slate-400">Escala da Planta: {plantScale.toFixed(1)}x</label>
                  <input type="range" min={0.4} max={2.0} step={0.1} value={plantScale} onChange={(e) => setPlantScale(Number(e.target.value))} className="w-full accent-emerald-500" />
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={plantJitter} onChange={(e) => setPlantJitter(e.target.checked)} className="accent-emerald-500" />
                  Posição / Giro Aleatório
                </label>
                <label className="mc-btn text-xs cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Subir PNG Sem Fundo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readPngResized(f, setPlantTex);
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex justify-end">
                <button type="submit" className="mc-btn mc-btn-green text-sm px-5 py-2">
                  Criar Planta & Equipar
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
