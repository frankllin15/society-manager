# Guia visual do app web

Guia para a reforma visual de `apps/web`. Diz o que está errado hoje, qual é o padrão de página, como a ajuda vira uma gaveta, quais componentes do daisyUI usar, qual biblioteca de ícones adotar e em que ordem fazer a mudança.

Premissa que vale para todas as decisões: quem usa pode ter pouca familiaridade com tecnologia. Texto visível vence ícone sozinho, rótulo sempre à vista vence placeholder, e nada importante fica escondido em menu.

Versões de referência: daisyUI 5.8.0, Tailwind 4.3, React 19 (ver `apps/web/package.json`).

## 1. Diagnóstico

Lido no código e conferido nas telas em 1440 px e 375 px.

### Largura e uso do espaço

- O `Shell` (`src/router.tsx`) divide a página em duas colunas: conteúdo e `HelpPanel`. Mesmo fechada, a ajuda reserva a largura do botão "Como funciona esta tela?" (~180 px) em toda a altura da página. Aberta, ela empurra o conteúdo, e o menu da sociedade encolhe junto, porque o `OrgHeader` fica dentro da coluna do conteúdo.
- No Caixa (`routes/cash.tsx`), a tabela pede `min-w-[88rem]`. Com a coluna da ajuda, ela já rola na horizontal numa tela de 1440 px.
- Os formulários usam `max-w-sm` (Parâmetros do ano, Contas, Diretoria, Nova pessoa, ficha pública), `max-w-xl` (atividade, verbas) e um campo por linha. Em tela larga, três quartos da largura ficam vazios. A mesma string `grid max-w-sm gap-1 [&>button]:mt-4 [&>button]:justify-self-start` aparece copiada em 5 arquivos, e `formClass` está duplicado em `person.tsx` e `activity.tsx`.
- Cada tela escolhe sua largura (`max-w-xl`, `2xl`, `3xl`, `4xl`, `5xl`: 36 ocorrências em 15 arquivos). Não há regra.
- No celular, o botão de ajuda cai no fim da página, depois de todo o conteúdo. Quem precisa de ajuda não acha.
- O fundo `bg-base-200` do `body` não cobre a janela inteira: o daisyUI 5 pinta o `:root` com `--root-bg` (base-100), e abaixo do conteúdo a página fica branca.

### Cabeçalho e menu (`routes/org-layout.tsx`)

- São quatro faixas empilhadas: barra do app (nome + e-mail + Sair), linha da sociedade (nome + seletor de ano), abas dos assuntos e menu das telas do assunto. No desktop ocupam ~200 px; no celular, quase metade da primeira tela, porque as abas quebram em duas linhas.
- O botão de ajuda fica alinhado com o seletor de ano, à direita, e parece fazer parte dele. Na ordem do teclado, ele é o último elemento da página, depois do formulário.
- O que funciona e fica: abas por assunto, segunda linha com as telas do assunto, seletor de ano único e o aviso "Você está vendo 2025".

### Título e ações das telas

- Cada tela monta o seu cabeçalho: `h1` com `mb-0` dentro de um `flex`, às vezes sem nada ao lado (ACI, Verbas, Contribuições), às vezes com filtros misturados ao título (Período no Caixa, Lista/Mês em Atividades).
- Só a ACI e o Início têm a frase de explicação abaixo do título.
- A ação principal aparece como link de texto ("Nova pessoa", "Importar planilha", "Nova atividade"), sem cara de botão, e cada tela a põe num lugar.

### Tabelas

- Cada tabela reinventa bordas e espaçamento com seletores arbitrários (`[&_td]:border-b [&_td]:border-zinc-200 [&_td]:px-3 ...`) em Pessoas, Contas, Diretoria, Importar e Relatório. Só Atividades usa `table`, e nenhuma usa a classe `table` do daisyUI de fato.
- Caixa e Contribuições não fixam o cabeçalho nem a primeira coluna. Ao rolar, perde-se o nome da coluna e o nome do sócio.
- As tabelas ficam soltas sobre o fundo cinza, sem cartão.

### Formulários

- Os elementos nativos já têm estilo base em `src/styles.css` (bom: as telas não repetem classes de campo). Mas não há agrupamento (`fieldset`), nem dica abaixo do campo, e os erros aparecem como lista solta no fim.
- Formulários ligados a uma linha (Registrar pagamento, Transferir entre contas, Dividir) abrem no meio da página e empurram a tabela para baixo.

### Cartões, números e estados vazios

- Os números de resumo (5 no Caixa, 5 em Contribuições, 4 no Início) são três implementações diferentes de `dl` com borda. O `Stat` do Início é o mais acabado.
- Os estados vazios são parágrafos com link ("Nenhum sócio ativo em 2026. Cadastre... em Pessoas."). O texto é bom, mas não se destaca e não tem botão.
- "Carregando…" em texto puro em 17 telas.
- Os avisos de configuração faltando (saldo inicial, valor da mensalidade) são parágrafos `text-amber-800` sem fundo, fáceis de ignorar.
- As seções recolhíveis usam `<details>` sem estilo (ACI, Caixa, Verbas, Fichas).

