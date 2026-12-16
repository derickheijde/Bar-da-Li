import type { Appearance } from '@boteco/shared';
import type { Painter } from './painter.ts';
import type { Pose, PoseCtx } from './pose.ts';
import { restPose } from './pose.ts';

/** Paletas (a ordem é a mesma das opções do editor; as quantidades vêm de LOOK_COUNTS). */
export const SKIN_COLORS = [0xfde0c8, 0xf1c27d, 0xd9a066, 0xb9794a, 0x8a5530, 0x5b3a24] as const;
export const HAIR_COLORS = [0x1f1a17, 0x4a2c17, 0x7a4a24, 0xe0b85a, 0xb5481f, 0xb9b9b9, 0x3b6fd6, 0xe86aa8] as const;
export const OUTFIT_COLORS = [0xd1443a, 0xf08a24, 0xe9c53a, 0x3f9b57, 0x2aa6a0, 0x3b6fd6, 0x8a4fc4, 0x3a3a40] as const;

export const SKIN_NAMES = ['Clara', 'Bege', 'Morena clara', 'Morena', 'Escura', 'Bem escura'];
export const HAIR_COLOR_NAMES = ['Preto', 'Castanho escuro', 'Castanho', 'Loiro', 'Ruivo', 'Grisalho', 'Azul', 'Rosa'];
export const OUTFIT_COLOR_NAMES = ['Vermelho', 'Laranja', 'Amarelo', 'Verde', 'Turquesa', 'Azul', 'Roxo', 'Preto'];
export const HAIR_STYLE_NAMES = ['Curto', 'Médio', 'Longo', 'Rabo de cavalo', 'Coque', 'Volumoso', 'Calvo', 'Careca'];
export const OUTFIT_STYLE_NAMES = ['Camiseta', 'Manga longa', 'Jaqueta', 'Regata', 'Moletom'];

export const HAT_NAMES = ['Sem chapéu', 'Boné', 'Cowboy', 'Cartola', 'Gorro', 'Festa', 'Coroa', 'Panamá'];
export const DRINK_NAMES = ['Sem copo', 'Chopp', 'Caipirinha', 'Refri', 'Vinho', 'Café'];
export const SNACK_NAMES = ['Sem petisco', 'Batata frita', 'Amendoim', 'Coxinha', 'Pizza', 'Pipoca', 'Azeitonas', 'Cigarro'];

