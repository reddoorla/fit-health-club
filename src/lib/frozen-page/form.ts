// The home page's contact form, rewired from the site builder's `/__post` to this site's
// own action (`src/routes/[[preview=preview]]/+page.server.ts`), which forwards
// through `@reddoorla/maintenance/forms` to the central ingest. The frozen
// template keeps live's markup; these repairs run on every render, after token
// substitution. LEDGER "[patch] form".
//
// Without JavaScript the form posts natively and the page comes back with the
// action's result rendered by `wireContactForm`. With JavaScript,
// `hydrateContactForm` submits it through SvelteKit's `enhance` and shows the
// same result in place, so the page (its slider, its reveals) is not rebuilt.

/** The honeypot live's form already has: a textarea in a zero-height box,
 *  named `feelings23`. Kept as the action's `botFieldName`. */
export const HONEYPOT = "feelings23";

/** Live's field names → the names the action reads. */
export const FIELD_NAMES: Readonly<Record<string, string>> = {
  Name: "name",
  Email: "email",
  "Phone Number": "phone",
  Subject: "subject",
  Regarding: "regarding",
  Message: "message",
};

/** The action's result as the page receives it (`form` in SvelteKit). */
export type ContactFormState = { success?: boolean; error?: string } | null | undefined;

export interface ContactFormOptions {
  /** The bot timing screen's start, planted per request by the load. */
  formTs?: number | undefined;
  /** The action's result, on the render that answers a native POST. */
  state?: ContactFormState;
  /**
   * Mark every submission as a test (`testMode=true`), so central ingest routes
   * it away from every real sink. The local fixture route sets it: its form
   * posts to the real `/` action.
   */
  testMode?: boolean;
}

/** The id the injected error message carries. */
export const FORM_ERROR_ID = "rd-form-error";

const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The error paragraph, in the form's own label style. `role="alert"` is what
 *  the fleet's `form-e2e` probe and a screen reader both listen for. */
export function errorMarkup(message: string): string {
  return `<p id="${FORM_ERROR_ID}" role="alert" class="forms0 rd-form-error">${escapeHtml(message)}</p>`;
}

const FORM_OPEN_RE = /<form class="forms0-form"[^>]*>/;

/**
 * Rewire the frozen form, if the page has one:
 * - it posts to `/` (the default action), landing back on its own section;
 * - its fields carry the action's names, and the honeypot is out of reach of
 *   keyboards and screen readers;
 * - it carries the timing screen's `ts` and a Turnstile mount (the 60px cell
 *   below the message, where live's builder left room for its own check);
 * - its button is a real submit button;
 * - after a native POST, success shows live's own thank-you line (with
 *   `role="status"`) in place of the fields, and an error shows above them.
 */
export function wireContactForm(html: string, opts: ContactFormOptions = {}): string {
  if (!FORM_OPEN_RE.test(html)) return html;
  const ts = opts.formTs ?? "";
  const ok = opts.state?.success === true;
  const err = !ok && opts.state?.error ? opts.state.error : "";

  let out = html.replace(
    FORM_OPEN_RE,
    `<form class="forms0-form" data-class="forms0" action="/#page-block-12" method="post" id="form4" style="position: relative;"${ok ? ' data-rd-sent="1"' : ""}>` +
      `<input type="hidden" name="ts" value="${escapeHtml(String(ts))}">` +
      (opts.testMode ? '<input type="hidden" name="testMode" value="true">' : ""),
  );

  // The honeypot's box: hidden from assistive technology, its field out of the
  // tab order and away from autofill.
  out = out.replace(
    `<div style="overflow: hidden; height: 0px;"><label>`,
    `<div style="overflow: hidden; height: 0px;" aria-hidden="true"><label>`,
  );
  out = out.replace(
    `<textarea name="${HONEYPOT}">`,
    `<textarea name="${HONEYPOT}" tabindex="-1" autocomplete="off">`,
  );

  for (const [from, to] of Object.entries(FIELD_NAMES)) {
    out = out.replace(
      new RegExp(`(<(?:input|select|textarea)\\b[^>]*\\bname=")${from}"`),
      `$1${to}"`,
    );
  }

  // Live's thank-you line, shown by live's script after a send. Here it is the
  // status region: hidden until the action succeeds.
  out = out.replace(
    /<div data-form-submit-message="1" style="display: none;">/,
    ok
      ? '<div data-form-submit-message="1" role="status" tabindex="-1">'
      : '<div data-form-submit-message="1" role="status" style="display: none;">',
  );

  // The Turnstile mount (FrozenPage renders the widget into it).
  out = out.replace(
    /<div class="form-tbl-cell form-tbl-m-cell" style="height: 60px;"><\/div>/,
    '<div class="form-tbl-cell form-tbl-m-cell" style="height: 60px;"><div class="cf-turnstile" data-rd-turnstile=""></div></div>',
  );

  // Live's orphan label (`for` an input that was never rendered) names nothing.
  out = out.replace(/<label class="forms0" for="site-form-input11"> <\/label>/, "");

  out = out.replace(
    /<button class="ib middle base-button buttons1">/,
    '<button type="submit" class="ib middle base-button buttons1">',
  );

  if (err) out = out.replace(/<div class="form-tbl-table/, (m) => errorMarkup(err) + m);
  return out;
}

/**
 * Appended to the page's style. After a send, the fields and the button go,
 * as on live, and the thank-you line stays. The error line takes the label's
 * colour, in bold, so it reads as a message and not as a field label.
 */
export const FORM_CSS = [
  "form[data-rd-sent] .form-tbl-table,form[data-rd-sent] .forms0-submit-row{display:none}",
  ".rd-form-error{font-weight:600;margin:0 0 20px}",
].join("");
