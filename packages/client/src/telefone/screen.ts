import { TEL_TEXT_MAX } from '@boteco/shared';
import type { RoomView, TelEntry, TelView } from '@boteco/shared';
import { h } from '../dom.ts';
import { ERASER, TEL_COLOR_NAMES, TEL_PALETTE, TEL_WIDTHS, drawingCanvas, padCanvas, padCount, padHasPending, padLimitHit, padTool } from './pad.ts';
import type { PadTool } from './pad.ts';

export interface TelScreenCtx {
  room: RoomView;
  view: TelView;
  brand: HTMLElement;
  banner: HTMLElement | null;
  busy: boolean;
  extra: HTMLElement[];
  /** Texto digitado agora (frase inicial ou descrição). */
  text: string;
  /** Álbum aberto no fim do jogo. */
  album: number;
  /** Instante (ms) em que a visão chegou: base do cronômetro. */
  viewAt: number;
  name: (playerId: string) => string;
  onText: (v: string) => void;
  onPick: (option: string) => void;
  onReroll: () => void;
  onSubmitText: () => void;
  onSubmitDraw: () => void;
  onColor: (c: number) => void;
  onWidth: (w: number) => void;
  onTool: (t: PadTool) => void;
  onFill: () => void;
  onApply: () => void;
  onUndo: () => void;
  onClear: () => void;
  onNext: () => void;
  onAlbum: (i: number) => void;
  onLobby: () => void;
  onLeave: () => void;
  onHall: () => void;
}

export const KIND_TITLES = { prompt: 'Escreva uma frase', draw: 'Desenhe a frase', write: 'Descreva o desenho' } as const;

/** Tempo que falta (ms) para o fim da etapa, pelo relógio do navegador. */
export function telMsLeft(view: TelView, viewAt: number, now: number = Date.now()): number | null {
  return view.msLeft === null ? null : Math.max(0, view.msLeft - (now - viewAt));
}

const clockText = (ms: number): string => `${Math.floor(Math.ceil(ms / 1000) / 60)}:${String(Math.ceil(ms / 1000) % 60).padStart(2, '0')}`;

/** Atualiza o cronômetro na tela sem refazer o resto (para não apagar o desenho). */
export function updateTelTimer(view: TelView, viewAt: number, totalMs: number): void {
  const left = telMsLeft(view, viewAt);
  if (left === null) return;
  const t = document.querySelector<HTMLElement>('.tel-timer-text');
  if (t) t.textContent = clockText(left);
  const bar = document.querySelector<HTMLElement>('.tel-timer-bar > i');
  if (bar) bar.style.width = `${Math.max(0, Math.min(100, (left / totalMs) * 100))}%`;
  document.querySelector('.tel-timer')?.classList.toggle('low', left < 10_000);
}

function entryBlock(e: TelEntry, ctx: TelScreenCtx, label: string): HTMLElement {
  return e.kind === 'text'
    ? h('div', { class: 'tel-entry tel-text' }, h('small', { class: 'muted' }, `${ctx.name(e.authorId)} ${label}`), h('p', { class: 'tel-bubble' }, e.text))
    : h(
        'div',
        { class: 'tel-entry tel-draw' },
        h('small', { class: 'muted' }, `${ctx.name(e.authorId)} desenhou`),
        e.strokes.length ? drawingCanvas(e.strokes) : h('div', { class: 'tel-empty' }, 'Desenho em branco'),
      );
}

function album(entries: readonly TelEntry[], ctx: TelScreenCtx): HTMLElement[] {
  return entries.map((e, i) => entryBlock(e, ctx, i === 0 ? 'começou com' : 'descreveu'));
}

function timerBar(view: TelView, ctx: TelScreenCtx): HTMLElement {
  const left = telMsLeft(view, ctx.viewAt) ?? 0;
  return h(
    'div',
    { class: 'tel-timer' },
    h('span', { class: 'tel-timer-text' }, clockText(left)),
    h('div', { class: 'tel-timer-bar', 'aria-hidden': 'true' }, h('i', {})),
  );
}

const TOOLS: ReadonlyArray<{ id: PadTool; icon: string; label: string }> = [
  { id: 'brush', icon: '✏️', label: 'Pincel' },
  { id: 'bucket', icon: '🪣', label: 'Balde' },
  { id: 'rect', icon: '▭', label: 'Retângulo' },
  { id: 'square', icon: '◻', label: 'Quadrado' },
  { id: 'ellipse', icon: '⬭', label: 'Elipse' },
  { id: 'circle', icon: '◯', label: 'Círculo' },
];