### Cores fixas

151 classes de cor fixa em 18 arquivos, que devem virar tokens do tema `sociedade`:

| Hoje | Trocar por |
|---|---|
| `text-zinc-600`, `text-zinc-500`, `text-zinc-700` | `text-base-content/70` |
| `text-zinc-400` | `text-base-content/50` |
| `border-zinc-200`, `border-zinc-300`, `border-zinc-100` | `border-base-300` (ou a classe `table`, que já tem borda) |
| `border-zinc-500` | `border-base-content/40` |
| `bg-zinc-50`, `bg-zinc-100` | `bg-base-200` |
| `hover:bg-blue-50` (`EditableCell`) | `hover:bg-primary/10` |
| `text-blue-700` (`AttachmentsCell`) | `link link-primary` ou `text-primary` |
| `text-red-700`, `text-red-800` | `text-error` |
| `text-green-700`, `text-green-800` | `text-success` |
| `text-amber-800` + `border-amber-300` | `alert alert-warning alert-soft` (aviso) ou `text-warning-content` |
| `bg-red-50` + `border-red-300` / `bg-green-50` + `border-green-300` (`member.tsx`) | `alert alert-error alert-soft` / `alert alert-success alert-soft`, ou `badge badge-soft` |

Para conferir no fim: `grep -rE "(text|bg|border)-(zinc|blue|red|green|amber)-[0-9]" apps/web/src` não deve achar nada.

## 2. Padrão de página

### Moldura

```
┌───────────────────────────────────────────────────────────────┐
│ Gestão da Sociedade · Nome da sociedade      Ano [2026 ▾]  e-mail Sair │  navbar
├───────────────────────────────────────────────────────────────┤
│ [Início] [Dinheiro] [Pessoas] [Atividades] [Relatório] [Config.] │  abas dos assuntos
│  Caixa · Contribuições · ACI · Verbas                            │  telas do assunto
├───────────────────────────────────────────────────────────────┤
│ Caixa                               [? Como funciona] [+ Lançar] │  PageHeader
│ Todas as entradas e saídas, como numa planilha.                  │
│ Período [Novembro ▾]  [◀ ▶]                       [Mais ações ▾] │  barra de filtros
│                                                                  │
│ ┌ conteúdo na largura toda ───────────────────────────────────┐ │
└───────────────────────────────────────────────────────────────┘
```

- O conteúdo ocupa a largura toda, até `max-w-screen-2xl`, com `px-4 lg:px-6`. A coluna da ajuda deixa de existir.
- A barra do app e a linha da sociedade viram uma faixa só (`navbar`): à esquerda, o nome do app e o da sociedade (com "Trocar de sociedade" quando houver mais de uma); à direita, o seletor de ano e o e-mail com "Sair". Ganha-se uma faixa inteira.
- Abas e telas do assunto ficam juntas num mesmo bloco branco. No celular, as abas rolam na horizontal (`overflow-x-auto flex-nowrap`) em vez de quebrar linha.
- Fundo: `:root { --root-bg: var(--color-base-200); }` em `styles.css`, e tirar `bg-base-200` do `body`.

### Cabeçalho da página (`PageHeader`)

Toda tela começa com o mesmo componente:

```tsx
<PageHeader
  title="Caixa"
  description="Todas as entradas e saídas de dinheiro, numa tabela que funciona como uma planilha."
  actions={<Link to="..." className="btn btn-primary"><Plus aria-hidden className="size-4" /> Nova pessoa</Link>}
/>
```

```tsx
// Sketch: título, uma frase, ação principal e ajuda sempre no mesmo lugar.
export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-80">
        <h1 className="mb-1">{title}</h1>
        {description && <p className="max-w-prose text-base-content/70">{description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <HelpButton />
        {actions}
      </div>
    </header>
  );
}
```

Regras:

- **Uma frase** de explicação, sempre. Ela pode vir de `help.purpose` quando não houver frase melhor.
- **Uma ação principal** por tela, em `btn btn-primary`, à direita do título (no celular, abaixo dele). Ex.: "Nova pessoa", "Nova atividade", "Registrar pagamento". O botão de envio de um formulário já é primário pelo `styles.css`; não deve haver outro primário visível ao mesmo tempo.
- **Ajuda** sempre como primeiro botão do grupo de ações, em `btn btn-ghost`, com ícone e texto (seção 3). Na ordem do teclado, vem logo depois do título.
- **Ações secundárias** (até duas) em `btn` comum ao lado da principal. A partir da terceira, num `dropdown` "Mais ações". Ações perigosas (Excluir, Desfazer pagamento) nunca ficam no cabeçalho: ficam na linha ou no detalhe a que se referem, em `btn-error btn-outline`, e sempre passam pelo `confirm` do `Feedback.tsx`.
- **Filtros** da tela (Período, Lista/Mês, Mostrar, Dados até) numa barra própria abaixo do cabeçalho, nunca dentro do título.

