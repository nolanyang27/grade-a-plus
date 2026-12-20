import { globSync } from "node:fs";
import { expect, test } from "../support/e2e";

const sheets = globSync("content/courses/*/units/*/cheatsheet.yaml").map((file) => file.split("/"));

test("every cheat sheet prints on one page", async ({ page, student }) => {
  test.skip(test.info().project.name !== "desktop", "Paper is the same size from a phone.");
  test.setTimeout(60_000 + sheets.length * 10_000);
  void student;
  expect(sheets.length).toBeGreaterThan(0);
  for (const [, , course, , unit] of sheets) {
    await page.goto(`/c/${course}/${unit}/cheat-sheet`);
    await expect(page.locator(".sheet")).toBeVisible();
    const pdf = await page.pdf({ preferCSSPageSize: true });
    expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g), `${course} ${unit}`).toHaveLength(1);
  }
});
