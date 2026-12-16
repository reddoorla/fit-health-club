import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { renditionWidth, sizeImage, withWidth, DESKTOP_CAP, PHONE_CAP } from "./image-widths";

const PRISMIC = "https://images.prismic.io/fit-health-club/abc_photo.jpg?auto=format,compress";
const w = (url: string | undefined) => (url ? new URL(url).searchParams.get("w") : null);

describe("renditionWidth", () => {
  it("asks for twice the painted width, rounded up to 100", () => {
    expect(renditionWidth(288, 1920, DESKTOP_CAP)).toBe(600);
    expect(renditionWidth(301, 1920, DESKTOP_CAP)).toBe(700);
    expect(renditionWidth(300, 1920, DESKTOP_CAP)).toBe(600);
  });

  it("never asks for more than the image's own width", () => {
    // imgix's default fit=clip scales up, so an unchecked 2x would inflate it.
    expect(renditionWidth(413, 400, DESKTOP_CAP)).toBe(400);
  });

  it("caps each tier", () => {
    expect(renditionWidth(1640, 7697, DESKTOP_CAP)).toBe(2200);
    expect(renditionWidth(911, 7697, PHONE_CAP)).toBe(800);
  });

  it("is capped only by the tier when the image's width is unknown", () => {
    expect(renditionWidth(1640, undefined, DESKTOP_CAP)).toBe(2200);
  });

  it("asks for the cap when the painted width is not positive", () => {
    expect(renditionWidth(0, 3900, PHONE_CAP)).toBe(PHONE_CAP);
    expect(renditionWidth(-1, 3900, DESKTOP_CAP)).toBe(DESKTOP_CAP);
  });
});

describe("withWidth", () => {
  it("adds w to a Prismic URL and keeps its other parameters", () => {
    const out = new URL(withWidth(PRISMIC, 600));
    expect(out.searchParams.get("w")).toBe("600");
    expect(out.searchParams.get("auto")).toBe("format,compress");
  });

  it("replaces an editor's crop size and keeps the crop", () => {
    // The Pointe's hero, as Prismic serves a cropped image.
    const crop =
      "https://images.prismic.io/fit-health-club/lNLXPrAxL6KslTqe_ThePointe?auto=format%2Ccompress&rect=0%2C0%2C7697%2C3801&w=7697&h=3801";
    const out = new URL(withWidth(crop, 2200));
    expect(out.searchParams.get("w")).toBe("2200");
    expect(out.searchParams.has("h")).toBe(false);
    expect(out.searchParams.get("rect")).toBe("0,0,7697,3801");
  });

  it("leaves any other host, and a URL that does not parse, alone", () => {
    expect(withWidth("https://example.com/a.jpg", 600)).toBe("https://example.com/a.jpg");
    expect(withWidth("/static/a.jpg", 600)).toBe("/static/a.jpg");
  });
});

describe("sizeImage", () => {
  it("gives a slot its desktop rendition and, when narrower, a phone one", () => {
    const out = sizeImage(PRISMIC, 3900, { desktop: 1440, phone: 800 });
    expect(w(out.url)).toBe("2200");
    expect(w(out.phoneUrl)).toBe("800");
  });

  it("gives no phone rendition when it would be the same width", () => {
    const out = sizeImage(PRISMIC, 1920, { desktop: 288, phone: 205 });
    expect(w(out.url)).toBe("600");
    // 205 x 2 rounds up to 500; a different width, so a phone rendition.
    expect(w(out.phoneUrl)).toBe("500");
    const same = sizeImage(PRISMIC, 400, { desktop: 413, phone: 427 });
    expect(w(same.url)).toBe("400");
    expect(same.phoneUrl).toBeUndefined();
  });

  it("sizes a slot that only paints on a phone (a portrait slide) by its phone width", () => {
    const out = sizeImage(PRISMIC, 1501, { desktop: 0, phone: 590 });
    expect(w(out.url)).toBe("800");
    expect(out.phoneUrl).toBeUndefined();
  });

  it("gives a slot with no measured width the caps", () => {
    const out = sizeImage(PRISMIC, 3900, undefined);
    expect(w(out.url)).toBe(String(DESKTOP_CAP));
    expect(w(out.phoneUrl)).toBe(String(PHONE_CAP));
  });

  it("leaves a Prismic URL unsized when the image's own width is unknown", () => {
    // A `media_url` slot carries no dimensions; imgix would scale a 600px logo
    // up to 2200 (review round 1, F2).
    expect(sizeImage(PRISMIC, undefined, { desktop: 1440, phone: 800 })).toEqual({ url: PRISMIC });
  });

  it("asks for the caps when an entry has no positive width", () => {
    const out = sizeImage(PRISMIC, 3900, { desktop: 0, phone: 0 });
    expect(w(out.url)).toBe(String(DESKTOP_CAP));
    expect(w(out.phoneUrl)).toBe(String(PHONE_CAP));
  });

  it("leaves an empty slot and a non-Prismic URL as they are", () => {
    expect(sizeImage(undefined, 100, { desktop: 1, phone: 1 })).toEqual({ url: undefined });
    expect(sizeImage("https://cdn/v.mp4", undefined, undefined)).toEqual({
      url: "https://cdn/v.mp4",
    });
  });
});

describe("the committed widths", () => {
  const dir = "src/lib/frozen-page/frozen/";
  const pages = readdirSync(dir)
    .filter((f) => f.endsWith(".html"))
    .map((f) => f.slice(0, -".html".length));

  it.each(pages)("%s: every image slot in the template has a measured width", (uid) => {
    const template = readFileSync(`${dir}${uid}.html`, "utf8");
    const widths = JSON.parse(readFileSync(`${dir}${uid}.widths.json`, "utf8")) as Record<
      string,
      { desktop: number; phone: number }
    >;
    const keys = [...template.matchAll(/⟦i:([^⟧]+)⟧/g)].map((m) => m[1]!);
    expect(keys.length).toBeGreaterThan(0);
    const missing = keys.filter((k) => !(widths[k] && widths[k].desktop + widths[k].phone > 0));
    expect(missing).toEqual([]);
  });
});
