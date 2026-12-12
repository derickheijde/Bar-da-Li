import { h } from '../dom.ts';
import { PRIVACY_SECTIONS, RULES_SECTION } from './text.ts';

/**
 * Link "Privacidade e regras" no canto da tela (fica no <body>, então aparece em qualquer tela)
 * e a janela com a política de privacidade e as regras de convivência.
 */
export class Legal {
  private link = h('button', { type: 'button', class: 'legal-link', onclick: () => this.open() }, 'Privacidade e regras');
  private modal: HTMLElement | null = null;
  private onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') this.close();
  };

  constructor() {
    document.body.appendChild(this.link);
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
