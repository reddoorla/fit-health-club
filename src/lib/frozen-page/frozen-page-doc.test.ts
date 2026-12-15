import { describe, it, expect } from "vitest";
import { NotFoundError, RepositoryNotFoundError } from "@prismicio/client";
import { getFrozenPageDoc, FROZEN_PAGE_TYPE } from "./frozen-page-doc";

describe("getFrozenPageDoc", () => {
  it("returns the frozen_page doc queried by type + uid", async () => {
    const doc = { uid: "home", data: { title: "T", slots: [] } };
    let sawType = "";
    let sawUid = "";
    const client = {
      getByUID: async (type: string, uid: string) => {
        sawType = type;
        sawUid = uid;
        return doc;
      },
    };
    expect(await getFrozenPageDoc(client, "home")).toBe(doc);
    expect(sawType).toBe(FROZEN_PAGE_TYPE);
    expect(sawUid).toBe("home");
  });

  it("returns null when the doc — or the frozen_page type — is absent", async () => {
    const client = {
      getByUID: async () => {
        throw new NotFoundError("No documents were returned", "https://x", undefined);
      },
    };
    expect(await getFrozenPageDoc(client, "home")).toBeNull();
  });

  it("rethrows any other failure, so a prerender cannot quietly ship the fallback page", async () => {
    for (const err of [
      new Error("fetch failed"),
      new RepositoryNotFoundError("Repository not found", "https://x", undefined),
    ]) {
      const client = {
        getByUID: async () => {
          throw err;
        },
      };
      await expect(getFrozenPageDoc(client, "home")).rejects.toBe(err);
    }
  });
});
