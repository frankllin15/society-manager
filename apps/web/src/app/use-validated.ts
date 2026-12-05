import { useState } from "react";

type Schema<T> = {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
};

/** Confere o formulário no schema do shared antes de enviar: guarda as mensagens para FormErrors e devolve os dados ou null. */
export function useValidated<T>(schema: Schema<T>, input: () => unknown) {
  const [errors, setErrors] = useState<string[]>([]);
  const validate = (): T | null => {
    const parsed = schema.safeParse(input());
    setErrors(parsed.success ? [] : parsed.error.issues.map((i) => i.message));
    return parsed.success ? parsed.data : null;
  };
  return { errors, validate };
}
