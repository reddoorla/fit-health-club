// Frozen-page render: substitute the freeze template's slot tokens with current
// content values. The freeze (reddoor-maintenance freeze command) tokenizes every
// editable leaf — text runs as `⟦t:KEY⟧`, image urls as `⟦i:KEY⟧` (inside a CSS
// `url(...)` for backgrounds, or bare in a `src`/`href`). This is the inverse.
// The token grammar is single-sourced there; kept in lockstep by the gate tests.

import { DEFER_ATTR } from "./defer";

export interface SlotValue {
  /** For text slots — already HTML-safe (see FrozenPage). */
  text?: string;
  /** For image slots — a resolved url (Prismic-hosted in production). */
  url?: string;
  /** For image slots — the Prismic image's alt text; empty means decorative. */
  alt?: string;
  /** For image slots — the phone rendition, when it differs (image-widths.ts). */
  phoneUrl?: string;
  /** For image slots — held back until it nears the viewport (defer.ts). */
  defer?: boolean;
}

const TEXT_RE = /⟦t:([^⟧]+)⟧/g;
const IMG_URL_RE = /url\(⟦i:([^⟧]+)⟧\)/g;
const BG_IMG_RE = /background-image:url\(⟦i:([^⟧]+)⟧\)/g;
const IMG_BARE_RE = /⟦i:([^⟧]+)⟧/g;
/** Any residual token — a render bug if one survives substitution. */
export const ANY_TOKEN_RE = /⟦[ti]:[^⟧]+⟧/;

/**
 * Images decorative wherever they are placed, whatever the field's alt says,
 * named by the file live placed there (the tag's `data-media`, which the
 * template keeps): the home hero's backdrop behind its headline, and the
 * amenity tiles beside their own captions on every location page. Prismic
 * fills an empty image alt from the asset's library alt, so an editor cannot
 * clear it to mark one decorative; the place decides. The set is
 * `scripts/seed/alt-text.json`'s `decorative` entries (substitute.test.ts).
 */
export const DECORATIVE_MEDIA: ReadonlySet<string> = new Set([
  "62b0591c-eb75-4742-8425-ac3461461cf5.jpg",
  "68e89fc6-ba74-4759-9fba-af0e1a15cd00.jpg",
  "89f89987-6282-4a2f-bab4-db72ef0893af.jpg",
  "54b55eb4-be8a-4841-88c9-a19db3a2dbda.jpg",
  "cae3b78c-5d56-4f89-96e5-eeba9abbd9b4.jpg",
  "819c49e0-214a-479a-b8c3-c8ed61514a4d.jpg",
  "3f8faf6e-3d9f-448b-b46d-f1d1652cab85.jpg",
  "bed5c43e-3096-4ee3-8bbd-bc5c09434a7e.jpg",
  "a6517ca0-f6a3-4294-877d-f07c91964027.jpg",
]);

const MEDIA_RE = /\bdata-media="([^"]+)"/;

