import { describe, it, expect, vi, beforeEach } from "vitest";

// The home page's contact action: live's form fields, live's honeypot, and the
// fleet probe's testMode marker, forwarded to the central ingest.
vi.mock("$app/env/private", () => ({
  FORMS_INGEST_URL: "https://ingest.test/api/forms/fit-health-club",
  FORMS_INGEST_TOKEN: "test-token",
}));
vi.mock("$lib/server/reply-copy", () => ({ replyCopyFor: async () => undefined }));

const { actions, load, prerender } = await import("./+page.server");
const { HONEYPOT } = await import("$lib/frozen-page/form");

type Sent = { url: string; body: Record<string, unknown> };
let sent: Sent[];

const submit = async (fields: Record<string, string>) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });
  const event = {
    request: new Request("https://www.tbpfit.com/", { method: "POST", body }),
    url: new URL("https://www.tbpfit.com/?utm_source=x"),
    fetch,
    getClientAddress: () => "203.0.113.9",
    cookies: { get: () => undefined },
  };
  return actions.default(event as never);
};

// Filled like a person: the timing screen's start well in the past.
const person = (extra: Record<string, string> = {}) => ({
  ts: String(Date.now() - 60_000),
  name: "Ada Lovelace",
  email: "ada@example.com",
  phone: "818-555-0100",
  subject: "Hours",
  regarding: "Billing",
  message: "When do you open?",
  ...extra,
});

beforeEach(() => {
  sent = [];
});

describe("the home page's contact action", () => {
  it("is not prerendered: a form action cannot run on a prerendered route", () => {
    expect(prerender).toBe(false);
  });

  it("forwards live's fields to the site's ingest", async () => {
    expect(await submit(person())).toEqual({ success: true });
    const ingest = sent.filter((s) => s.url.includes("/api/forms/fit-health-club"));
    expect(ingest).toHaveLength(1);
    expect(ingest[0]!.body).toMatchObject({
      formType: "contact",
      name: "Ada Lovelace",
      email: "ada@example.com",
      phone: "818-555-0100",
      subject: "Hours",
      regarding: "Billing",
      message: "When do you open?",
      sourceUrl: "https://www.tbpfit.com/?utm_source=x",
    });
    expect(ingest[0]!.body.testMode).toBeUndefined();
  });

  it("forwards the fleet probe's testMode marker", async () => {
    await submit(person({ testMode: "true" }));
    const ingest = sent.find((s) => s.url.includes("/api/forms/fit-health-club"));
    expect(ingest?.body.testMode).toBe(true);
  });

  it("answers a bot-shaped submission (live's honeypot filled) without forwarding it", async () => {
    expect(HONEYPOT).toBe("feelings23");
    expect(await submit(person({ [HONEYPOT]: "I am a bot" }))).toEqual({ success: true });
    expect(sent.some((s) => "name" in s.body)).toBe(false);
  });

  it("answers a too-fast fill without forwarding it", async () => {
    expect(await submit(person({ ts: String(Date.now()) }))).toEqual({ success: true });
    expect(sent.some((s) => "name" in s.body)).toBe(false);
  });
});

describe("the home page's load", () => {
  it("plants the timing screen's start", async () => {
    vi.resetModules();
    vi.doMock("$lib/prismicio", () => ({
      isPlaceholderRepo: false,
      createClient: () => ({}),
    }));
    vi.doMock("$lib/frozen-page/load", () => ({
      resolveFrozen: async () => ({ frozen: true, template: "", styleCss: "", slots: [] }),
    }));
    const mod = await import("./+page.server");
    const before = Date.now();
    const data = (await mod.load({ fetch, cookies: {} } as never)) as { formTs: number };
    expect(data.formTs).toBeGreaterThanOrEqual(before);
    expect(data).toMatchObject({ frozen: true });
    vi.doUnmock("$lib/prismicio");
    vi.doUnmock("$lib/frozen-page/load");
    expect(typeof load).toBe("function");
  });
});
