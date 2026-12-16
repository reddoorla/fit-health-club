import { describe, expect, it } from "vitest";
import { frozenSlotsFromDoc } from "./from-doc";

describe("frozenSlotsFromDoc", () => {
  it("maps image → url and alt, media_url fallback, and re-encodes decoded text", () => {
    const out = frozenSlotsFromDoc([
      {
        key: "s0.i0",
        kind: "image",
        image: { url: "https://images.prismic.io/x.jpg", alt: "Lobby with navy sofas" },
        media_url: null,
      },
      {
        key: "s8.i2",
        kind: "image",
        image: {},
        media_url: "https://r.cdn.prismic.io/v.mp4",
      },
      {
        key: "s0.t0",
        kind: "text",
        text: [{ type: "paragraph", text: "2255 & 2233 Ontario", spans: [] }],
      },
    ]);
    expect(out).toEqual([
      {
        key: "s0.i0",
        kind: "image",
        url: "https://images.prismic.io/x.jpg",
        alt: "Lobby with navy sofas",
      },
      { key: "s8.i2", kind: "image", url: "https://r.cdn.prismic.io/v.mp4", alt: "" },
      { key: "s0.t0", kind: "text", text: "2255 &amp; 2233 Ontario" },
    ]);
  });

  it("yields undefined url for an empty image with no media_url", () => {
    const [slot] = frozenSlotsFromDoc([{ key: "s0.i0", kind: "image", image: {} }]);
    expect(slot!.url).toBeUndefined();
  });

  it("renders an empty text slot as &nbsp;, keeping the line live's markup keeps", () => {
    const [blank, spaces] = frozenSlotsFromDoc([
      { key: "h.t10", kind: "text", text: [] },
      { key: "h.t11", kind: "text", text: [{ type: "paragraph", text: "  ", spans: [] }] },
    ]);
    expect(blank.text).toBe("&nbsp;");
    expect(spaces.text).toBe("&nbsp;");
  });

  it("escapes a quote, since a coach's address slot fills an href", () => {
    const [slot] = frozenSlotsFromDoc([
      { key: "e.1", kind: "text", text: [{ type: "paragraph", text: 'a"b@c.com', spans: [] }] },
    ]);
    expect(slot!.text).toBe("a&quot;b@c.com");
  });

  it("renders a cleared coach address as nothing, not &nbsp;", () => {
    const [slot] = frozenSlotsFromDoc([{ key: "e.2", kind: "text", text: [] }]);
    expect(slot!.text).toBe("");
  });
});