const shade = (c: number, f: number): number => {
  const r = Math.max(0, Math.min(255, Math.round(((c >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((c >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((c & 255) * f)));
  return (r << 16) | (g << 8) | b;
};

export interface DrawOpts {
  /** Centro da cadeira (onde o personagem senta). */
  x: number;
  y: number;
  /** Direção "para frente" (rumo à mesa), vetor unitário. */
  fx: number;
  fy: number;
  pose: Pose;
  ctx: PoseCtx;
  /** Quantas cartas fechadas ele segura na mesa (0 a 7). */
  cards: number;
  /** Verso das cartas fechadas na mão: acompanha o visual escolhido. */
  cardBack?: 'classic' | 'neon' | 'cabare';
  /** Cartas jogadas ou cartas na mão aparecem na distância ctx.rest. */
  scale?: number;
  /** Copo e petisco ao lado da cadeira. Padrão: sim; no salão, só quem está sentado. */
  props?: boolean;
}

/** Ponto do mundo → coordenadas locais do personagem (a: frente, b: direita), relativas à cadeira. */
export function toLocal(chair: { x: number; y: number }, fx: number, fy: number, pt: { x: number; y: number }): { a: number; b: number } {
  const dx = pt.x - chair.x;
  const dy = pt.y - chair.y;
  return { a: dx * fx + dy * fy, b: dx * -fy + dy * fx };
}

/** Calcula o contexto de pose (distâncias) a partir do desenho geométrico da cadeira e da mão. */
export function poseCtxFor(chair: { x: number; y: number }, hand: { x: number; y: number }, table: { x: number; y: number }): PoseCtx {
  return {
    rest: Math.hypot(hand.x - chair.x, hand.y - chair.y),
    reach: Math.hypot(table.x - chair.x, table.y - chair.y),
    spread: 20,
  };
}

/**
 * Desenha o personagem visto de cima, sentado, de frente para a mesa, com as cartas nas mãos.
 * Só usa as operações do Painter, então roda no Phaser, num <canvas> e nos testes.
 */
export function drawCharacter(p: Painter, look: Appearance, o: DrawOpts): void {
  const { x, y, fx, fy, pose } = o;
  const sc = o.scale ?? 1;
  const vx = -fy;
  const vy = fx;
  /** Coordenada local (a: frente, b: direita) para o mundo. */
  const W = (a: number, b: number): [number, number] => [x + (fx * a + vx * b) * sc, y + (fy * a + vy * b) * sc];
  const poly = (pts: Array<[number, number]>, color: number, alpha = 1) => p.poly(pts.map(([a, b]) => W(a, b)), color, alpha);
  const ell = (a0: number, b0: number, ra: number, rb: number, color: number, alpha = 1, rot = 0) => {
    const pts: Array<[number, number]> = [];
    for (let k = 0; k < 22; k++) {
      const t = (k / 22) * Math.PI * 2;
      const ea = Math.cos(t) * ra;
      const eb = Math.sin(t) * rb;
      pts.push([a0 + ea * Math.cos(rot) - eb * Math.sin(rot), b0 + ea * Math.sin(rot) + eb * Math.cos(rot)]);
    }
    poly(pts, color, alpha);
  };
  const dot = (a: number, b: number, r: number, color: number, alpha = 1) => {
    const [px, py] = W(a, b);
    p.circle(px, py, r * sc, color, alpha);
  };
  const seg = (a1: number, b1: number, a2: number, b2: number, w: number, color: number) => {
    const [x1, y1] = W(a1, b1);
    const [x2, y2] = W(a2, b2);
    p.line(x1, y1, x2, y2, w * sc, color);
  };

  const skin = SKIN_COLORS[look.skin % SKIN_COLORS.length]!;
  const hair = HAIR_COLORS[look.hairColor % HAIR_COLORS.length]!;
  const cloth = OUTFIT_COLORS[look.outfitColor % OUTFIT_COLORS.length]!;
  const female = look.body === 'f';
  const style = look.outfitStyle;
  const sleeveless = style === 3;
  const longSleeve = style === 1 || style === 2 || style === 4;
  const halfW = (female ? 20 : 24) - (sleeveless ? 3 : 0);
  const t = pose.torso;

  // sombra sob a cadeira
  ell(-1, 0, 27, 29, 0x000000, 0.22);

  const glass = 0xdfe9ee;
  /** Copo visto de cima, centrado em (ca, cb) do mundo local do personagem. */
  const drawDrink = (kind: number, ca: number, cb: number): void => {
    dot(ca, cb, 10.5, 0x000000, 0.18); // sombra
    dot(ca, cb, 9.2, 0xd8c7a0); // descanso de copo
    switch (kind) {
      case 1: // chopp: caneca com alça, cerveja e colarinho
        ell(ca, cb + 8, 3.4, 2.4, glass, 0.95);
        dot(ca, cb, 7.2, glass, 0.95);
        dot(ca, cb, 6, 0xe8a317);
        dot(ca, cb, 4.4, 0xfffbe8);
        dot(ca - 1.4, cb - 1.6, 1.3, 0xffffff, 0.9);
        dot(ca + 1.6, cb + 1.4, 1.1, 0xf6e6b0, 0.9);
        break;
      case 2: // caipirinha: limão e gelo
        dot(ca, cb, 7.2, glass, 0.95);
        dot(ca, cb, 6, 0xdff0b4, 0.95);
        dot(ca - 0.5, cb + 0.5, 3.8, 0x5aa832);
        dot(ca - 0.5, cb + 0.5, 3, 0xd7ec8a);
        seg(ca - 0.5, cb + 0.5, ca - 0.5, cb + 3.4, 0.7, 0x5aa832);
        seg(ca - 3, cb - 1.2, ca + 2, cb + 2.2, 0.7, 0x5aa832);
        poly([[ca + 2, cb - 4.6], [ca + 2, cb - 2], [ca + 4.5, cb - 2], [ca + 4.5, cb - 4.6]], 0xffffff, 0.85);
        poly([[ca - 4.5, cb + 2.2], [ca - 4.5, cb + 4.4], [ca - 2.2, cb + 4.4], [ca - 2.2, cb + 2.2]], 0xffffff, 0.8);
        break;
      case 3: // refrigerante com canudo
        dot(ca, cb, 7.2, glass, 0.95);
        dot(ca, cb, 6, 0x3b1d0e);
        dot(ca - 1.6, cb + 1.8, 1.1, 0x7a4a2a, 0.9);
        dot(ca + 1.8, cb - 1.4, 0.9, 0x7a4a2a, 0.9);
        seg(ca + 1, cb - 1, ca - 8, cb + 4.2, 1.8, 0xe23b3b);
        seg(ca - 3, cb + 1.3, ca - 6, cb + 3, 1.8, 0xffffff);
        break;
      case 4: // vinho
        dot(ca, cb, 6.8, glass, 0.75);
        dot(ca, cb, 5.5, 0x7a1230);
        dot(ca - 1.8, cb - 1.8, 1.7, 0xd4607f, 0.7);
        break;
      default: // café: pires, xícara e alça
        dot(ca, cb, 9, 0xffffff);
        ell(ca, cb + 7.4, 3, 2.2, 0xf1f1ee);
        dot(ca, cb, 6.6, 0xf1f1ee);
        dot(ca, cb, 5.2, 0x3a2010);
        dot(ca - 1.4, cb - 1.4, 1.2, 0x7a5030, 0.8);
        break;
    }
  };
  /** Petisco visto de cima, centrado em (ca, cb). */
  const drawSnack = (kind: number, ca: number, cb: number): void => {
    dot(ca, cb, 11.5, 0x000000, 0.18); // sombra
    switch (kind) {
      case 1: // porção de batata frita no cesto
        poly([[ca - 8, cb - 7], [ca - 8, cb + 7], [ca + 8, cb + 7], [ca + 8, cb - 7]], 0xb8321f);
        poly([[ca - 7, cb - 6], [ca - 7, cb + 6], [ca + 7, cb + 6], [ca + 7, cb - 6]], 0xd94a30);
        for (let k = -4; k <= 4; k++) seg(ca - 6 + (k % 2) * 1.2, cb + k * 1.4, ca + 6 - ((k + 1) % 2) * 1.4, cb + k * 1.4 + (k % 3) * 0.5, 1.5, k % 2 ? 0xf6cf45 : 0xe8b832);
        break;
      case 2: // amendoim no pote
        dot(ca, cb, 9, 0x6e4620);
        dot(ca, cb, 7.8, 0xd7b98a);
        for (const [pa, pb] of [[-3, -3], [2, -4], [-4, 1], [1, 0.5], [4, 3], [-1, 4], [3.5, -0.5]] as Array<[number, number]>) {
          ell(ca + pa, cb + pb, 2.2, 1.4, 0xb98240, 1, pa);
          ell(ca + pa - 0.4, cb + pb - 0.3, 1, 0.6, 0xd8a863, 0.8, pa);
        }
        break;
      case 3: // duas coxinhas no guardanapo
        poly([[ca - 8.5, cb - 8.5], [ca - 8.5, cb + 8.5], [ca + 8.5, cb + 8.5], [ca + 8.5, cb - 8.5]], 0xfdfaf0);
        for (const sgn of [-1, 1]) {
          ell(ca, cb + sgn * 3.6, 4.6, 2.9, 0xc27a22, 1, 0.12 * sgn);
          ell(ca - 0.5, cb + sgn * 3.6, 3.6, 2.1, 0xe5a53a, 1, 0.12 * sgn);
          ell(ca - 1.3, cb + sgn * 3.2, 1.4, 0.8, 0xfbe3a0, 0.8);
        }
        break;
      case 4: // fatia de pizza
        poly([[ca - 8, cb - 7], [ca - 8, cb + 7], [ca + 9, cb]], 0xf2c14e);
        poly([[ca - 8, cb - 7], [ca - 8, cb + 7], [ca - 6, cb + 7], [ca - 6, cb - 7]], 0xc98a3d); // borda
        dot(ca - 1, cb - 2.5, 1.9, 0xc23b2b);
        dot(ca + 2.5, cb + 0.6, 1.7, 0xc23b2b);
        dot(ca - 2.5, cb + 3, 1.6, 0xc23b2b);
        dot(ca - 0.5, cb + 0.4, 0.9, 0x3f9b57);
        break;
      case 5: // pipoca no balde listrado
        dot(ca, cb, 9, 0xb8321f);
        dot(ca, cb, 7.6, 0xfdfaf0);
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          seg(ca + Math.cos(ang) * 2, cb + Math.sin(ang) * 2, ca + Math.cos(ang) * 7.6, cb + Math.sin(ang) * 7.6, 1.6, 0xd94a30);
        }
        for (const [pa, pb, r] of [[-2.5, -2, 2.2], [2, -3, 2], [-1, 2.8, 2.2], [3, 2, 1.9], [0, -0.2, 2.4], [-4, 0.5, 1.7]] as Array<[number, number, number]>) {
          dot(ca + pa, cb + pb, r, 0xfff5d6);
          dot(ca + pa + 0.6, cb + pb + 0.5, r * 0.45, 0xf4d77a);
        }
        break;
      case 6: // azeitonas no pote
        dot(ca, cb, 9, 0xe9e2cf);
        dot(ca, cb, 7.6, 0xf7f3e6);
        for (const [pa, pb] of [[-3, -2.5], [2.5, -3], [-1, 2.5], [3, 2.2], [0, -0.3]] as Array<[number, number]>) {
          dot(ca + pa, cb + pb, 2.4, 0x5b7a2a);
          dot(ca + pa - 0.4, cb + pb - 0.4, 0.9, 0x9bbd55, 0.8);
          dot(ca + pa + 0.5, cb + pb + 0.5, 0.8, 0xd13a3a);
        }
        break;
      default: // cigarro aceso no cinzeiro de vidro, com fumaça
        dot(ca, cb, 9.6, 0x9fb4bd);
        dot(ca, cb, 8.4, 0xc9d8de);
        dot(ca, cb, 6.6, 0x8a9ba3);
        for (const [pa, pb, r] of [[2.5, -2, 1.5], [3.5, 1, 1.2], [1, 2.5, 1.3]] as Array<[number, number, number]>) dot(ca + pa, cb + pb, r, 0x5d5d5d, 0.9); // cinzas
        poly([[ca - 1.6, cb - 12], [ca - 1.6, cb - 8.4], [ca + 1.6, cb - 8.4], [ca + 1.6, cb - 12]], 0xc9d8de); // apoio do cinzeiro
        seg(ca + 7, cb - 8.5, ca - 2.5, cb + 3.2, 2.6, 0xf4f1e6); // cigarro
        seg(ca + 7, cb - 8.5, ca + 4.6, cb - 5.7, 2.6, 0xd89a45); // filtro
        dot(ca - 3, cb + 3.8, 1.6, 0xff6a1f); // brasa
        dot(ca - 3, cb + 3.8, 0.8, 0xffd23f);
        for (let k = 0; k < 4; k++) dot(ca - 6 - k * 2.4, cb + 5 + Math.sin(k * 1.6) * 2.2, 1.5 + k * 0.5, 0xe8eef0, 0.5 - k * 0.1); // fumaça
        break;
    }
  };

  // copo (à direita) e petisco (à esquerda), apoiados ao lado da cadeira
  if (o.props !== false) {
    if (look.drink > 0) drawDrink(look.drink, 3, 41);
    if (look.snack > 0) drawSnack(look.snack, 3, -41);
  }

  // capuz do moletom (atrás do pescoço)
  if (style === 4) {
    ell(t - 7, 0, 10, 13, shade(cloth, 0.72)); // capuz caído nas costas
    ell(t - 6, 0, 6.5, 9, shade(cloth, 0.55));
  }
  // cabelo longo cai atrás, por cima do tronco
  const hairBack = (): void => {
    if (look.hairStyle === 2) ell(pose.headA - 9, pose.headB, 15, female ? 14 : 13, hair);
    if (look.hairStyle === 1) ell(pose.headA - 6, pose.headB, 11, 13, hair);
  };

  // ---- tronco
  ell(t, 0, 14, halfW, cloth);
  ell(t + 1, 0, 10, halfW - 6, shade(cloth, 1.12), 0.55);
  if (sleeveless) {
    ell(t, -halfW + 1, 5, 5, skin);
    ell(t, halfW - 1, 5, 5, skin);
  }

  // ---- molde feminino: busto à frente do tronco
  if (female) {
    for (const s of [-1, 1]) {
      ell(t + 11, s * 6.5, 6.2, 5.6, shade(cloth, 0.82), 0.9);
      ell(t + 11.5, s * 6.5, 5.2, 4.6, shade(cloth, 1.1));
    }
  }

  // ---- braços (ombro → cotovelo → mão)
  const arm = (side: 1 | -1, h: { a: number; b: number; s: number }): void => {
    const sa = t;
    const sb = side * (halfW - 3);
    const ea = (sa + h.a) / 2 - 5;
    const eb = (sb + h.b) / 2 + side * 7;
    const upper = sleeveless ? skin : cloth;
    const fore = longSleeve ? cloth : skin;
    seg(sa, sb, ea, eb, 10, upper);
    seg(ea, eb, h.a, h.b, 8, fore);
    // punho: cada roupa de manga comprida tem o seu
    const ca = ea + (h.a - ea) * 0.7;
    const cb = eb + (h.b - eb) * 0.7;
    if (style === 1) seg(ca, cb, h.a, h.b, 8.4, shade(cloth, 0.72)); // manga longa: barra lisa e fina
    if (style === 2) {
      seg(ca, cb, h.a, h.b, 9, 0xf4f1e6); // jaqueta: punho listrado claro
      seg(ca + (h.a - ca) * 0.35, cb + (h.b - cb) * 0.35, h.a, h.b, 9, shade(cloth, 0.6));
    }
    if (style === 4) {
      seg(ca, cb, h.a, h.b, 11, shade(cloth, 0.68)); // moletom: punho canelado, mais grosso
      seg(ca, cb, h.a, h.b, 6, shade(cloth, 0.9));
    }
  };
  arm(-1, pose.l);
  arm(1, pose.r);

  // ---- manga longa: gola redonda e uma costura no ombro
  if (style === 1) {
    ell(t + 9, 0, 3.6, 7, shade(cloth, 0.7)); // gola
    ell(t + 9.6, 0, 2.2, 5, skin);
    seg(t + 2, -halfW + 3, t + 2, halfW - 3, 0.8, shade(cloth, 0.8));
  }
  // ---- jaqueta: abertura com camiseta clara por baixo, zíper, bolsos, gola e ombreiras
  if (style === 2) {
    poly([[t - 8, -3.2], [t + 10, -3.2], [t + 10, 3.2], [t - 8, 3.2]], 0xf4f1e6); // camiseta por baixo
    for (const s of [-1, 1]) {
      poly([[t - 8, s * 3.2], [t + 11, s * 3.2], [t + 11, s * 4.4], [t - 8, s * 4.4]], shade(cloth, 0.55)); // bordas
      ell(t - 2, s * 13, 4, 5, shade(cloth, 0.68), 0.9); // bolsos
      ell(t - 2, s * 13, 3, 4, shade(cloth, 1.0), 0.9);
      seg(t - 3, s * (halfW - 3), t + 7, s * (halfW - 3), 2.2, 0xf4f1e6); // faixa no ombro
    }
    for (let k = 0; k < 6; k++) dot(t - 6 + k * 2.6, 0, 0.7, 0x8a8a8a); // dentes do zíper
    poly([[t + 5, -7.5], [t + 12, -1.6], [t + 8.5, 0], [t + 3, -3]], shade(cloth, 1.3), 0.95); // lapelas
    poly([[t + 5, 7.5], [t + 12, 1.6], [t + 8.5, 0], [t + 3, 3]], shade(cloth, 1.3), 0.95);
  }
  // ---- moletom: bolsão canguru, cordões do capuz e barra canelada
  if (style === 4) {
    ell(t + 1.5, 0, 6.2, 12, shade(cloth, 0.8), 0.95); // bolsão
    ell(t + 2, 0, 5.2, 10.8, shade(cloth, 0.95));
    seg(t - 4, -6, t + 7, -11, 1, shade(cloth, 0.6)); // aberturas das mãos
    seg(t - 4, 6, t + 7, 11, 1, shade(cloth, 0.6));
    ell(t + 8.6, 0, 3.2, 8, shade(cloth, 0.6)); // gola/capuz em volta do pescoço
    ell(t + 9, 0, 2, 5.2, skin);
    seg(t + 9, -3.5, t + 14, -4, 1.4, 0xf4f1e6); // cordões
    seg(t + 9, 3.5, t + 14, 4, 1.4, 0xf4f1e6);
    dot(t + 14.2, -4, 1.2, 0xf4f1e6);
    dot(t + 14.2, 4, 1.2, 0xf4f1e6);
  }

  // ---- cartas fechadas na mão (leque)
  const n = Math.max(0, Math.min(7, o.cards));
  for (let i = 0; i < n; i++) {
    const b = (i - (n - 1) / 2) * 9;
    const a = o.ctx.rest;
    const ang = (i - (n - 1) / 2) * 0.07;
    const card = (hw: number, hh: number, color: number, alpha = 1) => {
      const pts: Array<[number, number]> = [[-hh, -hw], [-hh, hw], [hh, hw], [hh, -hw]].map(([ca, cb]) => [
        a + ca! * Math.cos(ang) - cb! * Math.sin(ang),
        b + ca! * Math.sin(ang) + cb! * Math.cos(ang),
      ]);
      poly(pts, color, alpha);
    };
    const at = (ca: number, cb: number): [number, number] => [
      a + ca * Math.cos(ang) - cb * Math.sin(ang),
      b + ca * Math.sin(ang) + cb * Math.cos(ang),
    ];
    if (o.cardBack === 'neon') {
      // mesmo verso do monte: moldura violeta/ciano, medalhão central e losangos coloridos nos cantos
      card(15.5, 21.5, 0x8b5cf6, 0.28);
      card(13.5, 19.5, 0x8b5cf6);
      card(12.5, 18.5, 0x0a0f2c);
      card(11, 17, 0x22d3ee);
      card(10.3, 16.3, 0x0a0f2c);
      const [cx, cy] = at(0, 0);
      dot(cx, cy, 6.2, 0x22d3ee);
      dot(cx, cy, 5, 0x0a0f2c);
      dot(cx, cy, 2.6, 0x8b5cf6, 0.9);
      const pips: Array<[number, number, number]> = [[-12.5, -6.5, 0xff3b6b], [-12.5, 6.5, 0x38bdf8], [12.5, -6.5, 0x34f5a0], [12.5, 6.5, 0xffd23f]];
      for (const [pa, pb, col] of pips) {
        const [px, py] = at(pa, pb);
        dot(px, py, 2.3, col);
      }
    } else if (o.cardBack === 'cabare') {
      // verso de veludo vinho com moldura dourada e um medalhão ao centro
      card(13.5, 19.5, 0x1a0510);
      card(12.5, 18.5, 0xd9b45a);
      card(11.4, 17.4, 0x6e1030);
      card(9.4, 15.4, 0xd9b45a, 0.7);
      card(8.8, 14.8, 0x5a0d28);
      const [cx, cy] = at(0, 0);
      dot(cx, cy, 5.2, 0xd9b45a);
      dot(cx, cy, 4, 0x6e1030);
      dot(cx, cy, 1.9, 0xf0d98c);
    } else {
      card(13.5, 19.5, 0x3a2410);
      card(12.5, 18.5, 0xf5d9a8);
      card(10, 16, 0x5a2d0c);
      dot(a, b, 4, 0xe0a030);
    }
  }

  // ---- mãos (por cima das cartas)
  const hand = (h: { a: number; b: number; s: number }): void => {
    ell(h.a, h.b, 5.4 * h.s, 5 * h.s, shade(skin, 0.82), 0.5);
    dot(h.a, h.b, 4.6 * h.s, skin);
  };
  hand(pose.l);
  // carta que está sendo jogada (na mão direita)
  if (pose.card) {
    const ca = pose.r.a + 8;
    poly([[ca - 12, pose.r.b - 8.5], [ca - 12, pose.r.b + 8.5], [ca + 12, pose.r.b + 8.5], [ca + 12, pose.r.b - 8.5]], 0x3a2410);
    poly([[ca - 11, pose.r.b - 7.5], [ca - 11, pose.r.b + 7.5], [ca + 11, pose.r.b + 7.5], [ca + 11, pose.r.b - 7.5]], 0xfffaf0);
  }
  if (pose.mug) {
    const [ma, mb] = [pose.r.a + 3, pose.r.b + 2];
    ell(ma, mb + 7, 3, 2, 0xf5f1e6, 1); // alça
    dot(ma, mb, 7.5, 0xf5f1e6);
    dot(ma, mb, 6, 0xe8a317);
    dot(ma - 1, mb - 1.5, 2.2, 0xfffbe8, 0.9);
    dot(ma + 1.5, mb + 1.5, 1.6, 0xfffbe8, 0.8);
  }
  hand(pose.r);

  // ---- cabeça (gira em torno do próprio centro)
  const ha = pose.headA;
  const hb = pose.headB;
  const rot = pose.tilt;
  const H = (a: number, b: number): [number, number] => [ha + a * Math.cos(rot) - b * Math.sin(rot), hb + a * Math.sin(rot) + b * Math.cos(rot)];
  const hd = (a: number, b: number, r: number, color: number, alpha = 1) => {
    const [pa, pb] = H(a, b);
    dot(pa, pb, r, color, alpha);
  };
  const he = (a: number, b: number, ra: number, rb: number, color: number, alpha = 1) => {
    const [pa, pb] = H(a, b);
    ell(pa, pb, ra, rb, color, alpha, rot);
  };

  hairBack();
  const headR = female ? 10.3 : 11.2;
  hd(-1, -headR + 0.5, 2.6, skin); // orelhas
  hd(-1, headR - 0.5, 2.6, skin);
  hd(0, 0, headR, skin);
  hd(headR - 1.2, 0, 1.6, shade(skin, 0.85), 0.8); // nariz

  // topo do cabelo (deixa só a testa à mostra, na frente)
  switch (look.hairStyle) {
    case 0:
      hd(-2.8, 0, headR + 0.3, hair);
      break;
    case 1:
      hd(-2.8, 0, headR + 0.6, hair);
      hd(-3, -headR + 1, 5, hair);
      hd(-3, headR - 1, 5, hair);
      break;
    case 2:
      hd(-2.5, 0, headR + 0.8, hair);
      break;
    case 3:
      he(-13, 0, 5, 3.4, hair); // rabo para trás
      he(-19, 0, 5, 3, hair);
      hd(-2.8, 0, headR + 0.3, hair);
      hd(-10, 0, 2, shade(cloth, 1.1));
      break;
    case 4:
      hd(-2.8, 0, headR + 0.3, hair);
      hd(-3.5, 0, 6.2, shade(hair, 1.15));
      hd(-3.5, 0, 3.4, shade(hair, 0.85));
      break;
    case 6: // calvo: sem cabelo no topo, só uma faixa nas laterais e atrás, e uma entrada na testa
      for (let k = -3; k <= 3; k++) hd(-headR + 2.8 + Math.abs(k) * 0.7, k * 3.6, 3.4, hair);
      hd(-1.5, -headR + 2, 3.6, hair);
      hd(-1.5, headR - 2, 3.6, hair);
      hd(-1, 0, headR - 3.2, shade(skin, 1.05)); // careca do topo
      break;
    case 7: // careca: cabeça lisa e brilhante
      hd(-1, 0, headR - 1, shade(skin, 1.04));
      hd(-3.5, -3.5, 3.2, 0xffffff, 0.35);
      break;
    default:
      hd(-3.5, 0, headR + 4.2, hair);
      break;
  }
  if (look.hairStyle < 6) hd(-4, -3, 3, shade(hair, 1.35), 0.35); // brilho

  // chapéu (por cima do cabelo)
  if (look.hat > 0) {
    const hc = OUTFIT_COLORS[look.hatColor % OUTFIT_COLORS.length]!;
    switch (look.hat) {
      case 1: // boné: copa, botão e aba para a frente
        he(headR + 3, 0, 6.5, 9, shade(hc, 0.72));
        he(headR + 3.4, 0, 5, 7.2, shade(hc, 0.88));
        hd(-0.5, 0, headR + 0.9, hc);
        hd(-0.5, 0, headR - 1.6, shade(hc, 1.12), 0.7);
        for (const k of [-1, 0, 1]) he(-0.5, k * 5.2, headR - 1, 0.4, shade(hc, 0.75), 0.6);
        hd(-0.5, 0, 1.5, shade(hc, 0.7));
        break;
      case 2: // cowboy: aba larga virada nas pontas e vinco na copa
        he(0, 0, headR + 8.5, headR + 10, shade(hc, 0.7));
        he(0, 0, headR + 7, headR + 8.4, shade(hc, 0.9));
        he(0, -headR - 6, 3, 4, shade(hc, 0.78), 0.9);
        he(0, headR + 6, 3, 4, shade(hc, 0.78), 0.9);
        hd(0, 0, headR - 1, shade(hc, 0.62));
        hd(0, 0, headR - 2.3, hc);
        he(0, 0, headR - 4, 2.1, shade(hc, 0.72));
        break;
      case 3: // cartola: aba redonda, fita colorida e topo
        hd(0, 0, headR + 5.2, 0x17171c);
        hd(0, 0, headR + 3.6, 0x24242b);
        hd(0, 0, headR - 0.2, hc);
        hd(0, 0, headR - 1.6, 0x2a2a32);
        hd(0, 0, headR - 3.4, 0x34343d);
        hd(-2.6, -2.6, 2.4, 0xffffff, 0.2);
        break;
      case 4: // gorro: barra dobrada e pompom
        hd(0, 0, headR + 1.9, shade(hc, 0.72));
        hd(0, 0, headR + 0.2, hc);
        for (let k = 0; k < 9; k++) {
          const ang = (k / 9) * Math.PI * 2;
          hd(Math.cos(ang) * (headR - 0.8), Math.sin(ang) * (headR - 0.8), 1.1, shade(hc, 0.82), 0.8);
        }
        hd(0, 0, headR - 3.4, shade(hc, 1.12));
        hd(0, 0, 4.6, shade(0xf4f1e6, 0.85));
        hd(0, 0, 3.8, 0xf4f1e6);
        hd(-1, -1, 1.2, 0xffffff, 0.8);
        break;
      case 5: { // chapéu de festa (visto de cima): listras em círculos e bolota no topo
        hd(-1, 0, headR - 1.6, hc);
        hd(-1, 0, headR - 4.2, 0xf4f1e6);
        hd(-1, 0, headR - 6.4, hc);
        hd(-1, 0, 2.2, 0xf4f1e6);
        hd(-1, 0, 1.2, 0xffd23f);
        const dots: Array<[number, number, number]> = [[5, -6, 0xffd23f], [-6, 5, 0x38bdf8], [6, 6, 0xff3b6b], [-5, -7, 0x34f5a0]];
        for (const [da, db, col] of dots) hd(da, db, 1.1, col);
        break;
      }
      case 6: { // coroa dourada: aro com pontas e joias (o cabelo aparece lá dentro)
        hd(0, 0, headR + 0.9, 0xb8860b);
        hd(0, 0, headR - 0.2, 0xf0c13a);
        hd(0, 0, headR - 2.6, look.hairStyle >= 6 ? skin : hair);
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2 + Math.PI / 6;
          const ra = Math.cos(ang) * (headR + 1.6);
          const rb = Math.sin(ang) * (headR + 1.6);
          hd(ra, rb, 2.2, 0xf0c13a);
          hd(ra, rb, 1, k % 2 ? 0x3b6fd6 : 0xd1443a);
        }
        break;
      }
      default: // panamá: aba de palha, copa e fita colorida
        he(0, 0, headR + 5.5, headR + 7, 0xcdb784);
        he(0, 0, headR + 4.2, headR + 5.6, 0xe9d8a6);
        hd(0, 0, headR - 0.6, hc);
        hd(0, 0, headR - 2, 0xf1e2b2);
        he(0, 0, headR - 4, 2, 0xd8c58e);
        break;
    }
  }
}

/** Desenha só o personagem, sentado de frente para cima (usado no editor e nas listas). */
export function drawPreview(p: Painter, look: Appearance, cx: number, cy: number, scale: number, clock = 0, cards = 5, cardBack: 'classic' | 'neon' | 'cabare' = 'classic'): void {
  const ctx: PoseCtx = { rest: 60, reach: 120, spread: 20 };
  drawCharacter(p, look, { x: cx, y: cy, fx: 0, fy: -1, pose: restPose(ctx, clock), ctx, cards, scale, cardBack });
}
