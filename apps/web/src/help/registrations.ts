import type { HelpTopic } from "../app/help";

export const registrationsHelp: HelpTopic = {
  title: "Fichas cadastrais",
  purpose: "Os próprios sócios preenchem a ficha por um link, sem login. A diretoria confere e aprova antes de entrar no cadastro.",
  steps: [
    "Clique em \"Ativar ficha\" (ou copie o link, se já estiver ativa) e envie para os sócios.",
    "Cada ficha enviada aparece em \"Aguardando aprovação\".",
    "Se a pessoa já está cadastrada (mesmo nome ou e-mail), use \"Atualizar cadastro\": só os campos preenchidos na ficha são alterados.",
    "Se for alguém novo, use \"Aprovar e cadastrar\". O vínculo de sócio é feito depois, na ficha da pessoa.",
    "\"Descartar\" ignora a ficha (por exemplo, envio repetido ou de teste).",
    "Se o link vazar para quem não deveria, use \"Gerar novo link\": o antigo deixa de funcionar.",
  ],
  glossary: {
    "Link da ficha": "Endereço secreto da ficha desta sociedade. Quem tem o link consegue enviar, mas nada entra no cadastro sem aprovação.",
    Autorização: "A pessoa precisa concordar com o uso dos dados (LGPD, a Lei Geral de Proteção de Dados) para enviar.",
  },
};

export const publicFormHelp: HelpTopic = {
  title: "Ficha cadastral",
  purpose: "Formulário para você atualizar seus dados de sócio. A diretoria confere antes de salvar no cadastro.",
  steps: [
    "Preencha o que souber. Só o nome é obrigatório.",
    "Marque a autorização de uso dos dados e clique em \"Enviar ficha\".",
  ],
  glossary: {
    Deficiência: "Informação opcional e sensível. Fica visível só para a diretoria.",
  },
};