### Largura por tipo de tela

| Tipo | Telas | Regra |
|---|---|---|
| Planilha / tabela | Caixa, Contribuições, Pessoas, Histórico, Fichas recebidas, Importar (prévia) | Largura toda. Tabela dentro de `overflow-x-auto rounded-box border border-base-300 bg-base-100`. |
| Lista + cadastro | Contas, Diretoria, Verbas | `grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]`: tabela/lista à esquerda, cartão "Nova conta" à direita. No celular, o cartão vai para baixo. |
| Formulário | Parâmetros do ano, Nova pessoa, Nova atividade | Cartão `max-w-4xl`, campos em `grid gap-x-4 gap-y-3 md:grid-cols-2`. Campos longos (descrição, endereço, observações) com `md:col-span-2`. Botões no rodapé do cartão. |
| Detalhe | Pessoa, Atividade, Membro | `grid gap-6 lg:grid-cols-3`: dados editáveis em `lg:col-span-2`, resumo e ações ligadas (pagamentos, lançamentos, presença) na coluna lateral. |
| Painel | Início | Largura toda; números em `stats`, atalhos em `grid sm:grid-cols-2 xl:grid-cols-4`. |
| Documento | Relatório anual, ficha pública, login | Coluna de leitura `mx-auto max-w-4xl` (relatório, que vira PDF) ou `max-w-md` (login, ficha pública), em cartão. |

`max-w-prose` só em parágrafos, nunca em contêineres de tabela ou formulário.

### Formulário em cartão

```tsx
<form onSubmit={submit} className="card card-border max-w-4xl bg-base-100">
  <div className="card-body gap-4">
    <fieldset className="fieldset grid gap-x-4 gap-y-3 md:grid-cols-2">
      <legend className="fieldset-legend">Valores do ano</legend>
      <div className="grid gap-1">
        <label htmlFor="minimumWage">Salário mínimo (R$)</label>
        <input id="minimumWage" inputMode="decimal" aria-describedby="minimumWage-hint" />
        <p id="minimumWage-hint" className="label">Base do cálculo da ACI. Ex.: 1.621,00</p>
      </div>
      {/* ... */}
    </fieldset>
    {errors.length > 0 && <div role="alert" className="alert alert-error alert-soft">...</div>}
    <div className="card-actions justify-end">
      <button type="submit">Salvar</button>
    </div>
  </div>
</form>
```

O par rótulo + campo + dica vira um componente pequeno (`Field`) para não repetir `aria-describedby`.

### Espaçamento

Uma escala só, em múltiplos de 4 px do Tailwind:

| Onde | Classe |
|---|---|
| Margem lateral da página | `px-4 lg:px-6` |
| Entre o cabeçalho da página e o conteúdo | `mb-6` (no `PageHeader`) |
| Entre seções de uma tela | `gap-6` no contêiner (`grid gap-6`), não `mt-*` solto |
| Dentro de cartão | `card-body` (padrão) com `gap-4` |
| Entre campos | `gap-x-4 gap-y-3` |
| Rótulo → campo → dica | `gap-1` |
| Botões e controles lado a lado | `gap-2` |

O `h2` base tem `mt-6`: dentro de cartão ou de `grid gap-6`, usar `card-title` ou `mt-0`.

### Estados

- **Carregando:** componente `Loading` com `<span className="loading loading-spinner loading-sm" aria-hidden="true" /> Carregando…` (o texto continua, para leitor de tela e para quem não reconhece o ícone). Em tabelas grandes, `skeleton` nas linhas é opcional.
- **Vazio:** componente `EmptyState`: cartão com ícone, uma frase do que falta e um botão para resolver ("Cadastrar conta", "Cadastrar pessoa"). Mantém os textos atuais, que são bons.
- **Aviso de configuração faltando:** `alert alert-warning alert-soft` com link-botão para a tela que resolve.
- **Erro:** `alert alert-error alert-soft` com `role="alert"`.

## 3. Ajuda como gaveta

### Decisão

A ajuda sai da coluna lateral e vira uma gaveta que entra pela direita, aberta pelo botão "Como funciona esta tela?" do `PageHeader`.

Para implementar, usar o **modal do daisyUI na posição `modal-end`** sobre o `<dialog>` nativo, e não o componente `drawer`:

- No daisyUI 5.8, `modal-end` já desenha a caixa com a altura da tela, colada à direita e entrando com animação: visualmente é uma gaveta.
- O `<dialog>` aberto com `showModal()` dá de graça o que a acessibilidade pede: Esc fecha, o resto da página fica inerte (o foco não escapa), o foco volta para o botão que abriu e a página não rola por trás. É o mesmo padrão já usado na confirmação do `Feedback.tsx`.
- O `drawer` do daisyUI é feito com um checkbox escondido e precisa envolver a página inteira (`drawer-content` + `drawer-side`). Esc, foco preso e volta do foco teriam de ser escritos à mão. Ele serve para menu lateral fixo, não para um painel que abre e fecha.