const escapeAttr = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// An opening tag whose style carries an image token: every image on the frozen
// page is a CSS background on a `div`, so it has no `alt` to fill. Quoted values
// are stepped over whole on both sides of the style, so a `>` inside one does
// not end the tag, and `\s` before `style=` keeps `data-style=` out.
const BG_TAG_RE =
  /<([a-z][\w-]*)\b((?:[^>"]|"[^"]*")*?\sstyle="[^"]*url\(⟦i:([^⟧]+)⟧\)[^"]*")((?:[^>"]|"[^"]*")*)>/g;

/**
 * Give each background image its alt text (LEDGER "[patch] alt text"). A slot
 * whose Prismic image has alt text makes its element `role="img"` with that
 * text as its `aria-label`; an image with empty alt is decorative and gets
 * nothing, so assistive technology skips it, as it skips any CSS background.
 * Runs before substitution, while the token still names the slot.
 */
export function annotateAlts(template: string, values: Map<string, SlotValue>): string {
  return template.replace(
    BG_TAG_RE,
    (tag, name: string, attrs: string, key: string, rest: string, at: number, whole: string) => {
      const media = MEDIA_RE.exec(tag)?.[1];
      const alt = media && DECORATIVE_MEDIA.has(media) ? "" : values.get(key)?.alt?.trim();
      if (!alt || /\srole=/.test(tag)) return tag;
      // An image is presentational inside, so `role="img"` on an element that
      // holds a link would hide that link (axe `nested-interactive`, the home
      // slider's slides). There the alt labels a group instead.
      const role = CONTROL_RE.test(innerOf(whole, at + tag.length, name)) ? "group" : "img";
      return `<${name}${attrs}${rest} role="${role}" aria-label="${escapeAttr(alt)}">`;
    },
  );
}

const CONTROL_RE = /<(?:a|button|input|select|textarea)\b/i;

// An opening tag whose own background is an image slot.
const OWN_BG_TAG_RE =
  /<([a-z][\w-]*)\b((?:[^>"]|"[^"]*")*?\sstyle="[^"]*background-image:url\(⟦i:([^⟧]+)⟧\)[^"]*")((?:[^>"]|"[^"]*")*)>/g;

/**
 * Mark each element whose own background's slot is deferred with DEFER_ATTR
 * (defer.ts). Runs before substitution, while the token still names the slot.
 */
export function markDeferred(template: string, values: Map<string, SlotValue>): string {
  return template.replace(
    OWN_BG_TAG_RE,
    (tag, name: string, attrs: string, key: string, rest: string) =>
      values.get(key)?.defer ? `<${name}${attrs}${rest} ${DEFER_ATTR}>` : tag,
  );
}

/** The markup inside the element whose opening tag ends at `from`, found by
 *  counting that tag name's opens and closes (the templates are well formed). */
export function innerOf(html: string, from: number, name: string): string {
  const re = new RegExp(`<(/?)${name}\\b[^>]*>`, "gi");
  re.lastIndex = from;
  let depth = 1;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(from, m.index);
  }
  return html.slice(from);
}

/** Only an http(s) or root-relative URL reaches the markup. A slot's
 *  `media_url` is free text an editor types, so anything else renders empty. */
function safeUrl(url: string | undefined): string {
  const u = (url ?? "").trim();
  return /^(https?:\/\/|\/)/i.test(u) ? u : "";
}

/** A URL inside `style="…url('…')…"`: the quote, the parentheses and the
 *  attribute's own quote are percent-encoded, so the value cannot close the
 *  `url()`, the declaration or the attribute; and the result is attribute-
 *  escaped, so an entity (`&apos;`, `&#41;`) cannot decode back into one. Every
 *  `url(⟦i:…⟧)` in the template is inside a `style` attribute, where the parser
 *  turns `&amp;` back into the `&` an imgix query needs (review round 2). */
function cssUrl(url: string | undefined): string {
  return safeUrl(url).replace(
    /['"()\\<>\s]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase(),
  );
}

const cssUrlValue = (url: string | undefined): string => `url('${escapeAttr(cssUrl(url))}')`;

/** The phone tier's custom property (FROZEN_ENHANCE_CSS swaps it in at 800px and below). */
export const PHONE_VAR = "--rd-phone";

/**
 * Replace every slot token in `template` with its value from `values`. A missing
 * key resolves to empty (never leaves a raw token). CSS `url(...)` image tokens
 * are quoted so query-string commas (`?auto=format,compress`) stay valid. An
 * element's own background whose slot has a phone rendition carries it in
 * PHONE_VAR beside the desktop one (image-widths.ts).
 */
export function substitute(template: string, values: Map<string, SlotValue>): string {
  return markDeferred(annotateAlts(template, values), values)
    .replace(TEXT_RE, (_, key: string) => values.get(key)?.text ?? "")
    .replace(BG_IMG_RE, (_, key: string) => {
      const v = values.get(key);
      const phone = v?.phoneUrl ? `;${PHONE_VAR}:${cssUrlValue(v.phoneUrl)}` : "";
      return `background-image:${cssUrlValue(v?.url)}${phone}`;
    })
    .replace(IMG_URL_RE, (_, key: string) => cssUrlValue(values.get(key)?.url))
    .replace(IMG_BARE_RE, (_, key: string) => escapeAttr(safeUrl(values.get(key)?.url)));
}

/**
 * Wrap the freeze's extracted CSS in a `<style>` element for injection via
 * `{@html}` in `<svelte:head>`. This lives in a `.ts` module on purpose: a
 * literal `<style>`/`</style>` token in `.svelte` source makes Svelte's parser
 * try to extract it as the component's own style block, which breaks
 * `svelte-check` (`element_unclosed: <script> was left open`). Building the tag
 * in TS keeps that token out of the component source.
 */
export function styleTag(css: string): string {
  return `<style>${css}</style>`;
}
