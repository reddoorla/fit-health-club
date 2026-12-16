import { error } from "@sveltejs/kit";
import { dev } from "$app/env";

import { frozenArtifacts } from "$lib/frozen-page/artifacts";
import type { FrozenPageDoc } from "$lib/frozen-page/frozen-page-doc";
import { isNoindexUid } from "$lib/frozen-page/indexing";
import { buildFrozenData } from "$lib/frozen-page/load";
import docs from "../../../../../matching/spec/frozen-docs.json";

// The frozen pages rendered from the seed's own output (`seed-frozen.mjs
// --json`, the five documents' `data` with their Prismic image URLs), through
// the same `buildFrozenData` as the published routes. It is how the pages are
// checked before the Migration release is published, when the published routes
// have no documents to read. Development only: /dev's layout guard 404s it on
// every deployed build.
export const prerender = false;

export function load({ params }) {
  if (!dev) {
    if (import.meta.env.VITE_REDDOOR_GATE_FIXTURES !== "1") error(404, "Not found");
  }
  const data = (docs as unknown as Record<string, FrozenPageDoc["data"]>)[params.uid];
  const art = frozenArtifacts[params.uid];
  if (!data || !art || !Object.hasOwn(frozenArtifacts, params.uid))
    error(404, `no frozen page "${params.uid}"`);
  return {
    ...buildFrozenData(art, { uid: params.uid, data }),
    uid: params.uid,
    noindex: true,
    sourceNoindex: isNoindexUid(params.uid),
    formTs: Date.now(),
  };
}
