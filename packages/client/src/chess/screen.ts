import { CHESS_REASON_LABELS, pieceColor, pieceValue } from '@boteco/shared';
import type { ChessPiece, ChessView, PromotionPiece, RoomView } from '@boteco/shared';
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
  return h(
    'div',
    { class: `chess-player${active ? ' turn' : ''}${id === view.you ? ' me' : ''}` },
    h('span', { class: `chess-dot ${color === 'w' ? 'w' : 'b'}`, 'aria-hidden': 'true' }),
    h('span', { class: 'chess-name' }, name, id === view.you && h('em', {}, ' (você)')),
    capturedStrip(captured),
    h('span', { class: 'chess-points', title: 'Material capturado (peão 1, cavalo/bispo 3, torre 5, dama 9)' }, lead > 0 ? `+${lead}` : ''),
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
            disabled: ctx.busy || view.phase !== 'playing',
            onClick: () => ctx.onSquare(s),
          },
          piece && pieceSvg(piece),
          col === 0 && h('i', { class: 'coord rank' }, String(rank + 1)),
          row === 7 && h('i', { class: 'coord file' }, FILES[file]!),
        ),
      );
    }
  }
  return h('div', { class: 'chess-board', role: 'grid', 'aria-label': 'Tabuleiro de xadrez' }, ...squares);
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
      h('div', { class: 'table-bar' }, h('span', { class: 'badge' }, `Sala ${room.code}`), ...ctx.extra),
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
          !playing &&
            h(
              'div',
              { class: 'results' },
              amHost
                ? h('button', { type: 'button', class: 'primary wide', disabled: ctx.busy, onClick: ctx.onLobby }, 'Jogar novamente (trocar de lado)')
                : h('p', { class: 'muted center' }, 'Aguardando o anfitrião chamar outra partida…'),
              h('button', { type: 'button', class: 'secondary wide', onClick: ctx.onHall }, 'Voltar ao salão'),
            ),
          h('button', { type: 'button', class: 'link', disabled: ctx.busy, onClick: ctx.onLeave }, 'Levantar da mesa'),
          promoModal,
        ),
      ),
    ),
  );
}

/** A peça da casa `s` é do jogador (cor `color`)? */
export const isMine = (piece: ChessPiece | null, color: 'w' | 'b'): boolean => piece !== null && pieceColor(piece) === color;
