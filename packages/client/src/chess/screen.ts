import { CHESS_REASON_LABELS, CLASSIC_CLOCK, RPS_CHOICES, RPS_ICONS, RPS_LABELS, pieceColor, pieceValue } from '@boteco/shared';
import type { ChessColor, ChessPiece, ChessView, PromotionPiece, RoomView, RpsChoice } from '@boteco/shared';
import { h } from '../dom.ts';
import { pieceNameOf, pieceSvg } from './pieces.ts';

/** Tudo que a tela do xadrez precisa do restante do app (estado e ações). */
export interface ChessScreenCtx {
  room: RoomView;
  view: ChessView;
  brand: HTMLElement;
  banner: HTMLElement | null;
  /** Casa selecionada (origem do lance) e promoção pendente. */
  selected: number | null;
  promo: { from: number; to: number } | null;
  confirmResign: boolean;
  busy: boolean;
  extra: HTMLElement[];
  /** Instante (ms) em que a visão chegou: base para o relógio correr na tela. */
  clockAt: number;
  onRps: (choice: RpsChoice) => void;
  onChooseColor: (color: ChessColor) => void;
  onDragStart: (from: number) => void;
  onDrop: (from: number, to: number) => void;
  onDragCancel: () => void;
  onSquare: (square: number) => void;
  onPromote: (piece: PromotionPiece) => void;
  onCancelPromo: () => void;
  onResignAsk: () => void;
  onResignConfirm: () => void;
  onResignCancel: () => void;
  onOffer: () => void;
  onAnswer: (accept: boolean) => void;
  onClaim: () => void;
  onLobby: () => void;
  onLeave: () => void;
  onHall: () => void;
}

const FILES = 'abcdefgh';
/** Formata o relógio: h:mm:ss a partir de 1 h, senão m:ss (décimos nos últimos 10 s). */
export function formatClock(ms: number): string {
  const v = Math.max(0, ms);
  if (v < 10_000) return `0:${(v / 1000).toFixed(1).padStart(4, '0')}`;
  const total = Math.ceil(v / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

/** Casa sob um ponto da tela (considera o lado do tabuleiro), ou null se fora dele. */
export function squareAtPoint(x: number, y: number, flipped: boolean): number | null {
  const board = document.querySelector<HTMLElement>('.chess-board');
  if (!board) return null;
  const r = board.getBoundingClientRect();
  const left = r.left + board.clientLeft;
  const top = r.top + board.clientTop;
  const size = board.clientWidth;
  if (x < left || y < top || x >= left + size || y >= top + size) return null;
  const col = Math.floor(((x - left) / size) * 8);
  const row = Math.floor(((y - top) / size) * 8);
  const file = flipped ? 7 - col : col;
  const rank = flipped ? row : 7 - row;
  return rank * 8 + file;
}

const squareLabel = (s: number): string => `${FILES[s & 7]}${(s >> 3) + 1}`;

/** Peças capturadas, agrupadas por tipo (maiores primeiro). */
function capturedStrip(pieces: readonly ChessPiece[]): HTMLElement {
  const sorted = [...pieces].sort((a, b) => pieceValue(b) - pieceValue(a));
  return h('span', { class: 'chess-captured', 'aria-label': `${pieces.length} peça(s) capturada(s)` }, ...sorted.map((p) => pieceSvg(p)));
}

function playerPanel(ctx: ChessScreenCtx, color: 'w' | 'b'): HTMLElement {
  const { view, room } = ctx;
  const id = color === 'w' ? view.whiteId : view.blackId;
  const name = room.players.find((p) => p.id === id)?.nickname ?? 'Jogador';
  const captured = color === 'w' ? view.capturedByWhite : view.capturedByBlack;
  const lead = color === 'w' ? view.materialDiff : -view.materialDiff;
  const active = view.phase === 'playing' && view.turn === color;
  const clock = view.clock;
  const ms = clock ? (color === 'w' ? clock.wMs : clock.bMs) : 0;
  const running = !!clock && clock.running === color;
  return h(
    'div',
    { class: `chess-player${active ? ' turn' : ''}${id === view.you ? ' me' : ''}` },
    view.phase !== 'setup' && h('span', { class: `chess-dot ${color === 'w' ? 'w' : 'b'}`, 'aria-hidden': 'true' }),
    h('span', { class: 'chess-name' }, name, id === view.you && h('em', {}, ' (você)')),
    capturedStrip(captured),
    h('span', { class: 'chess-points', title: 'Material capturado (peão 1, cavalo/bispo 3, torre 5, dama 9)' }, lead > 0 ? `+${lead}` : ''),
    clock &&
      h(
        'span',
        {
          class: `chess-clock${running ? ' run' : ''}${ms < 60_000 ? ' low' : ''}`,
          role: 'timer',
          'aria-label': `Relógio de ${name}`,
          'data-ms': String(ms),
          'data-at': String(ctx.clockAt),
          'data-run': running ? '1' : '0',
        },
        formatClock(ms),
      ),
  );
}

function boardEl(ctx: ChessScreenCtx): HTMLElement {
  const { view } = ctx;
  const flipped = view.yourColor === 'b';
  const targets = new Set<number>(ctx.selected !== null ? (view.legal[ctx.selected] ?? []) : []);
  const squares: HTMLElement[] = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const rank = flipped ? row : 7 - row;
      const file = flipped ? 7 - col : col;
      const s = rank * 8 + file;
      const piece = view.board[s] ?? null;
      const light = (file + rank) % 2 === 1;
      const classes = [
        'sq',
        light ? 'light' : 'dark',
        ctx.selected === s ? 'sel' : '',
        view.lastMove && (view.lastMove.from === s || view.lastMove.to === s) ? 'last' : '',
        targets.has(s) ? (piece ? 'cap' : 'tgt') : '',
        view.checkSquare === s ? 'check' : '',
        view.lastMove?.to === s && view.lastMoveKind ? 'landed' : '',
      ].filter(Boolean);
      const label = `${squareLabel(s)}${piece ? `, ${pieceNameOf(piece)}` : ', vazia'}${targets.has(s) ? ', lance possível' : ''}`;
      squares.push(
        h(
          'button',
          {
            type: 'button',
            class: classes.join(' '),
            'aria-label': label,
            'data-sq': String(s),
            'aria-disabled': String(ctx.busy || view.phase !== 'playing'),
            // Mouse e toque são tratados pelos eventos de ponteiro (clicar ou arrastar); o clique serve ao teclado.
            onClick: (e: MouseEvent) => {
              if (e.detail === 0) ctx.onSquare(s);
            },
          },
          piece && pieceSvg(piece),
          col === 0 && h('i', { class: 'coord rank' }, String(rank + 1)),
          row === 7 && h('i', { class: 'coord file' }, FILES[file]!),
        ),
      );
    }
  }
  const el = h('div', { class: 'chess-board', role: 'grid', 'aria-label': 'Tabuleiro de xadrez' }, ...squares);
  el.addEventListener('pointerdown', (e: PointerEvent) => startPointer(e, ctx));
  return el;
}

