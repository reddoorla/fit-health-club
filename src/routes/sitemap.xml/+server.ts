import { isNoindexUid } from "$lib/frozen-page/indexing";
import { isNetlifyMirrorHost } from "$lib/indexability";
import { PRIVACY_PATH, PRIVACY_POLICY_DRAFT } from "$lib/privacy/policy";
import { createClient, isPlaceholderRepo } from "$lib/prismicio";
import type { RequestHandler } from "./$types";

// Rendered PER REQUEST, not prerendered (#140): a prerendered sitemap lists the
// build origin's URLs on every host the build is served from, including the
// netlify.app mirror. See robots.txt/+server.ts.
export const prerender = false;

/** Indexable routes that exist in the FILESYSTEM rather than in Prismic: the
 *  CMS query below cannot see a hard-coded route. FIT has no /contact (its form
 *  is on the home page), so this is the privacy page once it is published.
 *  Only genuinely public, indexable routes belong here — never /dev/*, the
 *  slice simulator or /preview (see NOINDEX_PREFIXES in $lib/seo). */
const STATIC_ROUTES = PRIVACY_POLICY_DRAFT ? [] : [PRIVACY_PATH];

export const GET: RequestHandler = async ({ fetch, url }) => {
  const origin = url.origin;
  // The netlify.app mirror offers nothing to crawl — and so does not spend a
  // Prismic query per request building a list it would throw away.
  const mirror = isNetlifyMirrorHost(url.hostname);

  // One entry per page document and per frozen page ("home" renders at "/"),
  // less the frozen pages kept out of search (`/pinnacle`, as on live). Empty
  // on an unconfigured starter so the route works before Prismic is wired.
  type Entry = { path: string; lastmod?: string };
  type Doc = { uid: string; last_publication_date?: string | null };
  const toEntry = (doc: Doc): Entry => ({
    path: doc.uid === "home" ? "/" : `/${doc.uid}`,
    lastmod: new Date(doc.last_publication_date ?? Date.now()).toISOString(),
  });
  const pageEntries: Entry[] = [];
  if (!mirror && !isPlaceholderRepo) {
    const client = createClient({ fetch });
    const [pages, frozen] = await Promise.all([
      client.getAllByType("page"),
      client.getAllByType("frozen_page"),
    ]);
    const seen = new Set<string>();
    for (const doc of [...frozen, ...pages] as Doc[]) {
      if (seen.has(doc.uid) || isNoindexUid(doc.uid)) continue;
      seen.add(doc.uid);
      pageEntries.push(toEntry(doc));
    }
  }

  // A static route carries no <lastmod>. While this was prerendered, build time
  // stood in for it; rendered per request, "now" would claim the page changed on
  // every fetch, and a crawler that catches a lastmod lying stops trusting it
  // for the whole sitemap. The element is optional, so omitting it is honest.
  const entries: Entry[] = [
    ...pageEntries,
    ...(mirror ? [] : STATIC_ROUTES).map((path) => ({ path })),
  ];

  const urls = entries.map(
    ({ path, lastmod }) => `  <url>
    <loc>${origin}${path}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ""}
  </url>`,
  );

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;

  return new Response(xml, {
    headers: { "Content-Type": "application/xml" },
  });
};
