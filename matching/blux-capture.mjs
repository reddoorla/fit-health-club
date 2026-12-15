// Blux live-site capture. Adapted from reddoor-maintenance
// captures/mantis-landscaping/CAPTURE.md (2026-10-01) for a parameterized ref,
// with video, Google My Maps KML layers and Typekit font files added.
//
// Usage: node matching/blux-capture.mjs <ref> <out>
//
// The output is safe to commit as written (matching/spec/README.md):
// - originals on Blux's originals host (images and video) and Blux's
//   __analytics.js are fetched and hashed into manifest.json, never saved:
//   the originals would ride every clone and build, and the script carries
//   Blux's Google key;
// - each page is saved with any Google API key replaced, and the manifest
//   keeps the served page's sha256 next to the saved copy's.
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, normalize, sep } from "node:path";

const ref = process.argv[2].replace(/\/$/, "");
const out = process.argv[3];
if (!ref || !out) {
  console.error("usage: node matching/blux-capture.mjs <ref> <out>");
  process.exit(2);
}
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
const ORIGINALS = "dv4tl7yyk1zlp.cloudfront.net";
const RENDITIONS = "d3syaxnfm3oj0e.cloudfront.net";
// Built from parts so this file holds no string a secret scan would match.
const KEY = new RegExp("AI" + "za[0-9A-Za-z_-]{35}", "g");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const pages = [];
const files = [];
const failed = [];

