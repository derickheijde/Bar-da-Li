import {
  TEL_DRAW_MS,
  TEL_GRACE_MS,
  TEL_MAX_FILLS,
  TEL_MAX_POINTS,
  TEL_MAX_POINTS_PER_STROKE,
  TEL_MAX_STEPS,
  TEL_MAX_STROKES,
  TEL_PROMPT_MS,
  TEL_REROLLS,
  TEL_REVEAL_STALE_MS,
  TEL_TEXT_MAX,
  TEL_WORDS,
  TEL_WRITE_MS,
  TEL_CANVAS_H,
  TEL_CANVAS_W,
  TEL_COLORS,
  TEL_SIZES,
} from '@boteco/shared';
import type { ErrorCode, TelAction, TelEntry, TelStepKind, TelStroke, TelView } from '@boteco/shared';

/**
 * Telefone Sem Fio do Bar (estilo "Gartic Phone"): cada jogador começa um álbum com uma frase; os álbuns
 * passam de mão em mão, alternando desenhar a frase recebida e descrever o desenho recebido. No fim, os
 * álbuns são revelados um a um. Cada jogador só vê o que recebeu na etapa; nada mais sai do servidor.
 */

export interface TelState {
  /** Jogadores na ordem dos assentos; o álbum i nasce com order[i]. */
  order: string[];
  abandoned: string[];
  steps: number;
  step: number;
  phase: 'play' | 'reveal' | 'finished';
  chains: TelEntry[][];
  submitted: Record<string, TelEntry>;
  options: Record<string, string[]>;
  rerolls: Record<string, number>;
  /** Fim da etapa (epoch ms, relógio do servidor). */
  deadline: number;
  revealAlbum: number;
  revealShown: number;
  revealAt: number;
  /** Álbuns que serão revelados (índices de chains com ao menos uma entrada). */
  albums: number[];
  seenActionIds: string[];
  rng: () => number;
}

export type TelResult = { ok: true } | { ok: false; code: ErrorCode; message: string };
const err = (code: ErrorCode, message: string): TelResult => ({ ok: false, code, message });

export const telStepsFor = (players: number): number => Math.max(1, Math.min(players, TEL_MAX_STEPS));

export function telStepKind(step: number): TelStepKind {
  return step === 0 ? 'prompt' : step % 2 === 1 ? 'draw' : 'write';
}

const durationOf = (kind: TelStepKind): number => (kind === 'draw' ? TEL_DRAW_MS : kind === 'prompt' ? TEL_PROMPT_MS : TEL_WRITE_MS);

const MISSING_TEXT = '(sem resposta)';

/** Álbum em que o jogador de índice `p` trabalha na etapa `step`. */
const chainOf = (state: TelState, p: number, step: number): number => (((p - step) % state.order.length) + state.order.length) % state.order.length;

const activeIds = (state: TelState): string[] => state.order.filter((id) => !state.abandoned.includes(id));

function drawOptions(state: TelState, avoid: Set<string>): string[] {
  const all = Object.values(TEL_WORDS).flat();
  const out: string[] = [];
  let guard = 0;
  while (out.length < 3 && guard++ < 200) {
    const w = all[Math.floor(state.rng() * all.length)]!;
    if (avoid.has(w) || out.includes(w)) continue;
    out.push(w);
  }
  return out;
}

function dealOptions(state: TelState): void {
  const taken = new Set<string>();
  for (const id of state.order) {
    state.options[id] = drawOptions(state, taken);
    for (const w of state.options[id]!) taken.add(w);
  }
}

export function createTelefone(playerIds: string[], opts: { now?: number; rng?: () => number } = {}): TelState {
  const now = opts.now ?? Date.now();
  const n = playerIds.length;
  const state: TelState = {
    order: [...playerIds],
    abandoned: [],
    steps: telStepsFor(n),
    step: 0,
    phase: 'play',
    chains: Array.from({ length: n }, () => []),
    submitted: {},
    options: {},
    rerolls: {},
    deadline: now + TEL_PROMPT_MS,
    revealAlbum: 0,
    revealShown: 0,
    revealAt: now,
    albums: [],
    seenActionIds: [],
    rng: opts.rng ?? Math.random,
  };
  for (const id of playerIds) state.rerolls[id] = 0;
  dealOptions(state);
  return state;
}

/** Limpa o texto: tira controles, junta espaços e corta no limite. */
export function cleanTelText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TEL_TEXT_MAX);
}

