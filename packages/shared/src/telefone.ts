/** Telefone Sem Fio do Bar: tipos compartilhados entre motor, servidor e cliente. */

export const TELEFONE_NAME = 'Telefone Sem Fio do Bar';

/** Tempos de cada etapa (ms). O servidor espera mais TEL_GRACE_MS pelo envio automático dos clientes. */
export const TEL_PROMPT_MS = 45_000;
export const TEL_DRAW_MS = 80_000;
export const TEL_WRITE_MS = 45_000;
export const TEL_GRACE_MS = 6_000;
/** Na revelação, se o dono do álbum não avançar em 45 s, qualquer jogador pode avançar. */
export const TEL_REVEAL_STALE_MS = 45_000;
/** Cada álbum passa por no máximo 8 pessoas (com 12 jogadores, são 8 etapas). */
export const TEL_MAX_STEPS = 8;

export const TEL_TEXT_MAX = 80;
export const TEL_REROLLS = 3;

/** Desenho: quadro de 1000×750; cada traço tem cor, espessura e pontos (x,y,x,y…). */
export const TEL_CANVAS_W = 1000;
export const TEL_CANVAS_H = 750;
export const TEL_COLORS = 16;
export const TEL_SIZES = 4;
export const TEL_MAX_STROKES = 300;
export const TEL_MAX_POINTS_PER_STROKE = 500;
export const TEL_MAX_POINTS = 8_000;
/** No máximo 40 latas de tinta por desenho (cada uma é refeita em quem vê o desenho). */
export const TEL_MAX_FILLS = 40;

export interface TelStroke {
  /** Índice da cor (a última, 15, é branco: serve de borracha). */
  c: number;
  /** Índice da espessura (nas formas, a do contorno). */
  w: number;
  /** x0,y0,x1,y1… inteiros de 0 a 1000 (x) e 0 a 750 (y). Nas formas: x0,y0,x1,y1 (dois cantos opostos). */
  p: number[];
  /** Forma em vez de traço livre: 'r' retângulo (quadrado é um retângulo de lados iguais), 'e' elipse (círculo idem), 'b' lata de tinta (p = [x,y]: pinta a área contínua daquele ponto). */
  k?: 'r' | 'e' | 'b';
  /** Só nas formas: 1 = preenchida, 0 = só contorno. */
  f?: 0 | 1;
}

export type TelEntry =
  | { kind: 'text'; authorId: string; text: string }
  | { kind: 'draw'; authorId: string; strokes: TelStroke[] };

/** O que a etapa pede: escrever a frase inicial, desenhar a frase recebida ou descrever o desenho recebido. */
export type TelStepKind = 'prompt' | 'draw' | 'write';

export interface TelAlbumView {
  ownerId: string;
  entries: TelEntry[];
}

export interface TelRevealView {
  /** Álbum que está sendo mostrado (0-based) e total de álbuns. */
  album: number;
  albums: number;
  ownerId: string;
  /** Quantas entradas do álbum já foram reveladas e o total do álbum. */
  shown: number;
  total: number;
  /** Só as entradas já reveladas. */
  entries: TelEntry[];
  /** Você pode apertar "Próximo" (é o dono do álbum, ou ele sumiu/demorou). */
  canAdvance: boolean;
  /** Dono do álbum é quem controla a revelação. */
  controllerId: string;
}

export interface TelView {
  phase: 'play' | 'reveal' | 'finished';
  /** Etapa atual (0-based) e total de etapas. */
  step: number;
  steps: number;
  kind: TelStepKind;
  /** Tempo que falta (ms) no instante em que a visão foi gerada; null fora da fase de jogo. */
  msLeft: number | null;
  /** Você já enviou a sua parte desta etapa. */
  submitted: boolean;
  /** Quantos já enviaram / total de jogadores ativos. */
  done: number;
  total: number;
  /** Etapa 0: três sugestões de frase. */
  options: string[] | null;
  rerollsLeft: number;
  /** Etapas seguintes: a entrada anterior do álbum que você recebeu. */
  clue: TelEntry | null;
  reveal: TelRevealView | null;
  /** Fim de jogo: todos os álbuns, para rever. */
  albums: TelAlbumView[] | null;
}

export type TelAction =
  | { type: 'submit_text'; actionId: string; text: string }
  | { type: 'submit_draw'; actionId: string; strokes: TelStroke[] }
  | { type: 'reroll'; actionId: string }
  | { type: 'reveal_next'; actionId: string };

/** Banco de frases em português, por categoria. Cada jogador recebe 3 sugestões diferentes. */
export const TEL_WORDS: Readonly<Record<string, readonly string[]>> = {
  bar: [
    'um chopp gelado com colarinho', 'o garçom derrubando a bandeja', 'caipirinha de limão', 'porção de batata frita',
    'bêbado dançando na mesa', 'a conta chegando', 'brinde com os amigos', 'jogo de sinuca', 'pastel de feira',
    'música ao vivo no bar', 'petisco de torresmo', 'cerveja estourando na garrafa', 'dono do bar contando dinheiro',
  ],
  animais: [
    'um gato tomando banho', 'cachorro de óculos escuros', 'elefante numa bicicleta', 'macaco comendo banana',
    'um polvo de terno', 'girafa no elevador', 'pinguim na praia', 'tubarão com dor de dente', 'galinha atravessando a rua',
    'jacaré de chinelo', 'coruja no celular', 'um bicho-preguiça atrasado',
  ],
  comidas: [
    'pizza de brigadeiro', 'um hambúrguer gigante', 'feijoada completa', 'sorvete derretendo', 'bolo de aniversário em chamas',
    'macarrão com almôndegas', 'coxinha e guaraná', 'churrasco no domingo', 'pão de queijo quentinho', 'sushi voador',
    'melancia com sombrinha', 'um ovo frito feliz',
  ],
  acoes: [
    'pescando de pijama', 'escorregando na casca de banana', 'jogando futebol na chuva', 'cantando no chuveiro',
    'correndo do cachorro', 'acordando atrasado', 'dirigindo sem freio', 'fazendo um bolo', 'dormindo em pé no ônibus',
    'dançando forró', 'plantando uma árvore', 'montando um móvel sem manual',
  ],
  lugares: [
    'um castelo na nuvem', 'a praia lotada', 'uma casa mal-assombrada', 'o fundo do mar', 'a lua com bandeira',
    'um supermercado de madrugada', 'o escritório numa segunda-feira', 'uma festa junina', 'o Pão de Açúcar',
    'uma floresta encantada', 'a fila do banco', 'um parque de diversões abandonado',
  ],
  objetos: [
    'um guarda-chuva quebrado', 'o controle remoto sumido', 'uma geladeira falante', 'relógio derretendo',
    'bicicleta com asas', 'uma cadeira de balanço voadora', 'a chave que nunca está onde deixei', 'um ventilador de teto girando rápido',
    'robô aspirador de pó assustado', 'o celular com a tela trincada',
  ],
  fantasia: [
    'um dragão com soluço', 'o fantasma tímido', 'um pirata perdido na cidade', 'sereia no aquário', 'o mágico errando o truque',
    'alienígena pedindo carona', 'um vampiro no sol', 'bruxa no trânsito', 'o super-herói sem capa', 'um zumbi de dieta',
  ],
};
