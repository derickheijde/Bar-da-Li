import type { ChessPiece } from '@boteco/shared';

/**
 * Peças de xadrez em SVG (viewBox 45x45), desenhadas para serem reconhecidas de relance.
 * Cores vêm do CSS (.pc-w / .pc-b) para valer nos visuais Clássico e Neon.
 */
const BODY: Record<string, string> = {
  p: `<path d="M22.5 9a4 4 0 0 0-4 4c0 1 .4 1.9 1 2.6-2 1.2-3.3 3.4-3.3 5.9 0 2.2 1 4.1 2.6 5.3C16 28 13 32 13 36h19c0-4-3-8-5.8-9.2 1.6-1.2 2.6-3.1 2.6-5.3 0-2.5-1.3-4.7-3.3-5.9.6-.7 1-1.6 1-2.6a4 4 0 0 0-4-4z"/><rect x="10" y="36" width="25" height="4.5" rx="1.5"/>`,
  r: `<path d="M12 10h5v4h3v-4h5v4h3v-4h5v9H12z"/><rect x="15" y="19" width="15" height="13"/><rect x="12" y="32" width="21" height="4" rx="1"/><rect x="10" y="36" width="25" height="4.5" rx="1.5"/>`,
  n: `<path d="M12 36c0-5 3-7.5 6-10.5-3 0-6-1-8-3.5-1-1.5.5-3.5 2.5-5.5L16 12l1-4.5 4 3.5c1-.6 2.4-1 4-.9C33 11 36 20 34 31c-.4 2-.5 3.5-.3 5z"/><circle cx="18" cy="15.5" r="1.4" class="eye"/><path d="M11.5 21.5l3-1" class="line"/><rect x="10" y="36" width="25" height="4.5" rx="1.5"/>`,
  b: `<circle cx="22.5" cy="8.5" r="2.6"/><path d="M22.5 11.5c-4.3 3-7.2 7-7.2 11 0 2.8 1.8 5 3.9 6.2h6.6c2.1-1.2 3.9-3.4 3.9-6.2 0-4-2.9-8-7.2-11z"/><path d="M20 20.5l5-5" class="line"/><rect x="13" y="29" width="19" height="3.5" rx="1"/><rect x="16" y="32.5" width="13" height="3.5"/><rect x="10" y="36" width="25" height="4.5" rx="1.5"/>`,
  q: `<path d="M11.5 34L9.5 15l6.5 8 2-12 4.5 10 4.5-10 2 12 6.5-8-2 19z"/><circle cx="9.5" cy="13.5" r="2.2"/><circle cx="16.5" cy="9.5" r="2.2"/><circle cx="22.5" cy="7.5" r="2.2"/><circle cx="28.5" cy="9.5" r="2.2"/><circle cx="35.5" cy="13.5" r="2.2"/><rect x="10" y="34" width="25" height="2.5" rx="1"/><rect x="10" y="36.5" width="25" height="4" rx="1.5"/>`,
  k: `<path d="M21 4h3v3.5h3.5v3H24V14h-3v-3.5h-3.5v-3H21z"/><path d="M22.5 14c-5.5 0-10 3.2-10 8.5 0 3.2 1.6 5.5 3.6 7.4L14.5 34h16l-1.6-4.1c2-1.9 3.6-4.2 3.6-7.4 0-5.3-4.5-8.5-10-8.5z"/><path d="M22.5 14v9" class="line"/><rect x="10" y="34" width="25" height="2.5" rx="1"/><rect x="10" y="36.5" width="25" height="4" rx="1.5"/>`,
};

export const pieceNameOf = (piece: ChessPiece): string => {
  const names: Record<string, string> = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };
  return `${names[piece.toLowerCase()]} ${piece === piece.toUpperCase() ? 'branco' : 'marrom'}`;
};

/** Elemento <svg> da peça (novo a cada chamada). */
export function pieceSvg(piece: ChessPiece): HTMLElement {
  const holder = document.createElement('span');
  const white = piece === piece.toUpperCase();
  holder.className = `pc ${white ? 'pc-w' : 'pc-b'} pk-${piece.toLowerCase()}`;
  holder.setAttribute('role', 'img');
  holder.setAttribute('aria-label', pieceNameOf(piece));
  // Conteúdo estático definido acima (nada vem do usuário).
  holder.innerHTML = `<svg viewBox="0 0 45 45" aria-hidden="true" focusable="false">${BODY[piece.toLowerCase()]}</svg>`;
  return holder;
}
