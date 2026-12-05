// Peças de validação usadas pelos schemas de vários assuntos (não saem pelo index).
import { z } from "zod";

export const cents = z.number().int("Valor em centavos deve ser inteiro");

export const isoDate = z.iso.date("Data inválida");
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();

export const optionalLongText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();