### Componente

`HelpPanel.tsx` vira `HelpButton.tsx` (botão + gaveta). O conteúdo continua vindo de `staticData.help` (`src/help/*`); `HelpTopic` não muda.

```tsx
import { useMatches } from "@tanstack/react-router";
import { CircleQuestionMark, X } from "lucide-react";
import { useId, useRef } from "react";

export function HelpButton() {
  const help = [...useMatches()].reverse().find((m) => m.staticData.help)?.staticData.help;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  if (!help) return null;

  return (
    <>
      <button type="button" className="btn-ghost" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        <CircleQuestionMark aria-hidden className="size-5" />
        <span className="sm:hidden">Ajuda</span>
        <span className="hidden sm:inline">Como funciona esta tela?</span>
      </button>
      <dialog ref={dialog} className="modal modal-end print:hidden" aria-labelledby={titleId}>
        <div className="modal-box h-dvh w-full max-w-md text-sm">
          <div className="mb-3 flex items-start justify-between gap-2">
            <h2 id={titleId} className="mt-0">{help.title}</h2>
            <button type="button" className="btn-ghost btn-square" aria-label="Fechar ajuda" onClick={() => dialog.current?.close()}>
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <p>{help.purpose}</p>
          {/* passos em <ol> (ou steps steps-vertical) e glossário em <dl>, como hoje */}
        </div>
        {/* Clique fora fecha. data-bare: sem o visual de botão do styles.css. */}
        <form method="dialog" className="modal-backdrop">
          <button data-bare>Fechar</button>
        </form>
      </dialog>
    </>
  );
}
```

Detalhes:

- **Foco:** ao abrir, o navegador põe o foco no primeiro elemento focável, que é "Fechar ajuda". Ao fechar (Esc, X ou clique fora), o foco volta ao botão de ajuda.
- **ARIA:** `aria-labelledby` no `dialog` apontando para o título; `aria-haspopup="dialog"` no botão. O botão de fechar tem `aria-label` porque só tem ícone.
- **Celular:** `w-full max-w-md` faz a gaveta ocupar a tela toda no celular e ~28 rem no desktop. `h-dvh` evita o corte da barra do navegador móvel (o daisyUI usa `100vh`). O `modal-box` já rola por dentro.
- **Botão:** sempre com texto. No celular, "Ajuda"; a partir de `sm`, o texto completo.
- **Rolagem do conteúdo:** passos longos (o Caixa tem 13) ficam melhores com o glossário num `collapse` "Palavras desta tela".
- **Botão do fundo:** o `<button>` dentro de `modal-backdrop` precisa de `data-bare`, senão o `styles.css` aplica `btn` nele. Ele não tem `type` de propósito: assim não casa com `button[type="submit"]` e não fica azul.
- **Telas sem `PageHeader`** (login, ficha pública): o `HelpButton` entra ao lado do título do cartão.
- Remover `<HelpPanel />` e a grade de duas colunas do `Shell`.

Se o uso real mostrar que as pessoas querem ler os passos enquanto preenchem a tela, a alternativa é o `drawer drawer-end` com `lg:drawer-open` (painel fixo no desktop). Essa não é a opção inicial, porque devolve a coluna que este guia está tirando.

## 4. Componentes do daisyUI 5

Já resolvido em `src/styles.css` (manter):

- Elementos nativos têm estilo base (`h1`, `h2`, `a`, `label`, `input`, `select`, `textarea`). As telas usam utilitários só para o layout.
- `@apply btn` precisa ficar em `@layer components`: em `@layer base`, o reset do Tailwind vence. O mesmo vale para `checkbox` e `radio`.
- `button:not([data-bare])` recebe `btn btn-sm`; `data-bare` tira o visual de botão (célula do Caixa, fundo da gaveta).
- `.tab` só é estilizado como filho direto de `.tabs`. Nada de `<ul>/<li>` dentro das abas.
- Links com cara de botão hoje precisam de `no-underline hover:no-underline`, porque o `a` base sublinha no hover. Trocar o seletor base para `a:not(.btn, .tab, .menu a)` e apagar essas classes das telas.
- Todo `radio` vira `radio-primary`. Por isso, componentes feitos de `<input type="radio" class="btn">` (`filter`) precisam ser excluídos do seletor antes de usar.

