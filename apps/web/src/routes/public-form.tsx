import { registrationSchema } from "@sm/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { api } from "../api";
import { emptyForm, PersonFields, toInput } from "./person";

const publicErrors: Record<string, string> = {
  form_closed: "Este link de ficha não está mais ativo. Peça um link novo à diretoria.",
  too_many_requests: "Muitos envios em pouco tempo. Tente de novo em alguns minutos.",
};

// Página pública, sem login: a própria pessoa preenche a ficha e a diretoria aprova depois.
export function PublicFormPage() {
  const { token } = useParams({ from: "/ficha/$token" });
  const [form, setForm] = useState(emptyForm);
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const info = useQuery({
    queryKey: ["public-form", token],
    retry: false,
    queryFn: async () => {
      const res = await api.public.forms[":token"].$get({ param: { token } });
      if (!res.ok) throw new Error(publicErrors.form_closed);
      return res.json();
    },
  });

  const send = useMutation({
    mutationFn: async (json: object) => {
      const res = await fetch(`/api/public/forms/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(json),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(publicErrors[body.error ?? ""] ?? "Não foi possível enviar. Confira os dados e tente de novo.");
      }
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = registrationSchema.safeParse({ ...(toInput(form) as object), consent: consent || undefined, website: website || undefined });
    if (!parsed.success) return setErrors(parsed.error.issues.map((i) => (i.path[0] === "consent" ? "Marque a autorização de uso dos dados." : i.message)));
    setErrors([]);
    send.mutate(parsed.data);
  }

  if (info.isPending) return <main><p>Carregando…</p></main>;
  if (info.isError) return <main><h1>Ficha cadastral</h1><p role="alert">{info.error.message}</p></main>;

  if (send.isSuccess) {
    return (
      <main>
        <h1>Ficha enviada</h1>
        <p>Obrigado! A diretoria da {info.data.organizationName} vai conferir seus dados e atualizar o cadastro.</p>
      </main>
    );
  }

  return (
    <main>
      <h1>Ficha cadastral · {info.data.organizationName}</h1>
      <p className="max-w-xl">
        Preencha seus dados para o cadastro de sócios. Só o nome é obrigatório, mas quanto mais completo, melhor para a estatística anual da sociedade.
      </p>
      <form onSubmit={submit} className="grid max-w-sm gap-1 [&>button]:mt-4 [&>button]:justify-self-start">
        <PersonFields form={form} setForm={setForm} />

        {/* Campo isca para robôs: invisível e fora da ordem de tabulação. */}
        <div aria-hidden="true" className="absolute -left-[9999px]">
          <label htmlFor="website">Site</label>
          <input id="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>

        <label className="mt-4 flex items-start gap-2 font-normal">
          <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>
            Autorizo a diretoria da {info.data.organizationName} a usar estes dados para o cadastro de sócios e para a estatística anual. Os dados ficam visíveis só
            para a diretoria.
          </span>
        </label>

        <button type="submit" disabled={send.isPending}>{send.isPending ? "Enviando…" : "Enviar ficha"}</button>
        {errors.length > 0 && (
          <ul role="alert" className="mt-2 list-disc pl-5">
            {errors.map((m) => <li key={m}>{m}</li>)}
          </ul>
        )}
        {send.isError && <p role="alert">{send.error.message}</p>}
      </form>
    </main>
  );
}
