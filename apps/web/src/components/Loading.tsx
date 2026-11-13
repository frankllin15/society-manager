/** O texto fica junto do ícone: serve ao leitor de tela e a quem não reconhece o ícone. */
export function Loading() {
  return (
    <p role="status" className="flex items-center gap-2 text-base-content/70">
      <span className="loading loading-spinner loading-sm" aria-hidden="true" />
      Carregando…
    </p>
  );
}
