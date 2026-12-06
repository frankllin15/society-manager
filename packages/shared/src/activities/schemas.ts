import { z } from "zod";
import { isoDate, optionalLongText } from "../fields";

// Formato da entrada: valida o formulário no front e a requisição na API.

export const attendanceRoles = ["participant", "speaker", "organizer"] as const;
export type AttendanceRole = (typeof attendanceRoles)[number];
export const attendanceRoleLabels: Record<AttendanceRole, string> = {
  participant: "Participante",
  speaker: "Ministrou / conduziu",
  organizer: "Organizou",
};

/** Atividade da sociedade: o que foi planejado e, depois, o que aconteceu. */
export const activitySchema = z
  .object({
    title: z.string().trim().min(3, "Dê um nome para a atividade").max(120),
    startDate: isoDate,
    endDate: isoDate.nullable().optional(),
    startTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido (ex.: 19:30)")
      .nullable()
      .optional(),
    location: optionalLongText(120),
    emphasis: optionalLongText(120),
    partners: optionalLongText(200),
    description: optionalLongText(5_000),
    recurring: z.boolean().optional(),
  })
  .refine((a) => !a.endDate || a.endDate >= a.startDate, {
    message: "A data de término não pode ser antes do início",
    path: ["endDate"],
  });
export type ActivityInput = z.infer<typeof activitySchema>;

/** Presença: substitui a lista inteira de uma vez. */
export const attendanceSchema = z.object({
  attendees: z.array(z.object({ personId: z.uuid(), role: z.enum(attendanceRoles) })).max(500),
  guestsCount: z.number().int().min(0, "Não pode ser negativo").max(10_000),
});
export type AttendanceInput = z.infer<typeof attendanceSchema>;

/** Encontros da atividade recorrente: quantos estavam presentes em cada dia. Substitui a lista inteira. */
export const meetingsSchema = z.object({
  meetings: z
    .array(z.object({ date: isoDate, attendees: z.number().int().min(0, "Não pode ser negativo").max(10_000) }))
    .max(400),
});
export type MeetingsInput = z.infer<typeof meetingsSchema>;
