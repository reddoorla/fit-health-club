// Live's home slider shows a second, portrait photograph on each slide at
// 600px and narrower (the builder's `data-swaps-600-*` attributes, read by its
// script). The freeze keeps only the wide photograph, so at 390 the slides
// showed the wide one cropped, with its baked-in title cut off. This carries
// each swap as an image slot of its own:
// - in the template, the slide's style gains `--rd-swap-600:url(⟦i:m.iN⟧)`
//   ahead of its own background, which FROZEN_ENHANCE_CSS swaps in at 600px;
// - in the freeze manifest, slot `m.iN` names the portrait file, so the seed
//   uploads it and binds it like any other image.
// Re-runnable: a template or manifest that has the swaps is left unchanged.
//
//   node scripts/frozen/mobile-swaps.mjs \
//     src/lib/frozen-page/frozen/home.html \
//     matching/spec/capture/pages/index.html \
//     matching/spec/freeze/home.slots.json
//
// LEDGER "[patch] mobile photographs".

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/**
 * Every element live gives a 600px swap: its id, and the swap's URL in the
 * form the freeze records a rendition (`//<host>/<site>/w:<n>/<file>`).
 * @param {string} captured the live page's served HTML
 * @returns {{ id: string, url: string }[]}
 */
export function findSwaps(captured) {
  return [...captured.matchAll(/<[a-z]+\b[^>]*\bdata-swaps="600"[^>]*>/g)].flatMap(([tag]) => {
    const id = /\bid="([^"]+)"/.exec(tag)?.[1];
    const base = /\bdata-swaps-600-base="([^"]+)"/.exec(tag)?.[1];
    const media = /\bdata-swaps-600-media="([^"]+)"/.exec(tag)?.[1];
    const size = /\bdata-swaps-600-size="(\d+)"/.exec(tag)?.[1] ?? "1500";
    return id && base && media ? [{ id, url: `${base}w:${size}/${media}` }] : [];
  });
}

/** The CSS custom property a slide's portrait photograph is carried in. */
export const SWAP_VAR = "--rd-swap-600";

/**
 * @param {string} template
 * @param {{ id: string }[]} swaps
 */
export function addSwapTokens(template, swaps) {
  return swaps.reduce((out, { id }, i) => {
    const re = new RegExp(`(<[a-z]+ id="${id}"[^>]*?\\bstyle=")(?!${SWAP_VAR})`);
    if (!re.test(out)) {
      if (!out.includes(`id="${id}"`)) throw new Error(`no element ${id} in the template`);
      return out; // already carries its swap
    }
    return out.replace(re, `$1${SWAP_VAR}:url(⟦i:m.i${i}⟧);`);
  }, template);
}

/**
 * @param {{ slots: { key: string, kind: string, url?: string, section?: string }[] }} manifest
 * @param {{ url: string }[]} swaps
 */
export function addSwapSlots(manifest, swaps) {
  const slots = manifest.slots.filter((s) => !s.key.startsWith("m."));
  return {
    ...manifest,
    slots: [
      ...slots,
      ...swaps.map(({ url }, i) => ({ key: `m.i${i}`, kind: "image", url, section: "m" })),
    ],
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [templateFile, capturedFile, manifestFile] = process.argv.slice(2);
  if (!templateFile || !capturedFile || !manifestFile)
    throw new Error("usage: mobile-swaps.mjs <template> <captured page> <freeze manifest>");
  const swaps = findSwaps(await readFile(capturedFile, "utf8"));
  const template = await readFile(templateFile, "utf8");
  await writeFile(templateFile, addSwapTokens(template, swaps));
  const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
  await writeFile(manifestFile, JSON.stringify(addSwapSlots(manifest, swaps), null, 2) + "\n");
  console.log(`${swaps.length} swaps: ${swaps.map((s) => s.id).join(", ")}`);
}
