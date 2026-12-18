# Interpretações confirmadas das regras

Decisões aprovadas para os pontos ambíguos da especificação. As Etapas 2 e 3 (motor) devem segui-las.
Qualquer mudança aqui precisa de confirmação do dono do projeto.

## A. Pilha de compras

1. **Retorno no inversor:** a compra volta para quem enviou a penalidade por último (quem jogou a última carta de compra). A cadeia de inversores vira um "pingue-pongue" entre dois jogadores.
2. **Resposta a inversor usado numa compra:** só inversor de qualquer cor, ou bloqueio da cor do inversor. +2 e +4 não podem ser jogados nesse estado.
3. **+4 sobre +4 em turnos diferentes:** não permitido (vários +4 só na mesma jogada, 8.3). Coringa comum também fica bloqueado com compra pendente.
4. **Cor ativa de uma combinação:** a última carta, na ordem escolhida pelo jogador, fica no topo e define a cor ativa.
5. **Bloqueio que cancela compra:** o turno do alvo termina e o jogador seguinte joga normalmente, sem perder a vez.

## B. UNO e vitória

6. **Janela de 3 s:** com 1 carta restante o jogo segue em paralelo. Com 0 cartas, as jogadas ficam congeladas até a janela fechar e a vitória ser confirmada.
7. **Denúncia válida contra quem zerou a mão com +2/+4:** o infrator compra 2 cartas e a vitória é cancelada; a compra pendente continua valendo para o próximo jogador, pois a jogada foi legal.
8. ~~UNO antecipado.~~ **Removido na v3.1: o UNO só existe dentro da janela (item 20).**
9. **Denúncia:** qualquer outro jogador, uma vez por jogada, dentro dos 3 s medidos pelo servidor. A penalidade de 2 cartas é aplicada na hora.

## C. Regras básicas

10. ~~Compra voluntária só sem carta jogável; carta comprada só sozinha.~~ **Substituída pelo item 19 (v3.1).**
11. **Inversor com 2 jogadores (jogada normal):** leitura literal da 11.1 (só troca o sentido; o turno passa ao único adversário). Possível opção de sala no futuro.
12. **Combinação por símbolo em jogada normal:** bloqueio sobre bloqueio, inversor sobre inversor (qualquer cor) e +2 sobre +2. Quando a compra já foi paga, a carta do topo vale como carta comum, só para casar cor ou símbolo.
13. **Baralho insuficiente:** o jogador compra o que existir; nenhuma carta é criada; o jogo continua.
14. **Primeira carta não numérica:** volta ao monte, que é reembaralhado, e sorteia-se outra até sair uma numérica.

## D. Multiplayer

15. **Desconexão na vez de alguém:** espera 60 s; depois, o anfitrião pode "remover" o jogador e a mão dele volta ao monte (nenhuma carta se perde). *(implementado na Etapa 3)*
16. **Anfitrião sai:** o posto passa ao jogador mais antigo da sala. Se sobrar só 1 jogador, a partida termina. *(implementado na Etapa 1)*
17. **Sala em andamento:** só aceita reconexão pelo token de sessão. Sem modo espectador. *(implementado na Etapa 1)*
18. **Sem timer de turno** na v1.

## E. Nome

O lugar se chama **Bar da Li** (`HUB_NAME`) e o jogo, **UNO — Regras do Bar** (`GAME_NAME`, em `packages/shared`). Observação: "UNO" é marca registrada; o nome foi mantido por escolha do autor (uso entre amigos). Para uso comercial/público amplo, convém trocar (basta editar `GAME_NAME`). Arte e sons são originais.

## Decisões de implementação (não estavam na especificação)

Escolhas feitas para destravar o motor. **Digam se alguma deve mudar.**

### Etapa 2: base do jogo

| Situação | Comportamento atual |
|---|---|
| Compra e passe | Ver itens 19 e 20 (v3.1). |
| Compra sem cartas disponíveis | Nada é criado; a vez passa. |
| Jogador sai no meio da partida | A mão volta ao monte (reembaralhado); a vez é ajustada; com menos de 2 jogadores a partida termina sem vencedor. |
| Ação repetida | Cada ação tem um id; o servidor rejeita um id já processado. |

### Etapa 3: regras especiais

