// The edits made to a freshly frozen template before it is committed under
// src/lib/frozen-page/frozen/. The template's raw text ships to the browser
// (it is the frozen page's data) and sits in the server bundle, so what must
// not reach a visitor has to be out of the file itself, not only out of the
// rendered page. Each edit is a `matching/LEDGER.md` line. Re-runnable: a
// cleaned template comes back unchanged.
//
//   node scripts/frozen/clean-template.mjs src/lib/frozen-page/frozen/*.html

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/**
 * Cloudflare's email obfuscation: first hex byte is the XOR key, the rest are
 * the address's characters.
 * @param {string} hex
 */
export function decodeCfEmail(hex) {
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i < hex.length; i += 2)
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  return out;
}

const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/**
 * @param {string} html a frozen template
 * @returns {string}
 */
export function cleanTemplate(html) {
  // Numbering continues after any coach slot a previous run made.
  let coach = Math.max(0, ...[...html.matchAll(/⟦t:e\.(\d+)⟧/g)].map((m) => Number(m[1])));
  return (
    html
      // Live's form posts to the builder with two hidden inputs and an
      // attached-flag the builder's script reads; the form is rewired at
      // render (src/lib/frozen-page/form.ts) and none of them mean anything here.
      .replace(/<input type="hidden" name="blux-form" value="[^"]*">/g, "")
      .replace(
        /<input class="blux-form-timing" type="hidden" name="blux-timing" value="[^"]*">/g,
        "",
      )
      .replace(/ data-blux-attached="1"/g, "")
      // Cloudflare email protection. A `#<hex>` link becomes the `mailto:` it
      // hides; a protected address (`data-cfemail`, its text the slot that
      // holds the address) becomes a `mailto:` link to it. The decoding
      // script lived on Cloudflare's CDN, which this site is not behind.
      .replace(
        /href="\/cdn-cgi\/l\/email-protection#([0-9a-fA-F]+)"/g,
        (_, hex) => `href="mailto:${attr(decodeCfEmail(hex))}"`,
      )
      .replace(
        /<a href="\/cdn-cgi\/l\/email-protection" class="__cf_email__" data-cfemail="([0-9a-fA-F]+)">/g,
        (_, hex) => `<a href="mailto:${attr(decodeCfEmail(hex))}">`,
      )
      // The location pages' feature tiles each carry, in `data-media`, the
      // builder's escaped markup for the photo its overlay script would show,
      // with the builder's image host in it. Nothing here reads it.
      .replace(/ data-media="&lt;[^"]*"/g, "")
      // The coaches' "Contact" links: live's feed script fills each
      // `mailto:{{email}}` from its data. Each becomes a text slot (`e.1`, `e.2`
      // … in page order), seeded with the address live shows
      // (scripts/seed/coach-emails.json), so an editor can change it.
      .replace(/href="mailto:\{\{email\}\}"/g, () => `href="mailto:⟦t:e.${++coach}⟧"`)
      // The page's Google Fonts request: the site serves Montserrat itself
      // (src/app.css), so no font request leaves it.
      .replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/[^"]*"[^>]*>/g, "")
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of process.argv.slice(2)) {
    const before = await readFile(file, "utf8");
    const after = cleanTemplate(before);
    if (after !== before) await writeFile(file, after);
    console.log(`${file}: ${after === before ? "unchanged" : "cleaned"}`);
  }
}
