#!/usr/bin/env node
// Seeds FIT Health Club's five frozen pages into Prismic: one `frozen_page`
// document per live path, whose slots fill src/lib/frozen-page/frozen/<uid>.html.
//
//   node scripts/seed/seed-frozen.mjs [--dry-run] [--json <file>] [--migrate]
//
// Needs PRISMIC_TOKEN_FIT_HEALTH_CLUB (or PRISMIC_WRITE_TOKEN). Re-runnable:
//
// - Images: every image slot's live original, from Blux's originals host, is
//   uploaded once and found again by the `sha256:<hash>` note it is uploaded
//   with, so a second run uploads nothing. Where the capture
//   (matching/spec/capture/manifest.json) holds the same original, its sha256
//   must match. An original over MAX_UPLOAD_BYTES (the 157 MB hero photograph)
//   is replaced by live's own rendition of it at RENDITION_WIDTH, which is no
//   narrower than any width live asks for it at. Alt text comes from
//   scripts/seed/alt-text.json (each entry `clientReview: true`).
// - Slots: one per `⟦t:KEY⟧` / `⟦i:KEY⟧` token of the page's template, in page
//   order, so every token has a value and nothing else is kept (the freeze's
//   manifest also lists a few keys no token uses, such as the page's doctype).
//   Text comes from the freeze manifest (matching/spec/freeze/<uid>.slots.json),
//   entity-decoded; the Cloudflare-protected email spans carry their decoded
//   address.
// - Documents: written through the Migration API into the repository's
//   Migration release, published from the Prismic dashboard. A document is
//   updated rather than created when it is already published, or when a
//   previous run recorded its id in scripts/seed/frozen-doc-ids.json (a
//   Migration-release draft is not visible to the Content API). Each id is
//   recorded as its document is created, so a run that fails can be re-run.
//
// --dry-run uploads nothing and writes no document; --json writes the five
// documents' `data` to a file (the /dev/frozen fixture surface reads it);
// --migrate writes the documents. Without --migrate only the images are
// uploaded, which needs no custom type to exist yet.
import { createHash } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");

export const REPOSITORY = "fit-health-club";
export const TYPE = "frozen_page";
export const LANG = "en-us";

/** Each live path's document uid, in the order the site lists them. */
export const PAGES = ["home", "the-pointe", "the-tower", "media-studios", "pinnacle"];

/** Each page's title and meta title. Live titles every page "X - FIT Health
 *  Club"; the home page's was "FIT Health Club - FIT Health Club", which the
 *  frozen brief's patch list makes the site's name alone. */
export const TITLES = {
  home: "FIT Health Club",
  "the-pointe": "The Pointe - FIT Health Club",
  "the-tower": "The Tower - FIT Health Club",
  "media-studios": "Media Studios - FIT Health Club",
  pinnacle: "Pinnacle - FIT Health Club",
};

/** Each page's meta description, drafted from the page's own words (live has
 *  none on any page), for the client to review (docs/launch-handoff.md). */
export const META_DESCRIPTIONS = {
  home: "Never break your commitment with our network of health clubs within The Burbank Portfolio: The Tower, The Pointe, Media Studios and Pinnacle.",
  "the-pointe":
    "The Pointe offers a unique fitness facility with up-to-date equipment and full member services. Monthly membership $49/mo; personal training from $55.",
  "the-tower":
    "The Tower offers a unique fitness facility with up-to-date equipment and full member services. Monthly membership $49/mo; personal training from $55.",
  "media-studios":
    "Media Studios offers a unique fitness facility with up-to-date equipment and newly renovated facilities, along with full member services.",
  pinnacle:
    "Pinnacle offers a unique fitness facility with up-to-date equipment and newly renovated facilities, along with full member services.",
};

export const ORIGINALS_HOST = "dv4tl7yyk1zlp.cloudfront.net";
export const RENDITIONS_HOST = "d3syaxnfm3oj0e.cloudfront.net";
export const MAX_UPLOAD_BYTES = 25_000_000;
export const RENDITION_WIDTH = 3840;

