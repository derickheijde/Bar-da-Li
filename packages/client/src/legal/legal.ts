import { h } from '../dom.ts';
import { currentTheme, onThemeChange, toggleTheme } from '../theme.ts';
import { PRIVACY_SECTIONS, RULES_SECTION } from './text.ts';

/** Texto do botão de visual (diz para qual versão vai trocar). */
export function themeLabel(): string {
  const t = currentTheme();
  return t === 'neon' ? '🎨 Visual: Neon' : t === 'cabare' ? '🎨 Visual: Cabaré' : '🎨 Visual: Clássico';
}

/**
 * Link "Privacidade e regras" no canto da tela (fica no <body>, então aparece em qualquer tela)
 * e a janela com a política de privacidade e as regras de convivência.
 */
export class Legal {
  private link = h('button', { type: 'button', class: 'legal-link', onclick: () => this.open() }, 'Privacidade e regras');
  private themeBtn = h('button', { type: 'button', class: 'legal-link theme-link', title: 'Trocar o visual do bar', onclick: () => { toggleTheme(); } }, themeLabel());
  private bar = h('div', { class: 'legal-bar' }, this.themeBtn, this.link);
  private modal: HTMLElement | null = null;
  private onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') this.close();
  };

  constructor() {
    document.body.appendChild(this.bar);
    onThemeChange(() => { this.themeBtn.textContent = themeLabel(); });
  }

  open(): void {
    if (this.modal) return;
    const sections = [...PRIVACY_SECTIONS, RULES_SECTION];
    const close = h('button', { type: 'button', class: 'primary wide', onclick: () => this.close() }, 'Fechar');
    this.modal = h(
      'div',
      { class: 'modal-back legal-back', onclick: () => this.close() },
      h(
        'div',
        { class: 'modal wide legal-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Privacidade e regras', onclick: (e: Event) => e.stopPropagation() },
        h('h3', {}, 'Privacidade e regras'),
        ...sections.flatMap((s) => [h('h4', {}, s.title), ...s.paragraphs.map((p) => h('p', { class: 'small' }, p))]),
        close,
      ),
    );
    document.body.appendChild(this.modal);
    document.addEventListener('keydown', this.onKey);
    close.focus();
  }

  close(): void {
    this.modal?.remove();
    this.modal = null;
    document.removeEventListener('keydown', this.onKey);
    this.link.focus();
  }
}
