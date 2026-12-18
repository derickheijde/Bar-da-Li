/** Texto do Livro de Regras. Cada artigo é uma lista de seções; cada seção, uma lista de blocos. */

export type Block =
  | { t: 'p'; text: string }
  | { t: 'ul'; items: string[] }
  | { t: 'tip'; text: string }
  | { t: 'table'; head: string[]; rows: string[][] };

export interface Section {
  title: string;
  blocks: Block[];
}

export interface Article {
  id: 'uno' | 'presidente' | 'xadrez' | 'telefone';
  icon: string;
  title: string;
  intro: string;
  sections: Section[];
}

const p = (text: string): Block => ({ t: 'p', text });
const ul = (...items: string[]): Block => ({ t: 'ul', items });
const tip = (text: string): Block => ({ t: 'tip', text });

export const UNO_ARTICLE: Article = {
  id: 'uno',
  icon: '🃏',
  title: 'UNO — Regras do Bar',
  intro: 'Livre-se de todas as cartas da mão antes dos outros. De 2 a 6 jogadores. É o UNO que você conhece, com as regras da casa.',
  sections: [
    {
      title: 'Baralho e começo',
      blocks: [
        ul(
          '108 cartas por baralho: 4 cores (vermelho, amarelo, verde, azul) com números 0–9, +2, inversor e bloqueio, mais 4 coringas e 4 coringas +4.',
          '2 a 4 jogadores usam 1 baralho; 5 e 6 jogadores usam 2.',
          'Cada um começa com 7 cartas. A primeira carta da mesa é sempre numérica.',
          'Na 1ª partida a vez inicial é sorteada. Nas seguintes, começa quem venceu a anterior.',
          'O jogo anda no sentido horário. Não há limite de tempo para jogar.',
        ),
      ],
    },
    {
      title: 'Na sua vez',
      blocks: [
        p('Jogue uma carta que combine com a do topo da mesa em cor, número ou símbolo. Coringas servem sempre (quando não há compra acumulada).'),
        ul(
          'Comprar: uma vez por turno, tendo ou não carta para jogar. Você compra 1 carta e continua na vez: pode jogar (a comprada ou outra) ou passar.',
          'Passar a vez: só depois de comprar. Sem carta para jogar, compre e então passe. Tem carta, mas quer guardá-la? Compre uma carta primeiro e só então o botão Passar libera. Não vale quando há compra acumulada.',
          'Se o monte acabar, o descarte é reembaralhado. Se mesmo assim faltar carta, você compra o que existir.',
        ),
        tip('Dica: toque no monte de descarte para ver todas as cartas já jogadas.'),
      ],
    },
    {
      title: 'Jogar várias cartas de uma vez',
      blocks: [
        ul(
          'Números: várias cartas do mesmo número, de qualquer cor. A primeira precisa combinar com a mesa; a última, na ordem que você escolher, fica no topo e define a cor.',
          '+2 com +2 e +4 com +4 (não misture os dois). Cada +2 soma 2 e cada +4 soma 4 à compra.',
          'Bloqueio, inversor e coringa comum: só um por jogada.',
          'Cada coringa ou +4 jogado pede uma cor; vale a última escolhida.',
        ),
      ],
    },
    {
      title: 'Cartas especiais',
      blocks: [
        {
          t: 'table',
          head: ['Carta', 'O que faz'],
          rows: [
            ['Bloqueio', 'O próximo jogador perde a vez. Com 2 jogadores, você joga de novo.'],
            ['Inversor', 'Troca o sentido da mesa. Com 2 jogadores só troca o sentido e a vez passa ao outro.'],
            ['+2', 'O próximo compra 2, a não ser que responda (veja abaixo).'],
            ['Coringa', 'Você escolhe a cor. Não responde a compra acumulada.'],
            ['+4', 'Você escolhe a cor e o próximo compra 4, a não ser que responda.'],
          ],
        },
      ],
    },
    {
      title: 'Compra acumulada (+2 e +4)',
      blocks: [
        p('Quando alguém joga +2 ou +4, o próximo jogador tem duas saídas: responder ou comprar toda a pilha e perder a vez. Comprar vale mesmo tendo carta de resposta.'),
        ul(
          'Sobre um +2: outro +2, um +4, ou um bloqueio ou inversor da cor da mesa.',
          'Sobre um +4: um +2, um bloqueio ou um inversor da cor escolhida. +4 sobre +4 não vale (só vários +4 na mesma jogada).',
          'Bloqueio cancela a compra: o jogador seguinte joga normalmente, sem perder a vez.',
          'Inversor devolve a compra para quem a mandou por último. Depois de um inversor só vale outro inversor ou bloqueio da cor.',
          'Coringa comum nunca responde a uma compra.',
        ),
      ],
    },
    {
      title: 'UNO! e denúncia (3 segundos)',
      blocks: [
        p('Sempre que uma jogada termina com 0 ou 1 carta na mão do jogador, abre uma janela de 3 segundos. O servidor mede o tempo, sem tolerância.'),
        ul(
          'O dono da mão vê o botão UNO!; os outros veem Denunciar.',
          'Se o dono apertar primeiro, nada acontece e o jogo segue (ou ele vence, se zerou a mão).',
          'Se alguém denunciar primeiro, o dono da janela compra 2 cartas, mesmo que fosse vencer. Nunca é o denunciante que compra.',
          'Quem já disse UNO e continua com 1 carta não abre nova janela ao jogar a última.',
          'Com 0 cartas, a mesa fica congelada até a janela fechar. Se o jogador zerou com +2 ou +4 e perdeu a corrida, a vitória cai e a compra segue valendo para o próximo.',
        ),
      ],
    },
    {
      title: 'Como se vence',
      blocks: [
        p('Vence quem ficar com 0 cartas, sem denúncia aberta e sem compra acumulada pendente. O ranking mostra as cartas que sobraram. O anfitrião da mesa chama "Jogar novamente".'),
        ul(
          'Quem sai da mesa no meio do jogo abandona: a mão volta ao monte.',
          'Desconectado na sua vez? Espera 60 s; depois o anfitrião pode remover o jogador.',
        ),
      ],
    },
    {
      title: '🕵️ Modo Hardcore',
      blocks: [
        p('Escolhido pelo anfitrião no lobby. É o UNO acima, mais o direito de roubar. Se ninguém perceber, o roubo dá certo.'),
        p('ROUBAR: botão sempre visível. Ao apertar, seu boneco faz um despiste aleatório (pensar, coçar a cabeça, olhar para os lados, ou nada). Ninguém é avisado. Cada vez que você aperta, vale para uma ação só; depois ele desliga.'),
        ul(
          'Jogada errada: com ROUBAR ligado, na sua vez, jogue qualquer carta, ou várias, em qualquer ordem. Os efeitos valem normalmente (inversor inverte, +2 soma). Não vale com compra +2/+4 pendente.',
          'Esconder na bunda: a qualquer momento, tire cartas da mão e guarde num estoque até o fim. Elas não contam para vencer: vence quem zerar a mão.',
          'Passar carta: escolha um jogador. Ele recebe um aviso privado e aceita (sem saber qual carta) ou denuncia. Se aceitar, você escolhe e envia a carta, e ele tem 5 segundos para devolver. Se ele denunciar, você compra 2.',
        ),
        p('Denunciar roubo: botão sempre visível, até na tela de vitória. Diga quem foi e o tipo: carta errada no monte, escondeu na bunda, ou passou/recebeu carta indevida.'),
        ul(
          'Acertou: o acusado compra 2 e a carta volta à mão do ladrão. Ele não perde a vez e pode jogar de novo. Se a carta roubada estava no topo, o topo e a cor voltam ao que eram.',
          'Errou (pessoa, tipo ou nem houve roubo): quem acusou compra 2.',
          'Passar carta: só o acusado compra 2; quem passou e quem recebeu podem ser denunciados separadamente.',
          'Prazo: até o começo da próxima vez do ladrão. Se a rodada voltar a ele sem denúncia correta, o roubo é sucesso.',
          'Denúncia correta na tela de vitória reabre a partida: a carta volta e o ladrão compra 2.',
        ),
        tip('No fim, a tela final lista os roubos que deram certo: quem roubou, quantos e o quê.'),
      ],
    },
  ],
};

