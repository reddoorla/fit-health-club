import { describe, it, expect, vi, beforeEach } from "vitest";

const env: Record<string, string | undefined> = {};
vi.mock("$app/env/public", () => ({
  get PUBLIC_TURNSTILE_SITE_KEY() {
    return env.PUBLIC_TURNSTILE_SITE_KEY;
  },
}));
vi.mock("virtual:privacy-services", () => ({
  default: {
    forms: true,
    ga4: false,
    netlify: true,
    vimeo: false,
    youtube: false,
    googleFonts: false,
    adobeFonts: false,
    newsletter: false,
  },
}));

const { load } = await import("./+page.server");
const run = () =>
  (load as () => Record<string, never>)() as unknown as {
    title: string;
    privacy: { draft: boolean; services: { turnstile: boolean; forms: boolean } };
  };

beforeEach(() => {
  delete env.PUBLIC_TURNSTILE_SITE_KEY;
});

describe("the privacy page's load", () => {
  it("is rendered per request, so the runtime sitekey is the one the widget sees", async () => {
    const mod = await import("./+page.server");
    expect(mod.prerender).toBe(false);
  });

  it("turns Turnstile on from the same env var the widget reads", () => {
    expect(run().privacy.services.turnstile).toBe(false);
    env.PUBLIC_TURNSTILE_SITE_KEY = "0x4AAAAAAA";
    expect(run().privacy.services.turnstile).toBe(true);
  });

  it("carries the build-time switches and is published, not DRAFT", () => {
    const out = run();
    expect(out.title).toBe("Privacy Policy");
    expect(out.privacy.services.forms).toBe(true);
    expect(out.privacy.draft).toBe(false);
    expect((out as unknown as { noindex: boolean }).noindex).toBe(false);
  });
});

// The draft flag is read when the module loads, so each case loads the load
// function again with the flag set.
const loadWithDraft = async (draft: boolean) => {
  vi.resetModules();
  vi.doMock("$lib/privacy/policy", async (importOriginal) => ({
    ...(await importOriginal<typeof import("$lib/privacy/policy")>()),
    PRIVACY_POLICY_DRAFT: draft,
  }));
  const mod = await import("./+page.server");
  vi.doUnmock("$lib/privacy/policy");
  return mod.load as unknown as () => { noindex: boolean; privacy: { draft: boolean } };
};

describe("the privacy page's load while the policy is a draft", () => {
  it("is marked noindex and says it is a draft", async () => {
    const out = (await loadWithDraft(true))();
    expect(out.noindex).toBe(true);
    expect(out.privacy.draft).toBe(true);
  });

  it("is indexable once the draft flag is cleared", async () => {
    const out = (await loadWithDraft(false))();
    expect(out.noindex).toBe(false);
    expect(out.privacy.draft).toBe(false);
  });
});