| Componente | Usar? | Onde | Exemplo |
|---|---|---|---|
| `navbar` | Sim | Faixa única do topo (app + sociedade + ano + sair) | `navbar gap-4 border-b border-base-300 bg-base-100` |
| `tabs` | Sim (já usa) | Assuntos do menu | `tabs tabs-box` com `Link className="tab"` filho direto |
| `menu` | Sim (já usa) | Telas do assunto; lista de ações no `dropdown` | `menu menu-horizontal`, item ativo `menu-active` |
| `breadcrumbs` | Sim | Telas de 3º nível: Pessoas › Fulano, Atividades › Nova atividade, Pessoas › Importar | `<div className="breadcrumbs text-sm"><ul><li><Link>Pessoas</Link></li><li>Fulano</li></ul></div>` |
| `modal` | Sim | Confirmação (já usa), gaveta da ajuda (`modal-end`), formulários de uma linha: Registrar pagamento, Transferir entre contas, Dividir | `<dialog className="modal modal-bottom sm:modal-middle">` |
| `drawer` | Não por ora | Ver seção 3 | — |
| `toast` + `alert` | Sim (já usa) | Avisos depois de ação (`toast toast-end`); avisos fixos na página com `alert-soft` | `alert alert-warning alert-soft` |
| `card` | Sim | Formulários, seções do detalhe, estado vazio, contêiner de tabela | `card card-border bg-base-100` › `card-body` › `card-title` / `card-actions justify-end` |
| `stats` | Sim | Resumos do Caixa, Contribuições, Início, ACI | `<dl className="stats stats-vertical w-full border border-base-300 bg-base-100 lg:stats-horizontal">` › `div.stat` › `dt.stat-title` + `dd.stat-value` |
| `table` | Sim | Todas as tabelas | `table table-sm`; Caixa com `table-pin-rows`; Contribuições com `table-pin-rows table-pin-cols` (nome do sócio em `<th>`). Linhas de terceiros com `bg-base-200`; não usar `table-zebra` no Caixa, para não confundir com a cor de terceiros |
| `list` | Sim | "Precisa de atenção" e "Próximas atividades" no Início; Verbas | `<ul className="list rounded-box bg-base-100">` › `li.list-row` |
| `badge` | Sim | Situação: Pago, Em aberto, Mês fechado, Sócio ativo, Lembrete/Pendente; contagem no menu ("Fichas recebidas 3") | `badge badge-soft badge-success` |
| `fieldset` / `label` | Sim | Agrupar campos e dica abaixo do campo | `fieldset` › `legend.fieldset-legend`; dica em `p.label` |
| `input` / `select` / `textarea` | Sim, via `styles.css` | Trocar o estilo base feito à mão por `@apply input w-full` etc. em `@layer components`, como foi feito com `btn` | `input:not([type=checkbox],[type=radio],[type=file]) { @apply input w-full; }` |
| `checkbox` | Sim (já usa) | Terceiros, seleção em listas | global em `styles.css` |
| `toggle` | Sim | Liga/desliga de opção: "Incluir lançamentos detalhados" no Relatório | `<input type="checkbox" className="toggle toggle-primary" />` (excluir `.toggle` do seletor global de checkbox) |
| `join` | Sim | Lista/Mês em Atividades; ◀ mês ▶; Período + setas no Caixa | `<div className="join"><button className="join-item">Lista</button>...` com `aria-pressed` |
| `filter` | Não por ora | Conflita com o `radio` global; usar `join` + `aria-pressed` no filtro de Pessoas | — |
| `steps` | Sim | "Primeiros passos" no Início; Importar pessoas (enviar → conferir → importar) | `<ul className="steps steps-vertical"><li className="step step-primary">` |
| `dropdown` | Pouco | Só "Mais ações" quando houver mais de duas secundárias | `<details className="dropdown dropdown-end"><summary className="btn">Mais ações</summary><ul className="menu dropdown-content ...">` |
| `collapse` | Sim | Trocar os 4 `<details>` sem estilo; glossário da ajuda | `<details className="collapse collapse-arrow border border-base-300 bg-base-100"><summary className="collapse-title">` › `div.collapse-content` |
| `tooltip` | Pouco | Só como reforço em botão só de ícone, que já tem `aria-label`. Nunca para informação necessária: não existe hover no celular | `<div className="tooltip" data-tip="Anexar comprovante">` |
| `loading` | Sim | Componente `Loading`, botões enviando | `loading loading-spinner loading-sm` |
| `skeleton` | Opcional | Primeira carga de Caixa e Contribuições | `skeleton h-8 w-full` |
| `progress` | Sim | Execução da verba (gasto / recebido) em Verbas | `<progress className="progress progress-primary" value={gasto} max={recebido} />` com o número em texto ao lado |
| `divider` | Pouco | Separar blocos dentro de um cartão longo (Pessoa: dados × vínculo de sócio) | `divider` |
| `kbd` | Sim | Teclas citadas na ajuda e nas dicas do Caixa | `<kbd className="kbd kbd-sm">Enter</kbd>` |
| `indicator` | Não | A contagem cabe num `badge` ao lado do texto do menu, que é mais simples | — |
| `link` | Sim | Links dentro de texto que não herdam o estilo base (ex.: `AttachmentsCell`) | `link link-primary` |
| `dock` | Não por ora | Menu inferior no celular: são 6 assuntos e o dock comporta 5; reavaliar se o menu no celular continuar ruim depois do passo 3 | — |
| `megamenu` | Não | Esconde as telas num menu suspenso, contra a premissa de "tudo à vista" | — |
| `validator` | Opcional | Campos com formato (e-mail, data) na ficha pública | `input validator` + `p.validator-hint` |
| `floating-label`, `calendar` (cally), `otp`, `swap`, `fab`, `carousel` etc. | Não | Rótulo flutuante some ao digitar; data usa `input type="date"` nativo; o login é por link | — |

