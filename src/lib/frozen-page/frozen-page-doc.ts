import { NotFoundError, RepositoryNotFoundError } from "@prismicio/client";
import type { FrozenDocSlot } from "./from-doc";

// A frozen page lives in Prismic as a `frozen_page` document — the same
// duck-typed resolution `page-doc.ts` uses for `catalog_page`: the type is never
// in this template's generated types (the migration adds it to the target repo),
// so it is queried through a minimal read client, and a repo that lacks the type
// simply misses.
export const FROZEN_PAGE_TYPE = "frozen_page";

/** The `frozen_page` document shape the render path consumes. Slots + SEO meta
 * come from Prismic; the template and stylesheet are committed build artifacts. */
export interface FrozenPageDoc {
  uid: string;
  data: {
    title?: string;
    slots: FrozenDocSlot[];
    meta_title?: string;
    meta_description?: string;
    meta_image?: { url?: string | null; alt?: string | null } | null;
  };
}

/** Minimal read surface. Method syntax is load-bearing: it keeps the real,
 * narrowly-typed Prismic client assignable via method-parameter bivariance
 * (same trick as `page-doc.ts`). */
type FrozenReadClient = {
  getByUID(type: string, uid: string): Promise<unknown>;
};

/**
 * Resolve a `frozen_page` doc by uid, or `null` on a genuine miss — including a
 * repo that has no `frozen_page` type at all (querying it just misses). Any
 * other failure (a timeout, a 429, a 5xx, the wrong repository) is rethrown,
 * as `page-load.ts` does: swallowing it would let a prerender quietly ship the
 * native fallback page instead of failing the build.
 */
export async function getFrozenPageDoc(
  client: FrozenReadClient,
  uid: string,
): Promise<FrozenPageDoc | null> {
  try {
    return (await client.getByUID(FROZEN_PAGE_TYPE, uid)) as FrozenPageDoc;
  } catch (err) {
    if (err instanceof NotFoundError && !(err instanceof RepositoryNotFoundError)) return null;
    throw err;
  }
}
