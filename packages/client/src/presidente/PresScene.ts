import Phaser from 'phaser';
import { TITLE_LABELS } from '@boteco/shared';
import type { PCard, PresEvent, PresPlay, PresView } from '@boteco/shared';
import { PhaserPainter } from '../art/phaserPainter.ts';
import { drawTableBackdrop } from '../art/tableArt.ts';
import { TABLE_H, TABLE_W, fanOffset, layoutFor, miniCardCount, seatOf, seatPositions } from '../table/layout.ts';
import type { Seat } from '../table/layout.ts';
import type { TableSeatInfo } from '../table/TableScene.ts';
import { isRedCard, pcardLabel } from './cards.ts';

export interface PresTableHandle {
  apply(view: PresView, seatInfo: TableSeatInfo[], events: PresEvent[]): void;
  destroy(): void;
}

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const CARD_W = 40;
const CARD_H = 56;

class PresScene extends Phaser.Scene {
  private view: PresView | null = null;
  private seatInfo: TableSeatInfo[] = [];
  private bg!: Phaser.GameObjects.Container;
  private dyn!: Phaser.GameObjects.Container;
  private fx!: Phaser.GameObjects.Container;
  private topPlay: Phaser.GameObjects.Container | null = null;
  private backdropMode: string | null = null;
  private ready = false;
  private queued: Array<() => void> = [];

  constructor() {
    super('presidente');
  }

  create(): void {
    this.bg = this.add.container(0, 0);
    this.dyn = this.add.container(0, 0);
    this.fx = this.add.container(0, 0);
    this.ready = true;
    for (const job of this.queued.splice(0)) job();
  }

  run(job: () => void): void {
    if (this.ready) job();
    else this.queued.push(job);
  }

  apply(view: PresView, seatInfo: TableSeatInfo[], events: PresEvent[]): void {
    this.run(() => {
      this.view = view;
      this.seatInfo = seatInfo;
      const seats = seatPositions(view.players.map((p) => p.id), view.you);
      const names = new Map(seatInfo.map((s) => [s.id, s.name]));
      this.redraw();
      const played = events.some((e) => e.type === 'play');
      if (played && this.topPlay) {
        const t = this.topPlay;
        t.setScale(0.6).setAlpha(0.3);
        this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
      }
      for (const e of events) this.balloon(e, seats, names);
    });
  }