## 5. Ícones

O app não tem biblioteca de ícones. Hoje usa caracteres: `✓`, `✕`, `←`, `→`.

| | `lucide-react` | `@iconify/tailwind4` + `@iconify-json/lucide` | `@heroicons/react` |
|---|---|---|---|
| Ícones | Mais de 1.500, traço uniforme | Os mesmos do Lucide (ou qualquer conjunto do Iconify) | 316, em 24 contorno, 24 sólido, 20 e 16 |
| Como entra no código | `import { Plus } from "lucide-react"` → `<Plus className="size-4" />` | Classe CSS: `<span className="icon-[lucide--plus] size-4" />` | `import { PlusIcon } from "@heroicons/react/24/outline"` |
| Bundle | ESM, só entram os ícones importados (SVG inline, menos de 1 KB cada) | Zero JS; o plugin gera CSS (máscara) só para as classes usadas | ESM, só entram os importados |
| Cor | `currentColor` | Cor do texto (máscara) | `currentColor` |
| Acessibilidade | `aria-hidden="true"` por padrão | `<span>` sem semântica; pôr `aria-hidden` à mão | não documenta `aria-hidden`; pôr à mão |
| Erro de digitação no nome | Erro de compilação (`bun run typecheck`) | Ícone some sem aviso | Erro de compilação |
| Encaixe com Tailwind 4 / daisyUI | Bom (classes `size-*`) | Ótimo (`@plugin` no CSS) | Bom |

**Recomendação: `lucide-react`.** Tem o conjunto mais completo para os assuntos do app (`Wallet`, `HandCoins`, `Receipt`, `Users`, `CalendarDays`, `FileText`, `Settings`, `History`, `Paperclip`, `Lock`/`LockOpen` para mês fechado), esconde o ícone do leitor de tela por padrão e um nome errado quebra o typecheck em vez de sumir na tela. O Iconify é a segunda opção, se um dia quisermos ícones sem JS. O Heroicons tem poucos ícones para finanças e calendário.

Instalação (quando o passo 1 do plano for feito): `bun add lucide-react` em `apps/web`. Ao instalar, conferir os nomes da tabela abaixo em lucide.dev/icons: o Lucide renomeia ícones entre versões (ex.: `CircleHelp` virou `CircleQuestionMark`), e o typecheck aponta o que mudou.

Regras de uso:

- **Ícone sempre ao lado de texto visível.** O ícone ajuda a reconhecer; o texto explica. Ex.: `<Plus aria-hidden className="size-4" /> Nova pessoa`.
- Botão só com ícone apenas quando o contexto é óbvio e repetido (fechar, ◀ ▶ do mês, remover anexo), sempre com `aria-label`.
- Tamanho: `size-4` em botões `btn-sm` e no texto, `size-5` no cabeçalho e na gaveta. `strokeWidth` padrão (2).
- Escrever `aria-hidden` mesmo sendo o padrão do Lucide: deixa a intenção clara e protege se o ícone mudar de biblioteca.
- Um ícone por assunto, repetido em todo lugar (aba do menu, atalho do Início, título da tela):

| Assunto / ação | Ícone Lucide |
|---|---|
| Início | `House` |
| Dinheiro / Caixa | `Wallet` |
| Contribuições | `HandCoins` |
| ACI | `Landmark` |
| Verbas | `PiggyBank` |
| Pessoas | `Users` |
| Fichas recebidas | `Inbox` |
| Atividades | `CalendarDays` |
| Relatório anual | `FileText` |
| Configurações | `Settings` |
| Histórico | `History` |
| Ajuda | `CircleQuestionMark` |
| Nova / adicionar | `Plus` |
| Editar | `Pencil` |
| Excluir | `Trash2` |
| Anexo | `Paperclip` |
| Mês fechado / reabrir | `Lock` / `LockOpen` |
| Imprimir | `Printer` |
| Importar | `Upload` |
| Feito / fechar | `Check` / `X` |

## 6. Plano da reforma

Cada passo é pequeno, pode ir num commit próprio e se confere sozinho (typecheck + olhar a tela em 1440 px e 375 px).

