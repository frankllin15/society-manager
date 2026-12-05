import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { router } from "./router";

// Toda gravação que deu certo recarrega o que está na tela; o resto fica marcado como velho e recarrega ao abrir.
// onSettled do cache roda depois do onSuccess de cada mutação (que pode ter navegado ou removido a consulta), e é aguardado:
// o botão segue "carregando" até os dados novos chegarem.
const queryClient: QueryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSettled: (_data, error) => (error ? undefined : queryClient.invalidateQueries()),
  }),
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <UpdatePrompt />
    </QueryClientProvider>
  </StrictMode>,
);
