import type { Appearance } from '@boteco/shared';
import Phaser from 'phaser';
import type { Card, GameView } from '@boteco/shared';
import { COLOR_LABELS } from '@boteco/shared';
import { PhaserPainter } from '../art/phaserPainter.ts';
import { drawTableBackdrop } from '../art/tableArt.ts';
import type { TableCue } from './cues.ts';
import { TABLE_H, TABLE_W, fanOffset, layoutFor, miniCardCount, seatOf, seatPositions } from './layout.ts';
import type { Seat } from './layout.ts';
import { CARD_COLORS, cardSymbol, describeCue } from './symbols.ts';

export interface TableSeatInfo {
  id: string;
  name: string;
  avatar: string;
  /** Aparência do personagem (usada nas mesas que desenham personagens). */
  look?: Appearance;
  connected: boolean;
}

export interface TableCallbacks {
  onDraw(): void;
  onHistory(): void;
}

export interface TableHandle {
  apply(view: GameView, seatInfo: TableSeatInfo[], cues: TableCue[]): void;
  destroy(): void;
}

const FLIGHT_MS = 340;
const CARD_W = 42;
const CARD_H = 60;
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

class TableScene extends Phaser.Scene {
  private callbacks: TableCallbacks;
  private view: GameView | null = null;
  private seatInfo: TableSeatInfo[] = [];
  private bg!: Phaser.GameObjects.Container;
  private dyn!: Phaser.GameObjects.Container;
  private fx!: Phaser.GameObjects.Container;
  private backdropMode: string | null = null;
  /** Enquanto uma carta voa até o descarte, o topo antigo continua visível. */
  private holdTop: Card | null = null;
  private ready = false;
  private queued: Array<() => void> = [];

  constructor(callbacks: TableCallbacks) {
    super('table');
    this.callbacks = callbacks;
  }

  create(): void {
    this.bg = this.add.container(0, 0);
    this.dyn = this.add.container(0, 0);
    this.fx = this.add.container(0, 0);
    this.ready = true;
    for (const job of this.queued.splice(0)) job();
  }

  /** Executa depois que a cena existe (a chamada pode chegar antes do `create`). */
  run(job: () => void): void {
    if (this.ready) job();
    else this.queued.push(job);
  }

  // ------------------------------------------------------------------ entrada de dados

  apply(view: GameView, seatInfo: TableSeatInfo[], cues: TableCue[]): void {
    this.run(() => {
      const prevTop = this.view?.topCard ?? null;
      const seats = seatPositions(view.players.map((p) => p.id), view.you);
      const names = new Map(seatInfo.map((s) => [s.id, s.name]));
      this.view = view;
      this.seatInfo = seatInfo;

      const played = cues.some((c) => c.type === 'play');
      this.holdTop = played ? prevTop : null;
      this.redraw();
      if (played) {
        this.time.delayedCall(FLIGHT_MS + 220, () => {
          this.holdTop = null;
          this.redraw();
        });
      }
      for (const cue of cues) this.animate(cue, seats, names);
    });
  }

  // ------------------------------------------------------------------ desenho

  /** Piso, mesa(s) e cadeiras: só são redesenhados quando muda o modo (1 mesa ↔ 2 mesas). */
  private ensureBackdrop(playerCount: number): void {
    const mode = layoutFor(playerCount).mode;
    if (this.backdropMode === mode) return;
    this.backdropMode = mode;
    this.bg.removeAll(true);
    drawTableBackdrop(new PhaserPainter(this, this.bg), playerCount);
  }

  private redraw(): void {
    const view = this.view;
    if (!view) return;
    this.ensureBackdrop(view.players.length);
    this.dyn.removeAll(true);
    const seats = seatPositions(view.players.map((p) => p.id), view.you);

    for (const s of seats) this.drawSeat(s, view);
    this.drawPiles(view);
    this.drawHud(view);
  }