/** Clicar ou arrastar: um toque simples seleciona/move; segurar e mover arrasta a peça até um destino legal. */
function startPointer(e: PointerEvent, ctx: ChessScreenCtx): void {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const view = ctx.view;
  const flipped = view.yourColor === 'b';
  const from = squareAtPoint(e.clientX, e.clientY, flipped);
  if (from === null) return;
  const piece = view.board[from];
  const draggable = view.phase === 'playing' && !ctx.busy && !!piece && view.legal[from] !== undefined;
  const startX = e.clientX;
  const startY = e.clientY;
  let ghost: HTMLElement | null = null;
  const place = (x: number, y: number): void => {
    if (!ghost) return;
    const size = (document.querySelector('.chess-board')?.clientWidth ?? 320) / 8;
    ghost.style.width = ghost.style.height = `${size}px`;
    ghost.style.left = `${x - size / 2}px`;
    ghost.style.top = `${y - size / 2}px`;
  };
  const onMove = (ev: PointerEvent): void => {
    if (!draggable) return;
    if (!ghost && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) {
      ctx.onDragStart(from);
      ghost = h('div', { class: 'chess-ghost' }, pieceSvg(piece!));
      document.body.appendChild(ghost);
      document.querySelector('.chess-board')?.classList.add('dragging');
    }
    place(ev.clientX, ev.clientY);
  };
  const finish = (ev: PointerEvent, cancelled: boolean): void => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    if (ghost) {
      ghost.remove();
      document.querySelector('.chess-board')?.classList.remove('dragging');
      const to = cancelled ? null : squareAtPoint(ev.clientX, ev.clientY, flipped);
      if (to !== null && to !== from && (view.legal[from] ?? []).includes(to)) ctx.onDrop(from, to);
      else ctx.onDragCancel();
    } else if (!cancelled) {
      // Toque simples: só vale se soltou na mesma casa em que apertou.
      const to = squareAtPoint(ev.clientX, ev.clientY, flipped);
      if (to === from) ctx.onSquare(from);
    }
  };
  const onUp = (ev: PointerEvent): void => finish(ev, false);
  const onCancel = (ev: PointerEvent): void => finish(ev, true);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
}

