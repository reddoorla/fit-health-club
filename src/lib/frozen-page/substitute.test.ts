import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  substitute,
  styleTag,
  ANY_TOKEN_RE,
  DECORATIVE_MEDIA,
  innerOf,
  type SlotValue,
} from "./substitute";
import { DEFER_ATTR } from "./defer";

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

  it("puts a slot's phone rendition in --rd-phone beside its own background", () => {
    const out = substitute(
      `<div style="--rd-swap-600:url(⟦i:m.i0⟧);background-size:cover;background-image:url(⟦i:s0.i0⟧)"></div>`,
      vals({
        "s0.i0": { url: "https://img/x.jpg?w=2200", phoneUrl: "https://img/x.jpg?w=800" },
        "m.i0": { url: "https://img/p.jpg?w=800", phoneUrl: "https://img/p.jpg?w=500" },
      }),
    );
    expect(out).toContain(
      `background-image:url('https://img/x.jpg?w=2200');--rd-phone:url('https://img/x.jpg?w=800')`,
    );
    // The portrait swap is a phone photograph already: it carries no phone var.
    expect(out).toContain(`--rd-swap-600:url('https://img/p.jpg?w=800');`);
    expect(out.match(/--rd-phone:/g)).toHaveLength(1);
  });

  it("emits no --rd-phone when the slot has no phone rendition", () => {
    const out = substitute(
      `<div style="background-image:url(⟦i:s0.i0⟧)"></div>`,
      vals({ "s0.i0": { url: "https://img/x.jpg?w=400" } }),
    );
    expect(out).not.toContain("--rd-phone");
  });

  it("escapes the phone rendition like the desktop one", () => {
    const out = substitute(
      `<div style="background-image:url(⟦i:s0.i0⟧)"></div>`,
      vals({ "s0.i0": { url: "https://img/x.jpg", phoneUrl: "https://img/x.jpg?a=')\"><b>" } }),
    );
    expect(out).toContain(`--rd-phone:url('https://img/x.jpg?a=%27%29%22%3E%3Cb%3E')`);
    expect(out).not.toContain("<b>");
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

describe("substitute — decorative images", () => {
  const altText = JSON.parse(readFileSync("scripts/seed/alt-text.json", "utf8")) as Record<
    string,
    { decorative: boolean }
  >;

  it("is alt-text.json's decorative set", () => {
    const decorative = Object.entries(altText)
      .filter(([, v]) => v.decorative)
      .map(([k]) => k);
    expect([...DECORATIVE_MEDIA].sort()).toEqual(decorative.sort());
  });

  it("never names an image placed as decoration, whatever its alt", () => {
    const tpl =
      '<div class="ib" data-media="68e89fc6-ba74-4759-9fba-af0e1a15cd00.jpg" style="background-image: url(⟦i:s4.i0⟧);"></div>';
    const out = substitute(
      tpl,
      new Map<string, SlotValue>([["s4.i0", { url: "https://x/fair.jpg", alt: "A health fair" }]]),
    );
    expect(out).not.toContain("aria-label");
    expect(out).not.toContain('role="img"');
  });

  it("names any other placed image by its alt", () => {
    const tpl =
      '<div class="ib" data-media="25b9c008-2bae-4f30-bd5e-9a16e9540775.jpg" style="background-image: url(⟦i:s1.i0⟧);"></div>';
    const out = substitute(
      tpl,
      new Map<string, SlotValue>([["s1.i0", { url: "https://x/t.jpg", alt: "The Tower" }]]),
    );
    expect(out).toContain('role="img" aria-label="The Tower"');
  });
});

describe("substitute — an image behind links", () => {
  // The home slider's slides: a photograph as the background of a block that
  // holds two links. `role="img"` there would make the links presentational.
  const slide =
    '<div id="slide" style="background-image:url(⟦i:s3.i0⟧)"><div class="block-holder"><div><a href="/the-tower">Center Information</a></div></div></div>' +
    '<div id="photo" style="background-image:url(⟦i:s5.i0⟧)"><div class="mediaRatio"></div></div>';
  const out = substitute(
    slide,
    new Map<string, SlotValue>([
      ["s3.i0", { url: "https://x/a.jpg", alt: "The Tower: lounge" }],
      ["s5.i0", { url: "https://x/b.jpg", alt: "Two people planking" }],
    ]),
  );
  const doc = new DOMParser().parseFromString(out, "text/html");

  it("labels a group with the alt when the element holds a link", () => {
    const el = doc.getElementById("slide")!;
    expect(el.getAttribute("role")).toBe("group");
    expect(el.getAttribute("aria-label")).toBe("The Tower: lounge");
  });

  it("keeps role=img for an image that holds no control", () => {
    expect(doc.getElementById("photo")!.getAttribute("role")).toBe("img");
  });

  it("innerOf reads to the element's own close, past nested ones", () => {
    const html = "<div a><div><div></div></div><a></a></div><div>after</div>";
    expect(innerOf(html, "<div a>".length, "div")).toBe("<div><div></div></div><a></a>");
  });
});

describe("a tag's other attributes", () => {
  const slot = vals({ "s0.i0": { url: "https://img/a.jpg", alt: "Lobby", defer: true } });
  const bg = "background-image:url(⟦i:s0.i0⟧)";
  const tagOf = (tpl: string) =>
    new DOMParser().parseFromString(substitute(tpl, slot), "text/html").querySelector("div")!;

  it.each([
    ["before", `<div title="a > b" style="${bg}"></div>`],
    ["after", `<div style="${bg}" title="a > b"></div>`],
  ])("a > in a quoted value %s the style does not end the tag", (_, tpl) => {
    const el = tagOf(tpl);
    expect(el.getAttribute("title")).toBe("a > b");
    expect(el.getAttribute("role")).toBe("img");
    expect(el.getAttribute("aria-label")).toBe("Lobby");
    expect(el.hasAttribute(DEFER_ATTR)).toBe(true);
    expect(el.textContent).toBe("");
  });

  it("a data-style names no background: it is neither labelled nor held back", () => {
    const el = tagOf(`<div data-style="${bg}"></div>`);
    expect(el.hasAttribute("role")).toBe(false);
    expect(el.hasAttribute(DEFER_ATTR)).toBe(false);
  });

  it("a data-role is no role: the image is still labelled", () => {
    expect(tagOf(`<div data-role="x" style="${bg}"></div>`).getAttribute("role")).toBe("img");
  });
});

describe("markDeferred (defer.ts)", () => {
  const tpl =
    `<div class="a" style="background-size:cover;background-image:url(⟦i:s0.i0⟧)"><b>x</b></div>` +
    `<div class="b" style="--rd-swap-600:url(⟦i:m.i0⟧);background-image:url(⟦i:s0.i1⟧)"></div>`;

  it("marks the element of a deferred slot, and only that one", () => {
    const out = substitute(
      tpl,
      vals({
        "s0.i0": { url: "https://img/a.jpg", defer: true },
        "s0.i1": { url: "https://img/b.jpg" },
        "m.i0": { url: "https://img/p.jpg", defer: true },
      }),
    );
    expect(out.match(new RegExp(DEFER_ATTR, "g"))).toHaveLength(1);
    expect(out).toMatch(new RegExp(`<div class="a" style="[^"]*a\\.jpg'\\)" ${DEFER_ATTR}>`));
    // The portrait swap's slot is not the element's own background: no mark.
    expect(out).toMatch(/<div class="b" style="[^"]*"><\/div>/);
    // Its photograph is still in the markup, for a browser without script.
    expect(out).toContain(`background-image:url('https://img/a.jpg')`);
  });

  it("marks nothing when no slot is deferred", () => {
    const out = substitute(tpl, vals({ "s0.i0": { url: "https://img/a.jpg" } }));
    expect(out).not.toContain(DEFER_ATTR);
  });
});
