import { GAME_NAME } from '@boteco/shared';

/** Jogos disponíveis para escolher numa mesa do salão. Para adicionar um jogo novo, basta incluir aqui. */
export interface GameEntry {
  id: string;
  name: string;
  icon: string;
  description: string;
}

export const GAMES: readonly GameEntry[] = [
  { id: 'uno', name: GAME_NAME, icon: '🃏', description: '2 a 6 jogadores · cartas, cerveja e rivalidade' },
];

export const DEFAULT_GAME_ID = 'uno';

export function findGame(id: string): GameEntry | undefined {
  return GAMES.find((g) => g.id === id);
}
