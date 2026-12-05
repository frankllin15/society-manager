import { attachmentLinkSchema, attachmentMaxBytes, attachmentTypes, refusalMessage } from "@sm/shared";
import { useMutation } from "@tanstack/react-query";
import { Link2, Paperclip, X } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { api, apiError, ok } from "../app/api";
import { useAction } from "../app/use-action";
import { useFeedback } from "../components/Feedback";
import { Field } from "../components/Field";
import { FormDialog } from "../components/FormDialog";

type Attachment = { id: string; fileName: string; provider: string };

// Comprovantes de um lançamento: abrir, anexar (no celular abre a câmera) e remover.
export function AttachmentsCell(props: {
  orgId: string;
  entryId: string;
  description: string;
  attachments: Attachment[];
  /** Depois de anexar ou remover (os dados já recarregam sozinhos). */
  onChange?: () => void;
  onError: (message: string) => void;
  /** Botão grande em vez de link (lançamento rápido, no celular). */
  prominent?: boolean;
}) {
  const { orgId, entryId, description, attachments, onChange, onError, prominent } = props;
  const act = useAction((message) => (message ? onError(message) : onChange?.()));
  const { toast } = useFeedback();
  const inputId = useId();
  const [linking, setLinking] = useState(false);

  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > attachmentMaxBytes) throw new Error(refusalMessage({ error: "attachment_too_large" }));
      const form = new FormData();
      form.set("entryId", entryId);
      form.set("file", file);
      const res = await fetch(`/api/orgs/${orgId}/attachments`, { method: "POST", body: form });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: () => {
      toast("Comprovante anexado.");
      onChange?.();
    },
    onError: (e: Error) => onError(e.message),
  });

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1">
      {attachments.map((a) => (
        <span key={a.id} className="inline-flex items-center gap-1">
          <a
            href={`/api/orgs/${orgId}/attachments/${a.id}`}
            target="_blank"
            rel="noopener noreferrer"
            title={a.fileName}
            className="max-w-32 truncate"
          >
            {a.fileName}
          </a>
          <button
            type="button"
            data-bare
            className="cursor-pointer border-0 bg-transparent px-1 py-0 text-base-content/70 hover:text-error"
            aria-label={`Remover comprovante ${a.fileName} de ${description}`}
            onClick={() =>
              act.run({
                call: () => api.orgs[":orgId"].attachments[":id"].$delete({ param: { orgId, id: a.id } }),
                ok: "Comprovante removido.",
                confirm: {
                  message: `Remover o comprovante "${a.fileName}"?`,
                  confirmLabel: "Remover comprovante",
                  danger: true,
                },
              })
            }
          >
            <X aria-hidden className="size-4" />
          </button>
        </span>
      ))}
      <label
        htmlFor={inputId}
        className={
          prominent ? "btn btn-block mt-0" : "link link-primary mt-0 inline-flex items-center gap-1 text-sm font-normal"
        }
      >
        <Paperclip aria-hidden className="size-4" />
        {upload.isPending ? "Enviando…" : prominent ? "Anexar foto do comprovante" : "Anexar"}
        <span className="sr-only"> comprovante de {description}</span>
      </label>
      {prominent ? (
        <button type="button" data-bare className="btn btn-ghost btn-block mt-0" onClick={() => setLinking(true)}>
          <Link2 aria-hidden className="size-4" /> Colar link do comprovante
        </button>
      ) : (
        // Só ícone na célula: o texto dobraria a altura de cada linha do Caixa.
        <span className="tooltip" data-tip="Colar link do comprovante">
          <button
            type="button"
            data-bare
            className="cursor-pointer border-0 bg-transparent px-1 py-0 text-primary"
            aria-label={`Colar link de comprovante de ${description}`}
            onClick={() => setLinking(true)}
          >
            <Link2 aria-hidden className="size-4" />
          </button>
        </span>
      )}
      <input
        id={inputId}
        type="file"
        accept={attachmentTypes.join(",")}
        className="sr-only"
        disabled={upload.isPending}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload.mutate(file);
        }}
      />
      <FormDialog title="Colar link do comprovante" open={linking} onClose={() => setLinking(false)}>
        <LinkForm
          orgId={orgId}
          entryId={entryId}
          onDone={() => {
            setLinking(false);
            toast("Comprovante anexado.");
            onChange?.();
          }}
        />
      </FormDialog>
    </div>
  );
}

// Comprovante que já está em outro lugar (ex.: pasta do Drive dos anos anteriores).
function LinkForm(props: { orgId: string; entryId: string; onDone: () => void }) {
  const { orgId, entryId, onDone } = props;
  const [draft, setDraft] = useState({ url: "", fileName: "" });
  // O erro aparece dentro da janela: o aviso da página fica escondido atrás dela.
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async (json: ReturnType<typeof attachmentLinkSchema.parse>) => {
      await ok(api.orgs[":orgId"].attachments.link.$post({ param: { orgId }, json }));
    },
    onSuccess: onDone,
    onError: (e: Error) => setError(e.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = attachmentLinkSchema.safeParse({ entryId, url: draft.url.trim(), fileName: draft.fileName });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
    setError(null);
    save.mutate(parsed.data);
  }

  // noValidate: a mensagem do schema (em português, igual à da API) no lugar da do navegador.
  return (
    <form onSubmit={submit} noValidate className="grid gap-3">
      <Field
        id={`link-url-${entryId}`}
        label="Link"
        hint="Começa com https://. Confira se o link abre para quem não é dono do arquivo."
      >
        <input
          type="url"
          inputMode="url"
          placeholder="https://drive.google.com/…"
          value={draft.url}
          onChange={(e) => setDraft({ ...draft, url: e.target.value })}
        />
      </Field>
      <Field id={`link-name-${entryId}`} label="Nome do comprovante" hint="Ex.: nota fiscal do bolo">
        <input
          value={draft.fileName}
          maxLength={120}
          onChange={(e) => setDraft({ ...draft, fileName: e.target.value })}
        />
      </Field>
      {error && (
        <p role="alert" className="alert alert-error alert-soft">
          {error}
        </p>
      )}
      <div className="modal-action mt-2">
        <button type="submit" disabled={save.isPending}>
          {save.isPending ? "Salvando…" : "Anexar link"}
        </button>
      </div>
    </form>
  );
}
