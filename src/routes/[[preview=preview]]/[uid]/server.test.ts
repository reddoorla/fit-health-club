import { describe, expect, it, vi } from "vitest";

// The location pages' load: each frozen document renders with its own
// template, and /pinnacle keeps live's noindex (it is outside live's sitemap).
vi.mock("$lib/prismicio", () => ({ isPlaceholderRepo: false, createClient: () => ({}) }));
vi.mock("$lib/frozen-page/load", () => ({
  resolveFrozen: async (_client: unknown, uid: string) => ({ frozen: true, uid }),
}));
vi.mock("$lib/page-load", () => ({ loadPage: async () => ({ page: null }) }));

const { load } = await import("./+page.server");
const run = (uid: string) => load({ params: { uid }, fetch, cookies: {} } as never);

describe("a location page's load", () => {
  it.each(["the-pointe", "the-tower", "media-studios"])("%s is indexable", async (uid) => {
    expect(await run(uid)).toMatchObject({ frozen: true, uid, noindex: false });
  });

  it("/pinnacle keeps live's noindex", async () => {
    expect(await run("pinnacle")).toMatchObject({ frozen: true, noindex: true });
  });

  it("/home answers a permanent redirect to /", async () => {
    await expect(run("home")).rejects.toMatchObject({ status: 308, location: "/" });
  });
});