function colors(ctx: TelScreenCtx): HTMLElement {
  const tool = padTool();
  const shape = tool.tool !== 'brush' && tool.tool !== 'bucket';
  const bucket = tool.tool === 'bucket';
  return h(
    'div',
    { class: 'tel-tools' },
    h(
      'div',
      { class: 'tel-toolbar', role: 'radiogroup', 'aria-label': 'Ferramenta' },
      ...TOOLS.map((t) =>
        h('button', { type: 'button', class: `tel-tool${tool.tool === t.id ? ' on' : ''}`, role: 'radio', 'aria-checked': String(tool.tool === t.id), title: t.label, 'aria-label': t.label, onClick: () => ctx.onTool(t.id) }, h('span', { class: 'tel-tool-icon' }, t.icon), h('small', {}, t.label)),
      ),
    ),
    shape &&
      h(
        'div',
        { class: 'row tel-shape-opts' },
        h('button', { type: 'button', class: `secondary tel-fill${tool.fill ? ' on' : ''}`, role: 'switch', 'aria-checked': String(tool.fill), onClick: ctx.onFill }, tool.fill ? '■ Preenchida' : '□ Só contorno'),
        padHasPending() && h('button', { type: 'button', class: 'secondary tel-apply', onClick: ctx.onApply }, '✔ Aplicar forma'),
      ),
    bucket && h('p', { class: 'muted small tel-hint' }, 'Toque numa área para pintar tudo o que estiver ligado a ela com a cor escolhida. Se a tinta vazar, feche as falhas do contorno. Máximo de 40 latas por desenho.'),
    shape && h('p', { class: 'muted small tel-hint' }, padHasPending() ? 'Arraste os quadradinhos para mudar o tamanho e arraste dentro da forma para mover. Toque fora para aplicar.' : 'Arraste no quadro para criar a forma. Depois dá para ajustar o tamanho e a posição.'),
    h(
      'div',
      { class: 'tel-colors', role: 'radiogroup', 'aria-label': 'Cor' },
      ...TEL_PALETTE.map((c, i) =>
        h('button', {
          type: 'button',
          class: `tel-color${tool.color === i ? ' on' : ''}${i === ERASER ? ' eraser' : ''}`,
          style: `background:${c}`,
          role: 'radio',
          'aria-checked': String(tool.color === i),
          'aria-label': TEL_COLOR_NAMES[i],
          title: TEL_COLOR_NAMES[i],
          onClick: () => ctx.onColor(i),
        }, i === ERASER ? '🧽' : ''),
      ),
    ),
    h(
      'div',
      { class: 'tel-widths', role: 'radiogroup', 'aria-label': 'Espessura' },
      ...TEL_WIDTHS.map((w, i) =>
        h('button', { type: 'button', class: `tel-width${tool.width === i ? ' on' : ''}`, role: 'radio', 'aria-checked': String(tool.width === i), 'aria-label': `Espessura ${i + 1}`, onClick: () => ctx.onWidth(i) }, h('i', { style: `width:${6 + i * 6}px;height:${6 + i * 6}px` })),
      ),
    ),
    h(
      'div',
      { class: 'row' },
      h('button', { type: 'button', class: 'secondary', disabled: padCount() === 0, onClick: ctx.onUndo }, '↩ Desfazer'),
      h('button', { type: 'button', class: 'secondary', disabled: padCount() === 0, onClick: ctx.onClear }, '🗑 Limpar'),
    ),
  );
}

type Kid = HTMLElement | null | false;

