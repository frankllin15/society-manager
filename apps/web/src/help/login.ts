import type { HelpTopic } from "./types";

export const loginHelp: HelpTopic = {
  title: "Entrar",
  purpose: "Acesso sem senha: você recebe um link de acesso no seu e-mail.",
  steps: [
    "Digite o e-mail que você usa na sociedade e clique em \"Enviar link de acesso\".",
    "Abra o e-mail e clique no link. Ele vale por pouco tempo e só pode ser usado uma vez.",
    "Se o link expirar, é só pedir outro.",
  ],
  glossary: {
    "Link de acesso": "Link pessoal que substitui a senha. Não compartilhe com outras pessoas.",
    Mandato: "Seu cargo na diretoria em um ano. Sem mandato no ano atual, você ainda não vê os dados da sociedade.",
  },
};