function movesList(view: ChessView): HTMLElement {
  const rows: HTMLElement[] = [];
  for (let i = 0; i < view.moves.length; i += 2) {
    rows.push(
      h('li', {}, h('span', { class: 'mv-n' }, `${i / 2 + 1}.`), h('span', { class: 'mv' }, view.moves[i]!), h('span', { class: 'mv' }, view.moves[i + 1] ?? '')),
    );
  }
  return h('ol', { class: 'chess-moves', 'aria-label': 'Lances da partida' }, ...rows);
}

function statusText(ctx: ChessScreenCtx, nameOf: (id: string) => string): string {
  const { view } = ctx;
  if (view.phase === 'setup') return 'Jo-Ken-Po para escolher as cores';
  if (view.phase === 'finished' && view.result) {
    const r = view.result;
    const why = CHESS_REASON_LABELS[r.reason];
    if (r.winnerId === null) return `Empate: ${why}.`;
    return `${r.winnerId === view.you ? 'Você venceu' : `${nameOf(r.winnerId)} venceu`} por ${why}!`;
  }
  const mine = view.turn === view.yourColor;
  const base = mine ? 'Sua vez' : `Vez de ${nameOf(view.turn === 'w' ? view.whiteId : view.blackId)}`;
  return view.inCheck ? `${base} — XEQUE!` : base;
}