| Situação | Comportamento atual |
|---|---|
| **Janela de UNO: prazo** | Exatamente 3 s, medidos pelo servidor, **sem tolerância de latência**. Uma denúncia que chegue um instante depois é recusada. *(Se quiserem uma folga de, por exemplo, 300 ms para conexões lentas, é uma constante só.)* |
| Quando abre a janela | Quando a jogada termina com 0 ou 1 carta e o jogador **não** apertou UNO antes. Apertar UNO tarde demais (já com a janela aberta) não a fecha. |
| Quem pode denunciar | Qualquer outro jogador; a primeira denúncia vale, e uma jogada só pode ser denunciada uma vez. Ninguém denuncia a si mesmo. |
| O que encerra a janela | Fim dos 3 s, uma denúncia, **uma nova jogada do mesmo jogador**, ou ele receber cartas (compra acumulada, por exemplo). |
| Vitória pendente | Quem zera a mão entra numa fila e só vence quando continua com 0 cartas, sem denúncia aberta contra ele e **sem compra acumulada**. Se dois jogadores zerarem na mesma pilha, vence quem zerou primeiro e continuar sem cartas. |
| Mesa congelada | Enquanto um jogador **sem cartas** pode ser denunciado, ninguém joga, compra ou passa (a partida volta a andar quando a janela fecha). UNO e denúncia continuam permitidos. |
| Bloqueio com 2 jogadores | O adversário perde a vez, então **quem jogou o bloqueio joga de novo** (leitura literal da 12.1). |
| Inversor com 2 jogadores | Só inverte o sentido; a vez passa ao adversário (item 11). |
| Inversor sobre compra | A compra volta a quem a enviou **por último**; quem respondeu passa a ser o "remetente" para o próximo inversor (pingue-pongue). O sentido da mesa não muda (11.3). |
| Respostas depois de um inversor | Só outro inversor (qualquer cor) ou um bloqueio da cor do inversor (itens 2 e 12.3). |
| +4 com compra pendente | Só é válido sobre um **+2** (10.1). Sobre um +4 não pode (item 3). Coringa comum nunca responde a uma compra. |
| Bloqueio sobre compra | Cancela a compra; o jogador seguinte joga normalmente, sem perder a vez (item 5). |
| Carta de compra já paga no topo | Vale como carta comum para casar cor ou símbolo (item 12). |
| Cartas repetidas | A **primeira** carta, na ordem escolhida, precisa ser válida sobre a mesa; a última define a cor ativa; cada +4 pede uma cor. |
| Jogador desconectado travando a vez | Depois de **60 s**, o anfitrião pode removê-lo: a vaga é perdida, a mão volta ao monte (item 15). O botão aparece na mesa. |
| Fim da partida | Mostra vencedor e ranking por cartas restantes. O **anfitrião** leva todos de volta ao lobby ("Jogar novamente"); quem abandonou não volta. |

## v3.1 — Ajustes pedidos após testes (substituem o que conflitar acima)

### 19. Compra e passe
| Situação | Regra |
|---|---|
| Compra voluntária | Uma vez por turno, **tendo ou não** carta jogável. Compra 1 carta e **continua na vez**: pode jogar (qualquer jogada válida, **inclusive várias cartas**, com a carta comprada ou não) ou passar. |
| Compra obrigatória (pilha de +2/+4) | Compra **toda** a pilha e **perde a vez**. Vale mesmo tendo uma carta de resposta (é uma escolha do jogador). |
| Passar a vez | Livre, a qualquer momento do turno, com ou sem carta jogável, tendo comprado ou não. **Não** vale com pilha pendente (ali é responder ou comprar). |
| Sem cartas no monte | Compra o que existir; continua na vez e pode passar. |

> ⚠️ **Para confirmar:** passar **sem ter comprado** e com carta jogável foi implementado de forma literal ("independente de ter carta"). Se não quiserem isso, é uma condição só.

### 20. UNO e denúncia: vale quem aperta primeiro
- A janela de 3 s abre **sempre** que uma jogada termina com **0 ou 1 carta** (inclusive jogando 2+ cartas e zerando a mão). Não existe mais UNO antecipado.
- Os botões só aparecem nesse momento: **UNO!** para o dono da janela, **Denunciar** para os demais.
- **Dono aperta primeiro:** a janela fecha, ninguém compra nada, o jogo segue (ou ele vence, se estava com 0 cartas e sem pilha pendente).
- **Outro jogador aperta primeiro:** **o dono da janela compra 2 cartas** (nunca o denunciante), mesmo que fosse vencer. Sem vitória; o jogo segue.
- **UNO já dito:** quem apertou UNO primeiro e continua com 1 carta **não abre nova janela** ao jogar a última (vence direto, respeitando a pilha pendente). Isso vale até ele receber cartas.
- A janela pertence a **uma jogada de um jogador**; um jogador que já estava com 1 carta antes não é afetado por janelas de outros (o servidor sempre usa o dono da janela como alvo).
- **Prioridade na vitória pendente (+2/+4 com mão zerada):** primeiro se resolve o UNO/denúncia (mesa congelada); só depois a pilha segue (inversor, +2 de volta, etc.). Se o dono perdeu a corrida, compra 2, a vitória cai e **a pilha continua valendo** para o próximo.

### 21. Outras mudanças
- **Baralho:** composição conferida por teste: 25 cartas por cor (um 0; dois de cada 1–9; dois +2, inverter e bloquear) + 4 curingas + 4 +4 = 108. **Ter duas cartas iguais da mesma cor é normal** (dois de cada número). Mantido: **2–4 jogadores = 1 baralho; 5–6 = 2 baralhos** (o pedido dizia "4 a 6", mas 4 está nos dois; seguimos a especificação original, 4 jogadores = 1 baralho).
- **Quem começa:** 1ª partida sorteia; em "Jogar novamente" começa **o vencedor da anterior** (se ele saiu da sala, sorteia).
- **Aviso de jogada:** sempre mostra "Fulano jogou N carta(s)." (já na mesa de teste; na Etapa 4 vira animação/balão).
- **Descarte:** tocar nele abre a lista de todas as cartas jogadas, da mais antiga para a mais recente. Quando o monte acaba e o descarte é reembaralhado, a lista recomeça.
- **Monte de compra:** mostra o verso da carta de cima e a quantidade restante.

## Etapa 4: decisões de interface (sem mudança de regra)
- Nenhuma regra mudou. A mesa só **mostra** o que o servidor envia (o servidor continua sendo a autoridade).
- Os balões e animações vêm da diferença entre duas visões consecutivas; um jogador nunca vê cartas de outro.
- Alguém que acabou de jogar uma carta mostra o aviso "jogou N carta(s)" também como balão sobre o jogador.
- O histórico de jogadas continua sendo aberto tocando no descarte.

