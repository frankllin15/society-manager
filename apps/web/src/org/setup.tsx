import { orgSetupSchema } from "@sm/shared";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { PasswordInput } from "../account/PasswordInput";
import { apiError } from "../app/api";
import { authClient } from "../app/auth-client";
import { Field, FormErrors, fieldsetClass } from "../components/Field";
import { HelpButton } from "../components/HelpButton";
import { Loading } from "../components/Loading";

// Mesma sugestão de login da API: primeiro e último nome, sem acento.
const suggestLogin = (name: string) => {
  const parts = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((p) => p && !["da", "de", "do", "das", "dos", "e"].includes(p));
  return parts.length > 1 ? `${parts[0]}.${parts.at(-1)}` : (parts[0] ?? "");
};

/** Criar a sociedade pelo link de uso único: a sociedade, a conta de quem abriu e o cargo de presidente. */
export function OrgSetupPage() {
  const { token } = useParams({ from: "/criar-sociedade/$token" });
  const navigate = useNavigate();
  const [form, setForm] = useState({
    organizationName: "",
    fullName: "",
    username: "",
    email: "",
    password: "",
    repeat: "",
  });
  const [loginTouched, setLoginTouched] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const invite = useQuery({
    queryKey: ["org-setup", token],
    retry: false,
    queryFn: async () => {
      const res = await fetch(`/api/public/org-setup/${token}`);
      return res.ok;
    },
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (form.password !== form.repeat) return setErrors(["As duas senhas não são iguais. Digite de novo."]);
    const { repeat: _r, ...input } = form;
    const parsed = orgSetupSchema.safeParse(input);
    if (!parsed.success) return setErrors(parsed.error.issues.map((i) => i.message));
    setErrors([]);
    setSending(true);
    const res = await fetch(`/api/public/org-setup/${token}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
    if (!res.ok) {
      setSending(false);
      return setErrors([(await apiError(res)).message]);
    }
    const created = (await res.json()) as { organizationId: string; username: string };
    // Já entra com a senha que acabou de criar e cai nos primeiros passos da sociedade.
    await authClient.signIn.username({ username: created.username, password: parsed.data.password });
    await navigate({ to: "/sociedades/$orgId", params: { orgId: created.organizationId } });
  }

  if (invite.isPending)
    return (
      <main className="mx-auto max-w-2xl">
        <Loading />
      </main>
    );
  if (!invite.data) {
    return (
      <main className="card card-border mx-auto max-w-md bg-base-100">
        <div className="card-body gap-2">
          <h1 className="mb-0">Link inválido</h1>
          <p>Este link de criação de sociedade já foi usado ou venceu. Peça um novo a quem enviou.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="card card-border mx-auto max-w-2xl bg-base-100">
      <form onSubmit={submit} className="card-body gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="mb-0">Criar a sociedade</h1>
          <HelpButton />
        </div>
        <p className="text-base-content/70">
          Cadastre a sociedade e o seu acesso. Você entra como presidente; depois dá acesso ao restante da diretoria.
        </p>
        <fieldset className={fieldsetClass}>
          <legend className="fieldset-legend text-base">Sociedade</legend>
          <Field
            id="org-name"
            label="Nome da sociedade"
            hint="Ex.: UMP da Igreja Presbiteriana de Natal"
            className="md:col-span-2"
          >
            <input value={form.organizationName} onChange={(e) => set("organizationName")(e.target.value)} />
          </Field>
        </fieldset>
        <fieldset className={fieldsetClass}>
          <legend className="fieldset-legend text-base">Seu acesso</legend>
          <Field id="setup-name" label="Seu nome completo" className="md:col-span-2">
            <input
              value={form.fullName}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  fullName: e.target.value,
                  username: loginTouched ? f.username : suggestLogin(e.target.value),
                }))
              }
            />
          </Field>
          <Field id="setup-login" label="Login" hint="É o que você vai digitar para entrar. Ex.: ana.souza">
            <input
              autoCapitalize="none"
              spellCheck={false}
              value={form.username}
              onChange={(e) => {
                setLoginTouched(true);
                set("username")(e.target.value);
              }}
            />
          </Field>
          <Field
            id="setup-email"
            label="E-mail (opcional)"
            hint="Com e-mail, dá para entrar pelo link se esquecer a senha."
          >
            <input
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(e) => set("email")(e.target.value)}
            />
          </Field>
          <PasswordInput
            id="setup-password"
            label="Senha"
            hint="Pelo menos 8 caracteres."
            value={form.password}
            onChange={set("password")}
            autoComplete="new-password"
          />
          <PasswordInput
            id="setup-repeat"
            label="Repita a senha"
            value={form.repeat}
            onChange={set("repeat")}
            autoComplete="new-password"
          />
        </fieldset>
        <FormErrors messages={errors} />
        <div className="card-actions justify-end">
          <button type="submit" disabled={sending}>
            {sending ? "Criando…" : "Criar sociedade"}
          </button>
        </div>
      </form>
    </main>
  );
}
