import { describe, expect, it } from "vitest";
import { rate } from "./elo.ts";

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

describe("rate", () => {
  it("is plain Elo between two players", () => {
    const even = [
      { rating: 1000, place: 1 },
      { rating: 1000, place: 2 },
    ];
    expect(rate(even)).toEqual([1016, 984]);
  });

  it("pays more for beating somebody stronger", () => {
    const [underdog = 0] = rate([
      { rating: 1000, place: 1 },
      { rating: 1400, place: 2 },
    ]);
    const [favourite = 0] = rate([
      { rating: 1400, place: 1 },
      { rating: 1000, place: 2 },
    ]);
    expect(underdog - 1000).toBe(29);
    expect(favourite - 1400).toBe(3);
  });

  it("treats equal places as a draw", () => {
    const draw = [
      { rating: 1200, place: 1 },
      { rating: 1200, place: 1 },
    ];
    expect(rate(draw)).toEqual([1200, 1200]);
  });

  it("orders a bigger match by place and keeps the total", () => {
    const after = rate([1, 2, 3, 4].map((place) => ({ rating: 1000, place })));
    expect(after).toEqual([1016, 1005, 995, 984]);
    expect(sum(after)).toBe(4000);
  });

  it("changes nothing for somebody alone and never goes below zero", () => {
    expect(rate([{ rating: 1000, place: 1 }])).toEqual([1000]);
    expect(
      rate([
        { rating: 5, place: 2 },
        { rating: 5, place: 1 },
      ]),
    ).toEqual([0, 21]);
  });
});
