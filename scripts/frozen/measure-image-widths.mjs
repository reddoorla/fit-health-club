// Measure how wide each frozen image slot paints, and write
// `src/lib/frozen-page/frozen/<uid>.widths.json` (read by image-widths.ts).
//
// For every page, at every 10px from 320 to 1440 (and scrolled to the top and
// to 1500px, so the scrolled header's logo is seen), each element with a
// Prismic background is measured: the width the image is drawn at, from its
// box, its `background-size` (`cover`, `contain`, a length or a percentage)
// and the image's own aspect. A carousel slide parked out of view is measured
// in the box of the slide that is showing, since the slides share one frame.
// Each slot keeps its widest value above PHONE_MAX_VIEWPORT and at or below it,
// and, as `top`, the highest its element sits on the page at any width (the
// photo deferral's input, defer.ts).
//
// Elements are matched to slots by the template tag they came from: its
// `data-media` (live's file name, kept by the freeze) and the files its slots
// hold. A slot no probe sees painted falls back to its tag's own `width: Npx`
// (the white header logo, `h.i0`, which shows only in the open mobile menu,
// at 200px); with none it is left out, and image-widths.ts gives it the caps.
//
//   pnpm build && pnpm exec vite preview --port 4173   (another shell)
//   node scripts/frozen/measure-image-widths.mjs [http://localhost:4173]
//
// Run it against a build whose pages are published (it reads the documents
// from the Content API). Rerun it when a template changes.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FROZEN = `${ROOT}src/lib/frozen-page/frozen/`;
const REPO = "fit-health-club";
// A copy of PHONE_MAX_VIEWPORT in src/lib/frozen-page/image-widths.ts (this
// script cannot import the .ts): change both, or the tiers split.
const PHONE_MAX_VIEWPORT = 800;
const VIEWPORTS = Array.from({ length: (1440 - 320) / 10 + 1 }, (_, i) => 320 + i * 10);

/** The image tags of a template, in order: each one's slot keys and `data-media`. */
export function templateTags(template) {
  return [...template.matchAll(/<[a-z][\w-]*\b[^>]*⟦i:[^>]*>/g)].map(([tag]) => ({
    bg: /background-image:url\(⟦i:([^⟧]+)⟧\)/.exec(tag)?.[1],
    swap: /--rd-swap-600:url\(⟦i:([^⟧]+)⟧\)/.exec(tag)?.[1],
    media: /\bdata-media="([^"]+)"/.exec(tag)?.[1],
    width: Number(/[";]\s*width:\s*(\d+(?:\.\d+)?)px/.exec(tag)?.[1]) || 0,
  }));
}

/** The last path segment of a Prismic image URL: one file per upload. */
export const fileOf = (url) => (url ? new URL(url).pathname.split("/").pop() : undefined);

async function publishedDocs() {
  const api = await (await fetch(`https://${REPO}.cdn.prismic.io/api/v2`)).json();
  const ref = api.refs.find((r) => r.isMasterRef).ref;
  const q = encodeURIComponent('[[at(document.type,"frozen_page")]]');
  const res = await fetch(
    `https://${REPO}.cdn.prismic.io/api/v2/documents/search?ref=${ref}&q=${q}&pageSize=50`,
  );
  return (await res.json()).results;
}

/** In the page: every element whose inline style names a Prismic image. */
function probe() {
  const file = (s) => /images\.prismic\.io\/[^/]+\/([^?'")]+)/.exec(s ?? "")?.[1];
  const out = [];
  for (const el of document.querySelectorAll('[style*="images.prismic.io"]')) {
    const style = el.getAttribute("style");
    const cs = getComputedStyle(el);
    let box = el;
    if (!el.getClientRects().length) {
      const slide = el.closest(".block-subcontent");
      const shown =
        slide && [...slide.parentElement.children].find((c) => c.getClientRects().length);
      box = shown?.querySelector(`.${el.classList[0]}`) ?? null;
    }
    const r = box?.getClientRects().length ? box.getBoundingClientRect() : null;
    out.push({
      media: el.getAttribute("data-media"),
      bgFile: file(/background-image:url\(([^)]*)\)/.exec(style)?.[1]),
      swapFile: file(/--rd-swap-600:url\(([^)]*)\)/.exec(style)?.[1]),
      painted: file(cs.backgroundImage),
      size: cs.backgroundSize.split(",")[0].trim(),
      W: r?.width ?? 0,
      H: r?.height ?? 0,
      top: r ? r.top + window.scrollY : 0,
    });
  }
  return out;
}

