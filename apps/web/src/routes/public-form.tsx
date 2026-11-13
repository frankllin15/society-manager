import { registrationSchema } from "@sm/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { api } from "../api";
import { FormErrors, fieldsetClass } from "../components/Field";
import { HelpButton } from "../components/HelpButton";
import { Loading } from "../components/Loading";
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

  if (info.isPending) return <main><Loading /></main>;

  return (
    <main className="card card-border mx-auto max-w-2xl bg-base-100">
      <div className="card-body gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="mb-0">
            {info.isError ? "Ficha cadastral" : send.isSuccess ? "Ficha enviada" : `Ficha cadastral · ${info.data.organizationName}`}
          </h1>
          <HelpButton />
        </div>
        {info.isError ? (
          <p role="alert" className="alert alert-error alert-soft">{info.error.message}</p>
        ) : send.isSuccess ? (
          <p>Obrigado! A diretoria da {info.data.organizationName} vai conferir seus dados e atualizar o cadastro.</p>
        ) : (
          <form onSubmit={submit} className="grid gap-4">
            <p className="text-base-content/70">
              Preencha seus dados para o cadastro de sócios. Só o nome é obrigatório, mas quanto mais completo, melhor para a estatística anual da sociedade.
            </p>
            <fieldset className={fieldsetClass}>
              <legend className="fieldset-legend text-base">Seus dados</legend>
              <PersonFields form={form} setForm={setForm} />
            </fieldset>

            {/* Campo isca para robôs: invisível e fora da ordem de tabulação. */}
            <div aria-hidden="true" className="absolute -left-[9999px]">
              <label htmlFor="website">Site</label>
              <input id="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>

            <label className="mt-0 flex items-start gap-2 font-normal">
              <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                Autorizo a diretoria da {info.data.organizationName} a usar estes dados para o cadastro de sócios e para a estatística anual. Os dados ficam
                visíveis só para a diretoria.
              </span>
            </label>

            <FormErrors messages={errors} />
            {send.isError && <p role="alert" className="alert alert-error alert-soft">{send.error.message}</p>}
            <div className="card-actions justify-end">
              <button type="submit" disabled={send.isPending}>{send.isPending ? "Enviando…" : "Enviar ficha"}</button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