function playBody(ctx: TelScreenCtx): Kid[] {
  const { view } = ctx;
  const head = h(
    'div',
    { class: 'tel-head' },
    h('h2', {}, `Etapa ${view.step + 1} de ${view.steps} · ${KIND_TITLES[view.kind]}`),
    timerBar(view, ctx),
    h('p', { class: 'muted small' }, `${view.done} de ${view.total} já enviaram`),
  );

  if (view.submitted) {
    return [head, h('div', { class: 'tel-wait' }, h('p', { class: 'center' }, '✅ Enviado! Aguardando os outros…'), h('p', { class: 'muted small center' }, 'A etapa termina quando todos enviarem ou o tempo acabar.'))];
  }

  const submitBtn = (label: string, fn: () => void): HTMLElement =>
    h('button', { type: 'button', class: 'primary wide', disabled: ctx.busy, onClick: fn }, label);

  if (view.kind === 'prompt') {
    return [
      head,
      h('p', {}, 'Escolha uma das sugestões ou escreva a sua. Ela abre o seu álbum e vai passar de mão em mão.'),
      h(
        'div',
        { class: 'tel-options' },
        ...(view.options ?? []).map((o) =>
          h('button', { type: 'button', class: `secondary tel-option${ctx.text === o ? ' on' : ''}`, onClick: () => ctx.onPick(o) }, o),
        ),
      ),
      h(
        'button',
        { type: 'button', class: 'link-btn', disabled: ctx.busy || view.rerollsLeft === 0, onClick: ctx.onReroll },
        view.rerollsLeft === 0 ? '🎲 Sem mais trocas' : `🎲 Trocar sugestões (${view.rerollsLeft})`,
      ),
      h('label', { for: 'tel-text' }, 'Ou escreva a sua frase'),
      h('input', { id: 'tel-text', type: 'text', value: ctx.text, maxlength: TEL_TEXT_MAX, placeholder: 'Ex.: um gato dançando forró', autocomplete: 'off', onInput: (e: Event) => ctx.onText((e.target as HTMLInputElement).value) }),
      submitBtn('Pronto', ctx.onSubmitText),
    ];
  }

  if (view.kind === 'draw') {
    const clue = view.clue && view.clue.kind === 'text' ? view.clue.text : '';
    return [
      head,
      h('div', { class: 'tel-clue' }, h('small', { class: 'muted' }, 'Desenhe:'), h('p', { class: 'tel-bubble' }, clue || '(sem frase)')),
      h('div', { class: 'tel-pad-wrap' }, padCanvas(), padLimitHit() ? h('p', { class: 'msg info small' }, 'Limite de traços atingido. Use "Desfazer" para liberar espaço.') : null),
      colors(ctx),
      submitBtn('Pronto', ctx.onSubmitDraw),
    ];
  }

  const clue = view.clue;
  return [
    head,
    h('p', {}, 'Descreva o que você vê neste desenho, em uma frase.'),
    clue && clue.kind === 'draw' ? (clue.strokes.length ? drawingCanvas(clue.strokes) : h('div', { class: 'tel-empty' }, 'Desenho em branco')) : null,
    h('label', { for: 'tel-text' }, 'O que é?'),
    h('input', { id: 'tel-text', type: 'text', value: ctx.text, maxlength: TEL_TEXT_MAX, placeholder: 'Descreva em poucas palavras', autocomplete: 'off', onInput: (e: Event) => ctx.onText((e.target as HTMLInputElement).value) }),
    submitBtn('Pronto', ctx.onSubmitText),
  ];
}

function revealBody(ctx: TelScreenCtx): Kid[] {
  const r = ctx.view.reveal!;
  return [
    h('div', { class: 'tel-head' }, h('h2', {}, `Álbum de ${ctx.name(r.ownerId)}`), h('p', { class: 'muted small' }, `Álbum ${r.album + 1} de ${r.albums} · ${r.shown} de ${r.total}`)),
    h('div', { class: 'tel-album' }, ...album(r.entries, ctx)),
    r.canAdvance
      ? h('button', { type: 'button', class: 'primary wide', disabled: ctx.busy, onClick: ctx.onNext }, r.shown < r.total ? 'Próximo ▶' : r.album + 1 < r.albums ? 'Próximo álbum ▶' : 'Terminar 🎉')
      : h('p', { class: 'muted center' }, `Aguardando ${ctx.name(r.controllerId)} avançar…`),
  ];
}

function finishedBody(ctx: TelScreenCtx): Kid[] {
  const albums = ctx.view.albums ?? [];
  const cur = albums[Math.min(ctx.album, albums.length - 1)];
  return [
    h('div', { class: 'tel-head' }, h('h2', {}, '🎉 Fim de jogo! Reveja os álbuns')),
    albums.length > 1 &&
      h(
        'div',
        { class: 'tel-albums', role: 'tablist' },
        ...albums.map((a, i) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(i === ctx.album), class: `tel-tab${i === ctx.album ? ' on' : ''}`, onClick: () => ctx.onAlbum(i) }, ctx.name(a.ownerId))),
      ),
    cur && h('div', { class: 'tel-album' }, ...album(cur.entries, ctx)),
  ];
}

export function telScreen(ctx: TelScreenCtx, myId: string): HTMLElement {
  const { view, room } = ctx;
  const amHost = room.hostId === myId;
  const body = view.phase === 'play' ? playBody(ctx) : view.phase === 'reveal' ? revealBody(ctx) : finishedBody(ctx);
  return h(
    'main',
    { class: 'screen tel-screen' },
    ctx.brand,
    ctx.banner,
    h(
      'section',
      { class: 'card tel-card' },
      ...body,
      view.phase === 'finished' &&
        h(
          'div',
          { class: 'results' },
          amHost
            ? h('button', { type: 'button', class: 'primary wide', disabled: ctx.busy, onClick: ctx.onLobby }, 'Jogar novamente')
            : h('p', { class: 'muted center' }, 'Aguardando o anfitrião chamar outra partida…'),
        ),
      h('button', { type: 'button', class: 'secondary wide', onClick: ctx.onHall }, 'Voltar ao salão'),
      h('button', { type: 'button', class: 'link', disabled: ctx.busy, onClick: ctx.onLeave }, 'Levantar da mesa'),
      ...ctx.extra,
    ),
  );
}
