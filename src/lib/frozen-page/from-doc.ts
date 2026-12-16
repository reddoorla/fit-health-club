import { asText } from "@prismicio/client";

// Map a Prismic `frozen_page` document's slots into the shape <FrozenPage> wants.
// The migrate (reddoor-maintenance migrate-frozen command) writes each slot as
// { key, kind, text? (Rich Text), image? (Image), media_url? (Text) }. Image
// slots carry a Prismic Image; non-image media (video/pdf) carry a url in
// media_url instead (an Image field rejects them). Text is decoded by Prismic,
// so re-encode it for the template's {@html} substitution — matching the frozen
// template's raw (entity-encoded) form.

export interface FrozenDocSlot {
  key: string;
  kind: string;
  text?: unknown;
  image?: {
    url?: string | null;
    alt?: string | null;
    dimensions?: { width?: number | null } | null;
  } | null;
  media_url?: string | null;
}

export interface FrozenRenderSlot {
  key: string;
  kind: "text" | "image";
  text?: string;
  url?: string;
  alt?: string;
  /** The Prismic image's own width (its crop's, when cropped); none for `media_url`. */
  width?: number;
  /** The rendition for screens 800px wide and narrower, when it differs (load.ts). */
  phoneUrl?: string;
  /** Held back until it nears the viewport (load.ts, defer.ts). */
  defer?: boolean;
}

/** A coach's Contact address slot (scripts/frozen/clean-template.mjs). */
const COACH_EMAIL_KEY = /^e\.\d+$/;

const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    // A text slot also fills an attribute (a coach's `mailto:` address).
    .replace(/"/g, "&quot;");

export function frozenSlotsFromDoc(slots: FrozenDocSlot[]): FrozenRenderSlot[] {
  return slots.map((s) => {
    if (s.kind === "image") {
      const url = s.image?.url || s.media_url || undefined;
      const width = s.image?.url ? (s.image.dimensions?.width ?? undefined) : undefined;
      return { key: s.key, kind: "image", url, alt: s.image?.alt ?? "", width };
    }
    // An empty text slot renders `&nbsp;`, as live's markup has where a slot
    // is blank (the spacer line between the two leasing agents, `h.t10`): an
    // empty string would collapse that line.
    const text: string = asText(s.text as never) ?? "";
    if (text.trim()) return { key: s.key, kind: "text", text: escapeHtml(text) };
    // A coach's address (`e.N`) fills an href, where `&nbsp;` is no address.
    return { key: s.key, kind: "text", text: COACH_EMAIL_KEY.test(s.key) ? "" : "&nbsp;" };
  });
}
