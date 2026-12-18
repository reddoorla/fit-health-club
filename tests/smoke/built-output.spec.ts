import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isPlaceholderRepo } from "./routes";

// The built output must not carry the template's brand or the stock CDN hosts
// the client's own copy was pulled from. This reads what `pnpm build` wrote:
// `build/` is the directory netlify.toml publishes, and `.svelte-kit/output/`
// holds the server bundle the functions are made from. The text of both is
// scanned, because a string in either one reaches a visitor. A source map is
// not scanned: its `sourcesContent` copies every source file, comments
// included, and a map is read only by a debugger, so a comment in source is not
// a string a visitor is served (the Nav comment that failed this gate on
// 2026-12-14 was in a map and nowhere in the bundle's code).
//
// Positive evidence is required: a missing or empty directory fails, because a
// scan of nothing finds nothing and would pass.

const BUILD = fileURLToPath(new URL("../../build/", import.meta.url));
const KIT_OUTPUT = fileURLToPath(new URL("../../.svelte-kit/output/", import.meta.url));

const BINARY = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".ico",
  ".woff",
  ".woff2",
  ".mp4",
  ".webm",
  ".mp3",
  ".gz",
]);

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

// Maps are skipped only in the server bundle: a map under build/ is served to
// any visitor who asks for it, so there it is scanned like everything else.
const textFiles = (dir: string, { skipMaps = false } = {}) =>
  walk(dir).filter(
    (f) => !BINARY.has(extname(f).toLowerCase()) && !(skipMaps && f.endsWith(".map")),
  );

const FORBIDDEN: [label: string, pattern: RegExp][] = [
  ["the Blux template name", /blux/i],
  ["the Blux CDN host dv4tl7yyk1zlp", /dv4tl7yyk1zlp\.cloudfront\.net/i],
  ["the Blux CDN host d3syaxnfm3oj0e", /d3syaxnfm3oj0e\.cloudfront\.net/i],
  // Live serves its addresses through Cloudflare's email obfuscation, whose
  // decoder script the frozen page does not load: an obfuscated link would
  // reach a visitor as "[email protected]" (scripts/frozen/clean-template.mjs).
  ["a Cloudflare email-protection link", /cdn-cgi|__cf_email__|data-cfemail/i],
  // Live's fonts come from Typekit and Google Fonts. The frozen page's serif is
  // FreightText Pro from Reddoor's own Adobe Fonts kit (use.typekit.net, with
  // p.typekit.net for its page-view @import); no other Typekit host is allowed.
  // The starter's CSP names fonts.googleapis.com as a host, so the stylesheet
  // path is what is forbidden, not the host name.
  ["a Google Fonts stylesheet", /fonts\.googleapis\.com\/css/i],
  [
    "a Typekit host other than the kit's two, or another kit on use.typekit.net",
    /\/\/(?:(?!use\.typekit\.net(?![\w.-])|p\.typekit\.net(?![\w.-]))[\w.-]*typekit\.net|use\.typekit\.net\/(?!noj4tji\.css|af\/)[\w-]+\.css)/i,
  ],
  ["a Google Maps embed", /maps\.googleapis\.com|google\.com\/maps\/embed/i],
];

const hits = (files: string[], pattern: RegExp) =>
  files.filter((file) => pattern.test(readFileSync(file, "utf8")));

test("the build wrote a site: build/ holds html and js", { tag: "@smoke" }, () => {
  const files = walk(BUILD);
  // The prerendered pages are the four location pages (`/` posts its form, so
  // it renders per request). A placeholder repo, the local-only hatch that
  // throws under CI (routes.ts), has no documents and so prerenders none.
  if (!isPlaceholderRepo)
    expect(files.filter((f) => f.endsWith(".html")).length, "html files in build/").toBeGreaterThan(
      0,
    );
  expect(files.filter((f) => f.endsWith(".js")).length, "js files in build/").toBeGreaterThan(0);
  expect(walk(KIT_OUTPUT).length, ".svelte-kit/output holds files").toBeGreaterThan(0);
});

for (const [label, pattern] of FORBIDDEN) {
  test(`no built file carries ${label}`, { tag: "@smoke" }, () => {
    const offending = [
      ...hits(textFiles(BUILD), pattern),
      ...hits(textFiles(KIT_OUTPUT, { skipMaps: true }), pattern),
    ];
    expect(offending, `${pattern} in the built output`).toEqual([]);
  });
}

test("no built page title carries the Reddoor brand", { tag: "@smoke" }, () => {
  const pages = walk(BUILD).filter((f) => f.endsWith(".html"));
  const titled = pages.flatMap((file) => {
    const titles = [...readFileSync(file, "utf8").matchAll(/<title>([^<]*)<\/title>/gi)];
    return titles.filter((m) => /reddoor/i.test(m[1])).map(() => file);
  });
  expect(titled, "pages whose <title> names Reddoor").toEqual([]);
});

// The removed /contact route must not be answered by a redirect or rewrite
// either. Netlify reads a `_redirects` file from the project root, which the
// adapter copies into the published directory, and `[[redirects]]` blocks from
// netlify.toml. Each source is read when present; netlify.toml is always read,
// so a missing file cannot pass by being absent.
const NETLIFY_TOML = fileURLToPath(new URL("../../netlify.toml", import.meta.url));
const ROOT_REDIRECTS = fileURLToPath(new URL("../../_redirects", import.meta.url));
const BUILT_REDIRECTS = join(BUILD, "_redirects");
// A source matches whether written as a path, a splat (`/contact/*`) or a
// domain-qualified URL (`https://www.example.com/contact`).
const isContact = (source: string) => {
  const path = source
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\/[^/]+/, "")
    .replace(/\/\*$/, "")
    .replace(/\/+$/, "");
  return path === "/contact" || path.startsWith("/contact/");
};

const redirectSources = (file: string) =>
  existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#"))
        .map((line) => line.split(/\s+/)[0])
    : [];

test("no redirect or rewrite rule takes /contact as its source", { tag: "@smoke" }, () => {
  const toml = readFileSync(NETLIFY_TOML, "utf8");
  expect(toml, "netlify.toml read").toContain("[build]");
  // `from` in a [[redirects]] block or an inline table, and `path` of an edge
  // function, which can answer a route the same way.
  const tomlSources = [...toml.matchAll(/\b(?:from|path)\s*=\s*["']([^"']+)["']/g)].map(
    (m) => m[1],
  );

  const offending = [
    ...tomlSources,
    ...redirectSources(ROOT_REDIRECTS),
    ...redirectSources(BUILT_REDIRECTS),
  ].filter(isContact);
  expect(offending, "rules whose source is /contact").toEqual([]);
});
