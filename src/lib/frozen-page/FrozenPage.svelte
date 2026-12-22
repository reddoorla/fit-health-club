<script lang="ts">
  import { onMount, untrack } from "svelte";

  import {
    darkenOrangeText,
    enhanceFrozenHtml,
    FROZEN_ENHANCE_CSS,
    prepareFrozenTemplate,
  } from "$lib/frozen-page/enhance";
  import { hydrateCarousels } from "$lib/frozen-page/carousel";
  import { holdSection } from "$lib/frozen-page/hold";
  import { hydrateStrips } from "$lib/frozen-page/strip";
  import { hydrateStickyOverNav } from "$lib/frozen-page/nav";
  import { hydrateContactForm } from "$lib/frozen-page/form-client";
  import type { ContactFormState } from "$lib/frozen-page/form";
  import { hydrateLocationTabs } from "$lib/frozen-page/tabs";
  import { hydrateReadMore } from "$lib/frozen-page/feeds";
  import { hydrateDeferredPhotos } from "$lib/frozen-page/defer";
  import { LOCATIONS_OVERLAY_ID, useKitSerif } from "$lib/frozen-page/enhance";
  import * as env from "$app/env/public";
  import { substitute, styleTag, type SlotValue } from "$lib/frozen-page/substitute";

  // A frozen page = the live page's own settled markup (byte-faithful layout,
  // 316 inline styles) with editable leaves tokenized. We inject the extracted
  // <style> and substitute the tokens with current content, so the
  // render matches the live site exactly while copy/images stay CMS-editable.

  interface FrozenSlot {
    key: string;
    kind: "text" | "image";
    text?: string;
    url?: string;
    alt?: string;
    phoneUrl?: string;
    defer?: boolean;
  }

  let {
    template,
    styleCss,
    slots,
    formTs,
    form,
    home = true,
    testMode = false,
  }: {
    /** Tokenized `<body>` inner HTML from the freeze (repo build artifact). */
    template: string;
    /** Extracted `<style>` block + reveal-force override. */
    styleCss: string;
    /** Content slots: image → resolved url, text → HTML-safe string. */
    slots: FrozenSlot[];
    /** The contact form's timing-screen start (only the home page has the form). */
    formTs?: number | undefined;
    /** The form action's result, on the render that answers a native POST. */
    form?: ContactFormState;
    /** False on a location page: its in-page links go to home's bands. */
    home?: boolean;
    /** Mark form submissions as tests (the local fixture route only). */
    testMode?: boolean;
  } = $props();

  const values = $derived(
    new Map<string, SlotValue>(
      slots.map((s) => [
        s.key,
        s.kind === "image"
          ? { url: s.url, alt: s.alt, phoneUrl: s.phoneUrl, defer: s.defer }
          : { text: s.text },
      ]),
    ),
  );
  // The action's result is read once, at render: with JavaScript the form
  // shows later results in place (form-client.ts), so a new result must not
  // rebuild the page under the visitor.
  const html = $derived(
    enhanceFrozenHtml(
      substitute(prepareFrozenTemplate(template), values),
      {
        formTs,
        state: untrack(() => form),
        testMode,
      },
      { home },
    ),
  );

  // Progressive enhancement on the frozen markup (the bare frozen route owns
  // the whole document, so page-scoped document queries are safe here):
  // 1. Scroll-reveal: the freeze force-bakes every `.block-effects` element
  //    visible (right for no-JS/SEO/reduced-motion). With JS + motion allowed,
  //    re-arm a fade-up for elements still below the fold — never above-fold
  //    ones, so nothing already visible ever flashes.
  // 2. Sliders, the form and the overlay: see the calls below.
  onMount(() => {
    const cleanups: (() => void)[] = [];

    // A link opened straight to a section lands on it (hold.ts). First, so it
    // sees where the browser put the page before the rest moves anything.
    cleanups.push(holdSection());

    // Mobile menu: the hamburger is a pure-CSS checkbox hack, so without
    // the live site's JS the overlay stays open after tapping an anchor. Close it on
    // any nav-link click.
    const menuToggle = document.querySelector<HTMLInputElement>('input[id$="-menuicon"]');
    if (menuToggle) {
      const closeMenu = (e: Event) => {
        if ((e.target as HTMLElement).closest("a")) menuToggle.checked = false;
      };
      document.addEventListener("click", closeMenu);
      cleanups.push(() => document.removeEventListener("click", closeMenu));
    }

    const reduced =
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced && typeof IntersectionObserver !== "undefined") {
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target as HTMLElement;
            io.unobserve(el);
            requestAnimationFrame(() => {
              el.classList.add("rd-fx-run");
              el.classList.remove("rd-fx-wait");
            });
          }
        },
        { rootMargin: "0px 0px -8% 0px" },
      );
      // Only elements FULLY below the viewport animate — anything partially
      // visible at load stays put (hiding it would blink: wait-class, then an
      // immediate IO reveal).
      const foldLine = window.innerHeight;
      for (const el of document.querySelectorAll<HTMLElement>(".block-effects")) {
        if (el.getBoundingClientRect().top > foldLine) {
          el.classList.add("rd-fx-wait");
          io.observe(el);
        }
      }
      cleanups.push(() => io.disconnect());
    }

    // Photographs well below the fold load as they near the viewport (defer.ts).
    cleanups.push(hydrateDeferredPhotos());

    // The header: in the flow under the first band, fixed once past it (nav.ts).
    cleanups.push(hydrateStickyOverNav());

    // The sliders: the freeze pins each to its first slide; this rebinds its
    // arrows and auto-advance (carousel.ts).
    cleanups.push(hydrateCarousels());
    // The location pages' photo strips page by view (strip.ts).
    cleanups.push(hydrateStrips());
    // Home's location tabs choose its slider's slide; the coaches' Read More
    // opens their bios (tabs.ts, feeds.ts).
    cleanups.push(hydrateLocationTabs());
    cleanups.push(hydrateReadMore());

    // The contact form: submitted in place, with Turnstile (form-client.ts).
    cleanups.push(hydrateContactForm(env.PUBLIC_TURNSTILE_SITE_KEY?.trim()));

    // "Join Now" → the "Pick A Location" overlay. Without JavaScript it opens
    // by `:target`; here it opens without moving the page or the URL, takes
    // focus, and closes on its close button or Escape, handing focus back.
    const overlay = document.getElementById(LOCATIONS_OVERLAY_ID);
    if (overlay) {
      let opener: HTMLElement | null = null;
      const target = `#${LOCATIONS_OVERLAY_ID}`;
      const close = () => {
        overlay.classList.remove("rd-open");
        // Opened by its URL: the hash goes with it, in place, so a reload
        // does not reopen it.
        if (location.hash === target)
          history.replaceState(history.state, "", location.pathname + location.search);
        // With no opener in view, focus goes to the page's main region rather
        // than staying on the hidden Close link, where the next Tab would
        // start from the overlay's place above the footer (round 4: a jump of
        // about 8,500px).
        (opener ?? document.getElementById("page-content"))?.focus({ preventScroll: true });
        opener = null;
      };
      const onClick = (e: MouseEvent) => {
        const a = (e.target as HTMLElement).closest("a");
        if (!a) return;
        if (a.getAttribute("href") === `#${LOCATIONS_OVERLAY_ID}`) {
          e.preventDefault();
          opener = a;
          overlay.classList.add("rd-open");
          overlay.querySelector<HTMLElement>(".rd-overlay-close")?.focus();
        } else if (overlay.classList.contains("rd-open") && a.closest(".rd-overlay-close")) {
          e.preventDefault();
          close();
        }
      };
      const onKey = (e: KeyboardEvent) => {
        if (!overlay.classList.contains("rd-open")) return;
        if (e.key === "Escape") return close();
        // aria-modal: Tab and Shift+Tab cycle inside the dialog.
        if (e.key !== "Tab") return;
        const stops = [
          ...overlay.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea"),
        ].filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (!stops.length) return;
        const first = stops[0]!;
        const last = stops[stops.length - 1]!;
        const inside = overlay.contains(document.activeElement);
        if (e.shiftKey && (!inside || document.activeElement === first)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
          e.preventDefault();
          first.focus();
        }
      };
      // Opened by its URL (a shared link, the back button, or a click before
      // hydration set the hash natively): take it over as a click would, so
      // the Tab trap and Escape hold. The hash stays while it is open, so Back
      // closes it as it did without JS (review round 3: dropping the hash at
      // once left Back doing nothing). Closing sticks because of `rd-js`
      // (enhance.ts), which leaves the open class alone showing it.
      const onHash = () => {
        if (location.hash !== target) {
          if (overlay.classList.contains("rd-open")) close();
          return;
        }
        if (overlay.classList.contains("rd-open")) return;
        // Focus goes back to a Join Now the visitor can see, below the fixed
        // header, without moving the page; with none in view, close() falls
        // back to the main region (round 3: the first one on the page pulled
        // the view up 7,700 to 8,600px).
        const nav = document.querySelector<HTMLElement>("nav#navigation0");
        const top =
          nav && getComputedStyle(nav).position === "fixed"
            ? nav.getBoundingClientRect().bottom
            : 0;
        opener =
          [...document.querySelectorAll<HTMLElement>(`a[href="#${LOCATIONS_OVERLAY_ID}"]`)].find(
            (a) => {
              const r = a.getBoundingClientRect();
              return r.height > 0 && r.top >= top && r.top < innerHeight;
            },
          ) ?? null;
        overlay.classList.add("rd-open");
        overlay.querySelector<HTMLElement>(".rd-overlay-close")?.focus();
      };
      overlay.classList.add("rd-js");
      onHash();
      // Capture phase, so SvelteKit's own click handler sees `defaultPrevented`
      // and does not treat Join Now or Close as a hash navigation (round 4).
      document.addEventListener("click", onClick, true);
      document.addEventListener("keydown", onKey);
      window.addEventListener("hashchange", onHash);
      cleanups.push(() => {
        document.removeEventListener("click", onClick, true);
        document.removeEventListener("keydown", onKey);
        window.removeEventListener("hashchange", onHash);
      });
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  });
</script>

<svelte:head>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted freeze-emitted style block (build-time, no user input) -->
  {@html styleTag(darkenOrangeText(useKitSerif(styleCss)) + FROZEN_ENHANCE_CSS)}
  <!-- The serif is FreightText Pro from Reddoor's Adobe Fonts kit (noj4tji). -->
  <link rel="preconnect" href="https://use.typekit.net" crossorigin="anonymous" />
  <link rel="preconnect" href="https://p.typekit.net" crossorigin="anonymous" />
  <link rel="stylesheet" href="https://use.typekit.net/noj4tji.css" />
</svelte:head>

<!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted freeze template; tokens substituted for CMS content -->
{@html html}