## v4.1: salão do bar, mesas e nomes (sem mudança de regra)
- **Tela inicial = Salão do Bar** (futuro hub de jogos). Tocar numa das 5 mesas abre a lista de jogos (hoje só **UNO — Regras do Bar**, com ícone; novos jogos entram em `packages/client/src/hub/games.ts`). Só depois de escolher o jogo aparecem apelido e código da sala. Link de convite (`?sala=`) vai direto para a entrada do jogo. Sair da sala volta ao salão.
- **Mesa de jogo, 2 a 4 jogadores:** uma mesa amarela com até 4 cadeiras; você embaixo e os demais em sentido horário (baixo → esquerda → cima → direita). 2 jogadores ficam frente a frente; 3 ficam você embaixo e os outros nas duas pontas.
- **Mesa de jogo, 5 e 6 jogadores:** duas mesas juntas com 6 cadeiras (2 em cima, 2 embaixo, 1 em cada ponta). Você senta embaixo à esquerda; ordem horária: esquerda, cima-esquerda, cima-direita, direita, embaixo-direita. Com 5, a cadeira de baixo à direita fica vazia.
- **Mãos:** as cartas fechadas de cada adversário ficam em cima da mesa, diante da cadeira dele, com selo do número exato; a **sua mão fica em HTML logo abaixo da mesa** (para seleção, combinações e acessibilidade).
- **Logotipo das mesas:** referência bem-humorada, com marca própria ("SKÅL", seta circular vermelha e bolha de cerveja), para não usar a marca real.
- Baralho: o seu pedido dizia "4 a 6 jogadores = 2 baralhos"; seguimos 2–4 = 1 baralho e 5–6 = 2 (4 jogadores ficam com 1).

## v5: Presidente — Regras do Bar (segundo jogo do Bar da Li)
Regras do pedido, mais as decisões abaixo (todas combinadas antes de implementar; **a correção "só vale valor MAIOR, igual não cobre" foi aplicada**).

**Baralho e distribuição**
- 1 baralho (52 cartas + 2 coringas = 54) para 2–4 jogadores; 2 baralhos (108, 4 coringas) para 5–6. Cada um recebe 11 cartas, uma a uma. **As que sobram ficam viradas e nunca entram no jogo.**
- Força, do mais fraco ao mais forte: 3 4 5 6 7 8 9 10 J Q K A **2**. Naipes não contam.
- Coringa nunca joga sozinho nem só com outros coringas. Em qualquer conjunto precisa haver ao menos 1 carta real; o coringa assume o valor dela. Não há limite de quantos coringas, nem de tamanho do conjunto (quina, sena…).

**Rodada (vaza)**
- Quem abre joga uma carta ou um conjunto de mesmo valor, o que quiser; **quem abre não pode passar**.
- Quem responde joga a **mesma quantidade** de cartas com **valor MAIOR** (igual não cobre). Pode passar mesmo podendo cobrir: fica fora até o fim da rodada.
- **Ninguém passa automaticamente.** Quem não consegue (ou não quer) cobrir precisa clicar em **Passar** e fica fora até o fim da rodada. Assim ninguém descobre se o jogador tinha ou não uma jogada, e dá para blefar.
- A rodada acaba quando todos os outros passaram. Quem fez a última jogada **abre a próxima** com qualquer coisa.
- **Exceção: o 2** (uma carta de 2, ou um conjunto de 2, inclusive com coringas) é o mais forte do jogo; quando alguém o joga, **a rodada termina na hora** e quem o jogou abre a próxima, sem os outros precisarem passar.
- A vez volta a quem ainda não passou se o valor subir (continua no sentido horário).
- Se quem ganhou a rodada **esvaziou a mão**, abre o próximo jogador (sentido horário) que ainda tem cartas.

**Fim da partida, cargos e pontos**
- A partida acaba quando sobra **só 1 jogador com cartas**: ele é o último (Cu).
- Cargos: 2 jogadores = Presidente e Cu; 3 = Presidente, Povo, Cu; 4 = Presidente, Vice-presidente, Vice-cu, Cu; 5 = com 1 Povo; 6 = com 2 Povos.
- Pontos: Presidente **2**, Vice-presidente **1** (só existe com 4 ou mais jogadores; com 2 e 3 jogadores só o Presidente pontua). O jogo termina com **11 pontos ou mais**; vence o maior placar (empate: quem terminou melhor na última partida). "Jogar novamente" zera pontos e cargos; começa quem venceu o jogo anterior.
- **Mão só de coringas** (não dá para jogar): a pessoa não abre rodadas (só passa); se todos os que ainda têm cartas estiverem assim, a partida acaba e a ordem entre eles é por menos cartas, depois pelo assento. (Caso raríssimo: regra inventada para não travar o jogo; avise se preferir outra.)

**Troca entre partidas** (depois de distribuir e antes de jogar; só a partir da 2ª partida)
- **Em duas etapas, nesta ordem:**
  1. **Entrega:** o Cu entrega **2** cartas ao Presidente e, com 4 ou mais jogadores, o Vice-cu entrega **1** ao Vice-presidente. Cada um **escolhe** as cartas, mas o jogo só libera o **"OK"** se forem de fato as mais fortes da mão (o servidor também confere). Cartas de mesmo valor são equivalentes (o naipe não importa).
  2. **Devolução:** só depois de todas as entregas, o Presidente (2) e o Vice-presidente (1) devolvem cartas **à livre escolha** (podem ser até as recebidas).
- **Coringas não contam** como cartas fortes: não valem na entrega e não entram na conta das "mais fortes" (substitui a decisão anterior, em que o coringa era a mais forte).
- Quem entregou **vê quais cartas entregou**; quem recebeu vê as que recebeu.
- Só o **Presidente** abre a nova partida. Só o **anfitrião** aperta "Próxima partida".

