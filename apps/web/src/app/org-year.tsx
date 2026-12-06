import { thisYear } from "@sm/shared";
import { createContext, type ReactNode, useContext, useState } from "react";

export const currentYear = thisYear();
/** Anos que dá para escolher no topo: o eleito, o atual e dois anteriores. */
export const yearOptions = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2];

const OrgYearContext = createContext<{ year: number; setYear: (year: number) => void }>({
  year: currentYear,
  setYear: () => {},
});

/** Ano escolhido no topo, que vale para todas as telas da sociedade. */
export const useOrgYear = () => useContext(OrgYearContext);

export function OrgYearProvider({ orgId, children }: { orgId: string; children: ReactNode }) {
  // Guardado só nesta aba: quem volta outro dia começa no ano atual, sem ver um ano antigo por engano.
  const key = `sm-year-${orgId}`;
  const [year, setYearState] = useState(() => {
    try {
      const saved = Number(sessionStorage.getItem(key));
      return yearOptions.includes(saved) ? saved : currentYear;
    } catch {
      return currentYear;
    }
  });
  const setYear = (y: number) => {
    setYearState(y);
    try {
      sessionStorage.setItem(key, String(y));
    } catch {
      // Sem armazenamento (aba privada): o ano vale até recarregar a página.
    }
  };
  return <OrgYearContext value={{ year, setYear }}>{children}</OrgYearContext>;
}
