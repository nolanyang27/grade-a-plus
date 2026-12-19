import { readFileSync } from "node:fs";
import type { APIRequestContext } from "@playwright/test";
import { SIGNED_OUT } from "@/lib/messages";
import { expireAccess, readSession, test } from "../support/account";
import { admin, expect } from "../support/e2e";
import sample from "../support/sample";

type Built = { node: Record<string, { exportedName: string; workers: Record<string, unknown> }> };
const built = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")) as Built;
/** Every Server Action in this build, with a page that has it. A new action is covered as soon as it exists. */
const actions = Object.entries(built.node).map(([id, { exportedName, workers }]) => ({
  id,
  name: exportedName,
  path: pathOf(Object.keys(workers)[0]!),
}));
/** These have to work for someone who is signed out, and they give nothing away. */
const PUBLIC = ["signIn", "createAccount", "signOut", "signOutEverywhere"];
const unit = sample.units[0]!;
const PAGES = [
  ...[
    "/",
    "/courses",
    "/settings",
    "/review",
    "/leaderboard",
    "/groups",
    "/onboarding",
    "/new-password",
    "/admin",
  ],
  ...["", "/challenge", "/u1", "/u1/learn", "/u1/practice", "/u1/practice/flashcards", "/u1/play"].map(
    (p) => `/c/${sample.id}${p}`,
  ),
  `/c/${sample.id}/u1/learn/${unit.topics[0]!.slug}`,
];

function pathOf(page: string) {
  const path = page
    .replace(/^app/, "")
    .replace(/\/page$/, "")
    .replace(/\/\([^)]+\)/g, "");
  const values: Record<string, string> = { course: "sample-course", unit: "u1", topic: "x", game: "match" };
  return path.replace(/\[(\w+)\]/g, (_, name: string) => values[name] ?? "x") || "/";
}
const call = (request: APIRequestContext, path: string, id: string, type = "text/plain;charset=UTF-8") =>
  request.post(path, {
    headers: { "next-action": id, accept: "text/x-component", "content-type": type },
    data: "[]",
    maxRedirects: 0,
  });
/** Course text, nicknames, and anything else only a signed-in student may see. */
const expectNoPageData = (text: string, label: string) => {
  for (const secret of [sample.title, unit.title, ...unit.topics.map((t) => t.title), "My courses"])
    expect(text, label).not.toContain(secret);
};

test("every action tells a signed-out visitor so, and sends nothing else", async ({ request, baseURL }) => {
  expect(actions.length).toBeGreaterThan(10);
  for (const { id, name, path } of actions.filter((a) => !PUBLIC.includes(a.name))) {
    const answer = await call(request, path, id);
    const text = await answer.text();
    expectNoPageData(text, name);
    expect(answer.headers()["content-security-policy"], name).toContain("'nonce-");
    if (answer.status() === 404) continue; // Admin actions don't exist for anyone else.
    expect(answer.status(), `${name} at ${baseURL}${path}`).toBe(200);
    // dismissAnnouncement has nothing to say.
    if (name !== "dismissAnnouncement") expect(text, name).toContain(SIGNED_OUT);
    expect(text.length, name).toBeLessThan(600);
  }
});

test("claiming to be an action doesn't get a signed-out visitor a page", async ({ request }) => {
  const real = actions.find((a) => a.name === "saveProfile")!.id;
  for (const path of PAGES)
    for (const id of ["", "x", "0".repeat(42), real])
      for (const type of [
        "text/plain;charset=UTF-8",
        "application/x-www-form-urlencoded",
        "multipart/form-data; boundary=x",
      ])
        expectNoPageData(await (await call(request, path, id, type)).text(), `${path} ${id} ${type}`);

  // Only a POST counts, only with the header, and never for an API route.
  const get = await request.get("/settings", { headers: { "next-action": real }, maxRedirects: 0 });
  const post = await request.post("/settings", { data: "[]", maxRedirects: 0 });
  for (const answer of [get, post]) {
    expect(answer.status()).toBe(307);
    expect(answer.headers().location).toBe("/sign-in?next=%2Fsettings");
  }
  for (const path of ["/api/export", "/api/heartbeat"])
    expect((await call(request, path, real)).status()).toBe(401);
});

test("an action sent with a revoked session says so and saves nothing", async ({ page, student }) => {
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  const { error } = await admin.auth.admin.signOut(
    (await readSession(page.context()))!.access_token,
    "global",
  );
  expect(error).toBeNull();
  await expireAccess(page.context());
  const answered = page.waitForResponse((r) => !!r.request().headers()["next-action"]);
  await page.getByRole("radio", { name: "Dark" }).check();
  const answer = await answered;
  expect([answer.status(), new URL(answer.url()).pathname]).toEqual([200, "/settings"]);
  await expect(page.getByRole("radiogroup", { name: "Theme" })).toHaveAccessibleDescription(SIGNED_OUT);
  const { data } = await admin.from("profiles").select("theme").eq("id", student.id).single();
  expect(data!.theme).toBe("system");
});
