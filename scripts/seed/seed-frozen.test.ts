import { describe, expect, it } from "vitest";
import * as prismic from "@prismicio/client";
// @ts-expect-error -- plain .mjs script, no type declarations
import { findPublished, TYPE } from "./seed-frozen.mjs";

function fakeClient(published: number, byUid: () => Promise<unknown>) {
  const calls: string[] = [];
  return {
    calls,
    get: async ({ filters }: { filters: string[] }) => {
      calls.push(`get ${filters.join(" ")}`);
      return {
        total_results_size: published,
        results: Array.from({ length: Math.min(published, 1) }, () => ({ type: TYPE })),
      };
    },
    getByUID: (type: string, uid: string) => {
      calls.push(`getByUID ${type}/${uid}`);
      return byUid();
    },
  };
}

describe("findPublished", () => {
  it("finds nothing to update before any document of the type is published, without a uid query", async () => {
    // Before the first publish the Content API rejects the uid field itself.
    const client = fakeClient(0, () =>
      Promise.reject(new Error("unexpected field 'my.frozen_page.uid'")),
    );
    expect(await findPublished(client, "home", prismic)).toBeNull();
    expect(client.calls).toEqual([`get ${prismic.filter.at("document.type", TYPE)}`]);
  });

  it("returns the published document once the type has one", async () => {
    const doc = { id: "abc", uid: "home" };
    const client = fakeClient(5, () => Promise.resolve(doc));
    expect(await findPublished(client, "home", prismic)).toBe(doc);
  });

  it("treats not found as nothing to update", async () => {
    const client = fakeClient(5, () =>
      Promise.reject(new prismic.NotFoundError("", "", undefined)),
    );
    expect(await findPublished(client, "home", prismic)).toBeNull();
  });

  it("stops on any other failure rather than creating a second document", async () => {
    const client = fakeClient(5, () => Promise.reject(new Error("503 Service Unavailable")));
    await expect(findPublished(client, "home", prismic)).rejects.toThrow("503");
  });
});
