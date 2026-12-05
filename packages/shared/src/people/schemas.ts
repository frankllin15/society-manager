import { z } from "zod";
import { isoDate, optionalText } from "../fields";

// Formato da entrada: valida o formulário no front e a requisição na API.

// Opções iguais às colunas da estatística do rol, para o relatório sair sem conversão.
export const sexes = ["female", "male"] as const;
export const sexLabels: Record<(typeof sexes)[number], string> = { female: "Feminino", male: "Masculino" };

export const maritalStatuses = ["single", "married", "divorced", "widowed"] as const;
export const maritalStatusLabels: Record<(typeof maritalStatuses)[number], string> = {
  single: "Solteiro(a)",
  married: "Casado(a)",
  divorced: "Divorciado(a)",
  widowed: "Viúvo(a)",
};

// Escolaridade como a pessoa informa, na ordem em que aparece no formulário.
export const educationLevels = [
  "elementary_incomplete",
  "elementary",
  "high_school_incomplete",
  "high_school",
  "technical",
  "undergraduate_incomplete",
  "undergraduate",
  "postgraduate",
  "masters",
  "doctorate",
  "postdoc",
] as const;
export type EducationLevel = (typeof educationLevels)[number];
export const educationLabels: Record<EducationLevel, string> = {
  elementary_incomplete: "Fundamental incompleto",
  elementary: "Fundamental completo",
  high_school_incomplete: "Médio incompleto",
  high_school: "Médio completo",
  technical: "Técnico",
  undergraduate_incomplete: "Superior incompleto (cursando)",
  undergraduate: "Superior completo",
  postgraduate: "Pós-graduação (especialização)",
  masters: "Mestrado",
  doctorate: "Doutorado",
  postdoc: "Pós-doutorado",
};

// Faixas da estatística anual da Federação. Conta o nível concluído: "Médio incompleto" entra em Fundamental,
// "Superior incompleto" em Médio; Mestrado, Doutorado e Pós-doutorado entram em Pós-graduação.
export const educationBands = ["elementary", "high_school", "technical", "undergraduate", "postgraduate"] as const;
export type EducationBand = (typeof educationBands)[number];
export const educationBandLabels: Record<EducationBand, string> = {
  elementary: "Fundamental",
  high_school: "Médio",
  technical: "Técnico",
  undergraduate: "Graduação",
  postgraduate: "Pós-graduação",
};
export const educationBand: Record<EducationLevel, EducationBand> = {
  elementary_incomplete: "elementary",
  elementary: "elementary",
  high_school_incomplete: "elementary",
  high_school: "high_school",
  technical: "technical",
  undergraduate_incomplete: "high_school",
  undergraduate: "undergraduate",
  postgraduate: "postgraduate",
  masters: "postgraduate",
  doctorate: "postgraduate",
  postdoc: "postgraduate",
};

// Oficiais da igreja (IPB): presbíteros e diáconos.
export const churchOfficers = ["elder", "deacon"] as const;
export const churchOfficerLabels: Record<(typeof churchOfficers)[number], string> = {
  elder: "Presbítero",
  deacon: "Diácono",
};

/** "Cadastrado como doador" da ficha: fica no cadastro, não muda a cada ano. */
export const donorRegistries = ["blood", "marrow", "organs"] as const;
export type DonorRegistry = (typeof donorRegistries)[number];
export const donorRegistryLabels: Record<(typeof donorRegistries)[number], string> = {
  blood: "Sangue",
  marrow: "Medula",
  organs: "Órgãos",
};

/** Doações feitas no ano (seção "Doações" da ficha da estatística anual). */
export const donationKinds = [
  "blood",
  "marrow",
  "platelets",
  "clothes",
  "food",
  "hygiene",
  "literature",
  "hair",
  "money",
] as const;
export type DonationKind = (typeof donationKinds)[number];
export const donationKindLabels: Record<(typeof donationKinds)[number], string> = {
  blood: "Sangue",
  marrow: "Medula",
  platelets: "Plaqueta",
  clothes: "Roupa",
  food: "Alimentos",
  hygiene: "Higiene pessoal",
  literature: "Literatura",
  hair: "Cabelo",
  money: "Ofertas em dinheiro",
};

export const membershipTypes = ["active", "cooperating"] as const;
export type MembershipType = (typeof membershipTypes)[number];
export const membershipTypeLabels: Record<MembershipType, string> = {
  active: "Sócio ativo",
  cooperating: "Sócio cooperador",
};

export const personSchema = z.object({
  fullName: z.string().trim().min(3, "Informe o nome completo").max(120),
  email: z
    .email("E-mail inválido")
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  phone: optionalText(30),
  birthDate: isoDate.nullable().optional(),
  sex: z.enum(sexes).nullable().optional(),
  maritalStatus: z.enum(maritalStatuses).nullable().optional(),
  education: z.enum(educationLevels).nullable().optional(),
  hasChildren: z.boolean().nullable().optional(),
  childrenCount: z
    .number()
    .int()
    .min(0, "Quantidade de filhos inválida")
    .max(30, "Quantidade de filhos inválida")
    .nullable()
    .optional(),
  /** Dado sensível (LGPD): visível só para a diretoria. */
  disability: optionalText(200),
  address: optionalText(300),
  profession: optionalText(120),
  church: optionalText(120),
  churchRole: optionalText(120),
  umpRole: optionalText(120),
  churchOfficer: z.enum(churchOfficers).nullable().optional(),
  registeredDonor: z.array(z.enum(donorRegistries)).max(donorRegistries.length).optional(),
});
export type PersonInput = z.infer<typeof personSchema>;

export const personDonationSchema = z.object({
  items: z.array(z.enum(donationKinds)).max(donationKinds.length),
  other: optionalText(200),
});
export type PersonDonationInput = z.infer<typeof personDonationSchema>;

/** Arrolar ou mudar o tipo de sócio a partir de uma data. */
export const membershipChangeSchema = z.object({ type: z.enum(membershipTypes), date: isoDate });
export type MembershipChangeInput = z.infer<typeof membershipChangeSchema>;
/** Desarrolar a partir de uma data. */
export const membershipLeaveSchema = z.object({ date: isoDate });

/** Ficha cadastral preenchida pela própria pessoa no link público. */
export const registrationSchema = personSchema.extend({
  consent: z.literal(true, "É preciso concordar com o uso dos dados para enviar a ficha"),
  /** Campo invisível: pessoas não preenchem, robôs sim. */
  website: z.string().max(0).optional(),
});
export type RegistrationInput = z.infer<typeof registrationSchema>;

/** Aprovar uma ficha: sem personId cria pessoa nova; com personId atualiza o cadastro existente. */
export const registrationApproveSchema = z.object({ personId: z.uuid().optional() });
