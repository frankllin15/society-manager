import type { HelpTopic } from "../app/help";

export const memberHelp: HelpTopic = {
  title: "Área do sócio",
  purpose: "Onde você acompanha suas contribuições, vê o calendário da sociedade e mantém seus dados atualizados.",
  steps: [
    "Em \"Minhas contribuições\", verde é pago, vermelho é em aberto e cinza é a vencer ou não se aplica.",
    "Se um pagamento seu não aparece, fale com o tesoureiro: ele registra os pagamentos.",
    "Em \"Meus dados\", corrija o que estiver desatualizado e clique em \"Enviar atualização\". A diretoria confere antes de salvar.",
  ],
  glossary: {
    "Em aberto": "Período que já venceu e ainda não tem pagamento registrado.",
    "Não se aplica": "Período em que você não era sócio ativo (só sócios ativos contribuem).",
    "Como o sistema me reconhece": "Pelo e-mail usado para entrar, que precisa ser o mesmo do seu cadastro na sociedade.",
  },
};
