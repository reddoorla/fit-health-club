import { enhance } from "$app/forms";
import { loadTurnstile } from "$lib/turnstile";

import { errorMarkup, FORM_ERROR_ID } from "./form";

// The contact form's browser half (form.ts has the markup half). The frozen
// page is one `{@html}` block, so the result is shown by editing the form in
// place: re-rendering the block for the action's result would rebuild the
// whole page under the visitor and drop its slider and reveal state.

const GENERIC_ERROR = "Something went wrong sending your message. Please try again.";

/**
 * Submit the frozen form with SvelteKit's `enhance` (no page reload), render
 * the Turnstile widget into its mount when the site has a key, and show the
 * action's result: on success live's thank-you line takes the fields' place
 * and takes focus; on failure an alert appears above the fields.
 * Returns a cleanup. A page without the form gets a no-op.
 */
export function hydrateContactForm(siteKey: string | undefined): () => void {
  const form = document.querySelector<HTMLFormElement>("form.forms0-form");
  if (!form) return () => {};
  const cleanups: (() => void)[] = [];

  const mount = form.querySelector<HTMLElement>("[data-rd-turnstile]");
  let widgetId: string | undefined;
  let cancelled = false;
  if (siteKey && mount) {
    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !mount.isConnected) return;
        widgetId = turnstile.render(mount, { sitekey: siteKey });
      })
      .catch((err: unknown) => {
        // Central ingest is fail-open: without a token the honeypot, timing and
        // content screens still run, so the lead is not lost.
        console.warn("[turnstile] widget did not render:", err);
      });
    cleanups.push(() => {
      cancelled = true;
      if (widgetId !== undefined) {
        try {
          window.turnstile?.remove(widgetId);
        } catch {
          // Already gone with the page.
        }
      }
    });
  }

  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const showError = (message: string) => {
    form.querySelector(`#${FORM_ERROR_ID}`)?.remove();
    form.querySelector(".form-tbl-table")?.insertAdjacentHTML("beforebegin", errorMarkup(message));
  };

  const { destroy } = enhance(form, () => {
    if (button) button.disabled = true;
    form.setAttribute("aria-busy", "true");
    return async ({ result }) => {
      if (button) button.disabled = false;
      form.removeAttribute("aria-busy");
      if (
        result.type === "success" &&
        (result.data as { success?: boolean } | undefined)?.success
      ) {
        form.querySelector(`#${FORM_ERROR_ID}`)?.remove();
        form.setAttribute("data-rd-sent", "1");
        const message = form.querySelector<HTMLElement>("[data-form-submit-message]");
        if (message) {
          message.style.display = "";
          message.tabIndex = -1;
          message.focus();
        }
        return;
      }
      const data = (result.type === "failure" ? result.data : undefined) as
        { error?: string } | undefined;
      showError(data?.error || GENERIC_ERROR);
      // A Turnstile token is single-use: a retry needs a fresh one.
      if (widgetId !== undefined) window.turnstile?.reset(widgetId);
    };
  });
  cleanups.push(destroy);

  return () => {
    for (const fn of cleanups) fn();
  };
}
