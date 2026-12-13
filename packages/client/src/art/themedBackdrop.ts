import Phaser from 'phaser';
import { currentTheme, onThemeChange } from '../theme.ts';
import type { Theme } from '../theme.ts';
import { GraphicsPainter, PhaserPainter } from './phaserPainter.ts';
import { themeArt } from './themes.ts';
import { layoutFor } from '../table/layout.ts';

/**
 * Fundo da mesa de jogo no visual escolhido, com as luzes animadas por cima.
 * Se o jogador trocar o visual no meio da partida, o fundo é redesenhado na hora.
 * Cria o fundo e a camada de luzes ANTES de qualquer outro objeto da cena (ficam no fundo).
 */
export class ThemedBackdrop {
  private scene: Phaser.Scene;
  private bg: Phaser.GameObjects.Container;
  private lights: Phaser.GameObjects.Graphics;
  private lightsPainter: GraphicsPainter;
  private theme: Theme = currentTheme();
  private mode: string | null = null;
  private count = 2;
  private off: () => void;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.bg = scene.add.container(0, 0);
    this.lights = scene.add.graphics();
    this.lightsPainter = new GraphicsPainter(this.lights);
    this.off = onThemeChange((t) => {
      this.theme = t;
      this.mode = null;
      this.ensure(this.count);
    });
    const stop = (): void => this.off();
    scene.events.once('shutdown', stop);
    scene.events.once('destroy', stop);
  }

  /** Redesenha só quando muda o modo (1 mesa ↔ 2 mesas) ou o visual. */
  ensure(playerCount: number): void {
    this.count = playerCount;
    const mode = layoutFor(playerCount).mode;
    if (this.mode === mode) return;
    this.mode = mode;
    this.bg.removeAll(true);
    themeArt(this.theme).tableBackdrop(new PhaserPainter(this.scene, this.bg), playerCount);
    this.lights.clear();
  }

  /** Luzes animadas (a cada quadro). */
  tick(time: number): void {
    if (this.mode === null) return;
    const draw = themeArt(this.theme).tableLights;
    this.lights.clear();
    if (draw) draw(this.lightsPainter, time, this.count);
  }
}
