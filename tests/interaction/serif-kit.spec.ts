import { expect, test } from "@playwright/test";

// Nightly (package.json `test:nightly`), not the gate: it needs Adobe Fonts to
// answer, and an outage there is no fault in a pull request (#27).

// Live's serif lines are FreightText (kit family "lstb"). The mirror serves
// FreightText Pro from Reddoor's Adobe Fonts kit as "freight-text-pro" (12-17).
// The heights of every serif text box, in document order, measured on live
// 12-15; each is a whole number of lines, so a rewrap changes one.
const LIVE_SERIF_BOXES: Record<string, Record<number, number[]>> = {
  home: {
    1280: [110, 50, 150, 55, 55, 55, 55, 55, 100, 55, 110],
    900: [110, 50, 250, 55, 55, 55, 55, 55, 100, 55, 110],
    390: [200, 28, 112, 80, 40, 40, 40, 40, 56, 40, 160],
  },
  "the-pointe": {
    1280: [110, 55, 55, 55, 55, 55, 55],
    900: [110, 55, 55, 55, 55, 55, 55],
    390: [160, 40, 40, 40, 40, 40, 80],
  },
};
test("the serif loads from the kit and wraps as live's FreightText", async ({ page }) => {
  for (const [uid, byWidth] of Object.entries(LIVE_SERIF_BOXES)) {
    for (const [width, boxes] of Object.entries(byWidth)) {
      await page.setViewportSize({ width: Number(width), height: 900 });
      await page.goto(`/dev/frozen/${uid}`, { waitUntil: "networkidle" });
      const got = await page.evaluate(async () => {
        await document.fonts.load('400 40px "freight-text-pro"');
        await document.fonts.ready;
        const serif = [...document.querySelectorAll<HTMLElement>("#page-content *")].filter(
          (e) =>
            /freight-text-pro/.test(getComputedStyle(e).fontFamily) &&
            [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) &&
            e.getClientRects().length > 0,
        );
        return {
          loaded: [...document.fonts].some(
            (f) => f.family.includes("freight-text-pro") && f.status === "loaded",
          ),
          boxes: serif.map((e) => Math.round(e.getBoundingClientRect().height)),
        };
      });
      expect(got, `${uid} at ${width}`).toEqual({ loaded: true, boxes });
    }
  }
});
