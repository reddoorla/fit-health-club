import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// FIT's favicon is live's own, not the starter's. Live links a w:96 and a
// w:192 rendition of it, and the builder serves both as one 65x64 file, so
// every icon the page links must be byte-for-byte that file from the capture.
const manifest = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../matching/spec/capture/manifest.json", import.meta.url)),
    "utf8",
  ),
) as { files: { url: string; sha256: string }[] };
const captured = new Set(
  manifest.files.filter((f) => f.url.includes("6e30575c")).map((f) => f.sha256),
);

test(
  "the page's icons are live's FIT icon, as captured",
  { tag: "@smoke" },
  async ({ page, request }) => {
    expect(captured.size).toBe(1);
    await page.goto("/privacy");
    const links = await page
      .locator('head link[rel="icon"], head link[rel="apple-touch-icon"]')
      .evaluateAll((els) => els.map((e) => (e as HTMLLinkElement).href));
    expect(links.length).toBe(2);
    for (const href of links) {
      const res = await request.get(href);
      expect(res.status(), href).toBe(200);
      expect(
        createHash("sha256")
          .update(await res.body())
          .digest("hex"),
      ).toBe([...captured][0]);
    }
  },
);
