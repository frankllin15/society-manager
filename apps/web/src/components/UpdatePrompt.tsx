import { useEffect, useState } from "react";

/** Registra o service worker e avisa quando há versão nova; só recarrega quando o usuário pede. */
export function UpdatePrompt() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    // No dev o Vite cuida do recarregamento; service worker ali só serviria arquivo velho.
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    // O navegador embutido do app Claude bloqueia service worker e só deixaria um erro no console (achado 30).
    if (navigator.userAgent.includes(" Claude/")) return;
    let reg: ServiceWorkerRegistration | undefined;
    const watch = (worker: ServiceWorker | null) => {
      // Sem controller é a primeira instalação, não uma atualização.
      if (!worker || !navigator.serviceWorker.controller) return;
      if (worker.state === "installed") setWaiting(worker);
      else worker.addEventListener("statechange", () => worker.state === "installed" && setWaiting(worker));
    };
    // Aba aberta por dias: procura versão nova ao voltar para ela e a cada hora.
    const check = () => document.visibilityState === "visible" && reg?.update().catch(() => {});
    const timer = setInterval(check, 60 * 60 * 1000);
    document.addEventListener("visibilitychange", check);
    // updateViaCache "none": o próprio sw.js nunca vem do cache HTTP, senão a atualização atrasaria.
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then(
      (r) => {
        reg = r;
        watch(r.waiting);
        r.addEventListener("updatefound", () => watch(r.installing));
      },
      () => {},
    );
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  if (!waiting) return null;

  const update = () => {
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
    // Outra aba pode já ter ativado a versão nova: aí basta recarregar.
    if (waiting.state === "installed") waiting.postMessage("SKIP_WAITING");
    else window.location.reload();
  };

  return (
    <div role="status" className="toast toast-start z-50 print:hidden">
      <div className="alert alert-info max-w-sm shadow">
        <span>Há uma versão nova do sistema. Salve o que estiver fazendo e atualize.</span>
        <button type="button" className="btn-sm" onClick={update}>
          Atualizar
        </button>
        <button type="button" className="btn-ghost btn-sm text-current" onClick={() => setWaiting(null)}>
          Depois
        </button>
      </div>
    </div>
  );
}