/** @param {Uint8Array} bytes */
export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * @typedef {{ id: string, url: string, width?: number, height?: number, filename?: string, notes?: string }} Asset
 * @typedef {Record<string, { title: string, alt: string, decorative: boolean, clientReview: boolean, note?: string }>} AltText
 * @typedef {{ key: string, kind: "text" | "image", text?: string, url?: string }} ManifestSlot
 * @typedef {{ key: string, kind: "text" | "image" }} TemplateSlot
 */

/**
 * Every slot the template names, in the order it first names them.
 * @param {string} template
 * @returns {TemplateSlot[]}
 */
export function templateSlots(template) {
  /** @type {Map<string, TemplateSlot>} */
  const seen = new Map();
  for (const m of template.matchAll(/⟦([ti]):([^⟧]+)⟧/g)) {
    const key = /** @type {string} */ (m[2]);
    if (!seen.has(key)) seen.set(key, { key, kind: m[1] === "t" ? "text" : "image" });
  }
  return [...seen.values()];
}

/**
 * The freeze stores text as the template had it, entity-encoded. Prismic
 * holds plain text, and the render (from-doc.ts) encodes it again.
 * @param {string} s
 */
export function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * The address a `mailto:` link wraps around each text slot, by slot key. The
 * committed templates carry Cloudflare's protected addresses decoded
 * (scripts/frozen/clean-template.mjs); the slot's own text is still
 * Cloudflare's "[email protected]" placeholder, which `buildSlots` replaces
 * with the address.
 * @param {string} template
 * @returns {Map<string, string>}
 */
export function emailSlots(template) {
  return new Map(
    [...template.matchAll(/href="mailto:([^"⟦]+)"[^>]*>⟦t:([^⟧]+)⟧/g)].map((m) => [
      /** @type {string} */ (m[2]),
      decodeEntities(/** @type {string} */ (m[1])),
    ]),
  );
}

/**
 * The live media file an image slot shows, and where its original lives. The
 * freeze records the rendition live asked for
 * (`//<renditions>/<site>/w:<n>/<file>`); the original is the same file under
 * the same site on the originals host.
 * @param {string} url
 * @returns {{ site: string, file: string, original: string, rendition: string }}
 */
export function mediaOf(url) {
  const m = /\/\/[^/]+\/([0-9a-f-]{36})\/(?:[a-z]+:[^/]+\/)*([0-9a-f-]{36}\.\w+)$/.exec(url);
  if (!m) throw new Error(`not a Blux media url: ${url}`);
  const site = /** @type {string} */ (m[1]);
  const file = /** @type {string} */ (m[2]);
  return {
    site,
    file,
    original: `https://${ORIGINALS_HOST}/${site}/${file}`,
    rendition: `https://${RENDITIONS_HOST}/${site}/w:${RENDITION_WIDTH}/${file}`,
  };
}

/**
 * The image's alt text where it is placed: empty for an image whose entry is
 * decorative.
 * @param {string} file
 * @param {AltText} altText
 */
export function altFor(file, altText) {
  const entry = altText[file];
  if (entry === undefined) throw new Error(`no alt text written for ${file}`);
  return entry.decorative ? "" : entry.alt;
}

/**
 * An image field for an uploaded asset, as the Migration API takes it.
 * @param {Asset} a
 * @param {string} alt
 */
export function imageField(a, alt) {
  return {
    id: a.id,
    url: a.url,
    dimensions: { width: a.width ?? 0, height: a.height ?? 0 },
    edit: { x: 0, y: 0, zoom: 1, background: "transparent" },
    alt,
    copyright: null,
  };
}

/** A coach's Contact address slot (scripts/frozen/clean-template.mjs). */
export const COACH_EMAIL_KEY = /^e\.\d+$/;

/**
 * One page's slot group, in the Migration API's shape.
 * @param {{ template: string, manifest: { slots: ManifestSlot[] }, assets: Map<string, Asset>, altText: AltText, coachEmails?: Record<string, string> }} input
 * @returns {any[]}
 */