  // ------------------------------------------------------------------ desenho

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
    this.topPlay = null;
    const seats = seatPositions(view.players.map((p) => p.id), view.you);
    for (const s of seats) this.drawSeat(s, view);
    this.drawPlays(view);
    this.drawHud(view);
  }

  private drawSeat(seat: Seat, view: PresView): void {
    const info = this.seatInfo.find((i) => i.id === seat.playerId);
    const player = view.players.find((p) => p.id === seat.playerId);
    if (!player) return;
    const current = view.phase === 'playing' && view.turnId === seat.playerId;
    const offline = info ? !info.connected : false;
    const out = player.place !== null || player.handCount === 0;
    const { x, y } = seat.chair;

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
        .setAlpha(offline || out ? 0.4 : 1),
    );

    const name = `${shorten(info?.name ?? 'Jogador')}${seat.isYou ? ' (você)' : ''}${offline ? ' · off' : ''}`;
    this.dyn.add(
      this.add
        .text(seat.label.x, seat.label.y, name, {
          fontFamily: FONT,
          fontSize: '15px',
          color: current ? '#ffd37a' : '#ffffff',
          fontStyle: current ? 'bold' : 'normal',
          stroke: '#2a1608',
          strokeThickness: 4,
        })
        .setOrigin(0.5),
    );
    // Segunda linha: situação na rodada e cargo da partida anterior.
    const tags: string[] = [];
    if (player.place !== null) tags.push(`${player.place}º a sair`);
    else if (player.passed) tags.push('fora da rodada');
    if (player.title) tags.push(TITLE_LABELS[player.title]);
    if (tags.length > 0) {
      this.dyn.add(
        this.add
          .text(seat.label.x, seat.label.y + 17, tags.join(' · '), {
            fontFamily: FONT, fontSize: '12px', color: player.passed ? '#c9b9a0' : '#ffd37a', stroke: '#2a1608', strokeThickness: 3,
          })
          .setOrigin(0.5),
      );
    }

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

    const bx = x + 28;
    const by = y - 22;
    const badge = this.add.graphics();
    badge.fillStyle(0x000000, 0.9);
    badge.fillCircle(bx, by, 13);
    badge.lineStyle(2, 0xffffff, 0.9);
    badge.strokeCircle(bx, by, 13);
    this.dyn.add(badge);
    this.dyn.add(
      this.add
        .text(bx, by, String(player.handCount), { fontFamily: FONT, fontSize: '14px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0.5),
    );
  }

  /** Jogadas da rodada: a mais recente em cima, no centro; as anteriores logo atrás, em tom mais claro. */
  private drawPlays(view: PresView): void {
    const layout = layoutFor(view.players.length);
    const cx = (layout.deck.x + layout.discard.x) / 2;
    const cy = layout.deck.y;
    const plays = view.table.slice(-3);
    plays.forEach((play, idx) => {
      const k = plays.length - 1 - idx; // 0 = a mais recente
      const row = this.playRow(play, k === 0 ? 1 : 0.72);
      row.setPosition(cx - k * 9, cy - k * 11);
      this.dyn.add(row);
      if (k === 0) this.topPlay = row;
    });
    if (plays.length === 0 && view.phase === 'playing') {
      this.dyn.add(
        this.add
          .text(cx, cy, 'Mesa livre', {
            fontFamily: FONT, fontSize: '16px', color: '#6e3b17', fontStyle: 'bold',
          })
          .setOrigin(0.5)
          .setAlpha(0.8),
      );
    }
  }

  private playRow(play: PresPlay, alpha: number): Phaser.GameObjects.Container {
    const n = play.cards.length;
    const step = n <= 1 ? 0 : Math.min(26, 160 / (n - 1));
    const row = this.add.container(0, 0);
    play.cards.forEach((card, i) => {
      const face = this.cardFace(card, play.rank);
      face.setPosition((i - (n - 1) / 2) * step, 0);
      row.add(face);
    });
    row.setAlpha(alpha);
    return row;
  }

  private drawHud(view: PresView): void {
    const bg = this.add.graphics();
    bg.fillStyle(0x2a1608, 0.78);
    bg.fillRoundedRect(10, 10, 190, 34, 10);
    this.dyn.add(bg);
    this.dyn.add(
      this.add
        .text(22, 27, `Partida ${view.dealNo} · até ${view.target} pts`, {
          fontFamily: FONT, fontSize: '15px', color: '#ffd37a', fontStyle: 'bold',
        })
        .setOrigin(0, 0.5),
    );
    if (view.phase === 'exchange') this.banner('Troca de cartas', 0.75);
    if (view.phase === 'gameOver' && view.winnerId) {
      const winner = this.seatInfo.find((s) => s.id === view.winnerId)?.name ?? 'Alguém';
      this.banner(`🏆 ${shorten(winner, 16)} venceu!`, 0.85);
    }
  }

  private banner(text: string, alpha: number): void {
    const bw = this.add.graphics();
    bw.fillStyle(0x000000, alpha);
    bw.fillRoundedRect(TABLE_W / 2 - 190, TABLE_H / 2 - 40, 380, 80, 18);
    this.dyn.add(bw);
    this.dyn.add(
      this.add.text(TABLE_W / 2, TABLE_H / 2, text, { fontFamily: FONT, fontSize: '28px', color: '#ffd37a', fontStyle: 'bold' }).setOrigin(0.5),
    );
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

  /** Carta de baralho comum. Coringa jogado mostra o valor que ele assumiu. */
  private cardFace(card: PCard, assumed: string): Phaser.GameObjects.Container {
    const g = this.add.graphics();
    g.fillStyle(0x3a2410, 0.35);
    g.fillRoundedRect(-CARD_W / 2 + 2, -CARD_H / 2 + 3, CARD_W, CARD_H, 6);
    g.fillStyle(0xfffaf0, 1);
    g.fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 6);
    g.lineStyle(2, 0x3a2410, 1);
    g.strokeRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 6);
    const joker = card.rank === null;
    const color = joker ? '#7a2fa0' : isRedCard(card) ? '#c4271c' : '#1d1a17';
    const parts: Phaser.GameObjects.GameObject[] = [g];
    if (joker) {
      parts.push(this.add.text(0, -6, '🃏', { fontFamily: FONT, fontSize: '24px' }).setOrigin(0.5));
      parts.push(
        this.add.text(0, 17, `= ${assumed}`, { fontFamily: FONT, fontSize: '12px', color, fontStyle: 'bold' }).setOrigin(0.5),
      );
    } else {
      parts.push(this.add.text(0, -8, card.rank!, { fontFamily: FONT, fontSize: '22px', color, fontStyle: 'bold' }).setOrigin(0.5));
      parts.push(this.add.text(0, 15, pcardLabel(card).slice(card.rank!.length), { fontFamily: FONT, fontSize: '18px', color }).setOrigin(0.5));
    }
    return this.add.container(0, 0, parts);
  }

  // ------------------------------------------------------------------ balões

  private balloon(e: PresEvent, seats: Seat[], names: Map<string, string>): void {
    if (!e.playerId || !['play', 'pass', 'autopass', 'out'].includes(e.type)) return;
    const message =
      e.type === 'play'
        ? `jogou ${e.count === 1 ? 'uma carta' : `${e.count} cartas`} de ${e.rank}`
        : e.type === 'pass'
          ? 'passou'
          : e.type === 'autopass'
            ? 'não cobriu'
            : 'ficou sem cartas!';
    const at = seatOf(seats, e.playerId, { x: TABLE_W / 2, y: TABLE_H / 2 });
    const who = names.get(e.playerId) ?? '';
    const text = this.add
      .text(0, 0, `${who ? `${shorten(who)} ` : ''}${message}`, { fontFamily: FONT, fontSize: '14px', color: '#2a1a0a', fontStyle: 'bold' })
      .setOrigin(0.5);
    const w = text.width + 20;
    const h = text.height + 12;
    const bg = this.add.graphics();
    bg.fillStyle(e.type === 'out' ? 0xffc23d : 0xfff8ea, 1);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
    const x = Math.max(w / 2 + 6, Math.min(TABLE_W - w / 2 - 6, at.x));
    const y = at.y > TABLE_H / 2 ? at.y - 46 : at.y + 46;
    const box = this.add.container(x, y, [bg, text]);
    this.fx.add(box);
    this.tweens.add({ targets: box, alpha: 0, y: y - 14, delay: 1800, duration: 500, onComplete: () => box.destroy() });
  }
}

/** Cria o jogo Phaser da mesa do Presidente dentro de `host`. */
export function createPresTable(host: HTMLElement): PresTableHandle {
  const scene = new PresScene();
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
    apply: (view, seatInfo, events) => scene.apply(view, seatInfo, events),
    destroy: () => game.destroy(true),
  };
}

function shorten(name: string, max = 12): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