/** Confere o desenho: limites de traços, pontos e coordenadas. Devolve o desenho arredondado ou null. */
export function cleanStrokes(raw: unknown): TelStroke[] | null {
  if (!Array.isArray(raw) || raw.length > TEL_MAX_STROKES) return null;
  let total = 0;
  let fills = 0;
  const out: TelStroke[] = [];
  for (const s of raw as unknown[]) {
    if (!s || typeof s !== 'object') return null;
    const { c, w, p, k, f } = s as { c: unknown; w: unknown; p: unknown; k?: unknown; f?: unknown };
    if (!Number.isInteger(c) || (c as number) < 0 || (c as number) >= TEL_COLORS) return null;
    if (!Number.isInteger(w) || (w as number) < 0 || (w as number) >= TEL_SIZES) return null;
    if (k !== undefined && k !== 'r' && k !== 'e' && k !== 'b') return null;
    if (f !== undefined && f !== 0 && f !== 1) return null;
    if (!Array.isArray(p) || p.length < 2 || p.length % 2 !== 0 || p.length / 2 > TEL_MAX_POINTS_PER_STROKE) return null;
    if (k === 'b') {
      if (p.length !== 2 || f !== undefined || ++fills > TEL_MAX_FILLS) return null; // lata de tinta = um ponto
    } else if (k !== undefined && p.length !== 4) return null; // forma = dois cantos
    total += p.length / 2;
    if (total > TEL_MAX_POINTS) return null;
    const pts: number[] = [];
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i];
      const y = p[i + 1];
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
      pts.push(Math.max(0, Math.min(TEL_CANVAS_W, Math.round(x))), Math.max(0, Math.min(TEL_CANVAS_H, Math.round(y))));
    }
    out.push(k === undefined ? { c: c as number, w: w as number, p: pts } : k === 'b' ? { c: c as number, w: w as number, p: pts, k } : { c: c as number, w: w as number, p: pts, k, f: (f ?? 0) as 0 | 1 });
  }
  return out;
}

function fallbackEntry(state: TelState, playerId: string, kind: TelStepKind): TelEntry {
  if (kind === 'draw') return { kind: 'draw', authorId: playerId, strokes: [] };
  return { kind: 'text', authorId: playerId, text: kind === 'prompt' ? (state.options[playerId]?.[0] ?? MISSING_TEXT) : MISSING_TEXT };
}

function startReveal(state: TelState, now: number): void {
  state.albums = state.chains.map((c, i) => (c.length > 0 ? i : -1)).filter((i) => i >= 0);
  state.submitted = {};
  if (state.albums.length === 0) {
    state.phase = 'finished';
    return;
  }
  state.phase = 'reveal';
  state.revealAlbum = 0;
  state.revealShown = 1;
  state.revealAt = now;
}

/** Fecha a etapa: quem não enviou recebe um texto/desenho em branco; os álbuns passam para a frente. */
function advance(state: TelState, now: number): void {
  const kind = telStepKind(state.step);
  state.order.forEach((id, p) => {
    const entry = state.submitted[id] ?? fallbackEntry(state, id, kind);
    state.chains[chainOf(state, p, state.step)]!.push(entry);
  });
  state.submitted = {};
  state.step++;
  if (state.step >= state.steps) {
    startReveal(state, now);
    return;
  }
  state.deadline = now + durationOf(telStepKind(state.step));
}

function allSubmitted(state: TelState): boolean {
  return activeIds(state).every((id) => state.submitted[id] !== undefined);
}

/** Fecha a etapa se o prazo (mais a tolerância) passou. */
export function tickTelefone(state: TelState, now: number = Date.now()): void {
  while (state.phase === 'play' && now >= state.deadline + TEL_GRACE_MS) advance(state, state.deadline + TEL_GRACE_MS);
}

/** Quanto falta até o servidor precisar fechar a etapa (null fora da fase de jogo). */
export function msUntilTelTick(state: TelState, now: number = Date.now()): number | null {
  if (state.phase !== 'play') return null;
  return Math.max(0, state.deadline + TEL_GRACE_MS - now);
}

const revealController = (state: TelState): string => state.order[state.albums[state.revealAlbum]!]!;

function canAdvanceReveal(state: TelState, playerId: string, now: number): boolean {
  const ctl = revealController(state);
  return playerId === ctl || state.abandoned.includes(ctl) || now - state.revealAt >= TEL_REVEAL_STALE_MS;
}

