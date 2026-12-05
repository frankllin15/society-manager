// Cenário do k6, chamado por run.ts (que cria as contas e passa USERS_FILE). Não rode direto.
// Cada usuário virtual imita a diretoria: abre o início, navega por uma tela e às vezes grava algo.

import { check, group, sleep } from "k6";
import http from "k6/http";

const { year, users } = JSON.parse(open(__ENV.USERS_FILE));
const BASE = `${__ENV.BASE_URL}/api`;

const endpoints = [
  "GET me/mandates",
  "GET org",
  "GET dashboard",
  "GET entries",
  "GET accounts",
  "GET people",
  "GET person",
  "GET monthly-fees",
  "GET activities",
  "GET activity",
  "GET report",
  "GET history",
  "POST entries",
  "DELETE entries",
  "PATCH person",
  "POST person",
];

export const options = {
  scenarios: {
    navegacao: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 20 },
        { duration: "1m", target: 50 },
        { duration: "1m", target: 100 },
        { duration: "2m", target: 100 },
        { duration: "30s", target: 0 },
      ],
      gracefulRampDown: "10s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500", "p(99)<1500"],
    checks: ["rate>0.99"],
    // Uma linha por endpoint no resumo, para achar a consulta lenta.
    ...Object.fromEntries(endpoints.map((n) => [`http_req_duration{name:${n}}`, ["p(95)<800"]])),
  },
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
};

const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];
const think = () => sleep(1 + Math.random() * 2);

function call(method, path, name, body) {
  const user = users[(__VU - 1) % users.length];
  const params = { headers: { cookie: user.cookie, "content-type": "application/json" }, tags: { name } };
  const res = http.request(method, `${BASE}${path}`, body ? JSON.stringify(body) : null, params);
  check(res, { [`${name} ok`]: (r) => r.status >= 200 && r.status < 300 });
  return res;
}

const json = (res) => (res.status < 300 ? res.json() : []);

export default function () {
  const { orgId } = users[(__VU - 1) % users.length];
  const org = `/orgs/${orgId}`;
  const today = new Date().toISOString().slice(0, 10);

  group("início", () => {
    call("GET", "/me/mandates", "GET me/mandates");
    call("GET", org, "GET org");
    call("GET", `${org}/dashboard?year=${year}`, "GET dashboard");
  });
  think();

  const page = Math.random();
  if (page < 0.3) {
    group("caixa", () => {
      call("GET", `${org}/entries?year=${year}`, "GET entries");
      const accounts = json(call("GET", `${org}/accounts`, "GET accounts"));
      if (Math.random() < 0.4 && accounts.length) {
        think();
        const res = call("POST", `${org}/entries`, "POST entries", {
          date: today,
          description: "Carga k6",
          category: "donation",
          amount: 1000 + Math.floor(Math.random() * 5000),
          accountId: pick(accounts).id,
        });
        // Às vezes desfaz o lançamento, como quem errou o valor.
        if (res.status === 201 && Math.random() < 0.3)
          call("DELETE", `${org}/entries/${res.json().id}`, "DELETE entries");
      }
    });
  } else if (page < 0.55) {
    group("pessoas", () => {
      const people = json(call("GET", `${org}/people`, "GET people"));
      if (!people.length) return;
      const person = pick(people);
      think();
      call("GET", `${org}/people/${person.id}`, "GET person");
      const write = Math.random();
      if (write < 0.25)
        call("PATCH", `${org}/people/${person.id}`, "PATCH person", {
          phone: `(11) 9${Math.floor(Math.random() * 1e8)}`,
        });
      else if (write < 0.35) {
        call("POST", `${org}/people`, "POST person", {
          fullName: `Pessoa k6 ${__VU}-${__ITER}`,
          membership: { type: "active", date: today },
        });
      }
    });
  } else if (page < 0.7) {
    group("mensalidades", () => call("GET", `${org}/monthly-fees?year=${year}`, "GET monthly-fees"));
  } else if (page < 0.85) {
    group("atividades", () => {
      const activities = json(call("GET", `${org}/activities?year=${year}`, "GET activities"));
      if (activities.length) call("GET", `${org}/activities/${pick(activities).id}`, "GET activity");
    });
  } else if (page < 0.95) {
    group("relatório", () => call("GET", `${org}/reports/annual?year=${year}`, "GET report"));
  } else {
    group("histórico", () => call("GET", `${org}/history`, "GET history"));
  }
  think();
}
