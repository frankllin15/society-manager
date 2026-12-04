import { useSyncExternalStore } from "react";

/** true enquanto a tela casa com a media query (ex.: "(min-width: 768px)"); acompanha o giro do celular e o redimensionar da janela. */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}
