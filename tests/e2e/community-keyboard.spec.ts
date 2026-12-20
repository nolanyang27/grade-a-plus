// Community with no mouse: every step uses only keys, and focus has to be somewhere visible after each one.
import { randomBytes } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { admin, expect, test } from "../support/e2e";
import { focusProblem } from "../support/focus";
import { makeUser, removeUser } from "../support/local";

const COURSE = "sample-course";
const UNIT = `${COURSE}.u1`;
/** Letters the language filter can't object to. */
const tag = () => Array.from(randomBytes(8), (b) => "bdghjlmnqrtvwxyz"[b % 16]).join("");

/** Focus is on this, and a student can see that it is. */
async function on(page: Page, target: Locator) {
  await expect(target).toBeFocused();
  await expect.poll(() => focusProblem(page)).toBeNull();
}

/** Presses Tab, or Shift+Tab, until this has focus. */
async function tabTo(page: Page, target: Locator, key: "Tab" | "Shift+Tab" = "Tab") {
  await expect(target).toBeVisible();
  for (let i = 0; i < 150; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return on(page, target);
    await page.keyboard.press(key);
  }
  throw new Error(`${key} never reached ${target}`);
}

async function press(page: Page, target: Locator, key: "Enter" | "Space" = "Enter") {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

test("post, reply, vote, report, edit, and delete", async ({ page, student }) => {
  test.setTimeout(90_000);
  const other = await makeUser("other");
  const [theirs, mine, reply, edited] = ["Their tip", "My question", "My reply", "My edit"].map(
    (text) => `${text} ${tag()}`,
  ) as [string, string, string, string];
  try {
    const seeded = await admin
      .from("comments")
      .insert({ user_id: other.id, course_id: COURSE, unit_id: UNIT, kind: "tip", body: theirs })
      .select("id")
      .single();
    expect(seeded.error).toBeNull();

    const comment = (text: string) => page.getByRole("article").filter({ hasText: text });
    const menu = (text: string) => comment(text).getByLabel(/^More for this/);
    const choice = (text: string, name: string) => comment(text).getByRole("button", { name, exact: true });
    const dialog = page.getByRole("dialog");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const heading = page.getByRole("heading", { name: "Discussion" });

    await test.step("open Community from the course page", async () => {
      await page.goto(`/c/${COURSE}`);
      await press(page, page.getByRole("link", { name: /^Unit 1/ }));
      await expect(page).toHaveURL(/\/u1\/learn$/);
      await press(page, page.getByRole("link", { name: "Community", exact: true }));
      await expect(page).toHaveURL(/\/u1\/community$/);
      await press(page, page.getByRole("link", { name: "See who's studying" }));
      await on(page, page.getByRole("heading", { name: "Who's studying this unit" }));
    });

    await test.step("post", async () => {
      const composer = page.getByLabel("Write a post");
      await tabTo(page, composer, "Shift+Tab");
      await page.keyboard.type(mine);
      await tabTo(page, page.getByLabel("Type"));
      await page.keyboard.type("Tip");
      await expect(page.getByLabel("Type")).toHaveValue("tip");
      await press(page, button("Post"));
      await expect(comment(mine)).toBeVisible();
      await expect(composer).toHaveValue("");
      await on(page, composer);
    });
    // Students wait 20 seconds between posts.
    const earlier = new Date(Date.now() - 60_000).toISOString();
    await admin.from("comments").update({ created_at: earlier }).eq("user_id", student.id);

    await test.step("reply, after changing your mind once", async () => {
      const open = comment(theirs).getByRole("button", { name: "Reply", exact: true });
      const field = page.getByLabel(/^Reply to/);
      await press(page, open);
      await on(page, field);
      await press(page, button("Cancel"));
      await on(page, open);
      await page.keyboard.press("Enter");
      await on(page, field);
      await page.keyboard.type(reply);
      await press(page, button("Post reply"));
      await expect(comment(reply)).toBeVisible();
      await expect(field).toHaveCount(0);
      await on(page, open);
    });

    await test.step("vote, then take it back", async () => {
      const vote = comment(theirs).getByRole("button", { name: /^Helpful/ });
      await tabTo(page, vote, "Shift+Tab");
      for (const [pressed, count] of [
        ["true", 1],
        ["false", 0],
      ] as const) {
        await page.keyboard.press("Space");
        await expect(vote).toHaveAttribute("aria-pressed", pressed);
        await expect(vote).toHaveText(`Helpful (${count})`);
        await expect
          .poll(
            async () =>
              (await admin.from("comment_votes").select("user_id").eq("comment_id", seeded.data!.id)).data
                ?.length,
          )
          .toBe(count);
        await on(page, vote);
      }
    });

    await test.step("report, after backing out twice", async () => {
      await tabTo(page, menu(theirs), "Shift+Tab");
      await page.keyboard.press("Enter");
      await tabTo(page, choice(theirs, "Report"));
      await page.keyboard.press("Escape");
      await expect(choice(theirs, "Report")).toBeHidden();
      await on(page, menu(theirs));

      await page.keyboard.press("Enter");
      await press(page, choice(theirs, "Report"));
      await on(page, dialog.getByRole("button", { name: "Close" }));
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await on(page, menu(theirs));

      await page.keyboard.press("Enter");
      await press(page, choice(theirs, "Report"));
      await press(page, dialog.getByRole("radio").first(), "Space");
      await page.keyboard.press("ArrowDown");
      const second = dialog.getByRole("radio").nth(1);
      await expect(second).toBeChecked();
      await on(page, second);
      await tabTo(page, dialog.getByLabel("Details (optional)"));
      await page.keyboard.type("Not kind");
      await press(page, dialog.getByRole("button", { name: "Send report" }));
      await expect(page.getByText("Thanks. An admin will take a look.")).toBeVisible();
      await expect(dialog).toBeHidden();
      await on(page, menu(theirs));
      const saved = await admin.from("comment_reports").select("user_id").eq("comment_id", seeded.data!.id);
      expect(saved.data).toEqual([{ user_id: student.id }]);
    });

    await test.step("edit", async () => {
      await tabTo(page, menu(mine), "Shift+Tab");
      await page.keyboard.press("Enter");
      await press(page, choice(mine, "Edit"));
      const field = page.getByLabel("Edit your comment");
      await on(page, field);
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type(edited);
      await press(page, button("Save"));
      await expect(comment(edited).getByText("edited", { exact: true })).toBeVisible();
      await on(page, menu(edited));
    });

    await test.step("delete, with the connection down the first time", async () => {
      await page.keyboard.press("Enter");
      await press(page, choice(edited, "Delete"));
      const confirm = dialog.getByRole("button", { name: "Delete" });
      await tabTo(page, confirm);
      await page.context().setOffline(true);
      await page.keyboard.press("Enter");
      await expect(dialog.getByRole("alert")).toContainText("didn't save");
      await on(page, confirm);
      await page.context().setOffline(false);
      await page.keyboard.press("Enter");
      await expect(comment(edited)).toHaveCount(0);
      await expect(dialog).toBeHidden();
      await on(page, heading);

      // A reply goes the same way.
      await tabTo(page, menu(reply));
      await page.keyboard.press("Enter");
      await press(page, choice(reply, "Delete"));
      await press(page, dialog.getByRole("button", { name: "Delete" }));
      await expect(comment(reply)).toHaveCount(0);
      await on(page, heading);
    });
  } finally {
    await admin.from("comments").delete().in("user_id", [student.id, other.id]);
    await removeUser(other);
  }
});
