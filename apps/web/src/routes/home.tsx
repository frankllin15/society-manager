import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { authClient } from "../auth-client";

const roleLabels: Record<string, string> = {
  president: "Presidente",
  vice_president: "Vice-presidente",
  first_secretary: "1º Secretário",
  second_secretary: "2º Secretário",
  treasurer: "Tesoureiro",
};

export function HomePage() {
  const session = authClient.useSession();
  const mandates = useQuery({
    queryKey: ["me", "mandates"],
    queryFn: async () => {
      const res = await api.me.mandates.$get();
      if (!res.ok) throw new Error("Não foi possível carregar seus mandatos.");
      return res.json();
    },
  });

  return (
    <main>
      <h1>Gestão da Sociedade</h1>
      <p>Olá, {session.data?.user.email}.</p>
      <h2>Seus mandatos</h2>
      {mandates.isPending && <p>Carregando…</p>}
      {mandates.isError && <p role="alert">{mandates.error.message}</p>}
      {mandates.data?.length === 0 && (
        <p>Você ainda não tem mandato em nenhuma sociedade. Peça ao presidente para incluir você na diretoria.</p>
      )}
      <ul>
        {mandates.data?.map((m) => (
          <li key={`${m.organizationId}-${m.year}`}>
            {m.organizationName}: {roleLabels[m.role] ?? m.role} ({m.year})
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => authClient.signOut().then(() => window.location.assign("/login"))}>
        Sair
      </button>
    </main>
  );
}