**Sala e conexão**
- A sala tem um jogo (UNO ou Presidente) definido na criação, a partir da mesa/jogo escolhido no salão. Link de convite não precisa saber o jogo: ele vem da sala.
- Quem sai ou é removido (60 s desconectado): as cartas dele saem do jogo e a rodada recomeça; com menos de 2 jogadores o jogo acaba.
- Visão privada: cada jogador recebe só a própria mão; os outros aparecem só com a quantidade de cartas. As cartas jogadas na mesa são públicas.

## v6: Personagens personalizáveis (etapa 1: Presidente)

- **Editor** na sala de espera (antes de iniciar): molde feminino/masculino; cor da pele (6), cabelo (6 estilos, 8 cores), roupa (5 estilos, 8 cores) e botão "Sortear". A escolha fica guardada **no navegador** (`boteco:look`) e é enviada ao criar/entrar na sala; mudar no lobby avisa a sala (`player:look`). Todos veem o personagem de todos. Só muda antes da partida.
- **Na mesa do Presidente:** cada jogador aparece sentado, visto de cima, com as cartas nas mãos (mão fechada com até 7 cartas; o número exato vem na linha do nome). Animações: **respirando** (parado), **pensando** (na sua vez), **jogando** (mão leva a carta ao centro), **vitória** (Presidente da partida e vencedor do jogo), **derrota** (Cu da partida e perdedores do jogo), **sair primeiro** (comemora com 🎉) e jogar um **2** (balão 😎).
- **Provocações:** painel com 8 emojis (😏 🤣 😡 👏 😭 🔥 🍺 👉) e alvo à escolha ("Todos" ou um jogador). O emoji sai do balão de quem provoca, voa até o alvo, que reage (sacode e abre um balão 😮/😠/🙄). Tempo mínimo de 1,5 s entre provocações; o servidor só aceita emojis dessa lista e alvos que estejam na sala. Provocações não alteram as regras nem o estado do jogo.
### v6.1: Personagens no UNO (etapa 2)
- Mesma mesa, mesmos personagens e mesmo painel de provocações do Presidente. Nenhuma regra do UNO mudou. O estado público ganhou só `lastReport` (quem denunciou quem), usado apenas nas animações.
- **Animações:** comprar (a mão vai ao monte e volta com a carta), jogar (leva a carta ao centro), pensando (na vez), gritar UNO (apertou a tempo: mãos para o alto e 🗣️), vitória/derrota no fim da partida (vencedor comemora, os outros lamentam).
- **Sacanagens (balão + reação):** +2 → 😏; +4 → 😈; bloqueio → 😏 (a vítima é quem ia jogar); inversor → 😏 (a vítima é quem ia jogar; sobre compra, quem mandou a compra). A vítima sacode e abre 😮 ou 😠. Compra paga: 😩. **Bloqueio que cancela a compra:** quem se salvou faz 😌 e quem mandou a compra fica 😠.
- **Denúncia de UNO:** quem denunciou comemora (😎; 🎉 se a vitória do outro foi cancelada) e quem foi pego faz cara de derrota (😭) e compra 2. Janela de UNO aberta: aro vermelho no personagem.

## BarTube — YouTube compartilhado (v7)

Nenhuma regra de UNO nem de Presidente mudou. É um recurso da sala, igual nos dois jogos.

- **Computador antigo** (visto de cima) no balcão do salão (só enfeite) e no canto superior esquerdo da mesa de jogo (clicável). Ao clicar abre a janela "BarTube", em pixel art, que pode ser minimizada (vira o botão 💻 no canto inferior esquerdo).
- **Fila única por sala**, guardada no servidor (máx. 25). Qualquer jogador cola um link de vídeo ou playlist do YouTube e entra no fim da fila; toca em ordem. Se um vídeo não puder ser reproduzido (bloqueado para incorporar), pula para o próximo.
- **Qualquer jogador** pode clicar em **Próximo** ou **Parar tudo** (zera a fila). Intervalo mínimo de 0,7 s entre ações do mesmo jogador; dois "Próximo" ao mesmo tempo só avançam um item.
- **Player flutuante** no canto superior direito (arrastável, pode diminuir, tela cheia, mudo só para si). Pausar pelos controles do próprio vídeo e silenciar são locais: não afetam os outros.
- Quem entra no meio de um vídeo começa no ponto certo (relógio do servidor). Em playlists a sincronia é aproximada (começa do início da playlist atual).
- Só links do YouTube são aceitos (youtube.com, youtu.be, music.youtube.com). Título do vídeo vem do YouTube pelo servidor; se falhar, mostra um nome genérico. A fila some quando a sala é encerrada.
- Limites do YouTube: navegadores podem bloquear som automático até o primeiro toque (aparece o botão "▶ Toque para ouvir"); anúncios do YouTube podem tocar.

## Salão com várias mesas (v8, etapa 1)

Nenhuma regra de UNO nem de Presidente mudou: cada mesa com jogo é uma sala de sempre.

