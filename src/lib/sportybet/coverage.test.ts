import { describe, expect, it } from "vitest";
import { applyMinSharp, chooseFixtures, dropRows, emptyTally, leagueCapDrops, noteDrop } from "./coverage";

describe("build coverage", () => {
  it("prices a sharp fixture ahead of the lower-league page that used to fill the cap", () => {
    const championship = Array.from({ length: 12 }, (_, index) => ({
      id: `c${index}`,
      leagueRank: 0,
      kickoffMs: 1_000 + index,
    }));
    const epl = { id: "epl", leagueRank: 1, kickoffMs: 50 };
    const chosen = chooseFixtures([...championship, epl], (event) => event.id === "epl", 12);
    expect(chosen[0]?.id).toBe("epl");
    expect(chosen).toHaveLength(12);
    expect(chosen.some((event) => event.id === "c11")).toBe(false);
  });

  it("keeps the old lower-league order when nothing has a stored 1X2", () => {
    const events = [
      { id: "late", leagueRank: 1, kickoffMs: 1 },
      { id: "early", leagueRank: 0, kickoffMs: 2 },
    ];
    expect(chooseFixtures(events, () => false, 1).map((event) => event.id)).toEqual(["early"]);
  });

  it("does not apply a sharp floor that would remove every modelled leg", () => {
    const groups = [
      { offers: [{ fair: true, impliedP: "0.62" }, { fair: false, impliedP: "0.80" }] },
      { offers: [{ fair: true, impliedP: "0.58" }] },
    ];
    const held = applyMinSharp(groups, 0.75);
    expect(held.relaxed).toBe(true);
    expect(held.dropped).toBe(2);
    expect(held.groups).toBe(groups);

    const mixed = applyMinSharp(
      [{ offers: [{ fair: true, impliedP: "0.80" }, { fair: false, impliedP: "0.40" }] }],
      0.75,
    );
    expect(mixed.relaxed).toBe(false);
    expect(mixed.dropped).toBe(1);
    expect(mixed.groups[0]?.offers).toEqual([{ fair: true, impliedP: "0.80" }]);
  });

  it("counts a match left out once its league already has two legs", () => {
    expect(leagueCapDrops(["championship", "championship", "championship", "epl"], [true, true, false, true])).toBe(1);
    expect(leagueCapDrops(["championship", "epl"], [true, false])).toBe(0);
  });

  it("lists only the gates that actually dropped a leg", () => {
    const gates = emptyTally();
    noteDrop(gates, ["no-sharp"]);
    noteDrop(gates, ["value", "short"]);
    noteDrop(gates, []);
    const rows = dropRows({ gates, minSharp: 4, minSharpRelaxed: true, leagueCap: 0, eventCap: 28 });
    expect(rows.map((row) => [row.key, row.count])).toEqual([
      ["no-sharp", 1],
      ["value", 1],
      ["short", 1],
      ["min-sharp", 4],
      ["event-cap", 28],
    ]);
    expect(rows.find((row) => row.key === "min-sharp")?.note).toMatch(/not applied/);
    expect(gates.kept).toBe(1);
    expect(gates.candidates).toBe(3);
  });

  it("keeps every fixture when the cap is the whole list, sharp-matched first", () => {
    const events = Array.from({ length: 30 }, (_, index) => ({ id: `e${index}`, leagueRank: index % 3 }));
    const chosen = chooseFixtures(events, (event) => event.id === "e29", events.length);
    expect(chosen).toHaveLength(30);
    expect(chosen[0].id).toBe("e29");
  });
});
