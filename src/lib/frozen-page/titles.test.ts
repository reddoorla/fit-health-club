import { describe, expect, it } from "vitest";

import { composeTitle, SITE_NAME } from "$lib/seo";
// @ts-expect-error -- a plain .mjs seed script with JSDoc types only.
import { PAGES, TITLES } from "../../../scripts/seed/seed-frozen.mjs";

// The seeded meta titles, as the page's <title> composes them: the site's own
// name once, never "X - X", never Reddoor (LEDGER "[patch] meta title").
describe("the seeded page titles", () => {
  it("home's is the site name alone", () => {
    expect(composeTitle((TITLES as Record<string, string>).home)).toBe(SITE_NAME);
  });

  it.each(PAGES as string[])("%s names the site once", (uid) => {
    const title = composeTitle((TITLES as Record<string, string>)[uid]);
    expect(title.split(SITE_NAME).length - 1).toBe(1);
    expect(title).not.toMatch(/reddoor/i);
  });
});