async function get(url, headers = {}) {
  const r = await fetch(url, { headers: { "user-agent": UA, ...headers } });
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, type: r.headers.get("content-type"), buf };
}
function save(rel, buf) {
  const p = normalize(join(out, rel));
  // A crafted URL ("..%2F..") must never write outside the output folder.
  if (!p.startsWith(normalize(out) + sep)) throw new Error(`refusing to write outside ${out}: ${rel}`);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, buf);
}
const localFor = (u) => {
  const x = new URL(u);
  const path =
    x.pathname.length > 120
      ? "/" + sha(x.pathname).slice(0, 16) + (/\.\w+$/.exec(x.pathname)?.[0] ?? "")
      : decodeURIComponent(x.pathname).replace(/\.\.+/g, "_");
  return join("files", x.host, path + (x.search ? ".q" + sha(x.search).slice(0, 8) : ""));
};
const decode = (s) => s.replace(/&amp;/g, "&").replace(/\\u0026/g, "&").replace(/\\\//g, "/");
// Fetched and hashed, never saved.
const hashOnly = (u) => new URL(u).host === ORIGINALS || /\/__analytics\.js$/.test(u);

const sm = await get(`${ref}/sitemap.xml`);
save("sitemap.xml", sm.buf);
const smText = sm.buf.toString();
// Pages live serves but leaves out of its sitemap (FIT's /pinnacle, which is
// noindex) are named in EXTRA_PATHS, comma-separated.
const pagePaths = [
  ...new Set([
    ...[...smText.matchAll(/<loc>(http[^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname),
    ...(process.env.EXTRA_PATHS ?? "").split(",").filter(Boolean),
  ]),
];
const titles = Object.fromEntries(
  [
    ...smText.matchAll(/<image:loc>([^<]+)<\/image:loc>\s*<image:title>([^<]*)<\/image:title>/g),
  ].map((m) => [m[1].split("/").pop(), m[2]]),
);

const fileUrls = new Set();
const fallback = new Map();
const kml = [];
let siteId = null;
for (const path of pagePaths) {
  const r = await get(ref + path);
  const html = r.buf.toString();
  const redacted = Buffer.from(html.replace(KEY, "REDACTED-GOOGLE-API-KEY"));
  save(join("pages", path === "/" ? "" : path, "index.html"), redacted);
  // Each element names its own Blux site in data-base: shared assets (logos,
  // icons) live under another site's uuid, so never assume the page's.
  const pairs = [
    ...html.matchAll(/data-base="\/\/[^/]+\/([^/]+)\/"[^>]*?data-media="([^"]+)"/g),
  ].map((m) => ({ site: m[1], media: m[2] }));
  // The page's own site: the Typekit kit names it (`…_blux_site_<uuid>`);
  // failing that, the id most elements carry. Never the first element's,
  // which can be a shared asset.
  const kit = /blux_site_([0-9a-f-]{36})/.exec(html);
  if (kit) siteId = kit[1];
  else {
    const n = {};
    for (const p of pairs) n[p.site] = (n[p.site] ?? 0) + 1;
    siteId = Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? siteId;
  }
  const media = [...new Set([...html.matchAll(/data-media="([^"]+)"/g)].map((m) => m[1]))];
  const mediaSite = Object.fromEntries(pairs.map((p) => [p.media, p.site]));
  const video = [
    ...new Set(
      [...html.matchAll(/\/\/dv4tl7yyk1zlp\.cloudfront\.net\/[^"' )]+\.mp4/g)].map(
        (m) => "https:" + m[0],
      ),
    ),
  ];
  for (const m of html.matchAll(/([A-Za-z_]+):new google\.maps\.KmlLayer\(\{url:"([^"]+)"/g))
    kml.push({ layer: m[1], url: decode(m[2]) });
  pages.push({
    path,
    status: r.status,
    bytes: r.buf.length,
    sha256: sha(r.buf),
    savedSha256: sha(redacted),
    keysRedacted: (html.match(KEY) ?? []).length,
    title: /<title>([^<]*)/.exec(html)?.[1],
    media,
    mediaSite: Object.fromEntries(Object.entries(mediaSite).filter(([, v]) => v !== siteId)),
    video,
  });
  for (const m of media) {
    const site = mediaSite[m] ?? siteId;
    const u = `https://${ORIGINALS}/${site}/${m}`;
    fileUrls.add(u);
    fallback.set(u, `https://${RENDITIONS}/${site}/${m}`);
  }
  for (const v of video) fileUrls.add(v);
  for (const m of html.matchAll(/(?:href|src)="((?:https?:)?\/\/[^"]+|\/__[^"]+)"/g)) {
    let u = decode(m[1]);
    if (u.startsWith("//")) u = "https:" + u;
    if (u.startsWith("/")) u = ref + u;
    if (/\.(css|js|png|jpe?g|gif|svg|woff2?|ico)(\?|$)|fonts\.googleapis|typekit/.test(u))
      fileUrls.add(u);
  }
  for (const m of html.matchAll(/content="(http[^"]+\.(?:jpg|png))"/g))
    fileUrls.add(m[1].replace(/^http:/, "https:"));
  await sleep(600);
}
for (const k of kml) fileUrls.add(k.url);

const fonts = [];
const queue = [...fileUrls];
const seen = new Set();
while (queue.length) {
  const u = queue.shift();
  if (seen.has(u)) continue;
  seen.add(u);
  try {
    const r = await get(u, /typekit/.test(u) ? { referer: ref + "/" } : {});
    if (r.status !== 200) {
      // Some originals answer 403 on the originals host (seen 12-10 for the
      // four assets shared from another Blux site), while the rendition host
      // serves the file. Take that, and say so in the manifest.
      const fb = fallback.get(u);
      if (fb) {
        const f = await get(fb);
        if (f.status === 200) {
          const rel = localFor(fb);
          save(rel, f.buf);
          files.push({
            url: fb,
            path: rel,
            bytes: f.buf.length,
            sha256: sha(f.buf),
            type: f.type,
            title: titles[u.split("/").pop()],
            renditionOf: u,
            originalStatus: r.status,
          });
          continue;
        }
        failed.push({ url: u, status: r.status, fallbackUrl: fb, fallbackStatus: f.status });
        continue;
      }
      failed.push({ url: u, status: r.status });
      continue;
    }
    const keep = !hashOnly(u);
    const rel = keep ? localFor(u) : null;
    if (keep) save(rel, r.buf);
    files.push({
      url: u,
      ...(keep ? { path: rel } : { notCommitted: true }),
      bytes: r.buf.length,
      sha256: sha(r.buf),
      type: r.type,
      title: titles[u.split("/").pop()],
    });
    const text = /text\/css|javascript/.test(r.type ?? "") ? r.buf.toString() : "";
    if (/text\/css/.test(r.type ?? ""))
      for (const m of text.matchAll(/url\(([^)]+)\)/g)) {
        let v = m[1].replace(/["']/g, "");
        if (v.startsWith("//")) v = "https:" + v;
        if (/^https?:/.test(v)) queue.push(v);
      }
    // A Typekit kit lists its faces as URI templates, which no href or url()
    // names. Fetch each face's woff2 so the capture holds the font file whose
    // name table identifies an obfuscated family (`ysxc` and the like).
    if (/use\.typekit\.net/.test(u))
      for (const m of text.matchAll(
        /"family":"([^"]+)","src":"(https:\/\/use\.typekit\.net\/af\/[^"{]+)\{[^"]*","descriptors":\{"weight":"(\d+)","style":"(\w+)"[^}]*"subset_id":(\d+)/g,
      )) {
        const fvd = (m[4] === "italic" ? "i" : "n") + m[3][0];
        const fontUrl = `${m[2]}l?subset_id=${m[5]}&fvd=${fvd}&v=3`;
        fonts.push({ family: m[1], weight: m[3], style: m[4], url: fontUrl });
        queue.push(fontUrl);
      }
  } catch (e) {
    failed.push({ url: u, error: String(e) });
  }
  await sleep(150);
}

const capturedAt = new Date().toISOString();
writeFileSync(
  join(out, "manifest.json"),
  JSON.stringify(
    { ref, host: "blux", bluxSiteId: siteId, capturedAt, pages, kml, fonts, files, failed },
    null,
    2,
  ) + "\n",
);
const total = files.reduce((a, f) => a + f.bytes, 0) + pages.reduce((a, p) => a + p.bytes, 0);
console.log(
  `${pages.length} pages, ${files.length} files, ${(total / 1e6).toFixed(1)} MB, ${failed.length} failed, ${kml.length} kml layers, ${fonts.length} typekit faces, siteId ${siteId}`,
);