- **Entrada:** apelido + personagem na primeira tela. "Criar salão" gera um link/código; quem recebe o link entra no mesmo salão.
- **Salão:** cópia do bar, com 5 mesas e o balcão. Cabem **12 pessoas** ao mesmo tempo no salão (o 13º recebe "salão cheio"). Apelidos não se repetem no salão.
- **Mesas funcionais:** tocar numa mesa livre pergunta o jogo (UNO ou Presidente) e a pessoa senta; quem sentou é o anfitrião da mesa. Mesa em espera: qualquer pessoa do salão senta tocando nela (até 6 por mesa, respeitando o limite do salão). Mesa jogando não aceita ninguém novo. Duas mesas podem jogar jogos diferentes ao mesmo tempo.
- **Quem está só no salão** vê os personagens sentados nas mesas (com cartas nas mãos nas mesas que estão jogando), sem assistir à partida. Quem joga vê a mesa de jogo de sempre.
- **Fim da partida:** a pessoa pode "Voltar ao salão" (continua sentada na mesa); o anfitrião da mesa chama "Jogar novamente". "Levantar da mesa" sai da mesa e fica no salão (no meio da partida vale como abandono, como antes).
- **BarTube é do salão:** a fila toca para todos, sentados ou não, e **não para quando uma partida começa**. Quem entra depois recebe o que está tocando. O computador está no balcão do salão e no canto da mesa de jogo.
- **Reconexão:** recarregar a página volta ao salão e à mesa (mão incluída). Quem fica 2 min desconectado sai do salão; salão sem ninguém por 10 min some, com a fila.
- **Andar (etapa 2):** quem está em pé anda pelo salão com as setas ou WASD, ou tocando/clicando no chão (o boneco acha o caminho desviando dos móveis). Mesas com cadeiras, balcão, banquetas, cardápio, lixeira, plantas, caixote e banheiro bloqueiam. O servidor confere cada passo (chão livre e velocidade máxima de 150 px/s); passo inválido volta o boneco para a posição certa. Quem senta vai deslizando até o assento; quem levanta volta ao ponto onde estava em pé. Os outros bonecos aparecem andando (braços balançando).
- **Provocações no salão (etapa 3):** o mesmo painel de emojis do jogo (😏 🤣 😡 👏 😭 🔥 🍺 👉), com alvo "Todos" ou uma pessoa do salão, para quem está em pé ou sentado. Balão sobre a cabeça, animação própria de cada emoji (🍺 bebe, 👏 bate palmas, 👉 aponta para o alvo), emoji voando até o alvo, que reage. Intervalo de 1,5 s por pessoa; só os emojis da lista. Dentro da partida, as provocações continuam as da mesa.
- Banheiro: a porta fica fechada para quem anda (por enquanto). Chat de voz: etapa 4.

## Parâmetros ajustáveis

| Parâmetro | Valor | Onde |
|---|---|---|
| Tolerância de desconexão no lobby | 30 s | `RoomManager.lobbyGraceMs` |
| Descarte de sala sem ninguém conectado | 10 min | `RoomManager.idleRoomMs` |
| Máximo de salas simultâneas | 1000 | `RoomManager.maxRooms` |
| Limite de eventos por socket | 30 por 10 s | variável `RATE_LIMIT_MAX` |
| Janela de denúncia de UNO | 3 s | `UNO_WINDOW_MS` em `packages/shared` |
| Fila do BarTube / intervalo entre ações | 25 itens / 0,7 s | `MEDIA_QUEUE_MAX`, `MEDIA_COOLDOWN_MS` em `packages/shared` |
| Velocidade de andar no salão | 150 px/s | `HALL_SPEED` em `packages/shared` |
| Pessoas no salão / mesas | 12 / 5 | `HALL_MAX_MEMBERS`, `HALL_TABLE_COUNT` em `packages/shared` |
| Tolerância de desconexão no salão / salão vazio | 2 min / 10 min | `HallManager` |
| Remoção de jogador desconectado | 60 s | `REMOVE_AFTER_MS` (teste: variável `DISCONNECT_REMOVE_MS`) |

## Chat de voz do salão (v8, etapa 4)
- Voz **de todo o salão**: quem entra na voz ouve todos que também entraram, sentado ou andando, mesmo em mesa de jogo. Entrar é opcional ("🎤 Entrar na voz", painel no canto inferior esquerdo, que fica em qualquer tela do salão/jogo).
- Tecnologia: WebRTC em malha (cada pessoa liga direto para as outras; máx. 6). O servidor só repassa os sinais de conexão (`voice:signal`) entre quem está na voz; o áudio **não passa pelo servidor**.
- Controles: mudo do próprio microfone; "silenciar para mim" por pessoa; indicador de fala no painel e anel verde em volta do boneco no salão.
- Microfone com cancelamento de eco, redução de ruído e ganho automático. Exige HTTPS (o Render já é).
- Sair do salão, perder a conexão ou abrir em outra aba tira a pessoa da voz.
- Rede: usa STUN gratuito do Google. Em algumas redes (4G corporativo, firewalls rígidos) a conexão direta falha; nesse caso configure um servidor TURN no Render com as variáveis `TURN_URLS` (lista separada por vírgula, ex. `turn:meu.servidor:3478`), `TURN_USERNAME` e `TURN_CREDENTIAL`.
- **Lista de voz (estilo Discord)**: à esquerda, meio transparente, mostra quem está na voz (visível a todos no salão). A bolinha verde pisca quando a pessoa fala (o indicador de fala só funciona para quem está na voz, pois depende de ouvir o áudio). Botão de silenciar por pessoa fica na lista.
- **Sair do salão**: botão "🚪 Sair do salão" no topo, à esquerda da barra do salão (o canto direito pode ficar coberto pelo player do BarTube).

