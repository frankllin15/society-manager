import { useState, type FormEvent } from "react";
import { authClient } from "../auth-client";
import { Field } from "../components/Field";
import { HelpButton } from "../components/HelpButton";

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

  return (
    <main className="card card-border mx-auto max-w-md bg-base-100">
      <div className="card-body gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="mb-0">{status.kind === "sent" ? "Confira seu e-mail" : "Entrar"}</h1>
          <HelpButton />
        </div>
        {status.kind === "sent" ? (
          <p>Enviamos um link de acesso para <strong>{status.email}</strong>.</p>
        ) : (
          <form onSubmit={submit} className="grid gap-4">
            <p className="text-base-content/70">Sem senha: digite seu e-mail e você recebe um link para entrar.</p>
            <Field id="email" label="E-mail">
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {status.kind === "error" && <p role="alert" className="alert alert-error alert-soft">{status.message}</p>}
            <div className="card-actions justify-end">
              <button type="submit" disabled={status.kind === "sending"}>
                {status.kind === "sending" ? "Enviando…" : "Enviar link de acesso"}
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
