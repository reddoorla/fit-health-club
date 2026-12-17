import { readdirSync, readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";

// A face declared at one weight never uses its file's weight axis: the browser
// clamps the axis to the declared weight, so the rest is bytes every visitor
// downloads for nothing. The serif's was 75KB of the 122KB file that held the
// location pages' Lighthouse LCP under live's (P1-145). Each `@font-face` in
// src/app.css whose `font-weight` is one value is read here, and its woff2's
// `fvar` table must list no `wght` axis. Only src/app.css and the top level of
// static/fonts are scanned. A face with no `font-weight` is read as 400, though
// the CSS initial value is `auto`: that only ever adds a face to the check.

const KNOWN_TAGS = (
  "cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp " +
  "hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL " +
  "SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx " +
  "opbd prop trak Zapf Silf Glat Gloc Feat Sill"
)
  .match(/.{4}\s?/g)!
  .map((t) => t.slice(0, 4));

interface Axis {
  tag: string;
  min: number;
  max: number;
}

/** The variation axes of a woff2 font file, from its `fvar` table; none for a
 *  static font. */
export function woff2Axes(bytes: Buffer): Axis[] {
  if (bytes.toString("latin1", 0, 4) !== "wOF2") throw new Error("not a woff2 file");
  const numTables = bytes.readUInt16BE(12);
  let at = 48;
  const base128 = (): number => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = bytes[at++]!;
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    throw new Error("bad UIntBase128");
  };
  const tables: { tag: string; length: number }[] = [];
  for (let i = 0; i < numTables; i++) {
    const flags = bytes[at++]!;
    let tag = KNOWN_TAGS[flags & 0x3f];
    if ((flags & 0x3f) === 63) {
      tag = bytes.toString("latin1", at, at + 4);
      at += 4;
    }
    if (!tag) throw new Error(`unknown table index ${flags & 0x3f}`);
    const version = flags >> 6;
    const origLength = base128();
    const transformed =
      tag === "glyf" || tag === "loca" ? version === 0 : tag === "hmtx" ? version === 1 : false;
    tables.push({ tag, length: transformed ? base128() : origLength });
  }
  const stream = brotliDecompressSync(bytes.subarray(at, at + bytes.readUInt32BE(20)));
  let offset = 0;
  for (const { tag, length } of tables) {
    if (tag === "fvar") {
      const fvar = stream.subarray(offset, offset + length);
      const axesAt = fvar.readUInt16BE(4);
      const axisSize = fvar.readUInt16BE(10);
      return Array.from({ length: fvar.readUInt16BE(8) }, (_, i) => {
        const a = axesAt + i * axisSize;
        return {
          tag: fvar.toString("latin1", a, a + 4),
          min: fvar.readInt32BE(a + 4) / 65536,
          max: fvar.readInt32BE(a + 12) / 65536,
        };
      });
    }
    offset += length;
  }
  return [];
}

interface Face {
  family: string;
  weight: string;
  file: string;
}

const KEYWORD_WEIGHTS: Record<string, string> = { normal: "400", bold: "700" };

/** Every self-hosted woff2 an `@font-face` in `css` names, with its declared
 *  weight: one number for a single weight, two for a range. */
function faces(css: string): Face[] {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...bare.matchAll(/@font-face\s*\{([^}]*)\}/g)].flatMap(([, body]) => {
    const family = /font-family:\s*"?([^";]+)"?/.exec(body!)?.[1] ?? "";
    // The last declaration wins in CSS, so the last one is read.
    const declared =
      [...body!.matchAll(/font-weight:\s*([^;}]+)/g)].at(-1)?.[1]?.trim() ?? "normal";
    const weight = declared
      .toLowerCase()
      .split(/\s+/)
      .map((w) => KEYWORD_WEIGHTS[w] ?? w)
      .join(" ");
    return [...body!.matchAll(/url\(\s*["']?\/?(fonts\/[^"')]+\.woff2)["']?\s*\)/g)].map((m) => ({
      family,
      weight,
      file: m[1]!,
    }));
  });
}

const declared = faces(readFileSync("src/app.css", "utf-8"));
const NUMBER = String.raw`\d+(?:\.\d+)?`;
const isSingle = (f: Face) =>
  new RegExp(`^${NUMBER}$`).test(f.weight) ||
  (new RegExp(`^${NUMBER} ${NUMBER}$`).test(f.weight) &&
    Number(f.weight.split(" ")[0]) === Number(f.weight.split(" ")[1]));
const isReadable = (f: Face) => isSingle(f) || new RegExp(`^${NUMBER} ${NUMBER}$`).test(f.weight);
const shipped = readdirSync("static/fonts")
  .filter((name) => name.endsWith(".woff2"))
  .map((name) => `fonts/${name}`);

describe("self-hosted font files", () => {
  it("every shipped woff2 is named by an @font-face it can read", () => {
    expect(shipped.length).toBeGreaterThan(0);
    expect(shipped.filter((file) => !declared.some((f) => f.file === file))).toEqual([]);
  });

  it("every face naming a shipped file has a weight it can read: one value or a range", () => {
    const unreadable = declared.filter((f) => shipped.includes(f.file) && !isReadable(f));
    expect(unreadable.map((f) => `${f.file}: ${f.weight}`)).toEqual([]);
  });

  it("reads a variable font's axes", () => {
    const axes = woff2Axes(readFileSync("static/fonts/montserrat-latin.woff2"));
    expect(axes.map((a) => a.tag)).toContain("wght");
  });

  for (const face of declared.filter(isSingle)) {
    it(`${face.family} (${face.file}), declared at ${face.weight}, ships no weight axis`, () => {
      const axes = woff2Axes(readFileSync(`static/${face.file}`));
      expect(axes.filter((a) => a.tag === "wght")).toEqual([]);
    });
  }
});