## Privacidade e regras (v8)
- Link "Privacidade e regras" no canto inferior direito de qualquer tela; abre política de privacidade curta (LGPD: dados usados, voz/IP, TURN, YouTube, direitos) e regras de convivência. Textos em `packages/client/src/legal/text.ts`.
- Aviso antes da primeira entrada na voz (áudio direto, não gravado, IP visível aos participantes); depois de aceito fica lembrado no navegador.
- Contato: "a pessoa que administra o site e te convidou" (sem e-mail publicado; edite `legal/text.ts` para colocar um).
- **Esconder meu IP** (opcional, por pessoa, no painel de voz; lembrado no navegador): usa `iceTransportPolicy: 'relay'`, então o áudio da pessoa passa só pelo servidor TURN e os outros veem apenas o IP dele. Gasta mais da cota do TURN (20 GB/mês no Metered grátis; chamada de 6 em malha ≈ 17–33 h se todos ocultarem). Sem TURN configurado, a opção recusa entrar e avisa.
- BarTube mantido como está (player em youtube.com). Sem banner de cookies: o site não usa cookies próprios nem rastreadores; o YouTube é citado na política.

## Visual Neon (v9)
- Duas versões do bar, à escolha de cada jogador: **Clássico** (boteco) e **Neon** (lounge futurista). Botão "🎨 Visual: …" no salão e no rodapé de qualquer tela; a escolha fica salva no navegador (`boteco:theme`) e vale só para quem escolheu.
- O salão neon é desenhado em `art/salonNeon.ts` com **as mesmas medidas e posições** do clássico (mesas, cadeiras, balcão, banquetas, computador do BarTube, plantas, banheiro, entrada). Colisão, assentos e áreas clicáveis são os mesmos nas duas versões; só mudam cores, materiais e luzes.
- Neon: piso azul-marinho quase preto; mesas de madeira escura com borda/LEDs/anel luminoso; cadeiras lounge violeta com friso neon; PC futurista (tela holográfica, teclado e mouse luminosos); plantas e móveis com contorno brilhante; garrafas e canecas luminosas; placas de neon (os 4 naipes do baralho no lugar do cardápio, "BAR DA LI", joystick); poças de luz no chão.
- Efeitos animados (só no neon): halos que pulsam (placa, geladeira, tela do PC, anel de cada mesa, entrada) e letreiro da parede que falha de vez em quando.
- Interface neon: fundo azul-marinho com ícones discretos (controle, balão de conversa, +), roxo/violeta/azul neon, botões arredondados roxos.
- As telas de mesa dos jogos (feltro do UNO/Presidente) ainda usam a arte clássica; no neon só a "roupa" da interface muda.
- Também corrigido: os painéis fixos (voz, BarTube, privacidade) cobriam botões no fim da página; as telas agora têm folga embaixo.

## Personagem: roupas, cabelos e cliques (v9b)
- **Roupas** agora se distinguem: *Manga longa* (punho fino escuro, gola redonda e costura), *Jaqueta* (camiseta clara na abertura, zíper, lapelas, bolsos, faixas nos ombros e punhos listrados), *Moletom* (capuz caído, bolsão canguru, cordões e punhos canelados grossos).
- **Cabelos novos:** *Calvo* (faixa de cabelo nas laterais e atrás, topo liso) e *Careca* (cabeça lisa e brilhante). Total de 8 estilos; a cor do cabelo não afeta o Careca.
- **Clique perdido corrigido:** quando a tela era redesenhada (atualização do salão chegando) entre apertar e soltar o botão, o clique sumia. Agora o redesenho espera a soltura do mouse/dedo (com limite de 1,5 s por segurança).

## Correções de interface (popup, painéis flutuantes, visual nos jogos)
- **Popup da mesa / "Meu personagem":** enquanto aberto, o salão (Phaser) fica bloqueado (`HubHandle.setBlocked`) e o Phaser não escuta eventos da janela (`input.windowEvents:false`), então nenhum clique atravessa para as mesas. Clicar fora do popup só o fecha (igual a "Voltar ao salão"); só depois os cliques voltam ao salão.
- **Flutuantes:** chip do BarTube, player do BarTube e painel de voz usam `ui-drag.ts` (`makeDraggable`): segurar e arrastar (mouse ou toque), posição salva no navegador, sempre com ≥44 px à vista. O chip nasce no canto inferior direito, acima do rodapé, longe do painel de voz.
- **Visual nos jogos:** UNO e Presidente usam `ThemedBackdrop` + registro `art/themes.ts`. Para criar um estilo novo: adicionar o nome em `THEMES` (`theme.ts`), a pele CSS `html[data-theme='x']` e uma entrada em `THEME_ART` (salão, fundo da mesa, luzes). A troca vale ao vivo, inclusive no meio da partida.

## Andar no salão e cartas por visual
- **Sem "teletransporte":** a posição de rotina vinda do servidor (que chega atrasada pela rede) não puxa mais o meu boneco para trás. Só o aviso `hall:correct`, enviado quando o servidor recusa um passo, reposiciona. O servidor passou a ter um "crédito de distância" que cresce com o tempo, então pacotes que chegam colados após um atraso não são mais recusados.
- **Cartas por visual:** cada visual define também as cartas (`cards` em `art/themes.ts`, desenho em `art/cardsArt.ts` para as mesas gráficas, e o CSS `html[data-theme='x'] .card-face / .pcard` para as cartas em HTML). **Todo visual novo deve trazer suas cartas.** A troca vale ao vivo.

