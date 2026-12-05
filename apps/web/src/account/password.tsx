import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { apiError, ok } from "../app/api";
import { authClient } from "../app/auth-client";
import { useFeedback } from "../components/Feedback";
import { HelpButton } from "../components/HelpButton";
import { Loading } from "../components/Loading";
import { PasswordInput } from "./PasswordInput";

/**
 * Três casos: primeiro acesso (depois da senha provisória), conta que só entrava pelo link no e-mail
 * (cria a primeira senha) e "Trocar minha senha" (pede a atual).
 */
export function PasswordPage() {
  const session = authClient.useSession();
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const firstAccess = !!session.data?.user.mustChangePassword;

  const status = useQuery({
    queryKey: ["me", "password"],
    queryFn: async () => {
      return (await ok(fetch("/api/me/password"))) as { hasPassword: boolean; needsCurrent: boolean };
    },
  });
  const askCurrent = !firstAccess && !!status.data?.needsCurrent;
  const creating = firstAccess || status.data?.hasPassword === false;
  // Entrou pelo link no e-mail há pouco (esqueci a senha): troca sem a senha anterior.
  const resetByLink = !firstAccess && !creating && !askCurrent;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next !== repeat) return setError("As duas senhas novas não são iguais. Digite de novo.");
    setSending(true);
    setError(null);
    const res = await fetch("/api/me/password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ newPassword: next, ...(askCurrent ? { currentPassword: current } : {}) }),
    });
    setSending(false);
    if (!res.ok) return setError((await apiError(res)).message);
    // Atualiza a sessão: a marca de senha provisória sai e as telas liberam.
    await session.refetch();
    await status.refetch();
    toast(
      firstAccess
        ? "Senha criada. Bem-vindo(a)!"
        : creating
          ? "Senha criada. Agora você também entra com e-mail e senha."
          : "Senha trocada.",
    );
    await navigate({ to: "/" });
  }

  if (status.isPending)
    return (
      <main className="mx-auto max-w-md">
        <Loading />
      </main>
    );

  return (
    <main className="card card-border mx-auto max-w-md bg-base-100">
      <form onSubmit={submit} className="card-body gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="mb-0">
            {creating ? "Crie sua senha" : resetByLink ? "Crie uma senha nova" : "Trocar minha senha"}
          </h1>
          <HelpButton />
        </div>
        <p className="text-base-content/70">
          {firstAccess
            ? "Você entrou com a senha provisória enviada pela diretoria. Agora crie a sua: só você vai saber."
            : creating
              ? "Você ainda não tem senha: até agora entrava pelo link no e-mail. Crie uma para entrar também com e-mail e senha."
              : resetByLink
                ? "Você entrou pelo link no e-mail, então não precisa da senha anterior. Escolha a nova (vale por 30 minutos depois de entrar)."
                : "Para trocar, confirme a senha atual e escolha a nova. Esqueceu a senha atual? Saia, entre pelo link no e-mail e volte aqui."}
        </p>
        {askCurrent && (
          <PasswordInput
            id="current-password"
            label="Senha atual"
            value={current}
            onChange={setCurrent}
            autoComplete="current-password"
          />
        )}
        <PasswordInput
          id="new-password"
          label="Senha nova"
          hint="Pelo menos 8 caracteres. Uma frase curta é fácil de lembrar, ex.: minha ump querida."
          value={next}
          onChange={setNext}
          autoComplete="new-password"
        />
        <PasswordInput
          id="repeat-password"
          label="Repita a senha nova"
          value={repeat}
          onChange={setRepeat}
          autoComplete="new-password"
        />
        {error && (
          <p role="alert" className="alert alert-error alert-soft">
            {error}
          </p>
        )}
        <div className="card-actions justify-end">
          <button type="submit" disabled={sending}>
            {sending ? "Salvando…" : creating || resetByLink ? "Criar senha" : "Trocar senha"}
          </button>
        </div>
      </form>
    </main>
  );
}