export const PRESIDENTE_ARTICLE: Article = {
  id: 'presidente',
  icon: '👑',
  title: 'Presidente — Regras do Bar',
  intro: 'Fique sem cartas primeiro e vire Presidente. Quem sobra com cartas é o Cu. De 2 a 6 jogadores.',
  sections: [
    {
      title: 'Baralho e distribuição',
      blocks: [
        ul(
          '1 baralho (52 cartas + 2 coringas) para 2 a 4 jogadores; 2 baralhos (4 coringas) para 5 e 6.',
          'Cada jogador recebe 11 cartas. As que sobram ficam viradas e não entram no jogo.',
          'Força, da menor para a maior: 3 4 5 6 7 8 9 10 J Q K A 2. Naipe não conta.',
        ),
      ],
    },
    {
      title: 'Coringa',
      blocks: [
        ul(
          'Nunca joga sozinho nem só com outros coringas: todo conjunto precisa de ao menos 1 carta real.',
          'Ele assume o valor da carta real do conjunto. Não há limite de coringas nem de tamanho do conjunto.',
        ),
      ],
    },
    {
      title: 'A rodada',
      blocks: [
        ul(
          'Quem abre joga 1 carta ou um conjunto de cartas do mesmo valor. Quem abre não pode passar.',
          'Quem responde joga a mesma quantidade de cartas com valor MAIOR. Igual não cobre.',
          'Passar é sempre um clique seu, mesmo podendo cobrir. Quem passa fica fora até o fim da rodada. Ninguém passa automaticamente, então dá para blefar.',
          'A rodada acaba quando todos os outros passaram. Quem fez a última jogada abre a próxima.',
          'Se quem ganhou a rodada esvaziou a mão, abre o próximo jogador (horário) que ainda tem cartas.',
        ),
        tip('O 2 é o mais forte: quando alguém joga 2 (ou um conjunto de 2, até com coringa), a rodada termina na hora e quem jogou abre a próxima.'),
      ],
    },
    {
      title: 'Fim da partida e cargos',
      blocks: [
        p('A partida acaba quando só um jogador ainda tem cartas: ele é o Cu. A ordem em que cada um zera a mão define os cargos.'),
        {
          t: 'table',
          head: ['Jogadores', 'Cargos'],
          rows: [
            ['2', 'Presidente, Cu'],
            ['3', 'Presidente, Povo, Cu'],
            ['4', 'Presidente, Vice-presidente, Vice-cu, Cu'],
            ['5', 'Como 4, com 1 Povo'],
            ['6', 'Como 4, com 2 Povos'],
          ],
        },
        p('Mão só de coringas não joga: a pessoa não abre rodadas, só passa. Se todos os que restam estiverem assim, a partida acaba, ordenada por menos cartas e depois pelo assento.'),
      ],
    },
    {
      title: 'Pontos e fim do jogo',
      blocks: [
        ul(
          'Presidente ganha 2 pontos. Vice-presidente ganha 1 (só existe com 4 ou mais jogadores).',
          'O jogo termina com 11 pontos ou mais. Vence o maior placar; no empate, quem terminou melhor na última partida.',
          '"Jogar novamente" zera pontos e cargos; começa quem venceu o jogo anterior.',
        ),
      ],
    },
    {
      title: 'Troca de cartas (a partir da 2ª partida)',
      blocks: [
        p('Depois de distribuir e antes de jogar, em duas etapas:'),
        ul(
          '1) Entrega: o Cu entrega 2 cartas ao Presidente; com 4 ou mais jogadores, o Vice-cu entrega 1 ao Vice-presidente. Têm de ser as mais fortes da mão (o botão OK só libera assim). Coringas não contam como fortes.',
          '2) Devolução: o Presidente (2 cartas) e o Vice-presidente (1) devolvem as que quiserem, até as recebidas.',
          'Quem entregou vê o que entregou; quem recebeu vê o que recebeu.',
          'Só o Presidente abre a nova partida. Só o anfitrião aperta "Próxima partida".',
        ),
      ],
    },
    {
      title: 'Sala e conexão',
      blocks: [
        ul(
          'Cada um vê só a própria mão; os outros aparecem com a quantidade de cartas. As cartas jogadas na mesa são públicas.',
          'Quem sai ou fica 60 s desconectado e é removido: as cartas dele saem do jogo e a rodada recomeça. Com menos de 2 jogadores o jogo acaba.',
        ),
      ],
    },
  ],
};

