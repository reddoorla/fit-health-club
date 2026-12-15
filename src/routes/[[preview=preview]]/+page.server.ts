import * as env from "$app/env/private";
import { error } from "@sveltejs/kit";
import { createIngestAction } from "@reddoorla/maintenance/forms";

import { HONEYPOT } from "$lib/frozen-page/form";
import { resolveFrozen } from "$lib/frozen-page/load";
import { loadPage } from "$lib/page-load";
import { createClient, isPlaceholderRepo } from "$lib/prismicio";
import { replyCopyFor } from "$lib/server/reply-copy";
import type { Actions } from "./$types";

// The contact form lives on the home page, and a form action cannot run on a
// prerendered route ("Cannot prerender pages with actions"), so "/" renders
// per request. Its load plants the bot timing screen's start (`formTs`), as the
// starter's /contact did, or the hidden `ts` field is empty and the screen
// passes quietly.
export const prerender = false;

export async function load({ fetch, cookies }) {
  // An unconfigured template has no content: answer 404 instead of querying a
  // repository that does not exist.
  if (isPlaceholderRepo) error(404, "Page not found");

  const client = createClient({ fetch, cookies });

  // The home page is the live page's own markup, frozen
  // (src/lib/frozen-page/frozen/home.html), with every text and image filled
  // from the `frozen_page` document with uid "home" (the operator, 12-14:
  // decisions/2026-12-14-2209-p1-145-switch-to-frozen-page.md in the home base).
  // Without that document it falls back to the `page` document "home".
  const frozen = await resolveFrozen(client, "home");
  return { ...(frozen ?? (await loadPage(client, "home"))), formTs: Date.now() };
}

export const actions: Actions = {
  default: createIngestAction({
    formType: "contact",
    // Live's own honeypot field (a textarea in a zero-height box), kept.
    botFieldName: HONEYPOT,
    getConfig: () => ({
      url: env.FORMS_INGEST_URL,
      token: env.FORMS_INGEST_TOKEN,
    }),
    buildPayload: async (form, event) => ({
      name: form.get("name")?.toString(),
      email: form.get("email")?.toString(),
      phone: form.get("phone")?.toString(),
      message: form.get("message")?.toString(),
      // Live's two other fields ride through as extra fields.
      subject: form.get("subject")?.toString() || undefined,
      regarding: form.get("regarding")?.toString() || undefined,
      // Full URL incl. query string so UTM/campaign params are captured.
      sourceUrl: event.url.href,
      // The fleet `form-e2e` probe's marker, forwarded ONLY when the submitted
      // form carries testMode=true: central ingest then routes the submission
      // away from every real sink. Without it the probe lands as a real lead
      // (src/routes/health/+server.ts).
      testMode: form.get("testMode")?.toString() === "true" || undefined,
      // Confirmation-email copy from the `form_replies` document, or the
      // shared package's default until the client fills it.
      _reply: await replyCopyFor(event, "contact"),
    }),
  }),
};
