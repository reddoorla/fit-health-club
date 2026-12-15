// Frozen-page render: substitute the freeze template's slot tokens with current
// content values. The freeze (reddoor-maintenance freeze command) tokenizes every
// editable leaf — text runs as `⟦t:KEY⟧`, image urls as `⟦i:KEY⟧` (inside a CSS
// `url(...)` for backgrounds, or bare in a `src`/`href`). This is the inverse.
// The token grammar is single-sourced there; kept in lockstep by the gate tests.

export interface SlotValue {
  /** For text slots — already HTML-safe (see FrozenPage). */
  text?: string;
  /** For image slots — a resolved url (Prismic-hosted in production). */
  url?: string;
  /** For image slots — the Prismic image's alt text; empty means decorative. */
  alt?: string;
}

const TEXT_RE = /⟦t:([^⟧]+)⟧/g;
const IMG_URL_RE = /url\(⟦i:([^⟧]+)⟧\)/g;
const IMG_BARE_RE = /⟦i:([^⟧]+)⟧/g;
/** Any residual token — a render bug if one survives substitution. */
export const ANY_TOKEN_RE = /⟦[ti]:[^⟧]+⟧/;

/**
 * Image slots that sit beside their own text label (the amenity icons and the
 * stats panel's icons and badge): decorative wherever they are, whatever the
 * field's alt says. Prismic fills an empty image alt from the asset's library
 * alt, so an editor cannot clear it to mark one decorative; the place decides.
 */
export const DECORATIVE_SLOTS: ReadonlySet<string> = new Set([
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

const escapeAttr = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// An opening tag whose style carries an image token: every image on the frozen
// page is a CSS background on a `div`, so it has no `alt` to fill.
const BG_TAG_RE =
  /<([a-z][\w-]*)\b((?:[^>"]|"[^"]*")*?\bstyle="[^"]*url\(⟦i:([^⟧]+)⟧\)[^"]*")([^>]*)>/g;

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
    (tag, name: string, attrs: string, key: string, rest: string) => {
      const alt = DECORATIVE_SLOTS.has(key) ? "" : values.get(key)?.alt?.trim();
      if (!alt || /\brole=/.test(tag)) return tag;
      return `<${name}${attrs}${rest} role="img" aria-label="${escapeAttr(alt)}">`;
    },
  );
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

/**
 * Replace every slot token in `template` with its value from `values`. A missing
 * key resolves to empty (never leaves a raw token). CSS `url(...)` image tokens
 * are quoted so query-string commas (`?auto=format,compress`) stay valid.
 */
export function substitute(template: string, values: Map<string, SlotValue>): string {
  return annotateAlts(template, values)
    .replace(TEXT_RE, (_, key: string) => values.get(key)?.text ?? "")
    .replace(IMG_URL_RE, (_, key: string) => `url('${escapeAttr(cssUrl(values.get(key)?.url))}')`)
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
