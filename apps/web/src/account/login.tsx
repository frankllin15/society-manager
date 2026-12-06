import { Link, useNavigate } from "@tanstack/react-router";
import { Mail } from "lucide-react";
import { type FormEvent, useState } from "react";
import { authClient } from "../app/auth-client";
import { Field } from "../components/Field";
import { HelpButton } from "../components/HelpButton";
import { PasswordInput } from "./PasswordInput";

type Mode = "password" | "link";

export function LoginPage() {
  const [mode, setMode] = useState<Mode>("password");

  return (
    <main className="card card-border mx-auto max-w-md bg-base-100">
      <div className="card-body gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="mb-0">Entrar</h1>
          <HelpButton />
        </div>
        {mode === "password" ? (
          <PasswordForm onLink={() => setMode("link")} />
        ) : (
          <LinkForm onPassword={() => setMode("password")} />
        )}
      </div>
    </main>
  );
}

function PasswordForm({ onLink }: { onLink: () => void }) {
  const navigate = useNavigate();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    const value = login.trim();
    // Com "@" é e-mail; sem, é o login gerado pela diretoria (ex.: ana.souza).
    const { error } = value.includes("@")
      ? await authClient.signIn.email({ email: value, password })
      : await authClient.signIn.username({ username: value, password });
    setSending(false);
    if (error) {
      return setError(
        error.status === 429
          ? "Muitas tentativas seguidas. Espere um minuto e tente de novo."
          : "Login ou senha incorretos. Se a senha for a provisória, ela vale 7 dias: depois disso, peça uma nova à diretoria.",
      );
    }
    await navigate({ to: "/" });
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-base-content/70">Use o login e a senha que a diretoria enviou, ou o seu e-mail.</p>
      <Field id="login" label="Login ou e-mail" hint="Ex.: ana.souza">
        <input
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={login}
          onChange={(e) => setLogin(e.target.value)}
        />
      </Field>
      <PasswordInput
        id="password"
        label="Senha"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
      {error && (
        <p role="alert" className="alert alert-error alert-soft">
          {error}
        </p>
      )}
      <div className="card-actions justify-end">
        <button type="submit" disabled={sending}>
          {sending ? "Entrando…" : "Entrar"}
        </button>
      </div>
      <div className="divider my-0 text-sm text-base-content/70">ou</div>
      <button type="button" className="btn-ghost" onClick={onLink}>
        <Mail aria-hidden className="size-4" /> Receber link de acesso no e-mail
      </button>
      <p className="text-sm text-base-content/70">
        <strong>Esqueceu a senha?</strong> Receba o link no e-mail e, já dentro, crie uma senha nova em "Trocar senha"
        (no menu da conta, no topo). Sem e-mail cadastrado, peça à diretoria uma senha nova.
      </p>
      <p className="text-sm text-base-content/70">
        <strong>Sua sociedade ainda não usa o sistema?</strong> <Link to="/criar-sociedade">Crie a sociedade</Link> e
        entre como presidente.
      </p>
    </form>
  );
}

type LinkStatus =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent"; email: string }
  | { kind: "error"; message: string };

function LinkForm({ onPassword }: { onPassword: () => void }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<LinkStatus>({ kind: "idle" });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setStatus({ kind: "sending" });
    const { error } = await authClient.signIn.magicLink({ email, callbackURL: "/" });
    setStatus(
      error ? { kind: "error", message: error.message ?? "Não foi possível enviar o link." } : { kind: "sent", email },
    );
  }

  if (status.kind === "sent") {
    return (
      <div className="grid gap-4">
        <p role="status" className="alert alert-success alert-soft">
          Enviamos um link de acesso para {status.email}. Abra o e-mail e clique no link.
        </p>
        <button type="button" className="btn-ghost justify-self-start" onClick={onPassword}>
          Voltar para login e senha
        </button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-base-content/70">Sem senha: digite seu e-mail e você recebe um link para entrar.</p>
      <Field id="email" label="E-mail">
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      {status.kind === "error" && (
        <p role="alert" className="alert alert-error alert-soft">
          {status.message}
        </p>
      )}
      <div className="card-actions items-center justify-between">
        <button type="button" className="btn-ghost" onClick={onPassword}>
          Entrar com login e senha
        </button>
        <button type="submit" disabled={status.kind === "sending"}>
          {status.kind === "sending" ? "Enviando…" : "Enviar link de acesso"}
        </button>
      </div>
    </form>
  );
}
