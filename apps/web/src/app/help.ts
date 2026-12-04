// Premissa do produto: toda tela explica a si mesma, sem depender de outra pessoa.
export interface HelpTopic {
  title: string;
  /** O que esta tela resolve, em uma ou duas frases. */
  purpose: string;
  /** Passo a passo das tarefas mais comuns. */
  steps?: string[];
  /** Termos do processo explicados (ex.: "ACI", "sócio cooperador"). */
  glossary?: Record<string, string>;
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    help?: HelpTopic;
    /** Tela cheia, sem a faixa do topo (votação no celular e telão). */
    bare?: boolean;
  }
}
