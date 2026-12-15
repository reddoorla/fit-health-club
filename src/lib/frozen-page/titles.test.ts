import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { composeTitle, SITE_NAME } from "$lib/seo";

// The seeded documents' meta titles (the seed's own record of what it wrote,
// matching/spec/frozen-docs.json), as the page's <title> composes them: the
// site's own name once, never "X - X", never Reddoor (LEDGER "[patch] meta title").
const docs = JSON.parse(readFileSync("matching/spec/frozen-docs.json", "utf8")) as Record<
  string,
  { meta_title: string }
>;

describe("the seeded page titles", () => {
  it("home's is the site name alone", () => {
    expect(composeTitle(docs.home!.meta_title)).toBe(SITE_NAME);
  });

  it.each(Object.keys(docs))("%s names the site once", (uid) => {
    const title = composeTitle(docs[uid]!.meta_title);
    expect(title.split(SITE_NAME).length - 1).toBe(1);
    expect(title).not.toMatch(/reddoor/i);
  });
});
