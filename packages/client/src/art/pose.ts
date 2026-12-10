/**
 * Poses dos personagens (puro, sem Phaser): dado o tipo de animação e o tempo, devolve onde ficam
 * a cabeça e as mãos. Coordenadas locais do personagem, em pixels:
 *   a = para frente (em direção à mesa), b = para a direita do personagem; origem = centro da cadeira.
 */

export type PoseKind = 'idle' | 'think' | 'play' | 'win' | 'lose' | 'taunt' | 'hit' | 'draw' | 'uno';

export interface HandPose {
  a: number;
  b: number;
  /** Escala da mão (mão levantada fica maior, vista de cima). */
  s: number;
}

export interface Pose {
  /** Deslocamento do tronco para frente (negativo = recua). */
  torso: number;
  headA: number;
  headB: number;
  /** Inclinação da cabeça, em radianos. */
  tilt: number;
  r: HandPose;
  l: HandPose;
  /** Carta na mão direita (durante a jogada). */
  card: boolean;
}

export interface PoseCtx {
  /** Distância da cadeira até as cartas na mão. */
  rest: number;
  /** Distância da cadeira até o centro da mesa (onde a carta cai). */
  reach: number;
  /** Afastamento lateral das mãos em repouso. */
  spread: number;
}

/** Duração (ms) das animações que acabam sozinhas; as demais ficam até o jogo trocar a pose. */
export const POSE_MS: Record<PoseKind, number | null> = {
  idle: null,
  think: null,
  play: 900,
  win: null,
  lose: null,
  taunt: 1200,
  hit: 1000,
  draw: 900,
  uno: 1400,
};

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const ease = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export function restPose(ctx: PoseCtx, clock = 0): Pose {
  const breath = Math.sin(clock / 650) * 0.7;
  const wob = Math.sin(clock / 900) * 0.6;
  return {
    torso: breath,
    headA: breath * 0.5,
    headB: 0,
    tilt: Math.sin(clock / 2300) * 0.06,
    r: { a: ctx.rest - 12 + wob, b: ctx.spread, s: 1 },
    l: { a: ctx.rest - 12 - wob, b: -ctx.spread, s: 1 },
    card: false,
  };
}

/** Pose no instante `elapsed` (ms desde que a animação começou). `clock` é o relógio geral (respiração). */
export function poseAt(kind: PoseKind, elapsed: number, clock: number, ctx: PoseCtx): Pose {
  const base = restPose(ctx, clock);
  const dur = POSE_MS[kind];
  if (dur !== null && elapsed >= dur) return base;
  const e = Math.max(0, elapsed);

  switch (kind) {
    case 'idle':
      return base;

    case 'think': {
      const k = ease(e / 250);
      base.r = { a: mix(base.r.a, 11, k), b: mix(base.r.b, 9, k), s: mix(1, 1.15, k) };
      base.tilt = 0.18 * k + Math.sin(clock / 500) * 0.03 * k;
      base.headB = 1.5 * k;
      return base;
    }

    case 'play': {
      const p = e / (dur as number);
      const out = p < 0.35 ? ease(p / 0.35) : p < 0.5 ? 1 : 1 - ease((p - 0.5) / 0.5);
      const target = ctx.reach - 8;
      base.r = { a: mix(ctx.rest - 12, target, out), b: mix(ctx.spread, 0, out), s: mix(1, 1.1, out) };
      base.torso += 3 * out;
      base.headA += 2 * out;
      base.card = p < 0.45;
      return base;
    }

    case 'draw': {
      // A mão vai até o monte, pega uma carta e volta com ela.
      const p = e / (dur as number);
      const out = p < 0.35 ? ease(p / 0.35) : p < 0.45 ? 1 : 1 - ease((p - 0.45) / 0.55);
      base.r = { a: mix(ctx.rest - 12, ctx.reach - 8, out), b: mix(ctx.spread, 0, out), s: mix(1, 1.1, out) };
      base.torso += 3 * out;
      base.headA += 2 * out;
      base.card = p > 0.4 && p < 0.95;
      return base;
    }

    case 'uno': {
      // Grita "UNO!": mãos para o alto e um pulinho.
      const k = Math.sin(Math.PI * clamp01(e / (dur as number)));
      const hop = Math.abs(Math.sin(e / 110)) * 3 * k;
      base.r = { a: base.r.a + (14 + hop) * k, b: ctx.spread + 14 * k, s: mix(1, 1.35, k) };
      base.l = { a: base.l.a + (14 + hop) * k, b: -(ctx.spread + 14 * k), s: mix(1, 1.35, k) };
      base.torso += hop;
      return base;
    }

    case 'win': {
      const k = ease(e / 200);
      const wave = Math.sin(e / 120) * 5;
      base.r = { a: mix(base.r.a, 20 + Math.sin(e / 150) * 4, k), b: mix(base.r.b, ctx.spread + 16 + wave, k), s: mix(1, 1.35, k) };
      base.l = { a: mix(base.l.a, 20 - Math.sin(e / 150) * 4, k), b: mix(base.l.b, -(ctx.spread + 16) + wave, k), s: mix(1, 1.35, k) };
      base.torso += Math.sin(e / 150) * 1.5 * k;
      base.tilt = Math.sin(e / 200) * 0.1 * k;
      return base;
    }

    case 'lose': {
      const k = ease(e / 300);
      base.r = { a: mix(base.r.a, 6, k), b: mix(base.r.b, 12, k), s: mix(1, 1.1, k) };
      base.l = { a: mix(base.l.a, 6, k), b: mix(base.l.b, -12, k), s: mix(1, 1.1, k) };
      base.torso += -3 * k + Math.sin(e / 90) * 0.6 * k;
      base.headA += -3 * k;
      return base;
    }

    case 'taunt': {
      const k = Math.sin(Math.PI * clamp01(e / (dur as number)));
      base.r = { a: base.r.a + (10 + Math.sin(e / 90) * 8) * k, b: ctx.spread, s: mix(1, 1.2, k) };
      base.l = { a: base.l.a + (10 - Math.sin(e / 90) * 8) * k, b: -ctx.spread, s: mix(1, 1.2, k) };
      base.torso += Math.sin(e / 90) * 1 * k;
      return base;
    }

    case 'hit': {
      const decay = Math.exp(-e / 260);
      base.torso += -5 * decay;
      base.headA += -3 * decay;
      base.tilt = Math.sin(e / 55) * 0.22 * Math.exp(-e / 500);
      base.r = { ...base.r, b: base.r.b + 6 * decay, s: 1 + 0.25 * decay };
      base.l = { ...base.l, b: base.l.b - 6 * decay, s: 1 + 0.25 * decay };
      return base;
    }
  }
}
