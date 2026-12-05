# Bar da Li · UNO e Presidente — Regras do Bar

Jogo de cartas multiplayer (variante de UNO com regras da casa) para jogar no navegador, sem instalar nada.
Tema: boteco brasileiro. Servidor autoritativo: o cliente só mostra a interface e envia ações.

- Especificação e interpretações aprovadas: [`docs/REGRAS-DECIDIDAS.md`](docs/REGRAS-DECIDIDAS.md)
- Status: **todas as etapas entregues** (1 estrutura, 2 motor, 3 regras especiais, 4 mesa em Phaser, 5 testes, 6 publicação).
  Publicar: [`docs/PUBLICAR.md`](docs/PUBLICAR.md) · Testes: [`docs/TESTES.md`](docs/TESTES.md).

## Requisitos

- Node.js **22.18 ou superior** (o servidor executa TypeScript direto, sem etapa de build).

## Como rodar

```bash
npm install

# Desenvolvimento (dois terminais)
npm run dev:server     # servidor em http://localhost:3001
npm run dev:client     # cliente em http://localhost:5173 (proxy do Socket.IO para o servidor)

# Produção local (um único processo serve tudo)
npm run build          # compila o cliente
npm start              # http://localhost:3001

npm test               # testes do motor e do servidor
npm run typecheck      # checagem de tipos de todos os pacotes
```

Para testar com mais de um jogador na mesma máquina, use janelas/navegadores diferentes (ex.: janela anônima):
a identidade de sessão fica em `localStorage`, então duas abas do mesmo navegador contam como a mesma pessoa.

## Salão do bar e mesas (v4.1)

A tela inicial é o **Salão do Bar** (5 mesas). Tocar numa mesa mostra os jogos disponíveis (**UNO — Regras do Bar** e **Presidente — Regras do Bar**);
ao escolher, aparecem apelido e código da sala. A mesa de jogo muda conforme o número de jogadores: **uma mesa para 2 a 4**
e **duas mesas juntas para 5 e 6**, com o logotipo "SKÅL" (referência, com marca própria). Arte desenhada por código
(`packages/client/src/art/`), sem arquivos de imagem. Veja `docs/REGRAS-DECIDIDAS.md` (v4.1).

## Mesa gráfica (Etapa 4)

- **Phaser 3** desenha o salão e a mesa: piso xadrez, mesa(s) amarela(s) de plástico, cadeiras, copos e garrafa; jogadores sentados
  (avatar na cadeira, anel dourado na vez dele), cartas fechadas de cada adversário em cima da mesa com o número exato,
  monte de compra, descarte com anel na cor ativa, selo "+N" da compra acumulada e faixa de vitória.
- **Animações:** cartas voam do jogador até o descarte (várias cartas voam em sequência), cartas voam do monte até quem comprou,
  e balões curtos ("Ana jogou 2 cartas!", "Bia comprou 2 😬", "UNO!", "passou a vez").
- **Sons** sintetizados na hora (Web Audio): nenhum arquivo, nenhum direito autoral. Botão 🔊/🔇 na tela (a escolha fica salva).
- Tocar no **monte** compra (quando permitido); tocar no **descarte** abre a lista de cartas jogadas.
- A **mão, os botões e a montagem da jogada continuam em HTML** (acessível, já testada); o Phaser só cuida da mesa.
- Se o Phaser não carregar, a partida continua jogável pelos botões, com um aviso.
- O código gráfico fica em `packages/client/src/table/`: `layout.ts` (posições), `cues.ts` (o que mudou entre duas visões,
  base de animação e som) e `sound.ts` são puros e testados; `TableScene.ts` é a cena Phaser.

## Estrutura

```
packages/
  shared/   tipos, constantes e validações compartilhadas (cliente + servidor)
  engine/   motor do jogo: baralho, distribuição, turnos, validação (puro, sem rede, testado)
  server/   Node + Socket.IO: salas (rooms.ts, sem rede e testável), rede e arquivos estáticos (index.ts)
  client/   Vite + TypeScript: lobby, mão/controles em HTML e mesa em Phaser 3 (src/table)
docs/       regras decididas
```

## Variáveis de ambiente (servidor)

| Variável | Padrão | Uso |
|---|---|---|
| `PORT` | `3001` | Porta HTTP (Render/Railway definem sozinhos) |
| `CLIENT_DIST` | `packages/client/dist` | Pasta do cliente compilado |
| `RATE_LIMIT_MAX` | `30` | Eventos por socket a cada 10 s (suba só em testes de carga) |
| `DISCONNECT_REMOVE_MS` | `60000` | Tempo até o anfitrião poder remover um jogador desconectado |
| `CORS_ORIGIN` | vazio | Origens permitidas (separadas por vírgula). Vazio = mesma origem (recomendado) |

## Segurança já aplicada

- Identidade por token secreto de 192 bits; o `playerId` público não serve para assumir uma vaga.
- Tokens nunca são enviados a outros jogadores (testado).
- Validação de apelido/código no servidor, limite de eventos por socket, limite de tamanho de mensagem.
- Interface monta o DOM sem `innerHTML`, então apelidos não injetam HTML.
- Nova aba com a mesma sessão derruba a anterior (nada de duas conexões para o mesmo jogador).
- O cliente nunca recebe as cartas dos outros jogadores nem o conteúdo do monte (testado nas visões do motor e no servidor).
- Todas as jogadas são validadas no servidor; o cliente só reaproveita as mesmas regras para mostrar o motivo de uma jogada inválida.
- A janela de UNO é medida pelo relógio do servidor; o navegador só mostra a contagem.

## O que já dá para jogar

Todas as regras da especificação, com a interface provisória: tocar nas cartas para montar a jogada (várias
cartas, em qualquer ordem, com ◀ ▶ para reordenar), escolher a cor de cada coringa, botão **UNO!**, botão de
**denúncia** com contagem regressiva de 3 s, compra acumulada, vitória pendente, fim de partida com
"Jogar novamente" e remoção de jogador desconectado há mais de 60 s (só o anfitrião).
O botão de confirmar só habilita com a combinação válida e a tela explica o motivo quando não é.

As interpretações das regras ambíguas estão em [`docs/REGRAS-DECIDIDAS.md`](docs/REGRAS-DECIDIDAS.md).

## Limitações conhecidas

- O estado fica em memória: reiniciar ou fazer deploy do servidor derruba as salas. Em planos gratuitos que hibernam, a primeira conexão pode demorar.
- Sem modo espectador.
