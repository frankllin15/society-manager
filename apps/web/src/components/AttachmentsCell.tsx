import { attachmentMaxBytes, attachmentTypes } from "@sm/shared";
import { useMutation } from "@tanstack/react-query";
import { Paperclip, X } from "lucide-react";
import { useId } from "react";
import { api, apiError } from "../api";
import { useFeedback } from "./Feedback";

type Attachment = { id: string; fileName: string; provider: string };

const uploadErrors: Record<string, string> = {
  attachment_type: "Envie uma foto (JPG, PNG, WEBP, HEIC) ou um PDF.",
  attachment_too_large: "O arquivo passa de 10 MB.",
};

// Comprovantes de um lançamento: abrir, anexar (no celular abre a câmera) e remover.
export function AttachmentsCell(props: {
  orgId: string;
  transactionId: string;
  description: string;
  attachments: Attachment[];
  onChange: () => Promise<unknown>;
  onError: (message: string) => void;
  /** Botão grande em vez de link (lançamento rápido, no celular). */
  prominent?: boolean;
}) {
  const { orgId, transactionId, description, attachments, onChange, onError, prominent } = props;
  const { confirm: ask, toast } = useFeedback();
  const inputId = useId();

  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > attachmentMaxBytes) throw new Error(uploadErrors.attachment_too_large);
      const form = new FormData();
      form.set("transactionId", transactionId);
      form.set("file", file);
      const res = await fetch(`/api/orgs/${orgId}/attachments`, { method: "POST", body: form });
      if (!res.ok) {
        const body = (await res.clone().json().catch(() => ({}))) as { error?: string };
        throw body.error && uploadErrors[body.error] ? new Error(uploadErrors[body.error]) : await apiError(res);
      }
    },
    onSuccess: () => {
      toast("Comprovante anexado.");
      return onChange();
    },
    onError: (e: Error) => onError(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.orgs[":orgId"].attachments[":id"].$delete({ param: { orgId, id } });
      if (!res.ok) throw await apiError(res);
    },
    onSuccess: () => {
      toast("Comprovante removido.");
      return onChange();
    },
    onError: (e: Error) => onError(e.message),
  });

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1">
      {attachments.map((a) => (
        <span key={a.id} className="inline-flex items-center gap-1">
          <a href={`/api/orgs/${orgId}/attachments/${a.id}`} target="_blank" rel="noopener noreferrer" title={a.fileName} className="max-w-32 truncate">
            {a.fileName}
          </a>
          <button
            type="button"
            data-bare
            className="cursor-pointer border-0 bg-transparent px-1 py-0 text-base-content/70 hover:text-error"
            aria-label={`Remover comprovante ${a.fileName} de ${description}`}
            onClick={() => void ask({ message: `Remover o comprovante "${a.fileName}"?`, confirmLabel: "Remover comprovante", danger: true }).then((ok) => ok && remove.mutate(a.id))}
          >
            <X aria-hidden className="size-4" />
          </button>
        </span>
      ))}
      <label htmlFor={inputId} className={prominent ? "btn btn-block mt-0" : "link link-primary mt-0 inline-flex items-center gap-1 text-sm font-normal"}>
        <Paperclip aria-hidden className="size-4" />
        {upload.isPending ? "Enviando…" : prominent ? "Anexar foto do comprovante" : "Anexar"}
        <span className="sr-only"> comprovante de {description}</span>
      </label>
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
    </div>
  );
}
