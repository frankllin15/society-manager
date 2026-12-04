import type { HelpTopic } from "../app/help";

const membershipGlossary = {
  "Sócio ativo": "Contribui (mensalidade ou anuidade) e entra na base da ACI paga à Federação.",
  "Sócio cooperador": "Participa da sociedade, mas não contribui (mensalidade ou anuidade) nem entra na base da ACI.",
  Arrolar: "Registrar a entrada de alguém como sócio, a partir de uma data.",
  Desarrolar: "Registrar a saída de um sócio. O histórico continua guardado.",
  "Não sócio": "Pessoa cadastrada só para participar de atividades (visitantes, convidados).",
};

export const peopleHelp: HelpTopic = {
  title: "Pessoas e sócios",
  purpose: "Cadastro de todas as pessoas da sociedade, sócias ou não. É a base para mensalidades, atividades e estatística.",
  steps: [
    "Use o filtro para ver só ativos, cooperadores, desligados ou não sócios.",
    "Clique no nome para ver os dados e o histórico de vínculo.",
    "Clique em \"Nova pessoa\" para cadastrar alguém, ou em \"Importar planilha\" para cadastrar várias de uma vez.",
  ],
  glossary: membershipGlossary,
};

export const personHelp: HelpTopic = {
  title: "Ficha da pessoa",
  purpose: "Dados cadastrais e histórico de vínculo com a sociedade.",
  steps: [
    "Preencha os dados nos mesmos grupos da ficha cadastral (identificação, perfil e dados eclesiásticos) e clique em \"Salvar dados\" (ou \"Cadastrar pessoa\", numa pessoa nova). Os campos de perfil alimentam a estatística do relatório.",
    "Em \"Vínculo\", arrole, mude o tipo (ativo ou cooperador) ou desarrole informando a data.",
    "Mudar o tipo encerra o vínculo atual na data e abre outro. O histórico fica guardado.",
    "Em \"Doações em\", marque o que a pessoa doou no ano escolhido no topo e clique em \"Salvar doações\". Cada ano tem a sua lista.",
    "Em \"Acesso ao sistema\", \"Gerar acesso\" cria o login e uma senha provisória (vale 7 dias). Copie a mensagem pronta e envie pelo WhatsApp: no primeiro acesso a pessoa cria a própria senha.",
    "Se a pessoa esquecer a senha, clique em \"Redefinir senha\": sai uma senha provisória nova e ela sai dos aparelhos onde estava conectada.",
    "Cadastro duplicado ou feito por engano? \"Remover pessoa\" apaga o cadastro, se ele não tiver lançamentos nem contribuições no Caixa. Quem saiu da sociedade deve ser desarrolado, não removido.",
  ],
  glossary: {
    ...membershipGlossary,
    Deficiência: "Dado sensível pela LGPD (Lei Geral de Proteção de Dados). Só a diretoria vê.",
    "Cadastrado como doador": "Se a pessoa está inscrita como doadora de sangue, medula ou órgãos. Fica no cadastro, não muda a cada ano.",
    "Oficial da igreja": "Presbítero ou diácono.",
    "Senha provisória": "Senha legível (ex.: girassol-trigo-472) que só aparece uma vez, ao gerar. Vale 7 dias e precisa ser trocada no primeiro acesso.",
  },
};

export const peopleImportHelp: HelpTopic = {
  title: "Importar pessoas",
  purpose: "Cadastrar várias pessoas de uma vez a partir de uma planilha, em vez de digitar uma por uma.",
  steps: [
    "Baixe a planilha modelo, ou use a planilha de sócios que vocês já têm.",
    "Salve como CSV (no Google Sheets: Arquivo › Fazer download › CSV) e escolha o arquivo.",
    "Confira a prévia: linhas com erro ficam de fora e pessoas já cadastradas com o mesmo nome são puladas.",
    "Clique em \"Importar\". Nada é gravado antes disso.",
  ],
  glossary: {
    "Tipo de sócio": "Ativo, Cooperador ou em branco (não sócio). Para sócio, a coluna \"sócio desde\" é obrigatória.",
    "Linhas de título": "Linhas acima do cabeçalho (como o título da planilha) são ignoradas. O cabeçalho é a primeira linha que tem a coluna \"nome\".",
    Datas: "No formato dd/mm/aaaa, por exemplo 02/07/2023.",
    Escolaridade: "Vale o nível concluído: \"superior incompleto\" entra como Médio.",
    Aviso: "Valor que não foi reconhecido e ficou em branco. A pessoa é importada assim mesmo e pode ser corrigida depois na ficha.",
  },
};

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
