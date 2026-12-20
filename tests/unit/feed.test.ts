import { expect, test, vi } from "vitest";
import type { Unit } from "@/lib/content/types";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ rpc }));
const { getFeed } = await import("@/lib/community/feed");

const unit = { id: "sample-course.u1", topics: [] } as unknown as Unit;
const row = (id: number) => ({ id, topic: null, createdAt: new Date().toISOString(), replies: [] });
/** Newest first. Each part sees the list as it is when that part loads. */
const load = (pages: number, list: (offset: number) => number[]) => {
  rpc.mockImplementation(async (_: string, { p_offset, p_limit }: { p_offset: number; p_limit: number }) =>
    list(p_offset)
      .slice(p_offset, p_offset + p_limit)
      .map(row),
  );
  return getFeed("me", unit, { sort: "new", kind: null, topic: null, pages });
};
const posts = (count: number) => Array.from({ length: count }, (_, i) => count - i);

test("a post that arrives while a long list loads doesn't hide that there are more", async () => {
  const before = posts(501);
  const { threads, more } = await load(25, (offset) => (offset < 250 ? before : [502, ...before]));
  expect(new Set(threads.map((t) => t.id)).size).toBe(threads.length);
  expect(more).toBe(true);
});

test("there are more only when some are left", async () => {
  expect((await load(25, () => posts(500))).more).toBe(false);
  expect((await load(25, () => posts(501))).more).toBe(true);
  expect((await load(1, () => posts(20))).more).toBe(false);
});