export function applyTelAction(state: TelState, playerId: string, action: TelAction, now: number = Date.now()): TelResult {
  if (!action || typeof action.actionId !== 'string' || action.actionId.length === 0 || action.actionId.length > 64) {
    return err('INVALID_INPUT', 'Ação inválida.');
  }
  if (state.phase === 'finished') return err('GAME_NOT_ACTIVE', 'A partida terminou.');
  if (state.seenActionIds.includes(action.actionId)) return err('DUPLICATE_ACTION', 'Esta ação já foi processada.');
  if (!state.order.includes(playerId) || state.abandoned.includes(playerId)) return err('INVALID_INPUT', 'Você não está nesta partida.');

  let result: TelResult;
  if (state.phase === 'reveal') {
    if (action.type !== 'reveal_next') return err('WRONG_STATE', 'A revelação já começou.');
    if (!canAdvanceReveal(state, playerId, now)) return err('NOT_YOUR_TURN', 'Quem avança é o dono do álbum.');
    const total = state.chains[state.albums[state.revealAlbum]!]!.length;
    if (state.revealShown < total) state.revealShown++;
    else {
      state.revealAlbum++;
      state.revealShown = 1;
      if (state.revealAlbum >= state.albums.length) state.phase = 'finished';
    }
    state.revealAt = now;
    result = { ok: true };
  } else {
    tickTelefone(state, now);
    if ((state.phase as string) !== 'play') return err('WRONG_STATE', 'O tempo da etapa acabou.');
    const kind = telStepKind(state.step);
    switch (action.type) {
      case 'reroll': {
        if (kind !== 'prompt') return err('WRONG_STATE', 'Só dá para trocar as sugestões no começo.');
        if (state.submitted[playerId]) return err('WRONG_STATE', 'Você já enviou.');
        if ((state.rerolls[playerId] ?? 0) >= TEL_REROLLS) return err('INVALID_PLAY', 'Você já trocou as sugestões o máximo de vezes.');
        const taken = new Set(Object.values(state.options).flat());
        state.rerolls[playerId] = (state.rerolls[playerId] ?? 0) + 1;
        state.options[playerId] = drawOptions(state, taken);
        result = { ok: true };
        break;
      }
      case 'submit_text': {
        if (kind === 'draw') return err('WRONG_STATE', 'Agora é hora de desenhar.');
        if (state.submitted[playerId]) return err('WRONG_STATE', 'Você já enviou.');
        const text = cleanTelText(action.text);
        const fb = fallbackEntry(state, playerId, kind);
        state.submitted[playerId] = { kind: 'text', authorId: playerId, text: text || (fb.kind === 'text' ? fb.text : MISSING_TEXT) };
        result = { ok: true };
        break;
      }
      case 'submit_draw': {
        if (kind !== 'draw') return err('WRONG_STATE', 'Agora é hora de escrever.');
        if (state.submitted[playerId]) return err('WRONG_STATE', 'Você já enviou.');
        const strokes = cleanStrokes(action.strokes);
        if (!strokes) return err('INVALID_INPUT', 'Desenho inválido.');
        state.submitted[playerId] = { kind: 'draw', authorId: playerId, strokes };
        result = { ok: true };
        break;
      }
      default:
        return err('INVALID_INPUT', 'Ação desconhecida.');
    }
    if (allSubmitted(state)) advance(state, now);
  }
  state.seenActionIds.push(action.actionId);
  if (state.seenActionIds.length > 200) state.seenActionIds.shift();
  return result;
}

/** Quem sai no meio do jogo deixa em branco o que faltava; com menos de 2 pessoas, vai direto à revelação. */
export function removeTelPlayer(state: TelState, playerId: string, now: number = Date.now()): void {
  if (state.phase === 'finished' || !state.order.includes(playerId) || state.abandoned.includes(playerId)) return;
  state.abandoned.push(playerId);
  if (state.phase !== 'play') return;
  if (activeIds(state).length < 2) {
    // fecha a etapa em andamento só com o que já foi enviado e mostra o que existe
    state.order.forEach((id, p) => {
      const e = state.submitted[id];
      if (e) state.chains[chainOf(state, p, state.step)]!.push(e);
    });
    state.submitted = {};
    startReveal(state, now);
  } else if (allSubmitted(state)) advance(state, now);
}

export function getTelView(state: TelState, playerId: string, now: number = Date.now()): TelView | null {
  const p = state.order.indexOf(playerId);
  if (p < 0) return null;
  const active = activeIds(state);
  const base: TelView = {
    phase: state.phase,
    step: Math.min(state.step, state.steps - 1),
    steps: state.steps,
    kind: telStepKind(Math.min(state.step, state.steps - 1)),
    msLeft: null,
    submitted: false,
    done: 0,
    total: active.length,
    options: null,
    rerollsLeft: 0,
    clue: null,
    reveal: null,
    albums: null,
  };
  if (state.phase === 'play') {
    const kind = telStepKind(state.step);
    base.msLeft = Math.max(0, state.deadline - now);
    base.submitted = state.submitted[playerId] !== undefined;
    base.done = active.filter((id) => state.submitted[id] !== undefined).length;
    if (kind === 'prompt') {
      base.options = state.options[playerId] ? [...state.options[playerId]!] : null;
      base.rerollsLeft = Math.max(0, TEL_REROLLS - (state.rerolls[playerId] ?? 0));
    } else {
      // A pista é a entrada anterior do álbum que você recebeu nesta etapa.
      const chain = state.chains[chainOf(state, p, state.step)]!;
      base.clue = chain[chain.length - 1] ?? null;
    }
    return base;
  }
  if (state.phase === 'reveal') {
    const idx = state.albums[state.revealAlbum]!;
    const chain = state.chains[idx]!;
    base.reveal = {
      album: state.revealAlbum,
      albums: state.albums.length,
      ownerId: state.order[idx]!,
      shown: state.revealShown,
      total: chain.length,
      entries: chain.slice(0, state.revealShown),
      canAdvance: canAdvanceReveal(state, playerId, now),
      controllerId: revealController(state),
    };
    return base;
  }
  base.albums = state.albums.map((i) => ({ ownerId: state.order[i]!, entries: state.chains[i]! }));
  return base;
}
