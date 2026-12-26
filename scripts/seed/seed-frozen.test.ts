import { describe, expect, it } from "vitest";
import * as prismic from "@prismicio/client";
// @ts-expect-error -- plain .mjs script, no type declarations
import { findPublished, migrateRecording, plan, REPOSITORY, TYPE } from "./seed-frozen.mjs";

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

// The real write client, over a fake network: what is on record when a create
// fails depends on when the client hands an id over.
describe("migrateRecording", () => {
  /** A Migration API that answers the first `ok` creates and refuses the next. */
  function run(ok: number, onCreate: (n: number) => void = () => {}) {
    let creates = 0;
    const fetch = async (input: string | URL | Request, init?: RequestInit) => {
      const { hostname } = new URL(input instanceof Request ? input.url : input);
      if (hostname === "migration.prismic.io" && init?.method === "POST") {
        creates++;
        onCreate(creates);
        return creates > ok
          ? new Response("{}", { status: 500 })
          : Response.json({ id: `id-${creates}` }, { status: 201 });
      }
      return Response.json({
        refs: [{ id: "master", ref: "r", isMasterRef: true }],
        languages: [{ id: "en-us", name: "English" }],
        types: {},
        bookmarks: {},
        tags: [],
        forms: {},
      });
    };
    const client = prismic.createWriteClient(REPOSITORY, { writeToken: "t", fetch });
    const migration = prismic.createMigration();
    const created = ["home", "the-pointe"].map((uid) => [
      uid,
      migration.createDocument({ type: TYPE, uid, lang: "en-us", data: {} } as never, uid),
    ]);
    const recorded: Record<string, string> = {};
    const saved: Record<string, string>[] = [];
    const done = migrateRecording(client, migration, created, recorded, (ids: typeof recorded) =>
      saved.push({ ...ids }),
    );
    return { done, recorded, saved };
  }

  it("keeps the id of a document created before the run failed, so a re-run updates it", async () => {
    const { done, saved } = run(1);
    await expect(done).rejects.toThrow();
    const onDisk = saved.at(-1)!;
    expect(Object.values(onDisk)).toEqual(["id-1"]);
    const [uid] = Object.keys(onDisk) as [string];
    expect(plan(uid, null, onDisk)).toEqual({ action: "update", id: "id-1" });
  }, 20_000);

  it("has saved the first id before the second document is asked for", async () => {
    // A run stopped outright (Ctrl-C, a killed container) runs no `finally`.
    let savedByThen = -1;
    const r = run(1, (n) => {
      if (n === 2) savedByThen = r.saved.length;
    });
    await expect(r.done).rejects.toThrow();
    expect(savedByThen).toBe(1);
  }, 20_000);
});
