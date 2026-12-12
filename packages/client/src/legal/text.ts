/** Textos da política de privacidade e das regras de convivência (conteúdo puro, fácil de revisar). */
export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    title: 'O que é este site',
    paragraphs: ['O Bar da Li é um site gratuito de jogos de cartas para jogar com amigos. Não tem cadastro, anúncios nem venda de nada.'],
  },
  {
    title: 'Que dados usamos',
    paragraphs: [
      'Apelido e aparência do personagem: aparecem para quem está no mesmo salão e ficam só na memória do servidor enquanto o salão existe. Não guardamos em banco de dados.',
      'Neste aparelho: o navegador guarda seu apelido, seu personagem e um código de sessão (para você voltar ao salão ao recarregar a página). Para apagar, limpe os dados do site no navegador.',
      'Hospedagem: o serviço que hospeda o site (Render) pode registrar dados técnicos de acesso, como o endereço de IP.',
    ],
  },
  {
    title: 'Chat de voz',
    paragraphs: [
      'A voz é opcional: o microfone só liga depois que você clica em "Entrar na voz" e permite o acesso no navegador.',
      'O áudio vai direto entre os participantes e não é gravado nem passa pelo nosso servidor. Por causa dessa conexão direta, quem está na chamada pode ver o seu endereço de IP.',
      'Se preferir, marque "Esconder meu IP" no painel de voz: todo o seu áudio passa então pelo servidor de retransmissão e os outros participantes veem só o IP dele (isso usa mais a cota do servidor e a voz pode ficar um pouco mais lenta).',
      'Quando a conexão direta não funciona (ou se você esconder o IP), o áudio passa por um servidor de retransmissão (Metered), que apenas repassa o áudio criptografado; ele enxerga o seu IP, como qualquer serviço de rede.',
    ],
  },
  {
    title: 'BarTube (YouTube)',
    paragraphs: ['O vídeo compartilhado usa o player do YouTube. Ao tocar um vídeo, o YouTube/Google pode tratar dados conforme a política de privacidade deles.'],
  },
  {
    title: 'Seus direitos',
    paragraphs: [
      'Não vendemos nem compartilhamos seus dados para publicidade, e não usamos rastreadores nossos.',
      'Pela LGPD você pode pedir informações, correção ou exclusão dos seus dados. Como não há cadastro, sair do salão já remove seu apelido e personagem do servidor. Para qualquer dúvida ou pedido, fale com a pessoa que administra o site e te convidou.',
    ],
  },
];

export const RULES_SECTION: LegalSection = {
  title: 'Regras de convivência',
  paragraphs: [
    'Aqui a ideia é se divertir: nada de assédio, ofensas, discriminação ou apelidos ofensivos, no texto, nas provocações ou na voz.',
    'Não coloque no BarTube conteúdo ilegal ou que incomode os outros. Quem estiver incomodando na voz pode ser silenciado por você (botão 🔊 ao lado do nome).',
    'Algo errado? Avise a pessoa que administra o site e te convidou.',
  ],
};
