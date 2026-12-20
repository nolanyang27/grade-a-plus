import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { admin, makeUser, removeUser, type TestUser } from "./local";

export { admin, expect };

/** Signs a browser in as this student by setting the same cookies the server would. */
export async function signInAs(page: Page, user: TestUser) {
  const { data } = await user.client.auth.getSession();
  const jar: { name: string; value: string }[] = [];
  const writer = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => [],
      setAll: (list) => void jar.push(...list.map(({ name, value }) => ({ name, value }))),
    },
  });
  await writer.auth.setSession({
    access_token: data.session!.access_token,
    refresh_token: data.session!.refresh_token,
  });
  await page
    .context()
    .addCookies(
      jar.map((c) => ({ ...c, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" as const })),
    );
}

/** `student` is a new, onboarded student whose browser is signed in. Removed after the test. */
export const test = base.extend<{ student: TestUser }>({
  student: async ({ page }, run) => {
    const user = await makeUser("student");
    await signInAs(page, user);
    await run(user);
    await removeUser(user);
  },
});

export async function expectAccessible(page: Page) {
  // A button halfway through fading in has low contrast for a moment. Check the page once it has settled.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        // One that follows the scroll only ends when the reader gets to the bottom.
        .filter((a) => a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity)
        // One inside a closed menu never ends, because the browser doesn't run it.
        .filter((a) => !(a.effect instanceof KeyframeEffect) || a.effect.target?.checkVisibility())
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  // Where the last click scrolled to can leave a control half under a fixed bar, which axe measures as too small.
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  // The title drops out for a moment while a form's answer updates the page.
  await expect(page).toHaveTitle(/\S/);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
}
