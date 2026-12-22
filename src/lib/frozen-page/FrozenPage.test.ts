import { render, cleanup } from "@testing-library/svelte";
import { describe, it, expect, afterEach } from "vitest";
import { vi } from "vitest";

// No sitekey: the form's Turnstile stays dark, as in dev and in CI.
vi.mock("$app/env/public", () => ({ PUBLIC_TURNSTILE_SITE_KEY: undefined }));
vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));

const { default: FrozenPage } = await import("./FrozenPage.svelte");

afterEach(() => cleanup());

describe("FrozenPage", () => {
  it("substitutes text + background-image slots, leaks no token", () => {
    const { container } = render(FrozenPage, {
      props: {
        template: `<div class="frozen-root"><h1>⟦t:s0.t0⟧</h1><div class="bg" style="background-image:url(⟦i:s0.i0⟧)"></div></div>`,
        styleCss: ".x{color:red}",
        slots: [
          { key: "s0.t0", kind: "text", text: "Distinguished Design" },
          { key: "s0.i0", kind: "image", url: "https://img.prismic.io/x.jpg" },
        ],
      },
    });
    expect(container.querySelector("h1")?.textContent).toBe("Distinguished Design");
    expect(container.querySelector(".bg")?.getAttribute("style")).toContain(
      "url('https://img.prismic.io/x.jpg')",
    );
    expect(container.innerHTML).not.toContain("⟦");
    // The freeze's stylesheet lands in the head: without it the page renders
    // unstyled and nothing else here would notice.
    expect(document.head.innerHTML).toContain(".x{color:red}");
  });

  it("carries an image's phone rendition into the markup", () => {
    const { container } = render(FrozenPage, {
      props: {
        template: `<div class="bg" style="background-image:url(⟦i:s0.i0⟧)"></div>`,
        styleCss: "",
        slots: [
          {
            key: "s0.i0",
            kind: "image",
            url: "https://images.prismic.io/x.jpg?w=2200",
            phoneUrl: "https://images.prismic.io/x.jpg?w=800",
          },
        ],
      },
    });
    expect(container.querySelector(".bg")?.getAttribute("style")).toContain(
      "--rd-phone:url('https://images.prismic.io/x.jpg?w=800')",
    );
  });

  it("listens for a visitor who moves the page while it loads, and only while it is up", () => {
    // holdSection's own listeners: nothing else here takes a touchstart.
    const on = vi.spyOn(window, "addEventListener");
    const off = vi.spyOn(window, "removeEventListener");
    const touches = (spy: typeof on | typeof off) =>
      spy.mock.calls.filter(([type]) => type === "touchstart").length;
    const { unmount } = render(FrozenPage, {
      props: { template: `<div class="frozen-root"></div>`, styleCss: "", slots: [] },
    });
    expect(touches(on)).toBe(1);
    unmount();
    expect(touches(off)).toBeGreaterThan(0);
    vi.restoreAllMocks();
  });

  it("renders missing slots as empty without leaving a raw token", () => {
    const { container } = render(FrozenPage, {
      props: {
        template: `<div class="frozen-root"><p>⟦t:absent⟧</p></div>`,
        styleCss: "",
        slots: [],
      },
    });
    expect(container.innerHTML).not.toContain("⟦");
  });
});
