import type { HelpTopic } from "../app/help";

export const loginHelp: HelpTopic = {
  title: "Entrar",
  purpose: "Entre com o login e a senha que a diretoria enviou, ou receba um link de acesso no seu e-mail.",
  steps: [
    "Digite o login (ex.: ana.souza) ou o seu e-mail, e a senha. Clique em \"Entrar\".",
    "No primeiro acesso, a senha é a provisória enviada pela diretoria. Logo depois você cria a sua.",
    "Sem senha? Clique em \"Receber link de acesso no e-mail\", digite o e-mail e abra o link que chegar.",
    "Esqueceu a senha? Clique em \"Receber link de acesso no e-mail\", entre pelo link e, em até 30 minutos, crie a senha nova em \"Trocar senha\" (sem precisar da anterior). Sem e-mail cadastrado, peça à diretoria uma senha nova.",
  ],
  glossary: {
    Login: "O nome que você digita para entrar, criado pela diretoria a partir do seu nome. Não muda.",
    "Senha provisória": "Senha que a diretoria gera para o primeiro acesso. Vale 7 dias e precisa ser trocada.",
    "Link de acesso": "Link pessoal que substitui a senha. Não compartilhe com outras pessoas.",
    Mandato: "Seu cargo na diretoria em um ano. Sem mandato no ano atual, você ainda não vê os dados da sociedade.",
  },
};

export const passwordHelp: HelpTopic = {
  title: "Senha",
  purpose: "Criar a sua senha no primeiro acesso, ou trocar a senha atual.",
  steps: [
    "No primeiro acesso, digite a senha nova duas vezes e clique em \"Criar senha\".",
    "Para trocar depois, use \"Trocar senha\" no topo: confirme a senha atual e escolha a nova.",
    "Ao trocar, os outros aparelhos onde você estava conectado saem e pedem a senha nova.",
  ],
  glossary: {
    "Senha boa": "Pelo menos 8 caracteres. Uma frase curta é fácil de lembrar e difícil de adivinhar. Senhas muito comuns (ex.: 12345678) não são aceitas.",
  },
};

export const orgSetupHelp: HelpTopic = {
  title: "Criar a sociedade",
  purpose: "Cadastrar uma sociedade nova no sistema, pelo link de uso único que você recebeu.",
  steps: [
    "Digite o nome da sociedade, o seu nome, o login que você quer usar e a senha.",
    "O e-mail é opcional: com ele, dá para entrar pelo link se esquecer a senha.",
    "Ao clicar em \"Criar sociedade\", você entra como presidente do ano e vê os primeiros passos.",
    "O link só funciona uma vez. Se der erro de link usado ou vencido, peça outro.",
  ],
};
