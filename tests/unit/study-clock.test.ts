import { describe, expect, it } from "vitest";
import { advance, BEAT, startClock } from "@/lib/learning/study-clock";

const seconds = (n: number) => n * 1000;

describe("study clock", () => {
  it("counts time after an action", () => {
    const clock = advance(startClock(0, true, true), seconds(20));
    expect(clock.banked).toBe(seconds(20));
  });

  it("counts nothing in a tab nobody has touched", () => {
    expect(advance(startClock(0, true, false), seconds(600)).banked).toBe(0);
  });

  it("stops a minute after the last action and starts again with the next one", () => {
    let clock = startClock(0, true, true);
    clock = { ...advance(clock, seconds(50)), banked: 0 };
    clock = advance(clock, seconds(600), { input: true });
    expect(clock.banked).toBe(seconds(10));
    expect(advance(clock, seconds(605)).banked).toBe(seconds(15));
  });

  it("counts nothing while the tab is hidden, even if there is input", () => {
    let clock = advance(startClock(0, true, true), seconds(5), { counting: false });
    clock = advance(clock, seconds(15), { input: true });
    clock = advance(clock, seconds(20), { counting: true });
    expect(clock.banked).toBe(seconds(5));
    expect(advance(clock, seconds(22)).banked).toBe(seconds(7));
  });

  it("adds up short stretches", () => {
    let clock = startClock(0, true, true);
    clock = advance(clock, seconds(12), { counting: false });
    clock = advance(clock, seconds(40), { counting: true, input: true });
    expect(advance(clock, seconds(53)).banked).toBe(seconds(25));
  });

  it("never holds more than one beat, however long it goes unsent", () => {
    let clock = startClock(0, true, true);
    for (let s = 10; s <= 3600; s += 10) clock = advance(clock, seconds(s), { input: true });
    expect(clock.banked).toBe(BEAT);
  });

  it("ignores a computer clock that jumps backward", () => {
    expect(advance(startClock(seconds(100), true, true), 0).banked).toBe(0);
  });
});
