import { createRoute } from "@tanstack/react-router";
import { orgRoute } from "../app/routes";
import { BoardPage } from "./board";
import { boardHelp } from "./help";

const boardRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/diretoria",
  component: BoardPage,
  staticData: { help: boardHelp },
});

export const boardRoutes = [boardRoute];
