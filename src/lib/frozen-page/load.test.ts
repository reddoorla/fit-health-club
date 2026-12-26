import { describe, it, expect } from "vitest";
import { NotFoundError } from "@prismicio/client";
import { buildFrozenData, resolveFrozen } from "./load";
import { DEFER_BELOW } from "./defer";
import { frozenArtifacts, type FrozenArtifact } from "./artifacts";
import type { FrozenPageDoc } from "./frozen-page-doc";
import docs from "../../../matching/spec/frozen-docs.json";

const art: FrozenArtifact = {
  template: "<div>⟦t:s0.t0⟧<i style='background-image:url(⟦i:s0.i0⟧)'></i></div>",
  styleCss: ".x{color:red}",
  widths: {},
};

const doc: FrozenPageDoc = {
  uid: "home",
  data: {
    title: "The Pointe",
    meta_title: "The Pointe | Home",
    meta_description: "desc",
    meta_image: { url: "https://images.prismic.io/og.jpg", alt: "Storefront" },
    slots: [
      {
        key: "s0.i0",
        kind: "image",
        image: { url: "https://images.prismic.io/x.jpg" },
      },
      {
        key: "s0.t0",
        kind: "text",
        text: [{ type: "paragraph", text: "Hi", spans: [] }] as never,
      },
    ],
  },
};

describe("buildFrozenData", () => {
  it("composes artifact + doc into the <FrozenPage> render shape", () => {
    const d = buildFrozenData(art, doc);
    expect(d.frozen).toBe(true);
    expect(d.template).toBe(art.template);
    expect(d.styleCss).toBe(art.styleCss);
    expect(d.title).toBe("The Pointe");
    // snake_case keys — the shape the layout <Seo> reads (matches pageMeta()).
    expect(d.meta_title).toBe("The Pointe | Home");
    expect(d.meta_description).toBe("desc");
    expect(d.meta_image).toBe("https://images.prismic.io/og.jpg");
    expect(d.meta_image_alt).toBe("Storefront");
    expect(d.slots.find((s) => s.key === "s0.i0")?.url).toBe("https://images.prismic.io/x.jpg");
    expect(d.slots.find((s) => s.key === "s0.t0")?.text).toBe("Hi");
  });
});

describe("buildFrozenData sizes each image by its slot's painted width", () => {
  const sized = (widths: FrozenArtifact["widths"], width?: number) => {
    const d = buildFrozenData(
      { ...art, widths },
      {
        ...doc,
        data: {
          ...doc.data,
          slots: [
            {
              key: "s0.i0",
              kind: "image",
              image: {
                url: "https://images.prismic.io/fit/hero.jpg?auto=format,compress",
                dimensions: width ? { width, height: 100 } : undefined,
              },
            } as never,
          ],
        },
      },
    );
    const s = d.slots[0]!;
    const w = (u?: string) => (u ? new URL(u).searchParams.get("w") : null);
    return { desktop: w(s.url), phone: w(s.phoneUrl) };
  };

  it("reads the slot's own entry", () => {
    expect(sized({ "s0.i0": { desktop: 1440, phone: 800 } }, 3900)).toEqual({
      desktop: "2200",
      phone: "800",
    });
    expect(sized({ "s0.i0": { desktop: 288, phone: 205 } }, 3900)).toEqual({
      desktop: "600",
      phone: "500",
    });
  });

  it("caps at the image's own width from Prismic", () => {
    expect(sized({ "s0.i0": { desktop: 413, phone: 427 } }, 400)).toEqual({
      desktop: "400",
      phone: null,
    });
  });

  it("leaves an image with no known width unsized", () => {
    expect(sized({ "s0.i0": { desktop: 1440, phone: 800 } })).toEqual({
      desktop: null,
      phone: null,
    });
  });

  it("does not read another slot's entry", () => {
    expect(sized({ "s0.i1": { desktop: 288, phone: 205 } }, 3900)).toEqual({
      desktop: "2200",
      phone: "800",
    });
  });
});

describe("resolveFrozen — the Blux-only fall-through guarantee", () => {
  const client = { getByUID: async () => doc };

  it("returns null when the repo has NO committed artifact for the uid (native/catalog site)", async () => {
    // Empty artifact map = the starter template / any non-frozen repo.
    expect(await resolveFrozen(client, "home", {})).toBeNull();
  });

  it("returns null with NO query for prototype-member uids on a non-frozen repo", async () => {
    // A plain-object map inherits Object.prototype names; the own-key guard must
    // still treat these as "no artifact" (no spurious frozen_page query).
    for (const uid of ["toString", "constructor", "__proto__", "hasOwnProperty", "valueOf"]) {
      let queried = false;
      const spy = {
        getByUID: async () => {
          queried = true;
          return doc;
        },
      };
      expect(await resolveFrozen(spy, uid, {})).toBeNull();
      expect(queried, `uid "${uid}" must not query`).toBe(false);
    }
  });

  it("returns null (falls through) when the artifact exists but no frozen_page doc is published", async () => {
    const missClient = {
      getByUID: async () => {
        throw new NotFoundError("No documents were returned", "https://x", undefined);
      },
    };
    expect(await resolveFrozen(missClient, "home", { home: art })).toBeNull();
  });

  it("returns frozen render data only when BOTH artifact and doc are present", async () => {
    const d = await resolveFrozen(client, "home", { home: art });
    expect(d?.frozen).toBe(true);
    expect(d?.slots).toHaveLength(2);
  });

  it("does not query Prismic at all when there is no artifact (no extra request on native sites)", async () => {
    let queried = false;
    const spyClient = {
      getByUID: async () => {
        queried = true;
        return doc;
      },
    };
    await resolveFrozen(spyClient, "home", {});
    expect(queried).toBe(false);
  });
});

describe("buildFrozenData defers an image well below the fold (defer.ts)", () => {
  const deferOf = (top?: number) =>
    buildFrozenData(
      { ...art, widths: { "s0.i0": { desktop: 400, phone: 400, top } } },
      doc,
    ).slots.find((s) => s.key === "s0.i0")!.defer;

  it("defers a slot measured at or below DEFER_BELOW", () => {
    expect(deferOf(DEFER_BELOW)).toBe(true);
    expect(deferOf(5000)).toBe(true);
  });

  it("keeps a slot above it, or never measured, eager", () => {
    expect(deferOf(0)).toBe(false);
    expect(deferOf(DEFER_BELOW - 1)).toBe(false);
    expect(deferOf(undefined)).toBe(false);
    expect(buildFrozenData(art, doc).slots.find((s) => s.key === "s0.i0")!.defer).toBe(false);
  });
});

describe("a photograph placed several times on a page", () => {
  it("loads at once at one size, whichever of its places loads at once", () => {
    // The Tower's opening band and one of its tiles hold the same photograph.
    const data = (docs as unknown as Record<string, FrozenPageDoc["data"]>)["the-tower"]!;
    const { slots } = buildFrozenData(frozenArtifacts["the-tower"]!, { uid: "the-tower", data });
    const [band, tile] = ["h.i3", "h.i5"].map((key) => slots.find((s) => s.key === key)!);
    expect(new URL(tile!.url!).pathname).toBe(new URL(band!.url!).pathname);
    expect([band!.defer, tile!.defer]).toEqual([false, false]);
    expect([tile!.url, tile!.phoneUrl]).toEqual([band!.url, band!.phoneUrl]);
  });
});
