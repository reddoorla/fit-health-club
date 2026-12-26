import { describe, it, expect } from "vitest";

import { frozenArtifacts } from "./artifacts";
import { enhanceFrozenHtml } from "./enhance";
import { FIELD_NAMES, FORM_ERROR_ID, HONEYPOT, wireContactForm } from "./form";

const home = frozenArtifacts.home!.template;
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const form = (html: string) => parse(html).querySelector<HTMLFormElement>("form.forms0-form")!;

describe("the home page's contact form, rewired", () => {
  it("posts to the home page's own action, landing back on its section", () => {
    const f = form(wireContactForm(home, { formTs: 123 }));
    const action = f.getAttribute("action")!;
    expect(action).toBe("/#contact");
    // The fragment is a band on the page the visitor lands back on.
    const page = parse(enhanceFrozenHtml(home));
    expect(page.getElementById(action.slice(2))?.nextElementSibling?.id).toBe("page-block-12");
    expect(f.getAttribute("method")).toBe("post");
    expect(home).toContain('action="/__post"');
  });

  it("names live's six fields as the action reads them, with live's Regarding options", () => {
    const f = form(wireContactForm(home));
    const names = [...f.querySelectorAll("input, select, textarea")]
      .map((e) => e.getAttribute("name"))
      .filter((n) => n && n !== HONEYPOT && n !== "ts");
    expect(names).toEqual(Object.values(FIELD_NAMES));
    expect(
      [...f.querySelectorAll('select[name="regarding"] option')].map((o) =>
        o.getAttribute("value"),
      ),
    ).toEqual([
      "",
      "Billing",
      "Nutrition Questions",
      "Concerns and Compliments",
      "Fitness Questions",
    ]);
    for (const n of ["name", "email", "message"])
      expect(f.querySelector(`[name="${n}"]`)?.hasAttribute("required")).toBe(true);
  });

  it("keeps live's honeypot, out of the tab order and hidden from assistive technology", () => {
    const f = form(wireContactForm(home));
    const pot = f.querySelector(`textarea[name="${HONEYPOT}"]`)!;
    expect(pot.getAttribute("tabindex")).toBe("-1");
    expect(pot.getAttribute("autocomplete")).toBe("off");
    expect(pot.parentElement?.getAttribute("aria-hidden")).toBe("true");
  });

  it("carries the timing screen's start and a Turnstile mount", () => {
    const f = form(wireContactForm(home, { formTs: 1_700_000_000_000 }));
    expect(f.querySelector<HTMLInputElement>('input[type="hidden"][name="ts"]')?.value).toBe(
      "1700000000000",
    );
    expect(f.querySelector(".cf-turnstile[data-rd-turnstile]")).not.toBeNull();
  });

  it("marks its sends as tests only when asked (the local fixture route)", () => {
    expect(form(wireContactForm(home)).querySelector('[name="testMode"]')).toBeNull();
    const marked = form(wireContactForm(home, { testMode: true }));
    expect(marked.querySelector<HTMLInputElement>('input[name="testMode"]')?.value).toBe("true");
  });

  it("shows an error message as written", () => {
    const f = form(wireContactForm(home, { state: { error: "Costs $& and $'" } }));
    expect(f.querySelector(`#${FORM_ERROR_ID}`)?.textContent).toBe("Costs $& and $'");
  });

  it("submits with a real submit button", () => {
    expect(form(wireContactForm(home)).querySelector('button[type="submit"]')).not.toBeNull();
  });

  it("keeps live's thank-you line hidden, as the status region, until a send succeeds", () => {
    const idle = form(wireContactForm(home)).querySelector<HTMLElement>(
      "[data-form-submit-message]",
    );
    expect(idle?.getAttribute("role")).toBe("status");
    expect(idle?.style.display).toBe("none");

    const sent = form(wireContactForm(home, { state: { success: true } }));
    const status = sent.querySelector<HTMLElement>('[role="status"]');
    expect(status?.style.display).toBe("");
    expect(sent.hasAttribute("data-rd-sent")).toBe(true);
  });

  it("shows the action's error, escaped, as an alert above the fields", () => {
    const f = form(wireContactForm(home, { state: { error: "Bad <b>news</b>" } }));
    const alert = f.querySelector(`#${FORM_ERROR_ID}[role="alert"]`);
    expect(alert?.textContent).toBe("Bad <b>news</b>");
    expect(alert?.nextElementSibling?.className).toContain("form-tbl-table");
  });

  it("drops live's label for a control that was never rendered", () => {
    expect(home).toContain('for="site-form-input11"');
    expect(wireContactForm(home)).not.toContain('for="site-form-input11"');
  });

  it("leaves a page without the form alone", () => {
    for (const uid of ["the-pointe", "the-tower", "media-studios", "pinnacle"]) {
      const t = frozenArtifacts[uid]!.template;
      expect(wireContactForm(t, { formTs: 1 })).toBe(t);
    }
  });
});
