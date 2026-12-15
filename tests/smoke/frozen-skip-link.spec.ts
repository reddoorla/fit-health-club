import { expect, test } from "@playwright/test";
import { frozenPath, LOCATION_UIDS } from "./routes";

// A frozen page renders without the app's chrome (src/routes/+layout.svelte),
// so it carries its own skip link. It must be the first Tab stop and move focus
// to the bands' container, which enhance.ts marks role="main" (WCAG 2.4.1).
for (const uid of ["home", LOCATION_UIDS[0]!]) {
  test(
    `the frozen ${uid} page's first Tab stop skips to its main landmark`,
    { tag: "@smoke" },
    async ({ page }) => {
      await page.goto(frozenPath(uid));
      await expect(page.locator('#page-content[role="main"]')).toHaveCount(1);
      await page.keyboard.press("Tab");
      const skip = page.locator(":focus");
      await expect(skip).toHaveText("Skip to main content");
      await expect(skip).toHaveAttribute("href", "#page-content");
      await page.keyboard.press("Enter");
      await expect(page.locator("#page-content")).toBeFocused();
      // The bands start at the top of the page, the hero first.
      expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(0);
    },
  );
}