1. **Base de tema e ícones.** `bun add lucide-react`; `:root { --root-bg: var(--color-base-200) }`; seletor do `a` base sem `.btn/.tab/.menu a`; `input`, `select`, `textarea` via `@apply input/select/textarea` em `@layer components`. Conferir: fundo cinza até o fim da janela, campos iguais aos de hoje ou melhores, nenhum link-botão sublinhado.
2. **Gaveta da ajuda.** `HelpPanel` → `HelpButton` (seção 3) e remover a coluna do `Shell`. Por enquanto, pôr o `HelpButton` no `OrgHeader`, perto do título. Conferir: abre e fecha com mouse, Esc e clique fora; foco volta ao botão; ocupa a tela toda no celular; o Caixa ganha a largura da coluna.
3. **Moldura.** Unir a barra do app e a linha da sociedade numa `navbar`; abas roláveis no celular; ícones nas abas. Conferir: no celular, a primeira tela mostra o título da página.
4. **Componentes de página.** Criar `PageHeader` (com `HelpButton` dentro, tirando-o do `OrgHeader`), `Field`, `Loading`, `EmptyState` e `StatGrid` (a partir do `Stat` do Início) em `src/components/`. Aplicar primeiro numa tela simples (Parâmetros do ano) para validar.
5. **Telas de formulário.** Parâmetros do ano, Nova pessoa / Pessoa, Nova atividade / Atividade, ficha pública e login: cartão, `fieldset`, duas colunas, dicas. Apagar `formClass` duplicado.
6. **Lista + cadastro.** Contas, Diretoria, Verbas: grade de duas colunas, `table`, `progress` na verba.
7. **Caixa.** `PageHeader` com "Transferir entre contas" e "Fechar mês" como ações; filtros em `join`; `stats`; `table table-sm table-pin-rows`; Transferir e Dividir em `modal`; aviso do saldo inicial em `alert`.
8. **Contribuições.** `stats`; `table-pin-rows table-pin-cols`; Registrar pagamento e detalhe do pagamento em `modal`; situação em `badge`.
9. **Demais telas.** Pessoas (botões, filtro em `join`, `breadcrumbs` no detalhe), Importar (`steps`), Fichas, ACI, Histórico, Relatório (`toggle`; checar a impressão), Início (`list`, `steps`, `stats`), Membro.
10. **Varredura final.** Zerar as cores fixas (`grep` da seção 1), os `<details>` sem `collapse`, os "Carregando…" soltos e os `max-w-*` fora da tabela da seção 2.

## 7. Notas da execução

Ajustes feitos durante a reforma, onde o guia acima não bateu com o comportamento real:

