import { beforeAll, describe, expect, it } from "vitest";
import { actionLabel, parseTarget } from "@/lib/admin/log";
import { muteStatus } from "@/lib/admin/mute";
import { buildQueue, reasonSummary, type MistakeRow, type QueueComment } from "@/lib/admin/queue";
import { openId, sealId } from "@/lib/admin/ref";
import { HANDLED, staleReason, type CommentAction, type Seen } from "@/lib/admin/stale";
import { statusCounts, toRead } from "@/lib/admin/status";
import type { Course, Unit } from "@/lib/content/types";

const comment = (id: number): QueueComment => ({
  id,
  body: "x",
  kind: "tip",
  status: "visible",
  unit_id: "c.u1",
  topic_id: null,
  parent_id: null,
  created_at: "2026-01-01T00:00:00Z",
  author: null,
});
const mistake = (id: number, at: string, c: QueueComment | null = null): MistakeRow => ({
  id,
  target_id: "c.u1.t",
  kind: "wrong",
  message: null,
  created_at: at,
  reporter: null,
  comment: c,
});

describe("buildQueue", () => {
  it("puts the oldest first and makes one item per comment", () => {
    const queue = buildQueue(
      [mistake(1, "2026-01-03T00:00:00Z"), mistake(2, "2026-01-05T00:00:00Z", comment(9))],
      [
        { reason: "spam", note: "ad", created_at: "2026-01-04T00:00:00Z", comment: comment(7) },
        { reason: "other", note: null, created_at: "2026-01-02T00:00:00Z", comment: comment(7) },
        { reason: "mean", note: null, created_at: "2026-01-06T00:00:00Z", comment: comment(9) },
      ],
    );
    expect(queue.map((i) => i.key)).toEqual(["reported-7", "report-1", "report-2"]);
    expect(queue[0]).toMatchObject({ at: "2026-01-02T00:00:00Z", mistake: null });
    expect(queue[0]!.reports).toHaveLength(2);
    expect(queue[2]!.reports).toEqual([{ reason: "mean", note: null }]);
  });
  it("is empty when there's nothing to do", () => expect(buildQueue([], [])).toEqual([]));
});

it("counts report reasons, most common first", () =>
  expect(reasonSummary([{ reason: "other" }, { reason: "spam" }, { reason: "spam" }])).toBe(
    "Spam (2), Other (1)",
  ));

describe("muteStatus", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  it.each([
    [null, null],
    ["infinity", "Muted permanently"],
    ["2026-12-19T11:59:00Z", null],
    ["2026-12-20T20:05:00Z", "Muted until Dec 20, 12:05 PM"],
  ])("%s", (until, text) => expect(muteStatus(until, now)?.replace(/\s/g, " ") ?? null).toBe(text));
});

describe("parseTarget", () => {
  it.each([
    ["comment:12", { type: "comment", id: 12 }],
    [
      "user:8f2c0000-0000-4000-8000-000000000000",
      { type: "user", id: "8f2c0000-0000-4000-8000-000000000000" },
    ],
    ["announcement", { type: "other" }],
    ["comment:abc", { type: "other" }],
  ])("%s", (target, parsed) => expect(parseTarget(target)).toEqual(parsed));
  it("falls back to the raw action name", () => expect(actionLabel("new_thing")).toBe("new_thing"));
});

describe("staleReason", () => {
  const seen = (status: Seen["status"], reported = false): Seen => ({ status, reported });
  const author = expect.stringContaining("Its author already deleted") as string;
  it.each<[CommentAction, Seen, Seen | null, string | null]>([
    ["hide", seen("visible"), seen("visible"), null],
    ["hide", seen("visible"), seen("visible", true), null],
    ["dismiss", seen("visible", true), seen("visible", true), null],
    ["dismiss", seen("deleted", true), seen("deleted", true), null],
    ["unhide", seen("hidden"), seen("hidden"), null],
    ["delete", seen("hidden"), seen("hidden"), null],
    ["hide", seen("visible"), seen("hidden"), HANDLED],
    ["hide", seen("visible", true), seen("visible"), HANDLED],
    ["unhide", seen("hidden"), seen("visible"), HANDLED],
    ["dismiss", seen("visible", true), seen("visible"), HANDLED],
    ["dismiss", seen("deleted", true), seen("deleted"), HANDLED],
    ["delete", seen("visible"), null, HANDLED],
    ["delete", seen("visible"), seen("hidden"), HANDLED],
    ["hide", seen("hidden"), seen("hidden"), HANDLED],
    ["hide", seen("visible"), seen("deleted"), author],
    ["hide", seen("deleted"), seen("deleted", true), author],
    ["dismiss", seen("visible", true), seen("deleted", true), author],
    [
      "delete",
      seen("visible", true),
      seen("hidden", true),
      expect.stringContaining("three reports") as string,
    ],
  ])("%s, saw %o, now %o", (action, before, now, why) =>
    expect(staleReason(action, before, now)).toEqual(why),
  );
});

describe("student refs", () => {
  beforeAll(() => {
    process.env.SUPABASE_URL = "http://localhost:1";
    process.env.SUPABASE_PUBLISHABLE_KEY = "p".repeat(24);
    process.env.SUPABASE_SECRET_KEY = "s".repeat(24);
  });
  const id = "8f2c1b1e-5c3a-4b57-9d1c-0f3b9a3c7a11";
  it("opens what it sealed and hides the id", () => {
    const ref = sealId(id);
    expect(ref).not.toContain(id.slice(0, 8));
    expect(openId(ref)).toBe(id);
  });
  it("refuses a plain id, a changed ref, and junk", () => {
    const ref = sealId(id);
    const changed = ref.slice(0, 20) + (ref[20] === "A" ? "B" : "A") + ref.slice(21);
    for (const bad of [id, changed, "", "x", null, 5, sealId("not an id")]) expect(openId(bad)).toBeNull();
  });
});

describe("content status", () => {
  const unit = {
    id: "c.u1",
    slug: "u1",
    status: "review",
    topics: [
      { id: "c.u1.a", slug: "a", number: "1-1", title: "One", status: "verified" },
      { id: "c.u1.b", slug: "b", number: "1-2", title: "Two", status: "review" },
    ],
    questions: [{ id: "c.u1.q1", prompt: ["Find ", { math: "<math/>" }], status: "review" }],
  } as unknown as Unit;
  it("counts by status", () => {
    expect(statusCounts(unit.topics)).toBe("1 verified, 1 in review");
    expect(statusCounts([])).toBe("None");
  });
  it("links everything in review to where it can be read", () =>
    expect(toRead({ id: "c" } as Course, unit)).toEqual([
      { id: "c.u1", label: "Unit overview", href: "/c/c/u1/learn" },
      { id: "c.u1.b", label: "1-2 Two", href: "/c/c/u1/learn/b" },
      { id: "c.u1.q1", label: ["Find ", { math: "<math/>" }], href: "/admin/questions/c.u1.q1" },
    ]));
});