/** The width a background is drawn at, in CSS px. */
export function drawnWidth({ size, W, H }, own) {
  const ar = own.width / own.height;
  if (size === "cover") return Math.max(W, H * ar);
  if (size === "contain") return Math.min(W, H * ar);
  const [a, b = "auto"] = size.split(/\s+/);
  const len = (p, ref) =>
    p.endsWith("%") ? (parseFloat(p) / 100) * ref : p.endsWith("px") ? parseFloat(p) : null;
  const w = len(a, W);
  const h = len(b, H);
  if (w != null) return w;
  if (h != null) return h * ar;
  return own.width;
}

async function main() {
  const base = process.argv[2] ?? "http://localhost:4173";
  const docs = await publishedDocs();
  const browser = await chromium.launch();
  for (const doc of docs) {
    const uid = doc.uid;
    const tags = templateTags(await readFile(`${FROZEN}${uid}.html`, "utf8"));
    const slotFile = {};
    const dims = {};
    for (const s of doc.data.slots) {
      if (s.kind !== "image" || !s.image?.url) continue;
      slotFile[s.key] = fileOf(s.image.url);
      dims[slotFile[s.key]] = s.image.dimensions;
    }
    const widest = {};
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${base}${uid === "home" ? "/" : `/${uid}`}`, { waitUntil: "load" });
    // The header logo animates its width over 0.25s when the header flips; a
    // reading mid-transition caught it at 208-224px instead of 300 (review
    // round 1). With transitions and animations off, each reading is settled.
    await page.addStyleTag({
      content: "*,*::before,*::after{transition:none!important;animation:none!important}",
    });
    for (const vw of VIEWPORTS) {
      await page.setViewportSize({ width: vw, height: 900 });
      for (const y of [0, 1500]) {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        await page.waitForTimeout(60);
        const used = new Set();
        for (const e of await page.evaluate(probe)) {
          const i = tags.findIndex(
            (t, j) =>
              !used.has(j) &&
              t.media === e.media &&
              slotFile[t.bg] === e.bgFile &&
              (!t.swap || slotFile[t.swap] === e.swapFile),
          );
          if (i < 0) throw new Error(`${uid}@${vw}: no template tag for ${JSON.stringify(e)}`);
          used.add(i);
          if (!e.W) continue;
          const t = tags[i];
          const key = t.swap && e.painted === e.swapFile && e.painted !== e.bgFile ? t.swap : t.bg;
          const tier = vw > PHONE_MAX_VIEWPORT ? "desktop" : "phone";
          const w = Math.ceil(drawnWidth(e, dims[e.painted]));
          const slot = (widest[key] ??= { desktop: 0, phone: 0 });
          slot[tier] = Math.max(slot[tier], w);
          // The element's highest document top, at any width, for the photo
          // deferral (defer.ts): kept on its background's slot, read at the
          // top of the page, where the header is still in the flow.
          if (y === 0) {
            const own = (widest[t.bg] ??= { desktop: 0, phone: 0 });
            own.top = Math.min(own.top ?? Infinity, Math.floor(e.top));
          }
        }
      }
    }
    await ctx.close();
    for (const t of tags) {
      for (const key of [t.bg, t.swap].filter(Boolean)) {
        if (widest[key] || !t.width || key !== t.bg) continue;
        widest[key] = { desktop: t.width, phone: t.width };
        console.log(`${uid} ${key}: not seen painted; its tag's own width, ${t.width}px`);
      }
    }
    const sorted = Object.fromEntries(
      Object.keys(widest)
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
        .map((k) => [k, widest[k]]),
    );
    await writeFile(`${FROZEN}${uid}.widths.json`, JSON.stringify(sorted, null, 2) + "\n");
    console.log(uid, JSON.stringify(sorted));
  }
  await browser.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
