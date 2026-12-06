// Campos da ficha da pessoa: a mesma ficha no cadastro, no Portal do sócio e na ficha pública.
import {
  ageOn,
  churchOfficerLabels,
  type DonorRegistry,
  donorRegistries,
  donorRegistryLabels,
  educationLabels,
  maritalStatusLabels,
  sexLabels,
  today,
} from "@sm/shared";
import { Field, fieldsetClass } from "../components/Field";

// Valores do formulário como texto; "" significa "não informado".
type TextKey =
  | "fullName"
  | "email"
  | "phone"
  | "address"
  | "birthDate"
  | "sex"
  | "maritalStatus"
  | "education"
  | "profession"
  | "hasChildren"
  | "childrenCount"
  | "disability"
  | "church"
  | "churchRole"
  | "umpRole"
  | "churchOfficer";

// Sócio ativo da UMP tem de 18 a 35 anos; fora disso, só avisa (pode ser cooperador, ou a data foi digitada errada).
function ageHint(birthDate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return undefined;
  const age = ageOn(birthDate, today());
  if (age >= 18 && age <= 35) return undefined;
  return `${age} anos: fora da idade de sócio ativo da UMP (18 a 35). Confira a data; quem tem mais pode ser cooperador.`;
}
export type FormState = Record<TextKey, string> & { registeredDonor: DonorRegistry[] };

export const emptyForm: FormState = {
  fullName: "",
  email: "",
  phone: "",
  address: "",
  birthDate: "",
  sex: "",
  maritalStatus: "",
  education: "",
  profession: "",
  hasChildren: "",
  childrenCount: "",
  disability: "",
  church: "",
  churchRole: "",
  umpRole: "",
  churchOfficer: "",
  registeredDonor: [],
};

type PersonData = { [K in Exclude<TextKey, "hasChildren" | "childrenCount">]: string | null } & {
  hasChildren: boolean | null;
  childrenCount: number | null;
  registeredDonor: DonorRegistry[];
};

/** Formulário preenchido com o que já está no cadastro (ficha da pessoa e área do sócio). */
export function formFromPerson(p: PersonData): FormState {
  const text = (v: string | null) => v ?? "";
  return {
    fullName: p.fullName ?? "",
    email: text(p.email),
    phone: text(p.phone),
    address: text(p.address),
    birthDate: text(p.birthDate),
    sex: text(p.sex),
    maritalStatus: text(p.maritalStatus),
    education: text(p.education),
    profession: text(p.profession),
    hasChildren: p.hasChildren === null ? "" : p.hasChildren ? "yes" : "no",
    childrenCount: p.childrenCount === null ? "" : String(p.childrenCount),
    disability: text(p.disability),
    church: text(p.church),
    churchRole: text(p.churchRole),
    umpRole: text(p.umpRole),
    churchOfficer: text(p.churchOfficer),
    registeredDonor: p.registeredDonor ?? [],
  };
}

export function toInput(f: FormState): unknown {
  const orNull = (v: string) => v || null;
  const hasChildren = f.hasChildren === "" ? null : f.hasChildren === "yes";
  return {
    fullName: f.fullName,
    email: f.email,
    phone: f.phone,
    address: f.address,
    birthDate: orNull(f.birthDate),
    sex: orNull(f.sex),
    maritalStatus: orNull(f.maritalStatus),
    education: orNull(f.education),
    profession: f.profession,
    hasChildren,
    // Quantos filhos só vale quando "Tem filhos" é Sim.
    childrenCount: hasChildren && f.childrenCount !== "" ? Number(f.childrenCount) : null,
    disability: f.disability,
    church: f.church,
    churchRole: f.churchRole,
    umpRole: f.umpRole,
    churchOfficer: orNull(f.churchOfficer),
    registeredDonor: f.registeredDonor,
  };
}

