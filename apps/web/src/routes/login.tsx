import { useState, type FormEvent } from "react";
import { authClient } from "../auth-client";

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; email: string } | { kind: "error"; message: string };

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setStatus({ kind: "sending" });
    const { error } = await authClient.signIn.magicLink({ email, callbackURL: "/" });
    setStatus(error ? { kind: "error", message: error.message ?? "Não foi possível enviar o link." } : { kind: "sent", email });
  }

  if (status.kind === "sent") {
    return (
      <main>
        <h1>Confira seu e-mail</h1>
        <p>Enviamos um link de acesso para <strong>{status.email}</strong>.</p>
      </main>
    );
  }

  return (
    <main>
      <h1>Entrar</h1>
      <form onSubmit={submit}>
        <label htmlFor="email">E-mail</label>
        <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button type="submit" disabled={status.kind === "sending"}>
          {status.kind === "sending" ? "Enviando…" : "Enviar link de acesso"}
        </button>
        {status.kind === "error" && <p role="alert">{status.message}</p>}
      </form>
    </main>
  );
}
