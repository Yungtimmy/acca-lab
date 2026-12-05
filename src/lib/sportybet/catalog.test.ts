import { describe, expect, it } from "vitest";
import { parseSportListed, sportUpcomingUrl } from "./catalog";

const SOON = Date.now() + 60 * 60 * 1000;

const PAYLOAD = {
  bizCode: 10000,
  data: {
    tournaments: [
      {
        id: "sr:tournament:17",
        name: "NBA",
        events: [
          { eventId: "sr:match:1", homeTeamName: "Boston Celtics", awayTeamName: "Los Angeles Lakers", estimateStartTime: SOON, status: 0, matchStatus: "Not start" },
          { eventId: "sr:match:2", homeTeamName: "Started", awayTeamName: "Game", estimateStartTime: SOON, status: 1 },
        ],
      },
      {
        id: "sr:tournament:44",
        name: "BBL",
        events: [
          { eventId: "sr:match:3", homeTeamName: "Alba Berlin", awayTeamName: "Bayern Munich", estimateStartTime: SOON, status: 0, matchStatus: "Not start" },
        ],
      },
    ],
  },
};

describe("whole-sport fixture list", () => {
  it("keeps every league under the sport, with its SportyBet league name", () => {
    const events = parseSportListed(PAYLOAD, "sr:sport:2");
    expect(events.map((event) => [event.eventId, event.tournament])).toEqual([
      ["sr:match:1", "NBA"],
      ["sr:match:3", "BBL"],
    ]);
  });

  it("builds a sport request with no tournament filter", () => {
    const url = sportUpcomingUrl("sr:sport:2", 1);
    expect(url).toContain("sportId=sr%3Asport%3A2");
    expect(url).toContain("pageSize=100");
    expect(url).not.toContain("tournamentId");
  });
});