export function chessScreen(ctx: ChessScreenCtx): HTMLElement {
  const { room, view } = ctx;
  const nameOf = (id: string) => room.players.find((p) => p.id === id)?.nickname ?? 'Jogador';
  const playing = view.phase === 'playing';
  const amHost = room.hostId === view.you;
  const opponent: 'w' | 'b' = view.yourColor === 'w' ? 'b' : 'w';
  const offer = view.drawOffer;
  const incoming = offer && offer.fromId !== view.you;
  const mine = offer && offer.fromId === view.you;

  const setup = view.setup;
  const reveal = (picks: Record<string, RpsChoice>): string =>
    `${nameOf(view.you)}: ${RPS_ICONS[picks[view.you] ?? 'rock']}  ×  ${RPS_ICONS[picks[view.you === view.whiteId ? view.blackId : view.whiteId] ?? 'rock']} :${nameOf(view.you === view.whiteId ? view.blackId : view.whiteId)}`;
  const setupModal =
    view.phase === 'setup' &&
    setup &&
    h(
      'div',
      { class: 'modal-back chess-modal', 'data-setup': setup.stage },
      h(
        'div',
        { class: 'modal', role: 'dialog', 'aria-label': 'Jo-Ken-Po' },
        ...(setup.stage === 'rps'
          ? [
              h('h3', {}, '✊✋✌️ Jo-Ken-Po!'),
              h('p', {}, 'Quem ganhar escolhe a cor das peças.'),
              setup.lastRound && setup.lastRound.winnerId === null && h('p', { class: 'chess-rps-reveal' }, `Empate! ${reveal(setup.lastRound.picks)}. Joguem de novo.`),
              h(
                'div',
                { class: 'chess-promos' },
                ...RPS_CHOICES.map((c) =>
                  h(
                    'button',
                    { type: 'button', class: 'chess-rps', disabled: setup.youPicked || ctx.busy, 'aria-label': RPS_LABELS[c], 'data-rps': c, onClick: () => ctx.onRps(c) },
                    h('span', { class: 'rps-icon' }, RPS_ICONS[c]),
                    h('span', {}, RPS_LABELS[c]),
                  ),
                ),
              ),
              setup.youPicked && h('p', { class: 'muted', role: 'status' }, 'Escolha feita! Aguardando o adversário…'),
              !setup.youPicked && setup.opponentPicked && h('p', { class: 'muted', role: 'status' }, 'O adversário já escolheu. Sua vez!'),
            ]
          : setup.winnerId === view.you
            ? [
                h('h3', {}, '🏆 Você ganhou o Jo-Ken-Po!'),
                setup.lastRound && h('p', { class: 'chess-rps-reveal' }, reveal(setup.lastRound.picks)),
                h('p', {}, 'Escolha a cor das suas peças:'),
                h(
                  'div',
                  { class: 'chess-promos' },
                  h('button', { type: 'button', class: 'chess-color w', disabled: ctx.busy, onClick: () => ctx.onChooseColor('w') }, h('span', { class: 'chess-dot w' }), 'Brancas', h('small', {}, 'começam')),
                  h('button', { type: 'button', class: 'chess-color b', disabled: ctx.busy, onClick: () => ctx.onChooseColor('b') }, h('span', { class: 'chess-dot b' }), 'Marrons', h('small', {}, 'jogam depois')),
                ),
              ]
            : [
                h('h3', {}, 'Jo-Ken-Po decidido'),
                setup.lastRound && h('p', { class: 'chess-rps-reveal' }, reveal(setup.lastRound.picks)),
                h('p', { role: 'status' }, `${nameOf(setup.winnerId ?? '')} ganhou e está escolhendo a cor…`),
              ]),
      ),
    );
  const promoModal =
    ctx.promo &&
    h(
      'div',
      { class: 'modal-back chess-modal' },
      h(
        'div',
        { class: 'modal', role: 'dialog', 'aria-label': 'Promoção do peão' },
        h('h3', {}, 'Promover o peão para:'),
        h(
          'div',
          { class: 'chess-promos' },
          ...(['q', 'r', 'b', 'n'] as const).map((p) =>
            h(
              'button',
              { type: 'button', class: 'chess-promo', 'aria-label': pieceNameOf((view.yourColor === 'w' ? p.toUpperCase() : p) as ChessPiece), onClick: () => ctx.onPromote(p) },
              pieceSvg((view.yourColor === 'w' ? p.toUpperCase() : p) as ChessPiece),
            ),
          ),
        ),
        h('button', { type: 'button', class: 'link', onClick: ctx.onCancelPromo }, 'Cancelar'),
      ),
    );

  return h(
    'main',
    { class: 'screen fit-screen chess-screen' },
    ctx.brand,
    h(
      'section',
      { class: 'card fit-card' },
      h(
        'div',
        { class: 'table-bar' },
        h('span', { class: 'badge' }, `Sala ${room.code}`),
        view.clock && h('span', { class: 'badge', title: `Relógio de torneio: ${CLASSIC_CLOCK.initialMs / 60000} min, +${CLASSIC_CLOCK.bonusMs / 60000} min no 40º lance, +${CLASSIC_CLOCK.incrementMs / 1000} s por lance` }, '⏱️ Relógio'),
        ...ctx.extra,
      ),
      h(
        'div',
        { class: 'fit-body' },
        h('div', { class: 'fit-main chess-main' }, playerPanel(ctx, opponent), h('div', { class: 'chess-board-wrap' }, boardEl(ctx)), playerPanel(ctx, view.yourColor)),
        h(
          'div',
          { class: 'fit-side' },
          ctx.banner,
          h('h2', { class: `status${playing && view.turn === view.yourColor ? ' mine' : ''}`, role: 'status' }, statusText(ctx, nameOf)),
          incoming &&
            h(
              'div',
              { class: 'alert pending', role: 'alertdialog' },
              `${nameOf(offer.fromId)} oferece empate. `,
              h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onClick: () => ctx.onAnswer(true) }, 'Aceitar'), h('button', { type: 'button', class: 'secondary', onClick: () => ctx.onAnswer(false) }, 'Recusar')),
            ),
          mine && h('p', { class: 'muted small', role: 'status' }, 'Empate oferecido. Aguardando a resposta…'),
          h('p', { class: 'label' }, `Lances (${Math.ceil(view.moves.length / 2)})`),
          movesList(view),
          playing &&
            h(
              'div',
              { class: 'row actions-row' },
              h('button', { type: 'button', class: 'secondary', disabled: ctx.busy || !!offer, onClick: ctx.onOffer }, 'Oferecer empate'),
              ctx.confirmResign
                ? h('button', { type: 'button', class: 'chess-resign on', onClick: ctx.onResignConfirm }, 'Confirmar: desistir')
                : h('button', { type: 'button', class: 'chess-resign', disabled: ctx.busy, onClick: ctx.onResignAsk }, '🏳️ Desistir'),
            ),
          playing && ctx.confirmResign && h('button', { type: 'button', class: 'link', onClick: ctx.onResignCancel }, 'Não, continuar jogando'),
          playing &&
            view.canClaimDraw &&
            h('button', { type: 'button', class: 'secondary wide', onClick: ctx.onClaim }, 'Reivindicar empate (repetição / 50 lances)'),
          view.phase === 'finished' &&
            h(
              'div',
              { class: 'results' },
              amHost
                ? h('button', { type: 'button', class: 'primary wide', disabled: ctx.busy, onClick: ctx.onLobby }, 'Jogar novamente')
                : h('p', { class: 'muted center' }, 'Aguardando o anfitrião chamar outra partida…'),
              h('button', { type: 'button', class: 'secondary wide', onClick: ctx.onHall }, 'Voltar ao salão'),
            ),
          h('button', { type: 'button', class: 'link', disabled: ctx.busy, onClick: ctx.onLeave }, 'Levantar da mesa'),
          promoModal,
          setupModal,
        ),
      ),
    ),
  );
}

/** A peça da casa `s` é do jogador (cor `color`)? */
export const isMine = (piece: ChessPiece | null, color: 'w' | 'b'): boolean => piece !== null && pieceColor(piece) === color;