export const XADREZ_ARTICLE: Article = {
  id: 'xadrez',
  icon: '♟️',
  title: 'Xadrez do Bar',
  intro: 'Duelo para 2 jogadores, com as regras oficiais da FIDE. Dê xeque-mate no rei do adversário.',
  sections: [
    {
      title: 'Começo e cores',
      blocks: [
        ul(
          'As brancas começam e jogam alternando as vezes com as marrons.',
          'Antes de começar, os dois jogam Jo-Ken-Po (pedra, papel ou tesoura). Empatou? Joga de novo. Quem ganhar escolhe ser as brancas ou as marrons. Isso se repete a cada nova partida.',
          'Para mover: clique na peça (os lances possíveis aparecem marcados) e clique no destino, ou arraste a peça até o destino. Se soltar numa casa que não vale, a peça volta.',
          'Peça tocada que não pode mexer não é selecionada. Lance ilegal nunca é aceito.',
        ),
      ],
    },
    {
      title: 'Como cada peça anda',
      blocks: [
        {
          t: 'table',
          head: ['Peça', 'Movimento'],
          rows: [
            ['Rei', '1 casa em qualquer direção. Nunca pode ficar em xeque.'],
            ['Dama', 'Quantas casas quiser em linha reta ou na diagonal, sem pular peças.'],
            ['Torre', 'Quantas casas quiser na horizontal ou vertical.'],
            ['Bispo', 'Quantas casas quiser na diagonal (fica sempre na mesma cor de casa).'],
            ['Cavalo', 'Em "L": 2 casas numa direção e 1 de lado. É o único que pula outras peças.'],
            ['Peão', 'Anda 1 casa para frente (2 na primeira vez) e captura 1 casa na diagonal para frente.'],
          ],
        },
        p('Capturar é parar na casa da peça adversária, que sai do jogo. Você não captura as próprias peças.'),
      ],
    },
    {
      title: 'Lances especiais',
      blocks: [
        ul(
          'Roque: o rei anda 2 casas para o lado da torre e a torre pula para o outro lado dele. Só vale se rei e torre nunca se mexeram, não há peças entre eles, o rei não está em xeque e não passa nem para em casa atacada.',
          'En passant: se um peão adversário avançar 2 casas e parar ao lado do seu, você pode capturá-lo como se tivesse andado só 1. Só vale logo no lance seguinte.',
          'Promoção: peão que chega à última fila vira dama, torre, bispo ou cavalo, à sua escolha (quase sempre dama).',
        ),
      ],
    },
    {
      title: 'Xeque e xeque-mate',
      blocks: [
        ul(
          'Xeque: seu rei está ameaçado. Você precisa sair dele: mover o rei, bloquear o ataque ou capturar a peça que ataca.',
          'Xeque-mate: o rei está em xeque e não há como escapar. Quem deu o mate vence.',
          'Peça cravada: se mover uma peça deixaria o seu rei em xeque, esse lance é proibido.',
        ),
      ],
    },
    {
      title: 'Empates',
      blocks: [
        ul(
          'Afogamento: quem está na vez não tem lance legal, mas seu rei não está em xeque.',
          'Acordo: um jogador oferece empate e o outro aceita ou recusa. A oferta some se o adversário jogar sem responder.',
          'Tripla repetição: a mesma posição (com as mesmas possibilidades) 3 vezes. Quem está na vez pode reivindicar o empate. Com 5 vezes ele é automático.',
          'Regra dos 50 lances: 50 lances de cada lado sem captura nem movimento de peão. Pode ser reivindicado; com 75 é automático.',
          'Material insuficiente: não dá para dar mate (rei contra rei, rei e bispo ou cavalo contra rei, ou só bispos da mesma cor de casa).',
        ),
        p('Desistir também vale: quem desiste perde. Quem sai da mesa no meio da partida perde por abandono.'),
      ],
    },
    {
      title: 'Relógio (opcional)',
      blocks: [
        p('O anfitrião liga o botão "⏱️ Relógio" na mesa antes de iniciar. Sem ele, não há limite de tempo. Com ele valem as regras de torneio da FIDE:'),
        ul(
          'Cada jogador começa com 1h30.',
          'A cada lance feito, ganha +30 segundos.',
          'No 40º lance de cada jogador, ganha +30 minutos extras.',
          'O relógio de quem está na vez corre; abaixo de 1 minuto ele fica vermelho.',
          'Acabou o tempo: quem estourou perde. Exceção: se o adversário não tem peças suficientes para dar mate (só o rei, ou só um cavalo/bispo contra o rei sozinho), a partida empata.',
        ),
      ],
    },
    {
      title: 'Pontos das peças capturadas',
      blocks: [
        {
          t: 'table',
          head: ['Peça', 'Pontos'],
          rows: [
            ['Peão', '1'],
            ['Cavalo', '3'],
            ['Bispo', '3'],
            ['Torre', '5'],
            ['Dama', '9'],
          ],
        },
        p('Ao lado do nome de cada jogador aparecem as peças que ele capturou. O +N mostra a vantagem de material de quem está na frente (padrão chess.com): é a diferença de pontos das peças que ainda estão no tabuleiro, então promoções também contam. O rei não tem valor.'),
      ],
    },
  ],
};

