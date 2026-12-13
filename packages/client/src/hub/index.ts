import { h } from '../dom.ts';
import type { EmotePayload, HallPos, HallView } from '@boteco/shared';
import type { HubCallbacks, HubHandle } from './HubScene.ts';

/**
 * Controla o salão do bar (Phaser). O Phaser só é baixado na primeira vez que o salão aparece
 * e o jogo é destruído ao sair dele. Se não carregar, entra um aviso e a escolha de mesa
 * continua possível pelos botões (que também servem a quem navega pelo teclado/leitor de tela).
 */
export class HubController {
  readonly host: HTMLElement = h('div', { class: 'hub-canvas', 'aria-label': 'Salão do Bar da Li' });
  private handle: HubHandle | null = null;
  private view: HallView | null = null;
  private meId: string | null = null;
  private positions: HallPos[] = [];
  private speaking: string[] = [];
  private blocked = false;
  private starting = false;
  private failed = false;
  private callbacks: HubCallbacks;

  constructor(callbacks: HubCallbacks) {
    this.callbacks = callbacks;
  }

  get unavailable(): boolean {
    return this.failed;
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.host);
  }

  /** Quem está no salão agora (guardado para quando o desenho terminar de carregar). */
  setHall(view: HallView | null, meId: string | null): void {
    this.view = view;
    this.meId = meId;
    this.handle?.update(view, meId);
  }

  /** Posições de todo mundo (guardadas para quando o desenho terminar de carregar). */
  setPositions(list: HallPos[]): void {
    this.positions = list;
    this.handle?.setPositions(list);
  }

  /** Provocação no salão (só aparece se o desenho do salão estiver aberto). */
  emote(e: EmotePayload): void {
    this.handle?.emote(e);
  }

  /** Quem está falando na voz (anel no boneco). */
  setSpeaking(ids: string[]): void {
    this.speaking = ids;
    this.handle?.setSpeaking(ids);
  }

  /** O servidor recusou um passo: o meu boneco volta para a posição certa. */
  correctMe(x: number, y: number): void {
    this.handle?.correctMe(x, y);
  }

  /** Janela aberta por cima do salão: o desenho não reage a cliques/teclas até fechar. */
  setBlocked(blocked: boolean): void {
    this.blocked = blocked;
    this.handle?.setBlocked(blocked);
  }

  /** Garante que o salão esteja rodando (chamado a cada redesenho enquanto a tela de salão está aberta). */
  start(): void {
    if (this.handle || this.starting || this.failed) return;
    this.starting = true;
    void import('./HubScene.ts')
      .then((mod) => {
        // A pessoa pode ter saído do salão enquanto carregava.
        if (!this.starting || this.handle) return;
        this.handle = mod.createHub(this.host, this.callbacks);
        this.handle.update(this.view, this.meId);
        this.handle.setPositions(this.positions);
        this.handle.setSpeaking(this.speaking);
        this.handle.setBlocked(this.blocked);
      })
      .catch((e: unknown) => {
        this.failed = true;
        console.error('Salão gráfico indisponível:', e);
        this.host.replaceChildren(
          h('p', { class: 'muted small center' }, 'O desenho do salão não carregou. Escolha uma mesa pelos botões abaixo.'),
        );
      })
      .finally(() => {
        this.starting = false;
      });
  }

  /** Sai do salão: libera o Phaser. */
  stop(): void {
    this.starting = false;
    if (this.handle) {
      this.handle.destroy();
      this.handle = null;
      this.host.replaceChildren();
    }
  }
}
