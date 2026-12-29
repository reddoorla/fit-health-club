import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { LOCATION_UIDS, smokeRoutes } from "./routes";

// The site's route contract, asserted over HTTP: the pages a visitor and a
// crawler reach answer 200, and the removed or never-built paths answer 404.
// It reads only the status line, so it needs no page to hydrate and no clock.
// `/` and the location pages follow the same expectation as pages.spec.ts (a
// bare placeholder repo has no documents and answers 404 there), so a green
// run means the same thing in both specs.
const homeStatus = smokeRoutes.find((route) => route.path === "/")?.expectStatus ?? 200;

const routes: [path: string, status: number][] = [
  ["/", homeStatus],
  // Live's four location pages (tbpfit.com/<uid>), one frozen_page each.
  ...LOCATION_UIDS.map((uid): [string, number] => [`/${uid}`, homeStatus]),
  ["/privacy", 200],
  ["/robots.txt", 200],
  ["/sitemap.xml", 200],
  // The starter's contact route was removed: the form lives on `/`, as on
  // live. The dynamic uid route must not answer it either.
  ["/contact", 404],
  ["/this-path-does-not-exist", 404],
  // A lone backslash: Prismic refuses the query it would make, which was a 500.
  ["/%5C", 404],
];

for (const [path, status] of routes) {
  test(`${path} answers ${status}`, { tag: "@smoke" }, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), `HTTP status for ${path}`).toBe(status);
  });
}

// Every page is rendered per request or prerendered; either way its <title>
// is read here over HTTP. The layout composes the title from the page's own,
// so a page that writes its own <svelte:head> title is seen too: every <title>
// in the response counts.
for (const path of ["/", "/privacy", ...LOCATION_UIDS.map((uid) => `/${uid}`)]) {
  test(
    `${path} is served with a <title> that does not name Reddoor`,
    { tag: "@smoke" },
    async ({ request }) => {
      test.skip(
        homeStatus !== 200 && path !== "/privacy",
        "placeholder repo: no frozen_page documents",
      );
      const html = await (await request.get(path, { maxRedirects: 0 })).text();
      const titles = [...html.matchAll(/<title>([^<]*)<\/title>/gi)].map((m) => m[1]);
      expect(titles.length, `<title> elements in ${path}`).toBeGreaterThan(0);
      expect(
        titles.filter((title) => /reddoor/i.test(title)),
        `titles on ${path} that name Reddoor`,
      ).toEqual([]);
      // Live's own titles read "FIT Health Club - FIT Health Club"; the site
      // name stands once (LEDGER "[patch] meta title").
      expect(
        titles.filter((title) => /FIT Health Club\s*[-|]\s*FIT Health Club/i.test(title)),
        `titles on ${path} that double the site name`,
      ).toEqual([]);
    },
  );
}

// Live's /pinnacle is not in its sitemap; it stays reachable and unindexed.
// The robots meta is a production contract the vite dev server deliberately
// does not enforce (NOINDEX_ENFORCED, src/lib/seo.ts), and the gate runs on
// dev unless REDDOOR_GATE_SERVER or package.json `reddoor.gateServer` says
// "preview", and no CI job sets either, so CI skips this. There both halves are
// unit tests: the route's `noindex: true` ([uid]/server.test.ts) and the layout
// passing it on to the robots meta (layout-identity.test.ts). Run this with
// REDDOOR_GATE_SERVER=preview on a build.
const gateServer =
  process.env.REDDOOR_GATE_SERVER ??
  JSON.parse(readFileSync("package.json", "utf-8")).reddoor?.gateServer ??
  "dev";
test("/pinnacle asks not to be indexed", { tag: "@smoke" }, async ({ request }) => {
  test.skip(homeStatus !== 200, "placeholder repo: no frozen_page documents");
  test.skip(gateServer !== "preview", "the dev server does not enforce noindex");
  const html = await (await request.get("/pinnacle", { maxRedirects: 0 })).text();
  expect(html).toMatch(/<meta name="robots" content="[^"]*noindex/);
});
