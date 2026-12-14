import { h } from '../dom.ts';
import { ARTICLES } from './content.ts';
import type { Article, Block } from './content.ts';

/** Botão do livro de regras para o canto da mesa (o livro fecha e abre sobre a mesa). */
export function rulebookButton(startArticle: Article['id']): HTMLElement {
  return h(
    'button',
    {
      type: 'button',
      class: 'rulebook-btn',
      title: 'Livro de regras',
      'aria-label': 'Abrir o livro de regras',
      onClick: () => openRulebook(startArticle),
    },
    h('span', { class: 'rb-cover' }, h('span', { class: 'rb-title' }, 'Regras'), h('span', { class: 'rb-mark' }, '📖')),
  );
}

function renderBlock(b: Block): HTMLElement {
  switch (b.t) {
    case 'p':
      return h('p', {}, b.text);
    case 'ul':
      return h('ul', {}, ...b.items.map((i) => h('li', {}, i)));
    case 'tip':
      return h('p', { class: 'rb-tip' }, b.text);
    case 'table':
      return h(
        'table',
        { class: 'rb-table' },
        h('thead', {}, h('tr', {}, ...b.head.map((c) => h('th', {}, c)))),
        h('tbody', {}, ...b.rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c))))),
      );
  }
}

let open: HTMLElement | null = null;
let onKey: ((e: KeyboardEvent) => void) | null = null;

export function closeRulebook(): void {
  open?.remove();
  open = null;
  if (onKey) document.removeEventListener('keydown', onKey);
  onKey = null;
}

/** Abre o livro (visual clássico ou neon, conforme o tema do site). */
export function openRulebook(startArticle: Article['id']): void {
  if (open) return;
  let current = startArticle;
  const tabs = h('div', { class: 'rb-tabs', role: 'tablist' });
  const page = h('div', { class: 'rb-page' });
  const bookmarks = h('div', { class: 'rb-marks' });

  const show = (id: Article['id']): void => {
    current = id;
    const art = ARTICLES.find((a) => a.id === id)!;
    tabs.replaceChildren(
      ...ARTICLES.map((a) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            class: `rb-tab${a.id === id ? ' on' : ''}`,
            'aria-selected': String(a.id === id),
            onClick: () => show(a.id),
          },
          `${a.icon} ${a.title}`,
        ),
      ),
    );
    bookmarks.replaceChildren(
      ...art.sections.map((s, i) =>
        h('button', { type: 'button', class: 'rb-mark-btn', onClick: () => page.querySelector(`#rb-s${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, s.title),
      ),
    );
    page.replaceChildren(
      h('h2', { class: 'rb-h1' }, `${art.icon} ${art.title}`),
      h('p', { class: 'rb-intro' }, art.intro),
      ...art.sections.map((s, i) => h('section', { class: 'rb-sec', id: `rb-s${i}` }, h('h3', {}, s.title), ...s.blocks.map(renderBlock))),
    );
    page.scrollTop = 0;
  };
  show(current);

  const close = h('button', { type: 'button', class: 'rb-close', 'aria-label': 'Fechar o livro', onClick: closeRulebook }, '✕');
  open = h(
    'div',
    { class: 'rb-back', onClick: closeRulebook },
    h(
      'div',
      { class: 'rb-book', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Livro de regras', onClick: (e: Event) => e.stopPropagation() },
      close,
      h('div', { class: 'rb-head' }, h('div', { class: 'rb-brand' }, '📖 Livro de Regras do Bar da Li'), tabs),
      h('div', { class: 'rb-body' }, bookmarks, page),
    ),
  );
  document.body.appendChild(open);
  onKey = (e) => {
    if (e.key === 'Escape') closeRulebook();
  };
  document.addEventListener('keydown', onKey);
  close.focus();
}