  private drawSeat(seat: Seat, view: GameView): void {
    const info = this.seatInfo.find((i) => i.id === seat.playerId);
    const player = view.players.find((p) => p.id === seat.playerId);
    if (!player) return;
    const current = view.phase === 'playing' && view.currentPlayerId === seat.playerId;
    const hasWindow = view.unoWindows.some((w) => w.playerId === seat.playerId);
    const offline = info ? !info.connected : false;
    const { x, y } = seat.chair;

    // Quem está sentado: um "boneco" (avatar) em cima da cadeira; anel dourado na vez dele.
    const g = this.add.graphics();
    if (current) {
      g.fillStyle(0xffc23d, 0.35);
      g.fillCircle(x, y, 40);
      g.lineStyle(4, 0xffc23d, 1);
      g.strokeCircle(x, y, 32);
    }
    g.fillStyle(0x2b1a0c, 1);
    g.fillCircle(x, y, 26);
    g.lineStyle(3, seat.isYou ? 0x7be08f : 0xf5d9a8, 1);
    g.strokeCircle(x, y, 26);
    this.dyn.add(g);
    this.dyn.add(
      this.add
        .text(x, y, info?.avatar ?? '🙂', { fontFamily: FONT, fontSize: '26px' })
        .setOrigin(0.5)
        .setAlpha(offline ? 0.4 : 1),
    );

    const label = `${shorten(info?.name ?? 'Jogador')}${seat.isYou ? ' (você)' : ''}${offline ? ' · off' : ''}`;
    this.dyn.add(
      this.add
        .text(seat.label.x, seat.label.y, label, {
          fontFamily: FONT,
          fontSize: '15px',
          color: current ? '#ffd37a' : '#ffffff',
          fontStyle: current ? 'bold' : 'normal',
          stroke: '#2a1608',
          strokeThickness: 4,
        })
        .setOrigin(0.5),
    );

    // Cartas fechadas em cima da mesa, diante de cada adversário (a sua mão fica logo abaixo da mesa).
    if (!seat.isYou) {
      const count = miniCardCount(player.handCount);
      const vertical = seat.side === 'left' || seat.side === 'right';
      for (let i = 0; i < count; i++) {
        const mini = this.cardBack(26, 38);
        const off = fanOffset(i, count, 11);
        mini.setPosition(seat.hand.x + (vertical ? 0 : off), seat.hand.y + (vertical ? off : 0));
        mini.setAngle(vertical ? 90 : 0);
        this.dyn.add(mini);
      }
    }

    // Selo com o número exato de cartas (vermelho quando há janela de UNO aberta).
    const bx = x + 28;
    const by = y - 22;
    const badge = this.add.graphics();
    badge.fillStyle(hasWindow ? 0xd6281f : 0x000000, 0.9);
    badge.fillCircle(bx, by, 13);
    badge.lineStyle(2, 0xffffff, 0.9);
    badge.strokeCircle(bx, by, 13);
    this.dyn.add(badge);
    this.dyn.add(
      this.add
        .text(bx, by, String(player.handCount), { fontFamily: FONT, fontSize: '14px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0.5),
    );
    if (player.handCount === 1) {
      this.dyn.add(
        this.add
          .text(seat.label.x, seat.label.y + 18, 'UNO!', {
            fontFamily: FONT, fontSize: '13px', color: '#ffd37a', fontStyle: 'bold', stroke: '#2a1608', strokeThickness: 3,
          })
          .setOrigin(0.5),
      );
    }
  }

  private drawPiles(view: GameView): void {
    const layout = layoutFor(view.players.length);
    const DRAW_PILE = layout.deck;
    const DISCARD_PILE = layout.discard;

    // Monte de compra: cartas empilhadas; clicável quando dá para comprar.
    for (let i = 2; i >= 0; i--) {
      const back = this.cardBack(CARD_W, CARD_H);
      back.setPosition(DRAW_PILE.x - i * 2, DRAW_PILE.y - i * 2);
      this.dyn.add(back);
    }
    this.dyn.add(
      this.add
        .text(DRAW_PILE.x, DRAW_PILE.y + CARD_H / 2 + 14, `${view.drawPileCount}`, {
          fontFamily: FONT, fontSize: '15px', color: '#ffffff', fontStyle: 'bold', stroke: '#2a1608', strokeThickness: 4,
        })
        .setOrigin(0.5),
    );
    const drawZone = this.add.zone(DRAW_PILE.x, DRAW_PILE.y, CARD_W + 10, CARD_H + 10);
    drawZone.setInteractive({ useHandCursor: view.canDraw });
    drawZone.on('pointerup', () => {
      if (this.view?.canDraw) this.callbacks.onDraw();
    });
    this.dyn.add(drawZone);

    // Descarte: carta do topo com um anel na cor ativa; tocar abre o histórico.
    const top = this.holdTop ?? view.topCard;
    const ring = this.add.graphics();
    ring.lineStyle(5, CARD_COLORS[view.activeColor], 1);
    ring.strokeRoundedRect(DISCARD_PILE.x - CARD_W / 2 - 5, DISCARD_PILE.y - CARD_H / 2 - 5, CARD_W + 10, CARD_H + 10, 10);
    this.dyn.add(ring);
    const face = this.cardFace(top, CARD_W, CARD_H);
    face.setPosition(DISCARD_PILE.x, DISCARD_PILE.y);
    this.dyn.add(face);
    this.dyn.add(
      this.add
        .text(DISCARD_PILE.x, DISCARD_PILE.y + CARD_H / 2 + 14, `${view.discardHistory.length} 🔍`, {
          fontFamily: FONT, fontSize: '14px', color: '#ffffff', stroke: '#2a1608', strokeThickness: 4,
        })
        .setOrigin(0.5),
    );
    const discardZone = this.add.zone(DISCARD_PILE.x, DISCARD_PILE.y, CARD_W + 10, CARD_H + 10);
    discardZone.setInteractive({ useHandCursor: true });
    discardZone.on('pointerup', () => this.callbacks.onHistory());
    this.dyn.add(discardZone);

    if (view.pending) {
      const bx = DRAW_PILE.x;
      const by = DRAW_PILE.y - CARD_H / 2 - 22;
      const bg = this.add.graphics();
      bg.fillStyle(0xd6281f, 1);
      bg.fillRoundedRect(bx - 32, by - 14, 64, 28, 14);
      bg.lineStyle(2, 0xffffff, 1);
      bg.strokeRoundedRect(bx - 32, by - 14, 64, 28, 14);
      this.dyn.add(bg);
      this.dyn.add(
        this.add.text(bx, by, `+${view.pending.total}`, { fontFamily: FONT, fontSize: '18px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5),
      );
    }
  }

  /** Sentido, cor ativa e fim de jogo: num cantinho, para não atrapalhar a mesa. */
  private drawHud(view: GameView): void {
    const bg = this.add.graphics();
    bg.fillStyle(0x2a1608, 0.78);
    bg.fillRoundedRect(10, 10, 168, 34, 10);
    bg.fillStyle(CARD_COLORS[view.activeColor], 1);
    bg.fillCircle(30, 27, 9);
    bg.lineStyle(2, 0xffffff, 1);
    bg.strokeCircle(30, 27, 9);
    this.dyn.add(bg);
    this.dyn.add(
      this.add
        .text(48, 27, `${view.direction === 1 ? '↻' : '↺'}  ${COLOR_LABELS[view.activeColor]}`, {
          fontFamily: FONT, fontSize: '16px', color: '#ffd37a', fontStyle: 'bold',
        })
        .setOrigin(0, 0.5),
    );
    if (view.phase === 'finished' && view.winnerId) {
      const winner = this.seatInfo.find((s) => s.id === view.winnerId)?.name ?? 'Alguém';
      const bw = this.add.graphics();
      bw.fillStyle(0x000000, 0.75);
      bw.fillRoundedRect(TABLE_W / 2 - 190, TABLE_H / 2 - 55, 380, 110, 18);
      this.dyn.add(bw);
      this.dyn.add(
        this.add
          .text(TABLE_W / 2, TABLE_H / 2, `🏆 ${shorten(winner, 16)} venceu!`, {
            fontFamily: FONT, fontSize: '30px', color: '#ffd37a', fontStyle: 'bold',
          })
          .setOrigin(0.5),
      );
    }
  }

  // ------------------------------------------------------------------ cartas

  private cardBack(w: number, h: number): Phaser.GameObjects.Container {
    const g = this.add.graphics();
    g.fillStyle(0xf5d9a8, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    g.fillStyle(0x5a2d0c, 1);
    g.fillRoundedRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 5);
    const mark = this.add.text(0, 0, '🍺', { fontFamily: FONT, fontSize: `${Math.round(w * 0.45)}px` }).setOrigin(0.5);
    return this.add.container(0, 0, [g, mark]);
  }

  private cardFace(card: Card, w: number, h: number): Phaser.GameObjects.Container {
    const g = this.add.graphics();
    g.fillStyle(0xffffff, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    const iw = w - 6;
    const ih = h - 6;
    if (card.color) {
      g.fillStyle(CARD_COLORS[card.color], 1);
      g.fillRoundedRect(-iw / 2, -ih / 2, iw, ih, 5);
    } else {
      const quad: number[] = [0xd6281f, 0x1b5fb5, 0x2f8f4e, 0xf4b22a];
      quad.forEach((c, i) => {
        g.fillStyle(c, 1);
        g.fillRect((i % 2 === 0 ? -iw / 2 : 0), (i < 2 ? -ih / 2 : 0), iw / 2, ih / 2);
      });
    }
    const dark = card.color === 'yellow';
    const text = this.add
      .text(0, 0, cardSymbol(card), {
        fontFamily: FONT,
        fontSize: `${Math.round(w * 0.5)}px`,
        color: dark ? '#2a1a0a' : '#ffffff',
        fontStyle: 'bold',
        stroke: dark ? '#ffffff' : '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5);
    return this.add.container(0, 0, [g, text]);
  }

  // ------------------------------------------------------------------ animações

  private animate(cue: TableCue, seats: Seat[], names: Map<string, string>): void {
    switch (cue.type) {
      case 'play': {
        const layout = layoutFor(seats.length);
        const from = seatOf(seats, cue.playerId, layout.deck);
        cue.cards.slice(0, 4).forEach((card, i) => {
          const obj = this.cardFace(card, CARD_W, CARD_H);
          obj.setPosition(from.x, from.y).setScale(0.5).setAlpha(0.2);
          this.fx.add(obj);
          this.tweens.add({
            targets: obj,
            x: layout.discard.x + i * 4,
            y: layout.discard.y - i * 2,
            scale: 1,
            alpha: 1,
            angle: (i % 2 === 0 ? 1 : -1) * 8,
            duration: FLIGHT_MS,
            delay: i * 90,
            ease: 'Cubic.easeOut',
            onComplete: () => obj.destroy(),
          });
        });
        this.balloon(cue.playerId, seats, names, describeCue('', cue) ?? '', 'jogou ');
        break;
      }
      case 'draw': {
        const layout = layoutFor(seats.length);
        const to = seatOf(seats, cue.playerId, layout.deck);
        for (let i = 0; i < Math.min(cue.count, 4); i++) {
          const obj = this.cardBack(CARD_W * 0.6, CARD_H * 0.6);
          obj.setPosition(layout.deck.x, layout.deck.y);
          this.fx.add(obj);
          this.tweens.add({
            targets: obj,
            x: to.x,
            y: to.y,
            alpha: 0.4,
            duration: FLIGHT_MS,
            delay: i * 110,
            ease: 'Cubic.easeInOut',
            onComplete: () => obj.destroy(),
          });
        }
        this.balloon(cue.playerId, seats, names, describeCue('', cue) ?? '');
        break;
      }
      case 'pass':
        this.balloon(cue.playerId, seats, names, describeCue('', cue) ?? '');
        break;
      case 'uno_called':
        this.balloon(cue.playerId, seats, names, 'UNO!', '', true);
        break;
      default:
        break;
    }
  }

  /** Balão de fala que some sozinho. */
  private balloon(playerId: string, seats: Seat[], names: Map<string, string>, message: string, prefix = '', loud = false): void {
    if (!message) return;
    const at = seatOf(seats, playerId, { x: TABLE_W / 2, y: TABLE_H / 2 });
    const who = names.get(playerId) ?? '';
    const text = this.add
      .text(0, 0, `${who ? `${who} ` : ''}${prefix}${message}`, {
        fontFamily: FONT,
        fontSize: loud ? '20px' : '14px',
        color: loud ? '#2a1a0a' : '#2a1a0a',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    const w = text.width + 20;
    const h = text.height + 12;
    const bg = this.add.graphics();
    bg.fillStyle(loud ? 0xffc23d : 0xfff8ea, 1);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
    // Perto das bordas, o balão fica para dentro da mesa.
    const x = Math.max(w / 2 + 6, Math.min(TABLE_W - w / 2 - 6, at.x));
    const y = at.y > TABLE_H / 2 ? at.y - 46 : at.y + 46;
    const box = this.add.container(x, y, [bg, text]);
    this.fx.add(box);
    this.tweens.add({
      targets: box,
      alpha: 0,
      y: y - 14,
      delay: 1800,
      duration: 500,
      onComplete: () => box.destroy(),
    });
  }
}

/** Cria o jogo Phaser dentro de `host`. Canvas 2D (mais estável ao mover o elemento na página). */
export function createTable(host: HTMLElement, callbacks: TableCallbacks): TableHandle {
  const scene = new TableScene(callbacks);
  const game = new Phaser.Game({
    type: Phaser.CANVAS,
    parent: host,
    width: TABLE_W,
    height: TABLE_H,
    backgroundColor: '#0f2c3a',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_HORIZONTALLY },
    audio: { noAudio: true },
    banner: false,
    scene,
  });
  return {
    apply: (view, seatInfo, cues) => scene.apply(view, seatInfo, cues),
    destroy: () => game.destroy(true),
  };
}

/** Nomes muito compridos são cortados para caber no desenho. */
function shorten(name: string, max = 12): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}