export const TELEFONE_ARTICLE: Article = {
  id: 'telefone',
  icon: '🖍️',
  title: 'Telefone Sem Fio do Bar',
  intro: 'Escreva, desenhe e passe adiante. De 2 a 12 jogadores. No fim, descubra como a frase original ficou irreconhecível.',
  sections: [
    {
      title: 'Como funciona',
      blocks: [
        ul(
          'Cada jogador começa um álbum. Na primeira etapa você escolhe uma entre 3 frases sugeridas (dá para trocar as sugestões até 3 vezes) ou escreve a sua.',
          'Os álbuns passam de mão em mão: na etapa seguinte você desenha a frase que recebeu; na outra, descreve com uma frase o desenho que recebeu; depois desenha de novo, e assim por diante.',
          'Você só vê a última entrada do álbum que recebeu, nunca o álbum inteiro.',
          'Cada álbum passa por no máximo 8 pessoas. Com 12 jogadores são 8 etapas; com 5 jogadores, 5 etapas.',
        ),
      ],
    },
    {
      title: 'Tempo',
      blocks: [
        ul(
          'Frase inicial: 45 segundos. Desenho: 80 segundos. Descrição: 45 segundos.',
          'A etapa termina assim que todos apertarem "Pronto" ou quando o tempo acabar. O que estiver pronto na tela é enviado sozinho.',
          'Quem não enviar nada fica com o desenho em branco ou "(sem resposta)"; na frase inicial vale a primeira sugestão.',
        ),
      ],
    },
    {
      title: 'Desenhar',
      blocks: [
        ul(
          'Use o dedo ou o mouse. Há 16 cores (a última é a borracha), 4 espessuras, desfazer e limpar. No computador, um anel segue o mouse e mostra onde e com que espessura você vai pintar.',
          'Formas: retângulo, quadrado, elipse e círculo, só contorno ou preenchidas. Arraste no quadro para criar; depois arraste os quadradinhos para mudar o tamanho e arraste por dentro para mover. Toque fora (ou em "Aplicar forma") para fixar.',
          'Balde (lata de tinta), como no Paint: toque numa área e ela é pintada com a cor escolhida, até onde houver a mesma cor. Se a tinta vazar, feche as falhas do contorno. Máximo de 40 baldes por desenho.',
          'O quadro aceita até 300 traços; passou disso, use "Desfazer" para liberar espaço.',
        ),
      ],
    },
    {
      title: 'Revelação',
      blocks: [
        ul(
          'No fim, os álbuns são mostrados um por vez, entrada por entrada. Quem controla o "Próximo" é o dono do álbum.',
          'Se o dono sumir ou ficar 45 segundos sem avançar, qualquer jogador pode avançar.',
          'Depois da última revelação dá para rever todos os álbuns.',
        ),
        tip('Quem sai no meio da partida deixa suas etapas em branco. Com menos de 2 jogadores o jogo vai direto para a revelação do que já existe.'),
      ],
    },
  ],
};

export const ARTICLES: readonly Article[] = [UNO_ARTICLE, PRESIDENTE_ARTICLE, XADREZ_ARTICLE, TELEFONE_ARTICLE];