/** Campos da ficha cadastral, nos mesmos grupos da ficha em papel. Cada grupo é um fieldset próprio. */
export function PersonFields({ form, setForm }: { form: FormState; setForm: (f: FormState) => void }) {
  const bind = (key: TextKey) => ({
    id: `person-${key}`,
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });
  const options = (labels: Record<string, string>, empty = "Não informado") => [
    <option key="" value="">
      {empty}
    </option>,
    ...Object.entries(labels).map(([v, l]) => (
      <option key={v} value={v}>
        {l}
      </option>
    )),
  ];
  const toggleDonor = (d: DonorRegistry, on: boolean) =>
    setForm({
      ...form,
      registeredDonor: on ? [...form.registeredDonor, d] : form.registeredDonor.filter((x) => x !== d),
    });

  return (
    <>
      <fieldset className={fieldsetClass}>
        <legend className="fieldset-legend text-base">Identificação e contato</legend>
        <Field id="person-fullName" label="Nome completo" className="md:col-span-2">
          <input {...bind("fullName")} autoComplete="off" />
        </Field>
        <Field id="person-email" label="E-mail">
          <input {...bind("email")} type="email" />
        </Field>
        <Field id="person-phone" label="Telefone">
          <input {...bind("phone")} inputMode="tel" />
        </Field>
        <Field id="person-address" label="Endereço" hint="Rua, número, bairro e cidade." className="md:col-span-2">
          <input {...bind("address")} autoComplete="street-address" />
        </Field>
      </fieldset>

      <fieldset className={fieldsetClass}>
        <legend className="fieldset-legend text-base">Perfil</legend>
        <Field id="person-birthDate" label="Data de nascimento" hint={ageHint(form.birthDate)}>
          <input {...bind("birthDate")} type="date" />
        </Field>
        <Field id="person-sex" label="Sexo">
          <select {...bind("sex")}>{options(sexLabels)}</select>
        </Field>
        <Field id="person-maritalStatus" label="Estado civil">
          <select {...bind("maritalStatus")}>{options(maritalStatusLabels)}</select>
        </Field>
        <Field id="person-education" label="Escolaridade">
          <select {...bind("education")}>{options(educationLabels)}</select>
        </Field>
        <Field id="person-profession" label="Profissão" hint="Ex.: Estudante, Professora, Engenheiro">
          <input {...bind("profession")} />
        </Field>
        <div className="grid grid-cols-2 gap-x-4">
          <Field id="person-hasChildren" label="Tem filhos">
            <select {...bind("hasChildren")}>{options({ yes: "Sim", no: "Não" })}</select>
          </Field>
          {form.hasChildren === "yes" && (
            <Field id="person-childrenCount" label="Quantos?">
              <input {...bind("childrenCount")} type="number" min={1} max={30} inputMode="numeric" />
            </Field>
          )}
        </div>
        <Field
          id="person-disability"
          label="Deficiência (dado sensível)"
          hint="Qual? Visível só para a diretoria. Deixe em branco se não houver."
          className="md:col-span-2"
        >
          <input {...bind("disability")} />
        </Field>
        <fieldset className="md:col-span-2">
          <legend className="text-sm font-semibold">Cadastrado como doador de</legend>
          <div className="mt-1 flex flex-wrap gap-x-6 gap-y-2">
            {donorRegistries.map((d) => (
              <label key={d} className="mt-0 flex items-center gap-2 font-normal">
                <input
                  type="checkbox"
                  checked={form.registeredDonor.includes(d)}
                  onChange={(e) => toggleDonor(d, e.target.checked)}
                />
                {donorRegistryLabels[d]}
              </label>
            ))}
          </div>
        </fieldset>
      </fieldset>

      <fieldset className={fieldsetClass}>
        <legend className="fieldset-legend text-base">Dados eclesiásticos</legend>
        <Field id="person-church" label="Igreja" hint="Ex.: Igreja Presbiteriana de Natal" className="md:col-span-2">
          <input {...bind("church")} />
        </Field>
        <Field id="person-churchRole" label="Cargo na igreja" hint="Ex.: Professor da EBD, músico">
          <input {...bind("churchRole")} />
        </Field>
        <Field id="person-umpRole" label="Cargo na UMP" hint="Ex.: Secretário de música">
          <input {...bind("umpRole")} />
        </Field>
        <Field id="person-churchOfficer" label="Oficial da igreja">
          <select {...bind("churchOfficer")}>{options(churchOfficerLabels, "Não")}</select>
        </Field>
      </fieldset>
    </>
  );
}