- **`:where()` nos estilos globais.** `input:not([type=checkbox], …) { @apply input w-full; }` tem especificidade maior que `.input-sm`, `.select-sm`, `.btn-error` etc.: os modificadores do daisyUI paravam de funcionar. Todos os seletores globais de `@layer components` em `styles.css` ficam dentro de `:where(...)` (especificidade zero), e qualquer classe na tela vence o padrão.
- **`fieldset` do daisyUI** põe `font-size: 0.75rem`. O `fieldsetClass` (em `components/Field.tsx`) acrescenta `text-base`, e a `legend` também leva `text-base`.
- **`table-pin-cols`** fixa todo `<th>`, inclusive os meses do cabeçalho. Em Contribuições a primeira coluna é fixada à mão (`sticky left-0`), mantendo `<th scope="col">` nos meses.
- **Cabeçalho fixo** (`table-pin-rows`) só funciona com a caixa da tabela rolando na vertical: Caixa e Contribuições usam `max-h-[75vh] overflow-auto`.
- **Filtro de Pessoas:** são 5 opções e um `join` não cabe em 375 px. Ficou um grupo de botões que quebra linha, com `aria-pressed` e o ativo em `btn-primary`.
- **Ficha pública:** `max-w-2xl` em vez de `max-w-md`, porque os campos de pessoa (`PersonFields`) são os mesmos da diretoria, em duas colunas.
- **Registrar pagamento** continua na linha do sócio (abre em `modal`): um botão no cabeçalho precisaria de um seletor de pessoa, que é comportamento novo.
- **Janela de formulário:** `components/FormDialog.tsx` (`modal modal-bottom sm:modal-middle`) serve Transferir, Dividir, Registrar pagamento e o detalhe do pagamento. Como o aviso de erro da página fica atrás da janela, esses formulários mostram o erro dentro dela; ao concluir, a janela fecha e aparece um aviso (`toast`).
- **Moldura:** o `Shell` (`router.tsx`) descobre a sociedade pela rota e envolve tudo no `OrgYearProvider`, para o seletor de ano ficar na `navbar`. `pageClass` (largura e margens do conteúdo) mora em `components/PageHeader.tsx`.
- **Relatório anual:** as tabelas internas do documento continuam com estilo próprio (e `max-w-*`), porque são pensadas para o papel.
- **Âmbar no estilo soft:** o `--color-warning` do tema é claro (80%), e `alert-soft`/`badge-soft` usam essa cor no texto: contraste de ~1,6:1. `styles.css` troca o texto desses dois para `--color-warning-content`, em `@layer utilities`: o daisyUI 5.8 põe as próprias regras numa camada `daisyui`, que vem depois de `components` e venceria a correção.
- **Select do daisyUI 5.8** usa `appearance: base-select` (lista própria, não a do sistema). Abrir a lista leva o foco para uma opção dentro do `<select>`, e isso disparava o `blur` da célula editável do Caixa, que salvava e fechava antes de a lista abrir. `EditableCell` agora ignora o foco que vai para dentro do próprio select, abre a lista no primeiro clique (`showPicker()`) e salva assim que uma opção é escolhida. Teclas Enter/Esc dentro da lista aberta são da lista, não da célula.
- **Categorias** do Caixa aparecem em grupos (`<optgroup>` Entradas / Saídas), sem o prefixo "Entrada:"/"Saída:" no nome.
- **Linhas do Caixa** têm fundo fraco pela direção: `bg-success/8` entrada, `bg-error/8` saída. Terceiros continuam em `bg-base-200`; transferência fica sem cor, porque não é entrada nem saída da sociedade.
- **Ações da linha do Caixa:** Dividir, "Marcar como dinheiro de terceiros" e Excluir ficam num menu "Ações" por linha (a coluna Terceiros saiu). O menu é um `popover` com `anchor-name`/`position-anchor`, como o dropdown do daisyUI 5 por popover: fica por cima da página e não é cortado pela rolagem da tabela. A linha de terceiros continua cinza e ganha o selo "terceiros" na descrição; a marcação só existe no menu, depois de lançado (a linha de inserção não tem o campo). Excluir continua passando pela confirmação.
- **Colunas estreitas do Caixa** (Data, Entrada, Saída, Saldo, Ações) levam `w-px`: ficam do tamanho do conteúdo e a sobra de largura vai para a Descrição. O campo de data da linha nova tem `w-26` (104 px), o mínimo em que a data aparece inteira no Chrome.
- **Dica nos números (`Stat` com `tip`):** ícone (i) ao lado do rótulo, com `tooltip` do daisyUI centrado no rótulo inteiro e aberto acima dele (abaixo cobriria o número; centrado só no ícone, a dica era cortada na borda da tela no celular). Abre no hover, no foco pelo teclado e no toque (o clique alterna `tooltip-open`, porque no celular não há hover); o texto também vai no `aria-label`. O `StatGrid` usa `overflow-visible` para a dica não ser cortada pela rolagem do `stats`. Usado no Caixa em Resultado e Saldo final.
- **Lançamento rápido** (`/sociedades/$orgId/caixa/lancamento-rapido`, `routes/cash-quick.tsx`): tela do celular primeiro, numa coluna `max-w-md`. Entrada/Saída em dois botões grandes (`aria-pressed`, verde/vermelho), valor em `input-lg`, categorias só da direção escolhida, Pessoa/Atividade/Verba em `collapse` "Mais detalhes (opcional)". Depois de lançar, confirmação com "Anexar foto do comprovante" (`AttachmentsCell` com `prominent`), "Lançar outro" e "Ver no Caixa". Atalho como ação principal no cabeçalho do Início (no celular, os cartões de atalho ficam depois das pendências) e como primeiro cartão de "O que você quer fazer?".
- **Abas do menu:** o `Link` do TanStack marca `aria-current="page"` em toda rota "pai", e o daisyUI pinta `.tab[aria-current=page]` como ativa. Sem `activeOptions={{ exact: true }}`, o Início ficava ativo em todas as telas.
- **`alert` com vários blocos** (título, parágrafos, campo): o daisyUI põe os filhos do `alert` lado a lado (`grid-auto-flow: column`), e `grid-cols-1` não desfaz isso, porque as colunas extras são implícitas. Usar `grid-flow-row grid-cols-1 items-start`. Na ACI, o aviso de "Usar outro valor" sobrepunha o texto por isso.
- **ACI:** padrão "Detalhe". Números (valor por sócio, sócios ativos, contribuintes, saldo) em `stats` no topo; simulação em `lg:col-span-2`; cartão "Pagamento" ao lado, com total, conta e o botão. "Usar outro valor" virou `toggle`, para não parecer mais uma opção da base de cálculo.
- **Texto longo em `<select>`:** com `appearance: base-select`, o texto da opção escolhida não é cortado e passa por baixo da seta. Nos campos com nomes longos (pessoa, atividade, verba), o primeiro filho do `<select>` é `{selectedValue}` (`components/Field.tsx`), que põe um `<selectedcontent>` e o daisyUI corta com "…". O `EditableCell` ficou de fora, por causa da lógica de foco.
- **Caixa de marcar** usa `--radius-selector: 0.25rem`: com o raio do tema (0.5rem) num quadrado de 20 px, ela fica redonda e parece um botão de opção.
- **`steps` do daisyUI** só para passos de uma linha (Primeiros passos do Início): ele centraliza o número na altura do bloco e iguala a altura de todos os passos. Passos com texto e campos (Importar) são cartões numerados com `badge`.
- **Topo em uma linha** (também no celular): nome da sociedade (cortado com "…" se não couber), ano e o botão da conta (ícone; o login aparece a partir de `md`). "Trocar de sociedade", "Trocar senha" e "Sair" ficam no menu da conta, um `popover` como o menu "Ações" do Caixa (fecha com Esc e clique fora). O nome do app só aparece dentro de uma sociedade a partir de `md`.