## Tudo numa tela, sons e verso neon
- **Sem rolagem:** salão, UNO e Presidente usam `.fit-screen` (cabeçalho compacto + `.fit-body` com `.fit-main` = desenho e `.fit-side` = informações). Em tela larga o desenho é dimensionado pela ALTURA da janela e as informações ficam numa coluna à direita; a faixa de baixo (≈100 px) é reservada para voz, BarTube e privacidade, então nada fica por cima de nada. Em celular em pé tudo empilha em tamanho compacto. Verificado em 1600×781, 1366×650, 1000×700, 1920×940 e 390×844. Tela nova que deva caber sem rolar: reutilizar essas classes.
- **Sons** (`sfx.ts`, sintetizados, respeitam "Som desligado"): sininho ao criar/entrar num salão; dois blips subindo ao entrar na voz, descendo ao sair; toquinhos mais baixos quando outra pessoa entra/sai da chamada.
- **Verso neon** das cartas: mesas gráficas (`cardsArt.ts`) e cartas em HTML (`.card-face.back`).

## UNO — Regras do Bar: modo Hardcore

Escolhido pelo anfitrião no lobby (botão "🕵️ Hardcore"). Igual ao UNO normal, mais:

- **ROUBAR** (botão sempre visível): vale para uma ação. Faz o boneco fazer um despiste aleatório (pensar, coçar a cabeça, olhar para os lados, ou nada), sem aviso a ninguém.
- Com ROUBAR ligado: (a) jogar carta(s) fora da regra, em qualquer ordem, na sua vez (efeitos valem normalmente; não vale com compra +2/+4 pendente); (b) esconder carta(s) na bunda a qualquer momento (ficam num "estoque" até o fim; não contam para vencer, vence quem zerar a mão); (c) passar carta: o outro aceita ou denuncia (denunciar = quem ofereceu compra 2), quem oferece escolhe a carta, e o receptor tem 3 s para devolver.
- **Denunciar roubo** (sempre, inclusive na tela de vitória): informa quem e o tipo (carta errada / escondeu na bunda / passou-recebeu carta). Certo: o acusado compra 2 e a carta volta à mão do ladrão (sem perder a vez). Errado: quem acusou compra 2. Prazo: até o início da próxima vez do ladrão; depois disso o roubo conta como sucesso. Denúncia certa na tela de vitória reabre a partida.
- Na tela final: lista de roubos bem-sucedidos por jogador.
- Decisões minhas: ofertas de passar carta expiram em 5 s sem penalidade; ROUBAR desliga após cada ação.

## Livro de regras (v15)
- Livro 📕 no canto inferior direito da mesa (UNO e Presidente). Abre uma janela com abas "UNO — Regras do Bar" (Hardcore explicado no fim) e "Presidente — Regras do Bar", com índice lateral. Visual próprio no tema Clássico (couro/papel) e Neon. Texto em `packages/client/src/rulebook/content.ts`: ao mudar uma regra, atualize-o também.

## v15.1: passar a vez só depois de comprar (substitui o item 19 no que conflitar)
- Passar a vez sem pilha pendente **só é permitido depois de comprar** a carta do turno (tendo ou não carta jogável). Quem tem a carta certa mas quer guardá-la compra primeiro. Sem carta no monte, a compra vale (compra o que existir) e libera o passe.
- A cor ativa deixou de aparecer num selo no canto da mesa: ela já está no contorno da carta do topo. O selo do canto (cor e sentido) foi removido por completo.

## Xadrez do Bar (v17)
- 3º jogo do salão, 2 jogadores exatos (`GAME_LIMITS` em `packages/shared`). Regras oficiais da FIDE: todas as peças, roque, en passant, promoção (escolha da peça), xeque, xeque-mate, afogamento, material insuficiente, empate por acordo, tripla repetição e 50 lances (reivindicados na sua vez), 5 repetições e 75 lances (automáticos), desistência e abandono (perde quem sai). Motor em `packages/engine/src/chess.ts`, validado por perft (contagem de lances) em 5 posições-padrão.
- **Sem relógio** (não foi pedido). Cores sorteadas na 1ª partida; em "Jogar novamente" os lados se invertem.
- **Pontos de peças (chess.com):** peão 1, cavalo 3, bispo 3, torre 5, dama 9. Cada jogador mostra as peças que capturou; o +N aparece em quem está na frente (diferença do material que resta no tabuleiro, então promoções contam).
- Oferta de empate: um por vez; cai se o adversário jogar sem responder; oferecer de volta equivale a aceitar.
- Visual: tabuleiro HTML/SVG. Clássico = casas claras e marrons, peças brancas e marrons; Neon = peças com contorno luminoso (ciano × magenta), casas azul-marinho.
- Mover: tocar na peça (lances possíveis marcados) e no destino. Arrastar não está implementado.

## Xadrez do Bar (v18)
- **Relógio opcional**: o anfitrião liga/desliga `⏱️ Relógio` no lobby da mesa (como o Hardcore do UNO). Regras de torneio FIDE: 90 min iniciais, +30 s por lance feito desde o 1º, +30 min no 40º lance de cada jogador. Estourou o tempo: derrota (`timeout`), exceto se o adversário não tem material para dar mate (só rei, ou só um cavalo/bispo contra rei sozinho): empate (`timeoutdraw`). O servidor é quem conta o tempo (timer da bandeira); o cliente só mostra.
- **Cores por Jo-Ken-Po**: antes de cada partida, pedra/papel/tesoura. A escolha é secreta (o rival só sabe que você já escolheu). Empate repete. O vencedor escolhe brancas ou marrons. Sem sorteio nem troca automática de lados. Sem tempo limite nessa fase; o relógio só começa quando a cor é escolhida.
- **Mover**: clicar (peça → destino) ou arrastar (limite de 6 px; soltar em casa ilegal devolve a peça). Promoção abre a escolha também ao arrastar.

