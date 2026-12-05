import { createRoute } from "@tanstack/react-router";
import { authedRoute, orgRoute, rootRoute } from "../app/routes";
import { memberHelp, peopleHelp, peopleImportHelp, personHelp, publicFormHelp, registrationsHelp } from "./help";
import { PeopleImportPage } from "./import";
import { MemberPage } from "./member";
import { PeoplePage } from "./people";
import { NewPersonPage, PersonPage } from "./person";
import { PublicFormPage } from "./public-form";
import { RegistrationsPage } from "./registrations";

// Ficha cadastral pública: sem login, acessada pelo segredo do link.
export const publicFormRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ficha/$token",
  component: PublicFormPage,
  staticData: { help: publicFormHelp },
});

export const memberRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/socio/$orgId",
  component: MemberPage,
  staticData: { help: memberHelp },
});

const peopleRoute = createRoute({ getParentRoute: () => orgRoute, path: "/pessoas" });

const peopleIndexRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/",
  component: PeoplePage,
  staticData: { help: peopleHelp },
});

const newPersonRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/nova",
  component: NewPersonPage,
  staticData: { help: personHelp },
});

const peopleImportRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/importar",
  component: PeopleImportPage,
  staticData: { help: peopleImportHelp },
});

const personRoute = createRoute({
  getParentRoute: () => peopleRoute,
  path: "/$personId",
  component: PersonPage,
  staticData: { help: personHelp },
});

const registrationsRoute = createRoute({
  getParentRoute: () => orgRoute,
  path: "/fichas",
  component: RegistrationsPage,
  staticData: { help: registrationsHelp },
});

export const peopleRoutes = [
  peopleRoute.addChildren([peopleIndexRoute, newPersonRoute, peopleImportRoute, personRoute]),
  registrationsRoute,
];
