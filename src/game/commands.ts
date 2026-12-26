import { GameMode, PlayerPermissions, TimeMode, WeatherMode } from '../types/game';

export interface CommandActor {
  id: string;
  name: string;
  handle: string;
  isHost: boolean;
  permissions: PlayerPermissions;
}

export interface CommandPlayerEntry {
  id: string;
  name: string;
  handle: string;
  x: number;
  y: number;
  z: number;
}

export type ParsedCommandAction =
  | { type: 'time'; timeMode: TimeMode; label: string }
  | { type: 'weather'; weather: WeatherMode; label: string }
  | { type: 'tp_player'; playerId: string; targetPlayerId: string }
  | { type: 'tp_coords'; playerId: string; x: number; y: number; z: number }
  | { type: 'tphere'; targetPlayerId: string }
  | { type: 'gamemode'; mode: GameMode }
  | { type: 'fly' }
  | { type: 'speed'; value: number }
  | { type: 'heal' }
  | { type: 'feed' }
  | { type: 'clear' }
  | { type: 'kit' }
  | { type: 'spawn' }
  | { type: 'setspawn' }
  | { type: 'grow' }
  | { type: 'save' }
  | { type: 'give'; term: string; amount: number }
  | { type: 'rule'; rule: 'fluids' | 'keep' | 'hunger' | 'dmg' | 'growth'; value: boolean | number }
  | { type: 'help'; message: string }
  | { type: 'error'; message: string };