## Lembrar o jogador (v19)
- Fica só no navegador (localStorage): apelido (salvo ao digitar), personagem (salvo já na 1ª visita, não muda a cada recarga), visual clássico/neon, som e último salão.
- Quem volta vê "Bem-vindo de volta, <apelido>!" e, se houver último salão, o botão "↩️ Voltar ao salão XXXXX". Se o salão não existe mais, aparece o erro e o atalho some.
- Link de convite tem prioridade: com convite, não mostra o atalho do último salão.
- "Não sou eu / esquecer meus dados neste aparelho" (2 toques) apaga apelido, personagem, último salão, visual, som e posições de janelas. A sessão do salão atual não é mexida.

## Personalização do personagem (v20)
- Novos itens no editor: **Chapéu** (nenhum, boné, cowboy, cartola, gorro, festa, coroa, panamá) com **cor do chapéu** (a coroa é sempre dourada), **Copo** (nenhum, chopp, caipirinha, refri, vinho, café) e **Petisco** (nenhum, batata frita, amendoim, coxinha, pizza, pipoca, azeitonas, cigarro).
- Chapéu aparece sempre. Copo (à direita) e petisco (à esquerda) ficam apoiados ao lado da cadeira, então só aparecem com o personagem sentado (mesa ou salão), não andando.
- Puramente visual: não muda nenhuma regra. O servidor só valida os números (fora da lista = recusado).
- Personagens guardados antes (sem esses campos) continuam válidos e ficam sem acessórios. O "🎲 Sortear" deixa metade dos acessórios vazios.

## Visual Cabaré (v21)
- Terceiro visual, além de Clássico e Neon: **Cabaré** (veludo vinho, dourado, velas, holofote). O botão "🎨 Visual" agora gira Clássico → Neon → Cabaré → Clássico; a escolha fica salva no navegador, como antes.
- Salão: tapete ornamentado sobre piso de tábuas, camarim no lugar do banheiro, **palco** com microfone e luzes de ribalta no lugar do cavalete do cardápio, balcão com espelho dourado, **jukebox** no lugar da lixeira, gramofone no lugar do caixote, mesas com toalha de veludo, franja dourada e vela. Letreiro "CABARET" na parede. Luzes animadas: velas tremendo, holofote balançando, letreiro piscando.
- Mesa de jogo, cartas (UNO e baralho), verso das cartas do personagem, tabuleiro de xadrez (champanhe e vinho; peças marfim e quase pretas com friso dourado), livro de regras e janelas seguem a mesma paleta.
- Só aparência: mesmas posições, colisões e regras dos outros visuais. O mapa de colisão (shared/hallmap.ts) não mudou.
- Correção junto: na fase do Jo-Ken-Po do xadrez, o painel lateral não mostra mais "Jogar novamente"/"Voltar ao salão" (só no fim da partida); o botão agora diz só "Jogar novamente", já que os lados não trocam mais.

## Mesas Reservadas (v22)
- Salão fixo com nome (3–30 letras, único) e senha opcional (4–32; vazio = pública). Cabem 6 por vez; continua existindo depois que todos saem. Quem entrar primeiro num salão reaberto vira anfitrião.
- Guardada no servidor (não no PC do jogador): Upstash Redis (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) ou disco (`DATA_DIR`). Sem nenhum dos dois, some quando o servidor reinicia (a tela avisa).
- Dono = quem tem a chave de dono (mostrada uma vez ao reservar, guardada no navegador; só o hash fica no servidor). Dono renomeia, troca/tira a senha e cancela a reserva.
- Limites: 300 mesas, 15 s entre reservas por origem, 6 senhas erradas/min por mesa, mesa sem uso por 120 dias expira.
- Link/código funcionam como no salão normal; a senha não vai no link.
- Tela de entrada em 3 setores: Você · Salão rápido · Mesas Reservadas (lado a lado em tela larga).

## Telefone Sem Fio do Bar (v23, estilo Gartic Phone)
- 2 a 12 jogadores por mesa. Cada jogador começa um álbum; os álbuns passam de mão em mão (o álbum i vai para o jogador seguinte a cada etapa), alternando: frase → desenho → descrição → desenho…
- Etapas = nº de jogadores, no máximo 8 (um álbum nunca volta a quem já o viu). Com 12 jogadores são 8 etapas.
- Etapa 1: 3 sugestões de frase (banco em português, sem repetir entre jogadores; até 3 trocas) **ou** frase digitada livremente (80 caracteres).
- Tempos: frase 45 s, desenho 80 s, descrição 45 s. A etapa fecha quando todos enviam ou o prazo passa (+6 s de tolerância para o envio automático do que está na tela).
- Sem envio: desenho em branco / "(sem resposta)"; na frase inicial vale a 1ª sugestão.
- Privacidade: cada jogador só recebe a última entrada do álbum que está com ele; álbuns completos só na revelação.
- Revelação: álbum por álbum, entrada por entrada; o dono do álbum controla o "Próximo" (se sair ou demorar 45 s, qualquer um avança). No fim, todos podem rever todos os álbuns.
- Desenho: quadro 1000×750, 16 cores (a última é a borracha), 4 espessuras, desfazer e limpar, anel indicador sob o mouse, formas (retângulo, quadrado, elipse, círculo; contorno ou preenchida; ajustáveis por alças e movíveis antes de aplicar) e balde de tinta (preenche a área contínua de cor parecida; máx. 40 por desenho; refeito em quem vê o desenho); limites de 300 traços / 8.000 pontos (validados no servidor).
- Quem sai no meio deixa as etapas em branco; com menos de 2 jogadores vai direto à revelação do que existe.
- Mesas com mais de 6 jogadores: os assentos 7 a 12 aparecem em pé ao redor do salão (a mesa desenhada tem 6 cadeiras).
