import { describe, expect, it } from "vitest";
import { substitute, styleTag, ANY_TOKEN_RE, DECORATIVE_SLOTS, type SlotValue } from "./substitute";

const vals = (o: Record<string, SlotValue>) => new Map(Object.entries(o));

describe("substitute", () => {
  it("replaces text tokens", () => {
    const out = substitute("<h1>⟦t:s0.t0⟧</h1>", vals({ "s0.t0": { text: "Hello" } }));
    expect(out).toBe("<h1>Hello</h1>");
  });

  it("replaces background-image tokens with a quoted url (comma-safe)", () => {
    const out = substitute(
      `<div style="background-image:url(⟦i:s0.i0⟧)"></div>`,
      vals({ "s0.i0": { url: "https://img/x.jpg?auto=format,compress" } }),
    );
    expect(out).toContain(`url('https://img/x.jpg?auto=format,compress')`);
  });

  it("replaces bare image tokens in src/href", () => {
    const out = substitute(
      `<video src="⟦i:s1.i0⟧"></video>`,
      vals({ "s1.i0": { url: "https://cdn/v.mp4" } }),
    );
    expect(out).toBe(`<video src="https://cdn/v.mp4"></video>`);
  });

  it("resolves a missing key to empty and never leaves a raw token", () => {
    const out = substitute(
      "<p>⟦t:missing⟧</p><i style='background-image:url(⟦i:gone⟧)'></i>",
      vals({}),
    );
    expect(ANY_TOKEN_RE.test(out)).toBe(false);
  });
});

describe("styleTag", () => {
  it("wraps css in a style element", () => {
    expect(styleTag(".x{color:red}")).toBe("<style>.x{color:red}</style>");
  });

  describe("alt text on background images", () => {
    const tpl =
      `<div class="img" data-media="a.jpg" style="width: 10px;background-image:url(⟦i:s0.i0⟧)"><div class="mediaRatio"></div></div>` +
      `<div class="img" style="background-image:url(⟦i:s0.i1⟧)"></div>`;

    it("makes an image with alt text an img with that name", () => {
      const out = substitute(
        tpl,
        new Map([
          ["s0.i0", { url: "https://images.prismic.io/a.jpg", alt: 'Lobby "east" & desk' }],
          ["s0.i1", { url: "https://images.prismic.io/b.png", alt: "" }],
        ]),
      );
      const doc = new DOMParser().parseFromString(out, "text/html");
      const [named, decorative] = [...doc.querySelectorAll<HTMLElement>(".img")];
      expect(named!.getAttribute("role")).toBe("img");
      expect(named!.getAttribute("aria-label")).toBe('Lobby "east" & desk');
      expect(named!.getAttribute("style")).toContain("url('https://images.prismic.io/a.jpg')");
      // Empty alt is decorative: nothing names it, as nothing names a CSS background.
      expect(decorative!.hasAttribute("role")).toBe(false);
      expect(decorative!.hasAttribute("aria-label")).toBe(false);
    });

    it("leaves an image with no slot value unnamed", () => {
      const out = substitute(tpl, new Map());
      expect(out).not.toContain("role=");
      expect(out).not.toContain("⟦");
    });
  });
});

describe("substitute — editor-typed URLs", () => {
  const one = (template: string, url: string) =>
    substitute(template, new Map<string, SlotValue>([["k", { url }]]));

  it("cannot break out of a video src attribute", () => {
    const out = one('<video src="⟦i:k⟧" controls>', 'https://x/a.mp4" onloadstart="alert(1)');
    expect(out).toBe('<video src="https://x/a.mp4&quot; onloadstart=&quot;alert(1)" controls>');
  });

  it("cannot break out of a CSS url() or its style attribute", () => {
    const out = one(
      '<div style="background-image: url(⟦i:k⟧);">',
      'https://x/a.png\') ;" onmouseover="alert(1)',
    );
    expect(out).not.toMatch(/onmouseover="/);
    expect(out).toMatch(
      /^<div style="background-image: url\('https:\/\/x\/a\.png%27%29%20;%22%20onmouseover=%22alert%281%29'\);">$/,
    );
  });

  it("cannot break out through an entity the HTML parser decodes", () => {
    const out = one(
      '<div style="background-image: url(⟦i:k⟧);">',
      "https://x/a.png&apos;&#41;;position:fixed;x:&apos;",
    );
    // Every & reaches the parser as &amp;, so no entity decodes into a quote
    // or a parenthesis that would close the url().
    expect(out.match(/&(?!amp;)/g)).toBeNull();
    expect(out).toBe(
      "<div style=\"background-image: url('https://x/a.png&amp;apos;&amp;#41;;position:fixed;x:&amp;apos;');\">",
    );
  });

  it("keeps a Prismic image URL's query string intact once the attribute is parsed", () => {
    const url = "https://images.prismic.io/r/a.png?auto=format,compress&rect=0,0,10,10&w=10&h=10";
    const out = one('<div style="background-image: url(⟦i:k⟧);">', url);
    expect(out).toContain(`url('${url.replace(/&/g, "&amp;")}')`);
  });

  it("drops a URL that is not http(s) or root-relative", () => {
    expect(one('<video src="⟦i:k⟧">', "javascript:alert(1)")).toBe('<video src="">');
  });

  it("keeps a root-relative URL (the self-hosted film)", () => {
    expect(one('<video src="⟦i:k⟧">', "/media/film.mp4")).toBe('<video src="/media/film.mp4">');
  });
});

describe("substitute — decorative icon slots", () => {
  it("never names an icon that sits beside its own label, whatever its alt", () => {
    const tpl = '<div class="ib" style="background-image: url(⟦i:s2.i0⟧);"></div>';
    const out = substitute(
      tpl,
      new Map<string, SlotValue>([["s2.i0", { url: "https://x/gym.png", alt: "Kettlebell icon" }]]),
    );
    expect([...DECORATIVE_SLOTS].sort()).toEqual([
      "s2.i0",
      "s2.i1",
      "s2.i2",
      "s2.i3",
      "s2.i4",
      "s4.i1",
      "s4.i2",
      "s4.i3",
      "s4.i4",
    ]);
    expect(out).not.toContain("aria-label");
    expect(out).not.toContain('role="img"');
  });
});
