/**
 * Personagem personalizável: só números pequenos (a arte vive no cliente).
 * Sintaxe "apagável" (sem enums): o Node executa este arquivo direto.
 */

export const BODIES = ['f', 'm'] as const;
export type Body = (typeof BODIES)[number];

/** Quantidade de opções de cada traço (a arte do cliente tem a mesma quantidade). */
export const LOOK_COUNTS = {
  skin: 6,
  hairStyle: 8,
  hairColor: 8,
  outfitStyle: 5,
  outfitColor: 8,
  /** 0 = sem chapéu. */
  hat: 8,
  hatColor: 8,
  /** 0 = sem copo / sem petisco (ficam ao lado da cadeira). */
  drink: 6,
  snack: 8,
} as const;

export interface Appearance {
  body: Body;
  skin: number;
  hairStyle: number;
  hairColor: number;
  outfitStyle: number;
  outfitColor: number;
  hat: number;
  hatColor: number;
  drink: number;
  snack: number;
}

export const DEFAULT_LOOK: Appearance = { body: 'f', skin: 2, hairStyle: 0, hairColor: 1, outfitStyle: 0, outfitColor: 0, hat: 0, hatColor: 0, drink: 0, snack: 0 };

const inRange = (v: unknown, n: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n;

/** Valida uma aparência vinda da rede; devolve null se for inválida. */
export function parseAppearance(raw: unknown): Appearance | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.body !== 'f' && r.body !== 'm') return null;
  if (!inRange(r.skin, LOOK_COUNTS.skin)) return null;
  if (!inRange(r.hairStyle, LOOK_COUNTS.hairStyle)) return null;
  if (!inRange(r.hairColor, LOOK_COUNTS.hairColor)) return null;
  if (!inRange(r.outfitStyle, LOOK_COUNTS.outfitStyle)) return null;
  if (!inRange(r.outfitColor, LOOK_COUNTS.outfitColor)) return null;
  // Personagens guardados antes dos acessórios não têm esses campos: valem "nenhum". Se vierem, têm que ser válidos.
  const opt = (v: unknown, n: number): number | null => (v === undefined ? 0 : inRange(v, n) ? v : null);
  const hat = opt(r.hat, LOOK_COUNTS.hat);
  const hatColor = opt(r.hatColor, LOOK_COUNTS.hatColor);
  const drink = opt(r.drink, LOOK_COUNTS.drink);
  const snack = opt(r.snack, LOOK_COUNTS.snack);
  if (hat === null || hatColor === null || drink === null || snack === null) return null;
  return {
    body: r.body,
    skin: r.skin,
    hairStyle: r.hairStyle,
    hairColor: r.hairColor,
    outfitStyle: r.outfitStyle,
    outfitColor: r.outfitColor,
    hat,
    hatColor,
    drink,
    snack,
  };
}

/** Aparência sorteada; `rand` devolve um número em [0, 1). */
export function randomAppearance(rand: () => number = Math.random): Appearance {
  const pick = (n: number) => Math.min(n - 1, Math.floor(rand() * n));
  return {
    body: rand() < 0.5 ? 'f' : 'm',
    skin: pick(LOOK_COUNTS.skin),
    hairStyle: pick(LOOK_COUNTS.hairStyle),
    hairColor: pick(LOOK_COUNTS.hairColor),
    outfitStyle: pick(LOOK_COUNTS.outfitStyle),
    outfitColor: pick(LOOK_COUNTS.outfitColor),
    // Acessórios: metade das vezes sem nada, para o sorteio não vir sempre carregado.
    hat: rand() < 0.5 ? 0 : pick(LOOK_COUNTS.hat),
    hatColor: pick(LOOK_COUNTS.hatColor),
    drink: rand() < 0.5 ? 0 : pick(LOOK_COUNTS.drink),
    snack: rand() < 0.5 ? 0 : pick(LOOK_COUNTS.snack),
  };
}

// ------------------------------------------------------------------ provocações (emojis)

/** Emojis permitidos nas provocações (o servidor recusa qualquer outro). */
export const EMOTES = ['😏', '🤣', '😡', '👏', '😭', '🔥', '🍺', '👉'] as const;
export type Emote = (typeof EMOTES)[number];
export const isEmote = (v: unknown): v is Emote => typeof v === 'string' && (EMOTES as readonly string[]).includes(v);

/** Tempo mínimo entre duas provocações do mesmo jogador. */
export const EMOTE_COOLDOWN_MS = 1500;

/** Provocação de `fromId` (para `toId`, ou para todos se null). Efêmera: não faz parte do estado do jogo. */
export interface EmotePayload {
  fromId: string;
  toId: string | null;
  emoji: Emote;
  /** Número crescente por sala, para o cliente não repetir a mesma animação. */
  n: number;
}
