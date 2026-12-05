import { expect, test } from "bun:test";
import { csvLine } from "../csv";
import {
  absoluteMajority,
  boardDecides,
  electionPhase,
  finalists,
  normalizeVoterCode,
  tally,
  voterCodePattern,
  voterCodesMessage,
} from "./election";

const c = [
  { id: "1", name: "Ana" },
  { id: "2", name: "Bia" },
  { id: "3", name: "Caio" },
];

test("absolute majority counts blank votes in the total", () => {
  expect(tally({ votes: ["1", "1", "2", null], candidates: c, rule: "absolute", round: 1 }).elected).toBeNull();
  expect(tally({ votes: ["1", "1", "1", "2", null], candidates: c, rule: "absolute", round: 1 }).elected).toBe("1");
});

test("3rd round is simple majority and a tie elects nobody", () => {
  expect(tally({ votes: ["1", "2", "2", null, null, null], candidates: c, rule: "absolute", round: 3 }).elected).toBe(
    "2",
  );
  expect(tally({ votes: ["1", "2"], candidates: c, rule: "absolute", round: 3 }).elected).toBeNull();
});

test("simple rule and zero votes", () => {
  expect(tally({ votes: ["1", "2", "2"], candidates: c, rule: "simple", round: 1 }).elected).toBe("2");
  const r = tally({ votes: [null], candidates: c, rule: "simple", round: 1 });
  expect(r.elected).toBeNull();
  expect(r.blank).toBe(1);
});

test("ties in the ranking are broken by name and unknown ids are ignored", () => {
  const r = tally({ votes: ["3", "2", "x"], candidates: c, rule: "simple", round: 1 });
  expect(r.lines.map((l) => l.id)).toEqual(["2", "3", "1"]);
  expect(r.total).toBe(3);
});

test("finalists include ties for 2nd place", () => {
  const { lines } = tally({ votes: ["1", "1", "2", "3"], candidates: c, rule: "absolute", round: 2 });
  expect(finalists(lines).sort()).toEqual(["1", "2", "3"]);
  expect(finalists(tally({ votes: ["1", "1", "2"], candidates: c, rule: "absolute", round: 2 }).lines)).toEqual([
    "1",
    "2",
  ]);
});

test("absolute majority and when the board decides", () => {
  expect(absoluteMajority(10)).toBe(6);
  expect(absoluteMajority(9)).toBe(5);
  expect(boardDecides({ elected: null }, "absolute", 2)).toBe(false);
  expect(boardDecides({ elected: null }, "absolute", 3)).toBe(true);
  expect(boardDecides({ elected: null }, "simple", 1)).toBe(true);
  expect(boardDecides({ elected: "1" }, "simple", 3)).toBe(false);
});

test("voter codes are normalized and skip ambiguous characters", () => {
  expect(normalizeVoterCode(" abc def ")).toBe("ABCDEF");
  expect(voterCodePattern.test("ABC234")).toBe(true);
  expect(voterCodePattern.test("ABC0I1")).toBe(false);
});

test("WhatsApp message lists voters by name with the code unspaced", () => {
  const t = voterCodesMessage({
    election: "Eleição 2027",
    link: "https://x.test/votar",
    voters: [
      { name: "Caio", code: "CCC333" },
      { name: "Ana", code: "AAA222" },
    ],
  });
  expect(t.startsWith("*Votação — Eleição 2027*\nPara votar, acesse https://x.test/votar")).toBe(true);
  expect(t).toContain("• Ana: *AAA222*\n• Caio: *CCC333*");
});

test("CSV escapes ; and quotes and neutralizes formulas", () => {
  expect(csvLine(["Silva; João", 'a"b', "ok"])).toBe('"Silva; João";"a""b";ok');
  expect(csvLine(['=HYPERLINK("x")', "+1", "-2", "@x"])).toBe(`"'=HYPERLINK(""x"")";'+1;'-2;'@x`);
});

test("election phase", () => {
  expect(electionPhase(["done", "done"]).label).toBe("Concluída");
  expect(electionPhase(["not_started"]).label).toBe("Em preparação");
  expect(electionPhase(["done", "not_started"]).label).toBe("Em votação");
});
