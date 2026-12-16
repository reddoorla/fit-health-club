import { describe, expect, it } from "vitest";
import { hydrateStickyOverNav, shouldStick, STICK_AFTER } from "./nav";

// Live's script (custom_0021441c): fixed once the page has scrolled 80px past
// the first band, back in the flow once the scroll is above the band again.
describe("shouldStick", () => {
  const band = 720;

  it("waits 80px past the first band before fixing the nav", () => {
    expect(STICK_AFTER).toBe(80);
    expect(shouldStick(false, band + 80, band)).toBe(false);
    expect(shouldStick(false, band + 81, band)).toBe(true);
  });

  it("keeps it fixed until the scroll is back above the band", () => {
    expect(shouldStick(true, band + 40, band)).toBe(true);
    expect(shouldStick(true, band, band)).toBe(true);
    expect(shouldStick(true, band - 1, band)).toBe(false);
  });

  it("leaves a nav in the flow in the flow between the two lines", () => {
    expect(shouldStick(false, band + 40, band)).toBe(false);
  });
});

describe("hydrateStickyOverNav", () => {
  // aim() runs in onMount: a throw there replaces the page with the error page.
  it.each(["#%", "#a%zz"])("survives a malformed fragment (%s)", (hash) => {
    document.body.innerHTML =
      '<section id="page-block-0" style="height:700px"></section>' +
      '<nav id="navigation0" data-type="sticky-over"></nav>';
    window.history.replaceState(null, "", hash);
    let cleanup: () => void = () => {};
    expect(() => {
      cleanup = hydrateStickyOverNav();
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }).not.toThrow();
    cleanup();
    window.history.replaceState(null, "", "#");
  });
});