export function buildSlots({ template, manifest, assets, altText, coachEmails = {} }) {
  const emails = emailSlots(template);
  const byKey = new Map(manifest.slots.map((s) => [s.key, s]));
  return templateSlots(template).map(({ key, kind }) => {
    // The freeze never saw these: live's script filled them after it ran.
    if (COACH_EMAIL_KEY.test(key)) {
      const text = coachEmails[key];
      if (!text) throw new Error(`no coach address for slot ${key}`);
      return {
        key,
        kind,
        text: [{ type: "paragraph", text, spans: [] }],
        image: {},
        media_url: null,
      };
    }
    const from = byKey.get(key);
    if (!from) throw new Error(`the freeze manifest has no slot ${key}`);
    if (from.kind !== kind) throw new Error(`slot ${key} is ${from.kind} in the manifest`);
    if (kind === "text") {
      const raw = decodeEntities(from.text ?? "");
      const text = /\[email(?:&#160;|\s)*protected\]/i.test(raw) ? (emails.get(key) ?? raw) : raw;
      return {
        key,
        kind,
        text: text.trim() ? [{ type: "paragraph", text, spans: [] }] : [],
        image: {},
        media_url: null,
      };
    }
    const { file } = mediaOf(/** @type {string} */ (from.url));
    const asset = assets.get(file);
    if (!asset) throw new Error(`${file} (slot ${key}) is not uploaded`);
    return {
      key,
      kind,
      text: [],
      image: imageField(asset, altFor(file, altText)),
      media_url: null,
    };
  });
}

/**
 * Every media file the five pages place, once each.
 * @param {Record<string, { slots: ManifestSlot[] }>} manifests uid → freeze manifest
 * @param {Record<string, string>} templates uid → template
 */
export function placedMedia(manifests, templates) {
  /** @type {Map<string, ReturnType<typeof mediaOf>>} */
  const out = new Map();
  for (const uid of PAGES) {
    const keys = new Set(
      templateSlots(/** @type {string} */ (templates[uid]))
        .filter((s) => s.kind === "image")
        .map((s) => s.key),
    );
    for (const s of /** @type {{ slots: ManifestSlot[] }} */ (manifests[uid]).slots) {
      if (s.kind !== "image" || !keys.has(s.key)) continue;
      const m = mediaOf(/** @type {string} */ (s.url));
      if (!out.has(m.file)) out.set(m.file, m);
    }
  }
  return [...out.values()];
}

/**
 * Uploaded assets by their `sha256:<hash>` note.
 * @param {Asset[]} assets
 * @returns {Map<string, Asset>}
 */
export function bySha(assets) {
  return new Map(
    assets.flatMap((a) =>
      (/sha256:([0-9a-f]{64})/.exec(a.notes ?? "") ?? []).slice(1).map((h) => [h, a]),
    ),
  );
}

/** The published document of `uid`, or null when there is none. The Content
 *  API's query parser knows a type's own fields only once a document of that
 *  type is published, so before the first publish `getByUID` fails with
 *  "unexpected field 'my.frozen_page.uid'" rather than "not found" (12-16:
 *  the repository's `types` list named the type by then, so it is no guide).
 *  A `document.type` query needs no type field: no published document of the
 *  type means nothing to update. Any other failure stops the run rather than
 *  creating a second document.
 *  @param {any} client  @param {string} uid
 *  @param {{ NotFoundError: any, filter: { at: (path: string, value: string) => string } }} prismic */
export async function findPublished(client, uid, prismic) {
  const any = await client.get({
    filters: [prismic.filter.at("document.type", TYPE)],
    pageSize: 1,
  });
  if (!any.total_results_size) return null;
  return client
    .getByUID(TYPE, uid)
    .catch((e) => (e instanceof prismic.NotFoundError ? null : Promise.reject(e)));
}

/**
 * Which document to write for each uid: the published one, else the id a
 * previous run recorded, else a new one.
 * @param {string} uid
 * @param {{ id: string } | null} published
 * @param {Record<string, string>} recorded
 * @returns {{ action: "update", id: string } | { action: "create" }}
 */
export function plan(uid, published, recorded) {
  if (published) return { action: "update", id: published.id };
  const id = recorded[uid];
  return id ? { action: "update", id } : { action: "create" };
}

/**
 * Run the migration, saving each created document's id as soon as the client
 * has it, so a run that fails partway (or is stopped) leaves on record every
 * document whose creation Prismic had answered. Until the first publish nothing else can find them, and a
 * re-run would create each one again. The client sets `document.id` when a
 * create returns and reports again before its next request, so each report is
 * the moment to look.
 * @param {{ migrate: (migration: any, params: any) => Promise<unknown> }} writeClient
 * @param {any} migration
 * @param {Array<[string, { document: { id?: string } }]>} created uid → the document being created
 * @param {Record<string, string>} recorded the ids on record, added to in place
 * @param {(ids: Record<string, string>) => void} save writes the record, synchronously
 */
export async function migrateRecording(writeClient, migration, created, recorded, save) {
  await writeClient.migrate(migration, {
    reporter: (/** @type {{ type: string }} */ e) => {
      const fresh = created.filter(([uid, d]) => d.document.id && recorded[uid] !== d.document.id);
      for (const [uid, d] of fresh) recorded[uid] = /** @type {string} */ (d.document.id);
      if (fresh.length) save(recorded);
      if (e.type.endsWith(":done") || e.type === "end") console.log(e.type);
    },
  });
}

/** @param {string} token */
async function listAssets(token) {
  /** @type {Asset[]} */
  const all = [];
  let cursor;
  for (;;) {
    const url = new URL("https://asset-api.prismic.io/assets");
    url.searchParams.set("limit", "100");
    if (cursor) url.searchParams.set("cursor", cursor);
    const res = await fetch(url, {
      headers: { repository: REPOSITORY, authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`Asset API list: HTTP ${res.status}`);
    const body = await res.json();
    all.push(...(body.items ?? []));
    if (!body.cursor || (body.items ?? []).length === 0) return all;
    cursor = body.cursor;
  }
}

/** @param {string} url */
async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

const ID_FILE = join(here, "frozen-doc-ids.json");

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const doMigrate = args.includes("--migrate");
  const jsonOut = args.includes("--json") ? args[args.indexOf("--json") + 1] : undefined;
  const token = process.env.PRISMIC_TOKEN_FIT_HEALTH_CLUB || process.env.PRISMIC_WRITE_TOKEN;
  if (!token) throw new Error("PRISMIC_TOKEN_FIT_HEALTH_CLUB is not set");

  /** @type {Record<string, string>} */
  const templates = {};
  /** @type {Record<string, { slots: ManifestSlot[] }>} */
  const manifests = {};
  for (const uid of PAGES) {
    templates[uid] = await readFile(join(root, `src/lib/frozen-page/frozen/${uid}.html`), "utf8");
    manifests[uid] = JSON.parse(
      await readFile(join(root, `matching/spec/freeze/${uid}.slots.json`), "utf8"),
    );
  }
  const capture = JSON.parse(
    await readFile(join(root, "matching/spec/capture/manifest.json"), "utf8"),
  );
  /** @type {Map<string, string>} */
  const capturedSha = new Map(capture.files.map((/** @type {any} */ f) => [f.url, f.sha256]));
  /** @type {AltText} */
  const altText = JSON.parse(await readFile(join(here, "alt-text.json"), "utf8"));
  /** @type {Record<string, Record<string, string>>} */
  const coachEmails = JSON.parse(await readFile(join(here, "coach-emails.json"), "utf8"));

  const prismic = await import("@prismicio/client");
  const writeClient = prismic.createWriteClient(REPOSITORY, { writeToken: token });
  const byHash = bySha(await listAssets(token));

  /** @type {Map<string, Asset>} */
  const assets = new Map();
  const media = placedMedia(manifests, templates);
  let uploaded = 0;
  for (const m of media) {
    altFor(m.file, altText); // every placed image has alt text before anything is sent
    let bytes = await fetchBytes(m.original);
    const want = capturedSha.get(m.original);
    if (want && sha256(bytes) !== want)
      throw new Error(`${m.file}: the original's sha256 is not the capture's`);
    let source = m.original;
    if (bytes.length > MAX_UPLOAD_BYTES) {
      bytes = await fetchBytes(m.rendition);
      source = m.rendition;
    }
    const hash = sha256(bytes);
    const found = byHash.get(hash);
    if (found) {
      assets.set(m.file, found);
      continue;
    }
    uploaded++;
    const title = altText[m.file]?.title ?? m.file;
    console.log(`upload ${m.file} (${bytes.length} bytes)${dryRun ? " [dry]" : ""}`);
    if (dryRun) {
      assets.set(m.file, { id: `dry-${m.file}`, url: `https://example.invalid/${m.file}` });
      continue;
    }
    // createAsset is the client's own upload call (public in its JS, private in
    // its types); the Migration helper would re-upload on every run.
    const asset = await /** @type {any} */ (writeClient).createAsset(bytes, title, {
      alt: altText[m.file]?.alt || undefined,
      notes: `sha256:${hash} · seeded from ${source} · alt for client review`,
      tags: ["fit-seed"],
    });
    assets.set(m.file, asset);
    byHash.set(hash, asset);
  }
  console.log(
    `assets: ${media.length} placed, ${uploaded} uploaded, ${media.length - uploaded} already there`,
  );

  /** @type {Record<string, any>} */
  const docs = {};
  for (const uid of PAGES) {
    const slots = buildSlots({
      template: /** @type {string} */ (templates[uid]),
      manifest: /** @type {any} */ (manifests[uid]),
      assets,
      altText,
      coachEmails: coachEmails[uid] ?? {},
    });
    const title = /** @type {Record<string, string>} */ (TITLES)[uid];
    docs[uid] = {
      title,
      meta_title: title,
      meta_description: /** @type {Record<string, string>} */ (META_DESCRIPTIONS)[uid],
      meta_image: {},
      slots,
    };
    const images = slots.filter((s) => s.kind === "image" && s.image.id).length;
    console.log(
      `${TYPE}/${uid}: ${slots.length} slots (${images} images bound, ${slots.length - images} text)`,
    );
  }
  if (jsonOut) {
    await writeFile(jsonOut, JSON.stringify(docs, null, 2) + "\n");
    console.log(`wrote ${jsonOut}`);
  }
  if (!doMigrate) return;

  /** @type {Record<string, string>} */
  const recorded = existsSync(ID_FILE) ? JSON.parse(await readFile(ID_FILE, "utf8")) : {};
  const client = prismic.createClient(REPOSITORY);
  const migration = prismic.createMigration();
  /** @type {Array<[string, any]>} */
  const created = [];
  for (const uid of PAGES) {
    const published = await findPublished(client, uid, prismic);
    const p = plan(uid, published, recorded);
    const doc = { type: TYPE, uid, lang: LANG, data: docs[uid] };
    console.log(`${TYPE}/${uid}: ${p.action}${p.action === "update" ? ` ${p.id}` : ""}`);
    if (dryRun) continue;
    if (p.action === "update")
      migration.updateDocument(/** @type {any} */ ({ ...doc, id: p.id }), TITLES[uid]);
    else created.push([uid, migration.createDocument(doc, /** @type {any} */ (TITLES)[uid])]);
  }
  if (dryRun) return;
  await migrateRecording(writeClient, migration, created, recorded, (ids) =>
    writeFileSync(ID_FILE, JSON.stringify(ids, null, 2) + "\n"),
  );
  console.log("documents written to the Migration release: publish it in the dashboard");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    if (e?.response) console.error(JSON.stringify(e.response, null, 2));
    process.exit(1);
  });
}
