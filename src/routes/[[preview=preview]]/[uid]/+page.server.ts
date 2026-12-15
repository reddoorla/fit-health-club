import { error, redirect } from "@sveltejs/kit";

import { frozenArtifacts } from "$lib/frozen-page/artifacts";
import { isNoindexUid } from "$lib/frozen-page/indexing";
import { resolveFrozen } from "$lib/frozen-page/load";
import { loadPage } from "$lib/page-load";
import { createClient, isPlaceholderRepo } from "$lib/prismicio";

export async function load({ params, fetch, cookies }) {
  if (params.uid === "home") redirect(308, "/");

  // See the root route: an unconfigured template answers 404 rather than
  // asking a repository that does not exist.
  if (isPlaceholderRepo) error(404, "Page not found");

  const client = createClient({ fetch, cookies });

  // The four location pages are frozen like the home page: each its own
  // template (src/lib/frozen-page/frozen/<uid>.html) and `frozen_page` document.
  const frozen = await resolveFrozen(client, params.uid);
  if (frozen) return { ...frozen, noindex: isNoindexUid(params.uid) };
  return loadPage(client, params.uid);
}

// Prerender every frozen page and every page document at its real route.
// "home" renders at "/" via the root route, so it is excluded here. Empty on an
// unconfigured starter so `pnpm build` succeeds before the Prismic repo is wired.
export async function entries() {
  if (isPlaceholderRepo) return [];

  const pages = await createClient().getAllByType("page");
  const uids = new Set([...Object.keys(frozenArtifacts), ...pages.map((page) => page.uid)]);
  uids.delete("home");
  return [...uids].map((uid) => ({ uid }));
}