export function normalizeText(t: string): string {
  return String(t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const TIME_MAP: Record<string, { mode: TimeMode; label: string }> = {
  day: { mode: 0, label: 'Dia (Manhã)' },
  dia: { mode: 0, label: 'Dia (Manhã)' },
  manha: { mode: 0, label: 'Dia (Manhã)' },
  noon: { mode: 0, label: 'Meio-dia' },
  meiodia: { mode: 0, label: 'Meio-dia' },
  sunset: { mode: 1, label: 'Entardecer / Tarde' },
  afternoon: { mode: 1, label: 'Entardecer / Tarde' },
  tarde: { mode: 1, label: 'Entardecer / Tarde' },
  entardecer: { mode: 1, label: 'Entardecer / Tarde' },
  evening: { mode: 1, label: 'Entardecer / Tarde' },
  night: { mode: 2, label: 'Noite' },
  noite: { mode: 2, label: 'Noite' },
  midnight: { mode: 2, label: 'Meia-noite' },
};

const WEATHER_MAP: Record<string, { weather: WeatherMode; label: string }> = {
  clear: { weather: 'clear', label: 'Sol / Céu Limpo' },
  sun: { weather: 'clear', label: 'Sol / Céu Limpo' },
  sol: { weather: 'clear', label: 'Sol / Céu Limpo' },
  limpo: { weather: 'clear', label: 'Sol / Céu Limpo' },
  rain: { weather: 'rain', label: 'Chuva' },
  chuva: { weather: 'rain', label: 'Chuva' },
  chover: { weather: 'rain', label: 'Chuva' },
  thunder: { weather: 'thunder', label: 'Tempestade com Raios' },
  storm: { weather: 'thunder', label: 'Tempestade com Raios' },
  tempestade: { weather: 'thunder', label: 'Tempestade com Raios' },
};

export function findPlayerMatch(
  query: string,
  players: CommandPlayerEntry[],
): CommandPlayerEntry | null {
  const q = normalizeText(query).replace(/^@/, '');
  if (!q) return null;
  const exact = players.find(
    (p) =>
      normalizeText(p.handle) === q ||
      normalizeText(p.id) === q ||
      normalizeText(p.name) === q,
  );
  if (exact) return exact;
  return (
    players.find(
      (p) =>
        normalizeText(p.handle).includes(q) ||
        normalizeText(p.name).includes(q) ||
        normalizeText(p.id).includes(q),
    ) || null
  );
}

export function canUseCheatCommand(
  actor: CommandActor,
  allowCheats: boolean,
): boolean {
  if (actor.isHost) return true;
  return allowCheats && actor.permissions.canUseCheats;
}

export function parseMinecraftCommand(
  rawLine: string,
  actor: CommandActor,
  players: CommandPlayerEntry[],
  allowCheats: boolean,
): ParsedCommandAction {
  const trimmed = String(rawLine || '').trim().replace(/^\/+/, '');
  if (!trimmed) return { type: 'error', message: 'Comando vazio.' };

  const parts = trimmed.split(/\s+/);
  const cmd = normalizeText(parts[0]);
  const args = parts.slice(1);
  const rest = args.join(' ');

  if (cmd === 'help' || cmd === 'ajuda') {
    return {
      type: 'help',
      message:
        'Comandos: /tp <jogador|x y z> · /tphere <jogador> · /time set dia|tarde|noite · /weather clear|rain|thunder · /gamemode creative|survival · /fly · /speed <1-5> · /give <item> [qtd] · /heal · /feed · /kit · /spawn · /setspawn · /clear · /grow',
    };
  }

  // Cheat gate
  if (!canUseCheatCommand(actor, allowCheats)) {
    return {
      type: 'error',
      message: allowCheats
        ? 'Você não tem permissão de trapaça do anfitrião neste mundo.'
        : 'Trapaças estão desativadas pelo anfitrião neste mapa.',
    };
  }

  // Time
  if (cmd === 'time' || cmd === 'hora') {
    const token = normalizeText(args[0] === 'set' ? args[1] : args[0]);
    const hit = TIME_MAP[token];
    if (!hit) {
      return { type: 'error', message: 'Use: /time set dia | tarde | noite' };
    }
    return { type: 'time', timeMode: hit.mode, label: hit.label };
  }
  if (TIME_MAP[cmd]) {
    const hit = TIME_MAP[cmd];
    return { type: 'time', timeMode: hit.mode, label: hit.label };
  }

  // Weather
  if (cmd === 'weather' || cmd === 'clima') {
    const token = normalizeText(args[0]);
    const hit = WEATHER_MAP[token];
    if (!hit) {
      return { type: 'error', message: 'Use: /weather clear | rain | thunder' };
    }
    return { type: 'weather', weather: hit.weather, label: hit.label };
  }
  if (WEATHER_MAP[cmd]) {
    const hit = WEATHER_MAP[cmd];
    return { type: 'weather', weather: hit.weather, label: hit.label };
  }

  // Teleport
  if (cmd === 'tphere' || cmd === 'trazer') {
    const target = findPlayerMatch(rest, players);
    if (!target) {
      return { type: 'error', message: `Jogador não encontrado: ${rest || '?'}` };
    }
    return { type: 'tphere', targetPlayerId: target.id };
  }

  if (cmd === 'tp' || cmd === 'teleport' || cmd === 'ir') {
    if (args.length >= 3 && args.slice(0, 3).every((n) => !Number.isNaN(Number(n)))) {
      return {
        type: 'tp_coords',
        playerId: actor.id,
        x: Number(args[0]),
        y: Number(args[1]),
        z: Number(args[2]),
      };
    }
    if (args.length === 2) {
      const p1 = args[0] === '@s' ? { id: actor.id } : findPlayerMatch(args[0], players);
      const p2 = args[1] === '@s' ? { id: actor.id } : findPlayerMatch(args[1], players);
      if (!p1 || !p2) {
        return { type: 'error', message: 'Jogador(es) não encontrado(s) para /tp.' };
      }
      return { type: 'tp_player', playerId: p1.id, targetPlayerId: p2.id };
    }
    if (args.length === 1) {
      const target = findPlayerMatch(args[0], players);
      if (!target) {
        return { type: 'error', message: `Jogador não encontrado: ${args[0]}` };
      }
      return { type: 'tp_player', playerId: actor.id, targetPlayerId: target.id };
    }
    return { type: 'error', message: 'Use: /tp <jogador> ou /tp <x> <y> <z>' };
  }

  // Gamemode
  if (cmd === 'creative' || cmd === 'criativo') return { type: 'gamemode', mode: 'creative' };
  if (cmd === 'survival' || cmd === 'sobrevivencia') return { type: 'gamemode', mode: 'survival' };
  if (cmd === 'gamemode' || cmd === 'gm') {
    const g = normalizeText(args[0]);
    if (g === 'c' || g === '1' || g.startsWith('creat') || g.startsWith('criat')) {
      return { type: 'gamemode', mode: 'creative' };
    }
    if (g === 's' || g === '0' || g.startsWith('surv') || g.startsWith('sobre')) {
      return { type: 'gamemode', mode: 'survival' };
    }
    return { type: 'error', message: 'Use: /gamemode creative | survival' };
  }

  if (cmd === 'fly' || cmd === 'voar') return { type: 'fly' };
  if (cmd === 'speed' || cmd === 'velocidade') {
    const val = Math.max(0.5, Math.min(5, Number(args[0]) || 1));
    return { type: 'speed', value: val };
  }
  if (cmd === 'heal' || cmd === 'curar') return { type: 'heal' };
  if (cmd === 'feed' || cmd === 'saciar') return { type: 'feed' };
  if (cmd === 'clear' || cmd === 'limpar') return { type: 'clear' };
  if (cmd === 'kit') return { type: 'kit' };
  if (cmd === 'spawn' || cmd === 'home' || cmd === 'ilha') return { type: 'spawn' };
  if (cmd === 'setspawn') return { type: 'setspawn' };
  if (cmd === 'grow' || cmd === 'crescer') return { type: 'grow' };
  if (cmd === 'save' || cmd === 'salvar') return { type: 'save' };

  if (cmd === 'give' || cmd === 'dar') {
    const m = rest.match(/^(.*?)(?:\s+(\d+))?$/);
    const term = m?.[1]?.trim() || '';
    if (!term) return { type: 'error', message: 'Use: /give <item> [quantidade]' };
    const amount = Math.min(2304, Math.max(1, Number(m?.[2]) || 64));
    return { type: 'give', term, amount };
  }

  const boolVal = /^(on|sim|true|1|ligar)$/i.test(args[0] || '');
  if (cmd === 'fluids' || cmd === 'fluidos') return { type: 'rule', rule: 'fluids', value: boolVal };
  if (cmd === 'keepinv' || cmd === 'manter') return { type: 'rule', rule: 'keep', value: boolVal };
  if (cmd === 'hunger' || cmd === 'fome') return { type: 'rule', rule: 'hunger', value: boolVal };
  if (cmd === 'damage' || cmd === 'dano') return { type: 'rule', rule: 'dmg', value: boolVal };
  if (cmd === 'growth' || cmd === 'crescimento') {
    return { type: 'rule', rule: 'growth', value: Math.max(0.25, Math.min(50, Number(args[0]) || 1)) };
  }

  return { type: 'error', message: `Comando desconhecido: /${cmd}. Digite /help` };
}
