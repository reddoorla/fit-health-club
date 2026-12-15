// Bring the amenities slider back to life (ported from the-pointe-burbank-poc
// src/lib/frozen-page/carousel.ts, where it was built for that site's slider;
// the Tower's timing below is its own, measured on live).
//
// The export IS a carousel; the freeze strips the live site's runtime, so
// what ships is the settled first frame with two dead arrow buttons. Everything
// needed is already in the markup — three slides and both controls — so this
// rebinds them rather than building a slider.
//
// The freeze's own settled state defines the contract, and the resting state
// reproduces it exactly rather than inventing one:
//
//   active   style="width:100%;transform:translateX(0%);opacity:1;display:block"
//   inactive style="width:100%;transform:translateX(-N00%);pointer-events:none;
//                   opacity:0;display:none"
//
// TRANSFORM IS PART OF THE CONTRACT. An earlier version of this file toggled
// only `display`/`opacity` and called the baked `translateX(-N00%)` inert track
// geometry. It is not: the track is `overflow:hidden`, so an activated slide
// that keeps its parked transform renders one or two full widths to the LEFT of
// the track and the arrows appear to do nothing. Slide 0 alone looked right,
// because its baked transform is already `translateX(0%)`. Both states are
// therefore written on every change — `translateX(0%)` to bring a slide in, its
// own parked value to put it back.
//
// `display:none` on the inactive slides is load-bearing for accessibility, not
// just paint: it takes their headings and images out of the accessibility tree
// and the tab order, so a screen reader announces one caption rather than all
// three, and nothing off-screen can be tabbed into.
//
// Verified against a DEPLOYED page. Under `vite dev` the committed slot
// defaults point at the live site's CDN, which `img-src` blocks, so every slide is
// a blank box — a slide parked off-screen and a slide with no image look
// exactly the same. That is how the transform bug shipped. The gate spec now
// asserts each activated slide's box lands inside the track, which is geometry
// and so holds with or without the photographs.
//
// — Motion (2026-08-03, Tucker) —
//
// Two behaviours sit on top of that resting contract:
//
//   1. Slides CROSS-FADE rather than cut. The swap used to be instant: the
//      freeze's `transition` computes to `all 0s`, so setting opacity did
//      nothing over time. Fading the incoming slide up while the outgoing one
//      fades down needs both on screen at once, which the freeze's row layout
//      cannot do — a second in-flow slide doubles the track width. The outgoing
//      slide is therefore lifted to `position:absolute` for the length of the
//      fade only, so it overlays instead of displacing, and every property it
//      borrowed is handed back when the fade ends.
//   2. The slider AUTO-ADVANCES every 4s (live's autoplay:4000), in whichever direction the last
//      arrow click went, and the countdown restarts from zero on every click so
//      a reader is never interrupted mid-look.
//
// Both are motion, so both are gated on `prefers-reduced-motion`: under it the
// swap is the instant cut it always was, and the slider does not advance on its
// own at all.
//
// WCAG 2.2.2 (Pause, Stop, Hide) applies to the auto-advance, since it moves on
// its own for longer than five seconds. It pauses while the pointer is over the
// section, while focus is anywhere inside it, and while the tab is hidden —
// which covers reading the caption, tabbing to the arrows, and leaving the page
// open in a background tab. A visible pause control would be the belt-and-
// braces version; it is not in the design, so it is not invented here.

import { isStrip } from "./strip";

/** Arrow button ids are the slider's block id plus these suffixes. */
const ARROWS = { prev: "-left", next: "-right" } as const;

/**
 * Cross-fade duration, ms. The Tower's live slider is set to `speed:500`
 * (band inventory band 4b; the visible ramp measured about 360 ms). The
 * Pointe's 600 was that site's own review call and is not copied.
 */
export const FADE_MS = 500;

/**
 * Hold the track at its tallest slide's height. Live stacks its slides, so the
 * section keeps one height whichever slide shows; here the inactive slides are
 * `display:none` (see the header), so without this the band below jumped by up
 * to 131px every 4s as slides of different lengths swapped in (review round 2,
 * lens 2: at 900px the slider went 408 → 372 → 277px, live held 408).
 *
 * Each slide is put in flow alone and the track itself is read, so the height
 * is the one the track lays out at (reading the slide gave 1px over live:
 * review round 3). It all happens between two paints, and every slide's style
 * attribute is put back byte for byte. Mid-fade the outgoing slide is lifted
 * out of flow, so the measurement waits for the fade to end rather than read a
 * slide pinned to the track's current height (review round 3).
 */
export function holdTallest(track: HTMLElement, slides: HTMLElement[]): void {
  if (slides.some((el) => el.style.position === "absolute")) {
    setTimeout(() => holdTallest(track, slides), 600);
    return;
  }
  const saved = slides.map((el) => el.getAttribute("style"));
  track.style.minHeight = "";
  let tallest = 0;
  for (const el of slides) {
    for (const other of slides) other.style.display = other === el ? "block" : "none";
    el.style.transform = "none";
    tallest = Math.max(tallest, track.getBoundingClientRect().height);
    el.style.transform = "";
  }
  slides.forEach((el, i) => {
    const style = saved[i];
    if (style === null) el.removeAttribute("style");
    else el.setAttribute("style", style);
  });
  if (tallest > 0) track.style.minHeight = `${tallest}px`;
}

/**
 * The fade's motion curve.
 *
 * The fade shipped on the CSS default `ease` at first, which was a default
 * rather than a decision. Front-loaded, so the incoming photograph is most of the way
 * revealed early and the last of the outgoing one lingers as a thinning ghost.
 */
const FADE_EASE = "cubic-bezier(.2,.55,.88,.95)";

/** Auto-advance interval, ms. The Tower's live slider is set to `autoplay:4000`
 *  (measured 4.0 s between changes, band inventory band 4b). */
export const AUTO_MS = 4000;

/**
 * How long a change will wait for its photograph before going anyway, ms.
 *
 * Long enough that a slow connection still gets a clean dissolve rather than a
 * flash, short enough that a genuinely broken image does not leave the arrows
 * looking dead. Sized against the 4s auto-advance: a full wait plus the fade (3000 + 500)
 * still ends before the next change, so two changes cannot stack.
 */
export const READY_CAP_MS = 3000;

type Direction = 1 | -1;

interface Slider {
  track: HTMLElement;
  /** The block the arrows and the track both live in — the hover/focus target. */
  section: HTMLElement;
  slides: HTMLElement[];
  /**
   * Each slide's baked `transform`, read once before the first `show()`.
   *
   * Read rather than derived from the index: `-N00%` happens to describe this
   * artifact, but the parked value belongs to the freeze, and restoring exactly
   * what was there cannot drift from it.
   */
  parked: string[];
  prev: HTMLElement | null;
  next: HTMLElement | null;
  /** Which slide is showing. */
  at: number;
  /** Which way the auto-advance goes: the last direction a click asked for. */
  dir: Direction;
  /** Each slide's photograph, or null for a slide that has none. */
  warm: (Warm | null)[];
  /**
   * Bumped by every change, so a fade that is still waiting for its image can
   * tell that something newer has superseded it.
   */
  gen: number;
  /** Pending fade timeouts, so a fast click cannot land a stale one. */
  timers: number[];
  /** The auto-advance interval, or null while paused or motion-suppressed. */
  auto: number | null;
  /** True while the pointer is over the section or focus is inside it. */
  held: boolean;
  reduced: boolean;
}

/** Put a slide in its resting active or inactive state, with no animation. */
function settle(s: Slider, slide: HTMLElement, i: number, on: boolean): void {
  slide.style.display = on ? "block" : "none";
  slide.style.opacity = on ? "1" : "0";
  // Without this the slide stays parked outside an `overflow:hidden` track
  // and the arrow reads as broken. See the note at the top of the file.
  slide.style.transform = on ? "translateX(0%)" : s.parked[i];
  slide.style.pointerEvents = on ? "" : "none";
  slide.style.transition = "";
  slide.style.position = "";
  slide.style.inset = "";
  slide.style.zIndex = "";
  slide.setAttribute("aria-hidden", on ? "false" : "true");
}

/**
 * Move to `index`, cross-fading from whatever is showing.
 *
 * Written as inline styles because that is where the freeze put them: the
 * artifact's inline `display`/`opacity` beat any stylesheet rule, so a CSS-only
 * approach would need `!important` on both states and would still be fighting
 * the markup. Setting the same properties in the same place keeps one source of
 * truth for which slide is showing.
 */
function show(s: Slider, index: number, animate = false): void {
  const from = s.at;

  // Any fade already running — or waiting to run — is abandoned rather than
  // left to fire late over the slide that replaced it.
  for (const t of s.timers) clearTimeout(t);
  s.timers = [];
  s.gen += 1;
  const gen = s.gen;

  if (!animate || s.reduced || from === index) {
    s.at = index;
    s.slides.forEach((slide, i) => settle(s, slide, i, i === index));
    return;
  }

  // WAIT FOR THE PICTURE. Preloading warms the cache but does not gate
  // anything, so on a slow connection the fade still ran against an image that
  // had not arrived — measured under 1.6Mbps throttling, all 600ms of it with
  // every slide reporting `complete === false`. The incoming slide is opaque
  // and empty at that point, so dissolving the outgoing one reveals the page's
  // own light background: the white flash.
  //
  // Nothing is committed until the image is ready, so the current slide simply
  // holds a moment longer. `s.at` only moves when the fade actually starts,
  // which means a click arriving during the wait re-targets from the slide the
  // reader can SEE rather than from one that never appeared.
  const w = s.warm[index];
  if (!w || w.done) {
    crossfade(s, from, index);
    return;
  }

  let started = false;
  const begin = () => {
    if (started || s.gen !== gen) return;
    started = true;
    crossfade(s, from, index);
  };
  if (!w.pending) {
    w.pending = true;
    w.start();
  }
  // A stalled image must never freeze the carousel, so the wait is capped and
  // the fade proceeds regardless. A flash is a poor outcome; a slider that
  // stops responding is a worse one.
  s.timers.push(window.setTimeout(begin, READY_CAP_MS));
  void w.wait.then(begin);
}

/** The dissolve itself, once the destination is known to be paintable. */
function crossfade(s: Slider, from: number, index: number): void {
  s.at = index;
  const outgoing = s.slides[from];
  const incoming = s.slides[index];

  // Everything that is neither leaving nor arriving goes straight to rest.
  s.slides.forEach((slide, i) => {
    if (i !== from && i !== index) settle(s, slide, i, false);
  });

  // The outgoing slide leaves the flow so the two can overlap without the
  // track growing to hold both, and sits ON TOP of the incoming one. It keeps
  // translateX(0%) until the fade ends — parking it now would teleport it out
  // of view instead of fading it.
  outgoing.style.position = "absolute";
  outgoing.style.inset = "0";
  outgoing.style.zIndex = "1";
  outgoing.style.pointerEvents = "none";
  outgoing.setAttribute("aria-hidden", "true");

  // ONLY THE OUTGOING SLIDE ANIMATES. The incoming one is placed at full
  // opacity underneath and simply revealed, which is what makes this a
  // dissolve rather than two independent fades.
  //
  // Fading both looks equivalent and is not: with the two opacities meeting at
  // .5, the compositor paints .5 + .5×.5 = .75 of the way to opaque, so a
  // quarter of the page's own light background shows THROUGH the middle of
  // every transition. That is a brightness dip in the centre of the crossfade —
  // the flash it was supposed to remove. An opaque under-layer cannot dip.
  incoming.style.display = "block";
  incoming.style.transform = "translateX(0%)";
  incoming.style.opacity = "1";
  incoming.style.pointerEvents = "";
  incoming.setAttribute("aria-hidden", "false");

  // A frame between "laid out" and "told to fade", so the transition has a
  // start value to interpolate from rather than being coalesced into one style
  // recalc with the layout change above.
  requestAnimationFrame(() => {
    outgoing.style.transition = `opacity ${FADE_MS}ms ${FADE_EASE}`;
    outgoing.style.opacity = "0";
  });

  s.timers.push(
    window.setTimeout(() => {
      settle(s, outgoing, from, false);
    }, FADE_MS),
  );
}

/** Start (or restart) the auto-advance countdown from zero. */
function resume(s: Slider): void {
  pause(s);
  if (s.reduced || s.held || typeof document === "undefined") return;
  if (document.visibilityState === "hidden") return;
  s.auto = window.setInterval(() => show(s, wrap(s, s.dir), true), AUTO_MS);
}

function pause(s: Slider): void {
  if (s.auto !== null) clearInterval(s.auto);
  s.auto = null;
}

const wrap = (s: Slider, step: number): number => (s.at + step + s.slides.length) % s.slides.length;

/**
 * One slide's photograph: a request that can be started, and a promise that
 * settles when the picture could be painted without a gap.
 */
interface Warm {
  /** True once the image is decoded (or has failed and never will be). */
  done: boolean;
  /** True once `start` has been called, so the request is made exactly once. */
  pending: boolean;
  wait: Promise<void>;
  start: () => void;
}

/**
 * Find a slide's photograph and prepare to warm it.
 *
 * `decode()` as well as `load`, because the two are not the same moment: a
 * downloaded 3960x2640 JPEG still has to be turned into a bitmap, and painting
 * it for the first time is where that cost lands. Waiting on load alone would
 * narrow the flash rather than remove it. Both handlers call the same finish,
 * which is idempotent, so whichever the browser offers wins and a decode
 * failure resolves rather than hangs — a broken image must not freeze the
 * carousel.
 */
function warmSlide(slide: HTMLElement): Warm | null {
  const el = [...slide.querySelectorAll<HTMLElement>("*")].find((e) =>
    /url\(/.test(e.style.backgroundImage),
  );
  const url = el ? /url\("?([^"')]+)"?\)/.exec(el.style.backgroundImage)?.[1] : undefined;
  if (!url) return null;

  let resolve!: () => void;
  const wait = new Promise<void>((r) => (resolve = r));
  const w: Warm = {
    done: false,
    pending: false,
    wait,
    start: () => {
      const img = new Image();
      const finish = () => {
        w.done = true;
        resolve();
      };
      img.onload = finish;
      img.onerror = finish;
      img.src = url;
      img.decode?.().then(finish, finish);
    },
  };
  return w;
}

/**
 * Pull every slide's photograph into the browser cache ahead of time.
 *
 * A `display:none` element never fetches its `background-image`, so without
 * this the request for the next slide starts about 20ms INTO the cross-fade
 * meant to reveal it — traced on the deploy preview, the response landed at
 * +5078ms against a fade that began at +5058ms.
 *
 * Deferred to idle so several megabytes of photography cannot compete with
 * whatever the page is still doing at mount. That deferral is only about WHEN
 * the download starts; it is `show()`'s readiness gate that guarantees a slide
 * is never faded to before its picture exists.
 */
function preloadSlides(warms: (Warm | null)[]): () => void {
  const pending = warms.filter((w): w is Warm => !!w);
  if (!pending.length) return () => {};

  const go = () => {
    for (const w of pending) {
      if (w.pending) continue;
      w.pending = true;
      w.start();
    }
  };
  // `requestIdleCallback` is unavailable in Safari <17 and in jsdom; the
  // timeout fallback keeps the behaviour identical, just less polite.
  const idle = (
    globalThis as typeof globalThis & {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (h: number) => void;
    }
  ).requestIdleCallback;
  if (!idle) {
    const t = window.setTimeout(go, 0);
    return () => clearTimeout(t);
  }
  const handle = idle(go, { timeout: 2000 });
  return () => globalThis.cancelIdleCallback?.(handle);
}

/**
 * Find every slider in the page and wire its controls.
 *
 * Returns a cleanup that removes the listeners. Sliders with fewer than two
 * slides are skipped — the artifact carries a second `.caslider` that the
 * export never filled, and giving it working arrows that cycle one frame would
 * be worse than leaving it inert.
 */
export function hydrateCarousels(root: ParentNode = document): () => void {
  const cleanups: (() => void)[] = [];
  const reduced =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  for (const track of root.querySelectorAll<HTMLElement>(".caslider")) {
    // Direct children only: a slide's own content can contain nested grids, and
    // `querySelectorAll` would pull those in as extra "slides".
    const slides = [...track.children].filter((el): el is HTMLElement =>
      el.classList.contains("cagriditem"),
    );
    if (slides.length < 2) continue;
    // A row of thumbnails sharing the track pages instead (strip.ts).
    if (isStrip(slides)) continue;

    // The arrows live outside the track (they overlay the section), so they are
    // found from the enclosing block rather than from the track itself.
    const block = track.closest<HTMLElement>("[id^='page-block-']");
    const id = block?.id ?? "";
    const s: Slider = {
      track,
      section: block ?? track,
      slides,
      // Captured before the first `show()`, which overwrites the active one.
      parked: slides.map((el) => el.style.transform),
      prev: document.getElementById(id + ARROWS.prev),
      next: document.getElementById(id + ARROWS.next),
      // Start from whichever slide the freeze left visible rather than assuming
      // the first, so hydration never jumps the page on load.
      at: Math.max(
        0,
        slides.findIndex((el) => el.style.display !== "none"),
      ),
      warm: slides.map(warmSlide),
      gen: 0,
      dir: 1,
      timers: [],
      auto: null,
      held: false,
      reduced,
    };
    if (!s.prev && !s.next) continue;

    // The outgoing slide is absolutely positioned mid-fade, so the track has to
    // be its containing block. Set here rather than in CSS because it is this
    // file's requirement, not the design's.
    track.style.position = "relative";

    // Every slide's photograph, warmed before anything needs to show it.
    cleanups.push(preloadSlides(s.warm));

    for (const [el, step] of [
      [s.prev, -1],
      [s.next, 1],
    ] as const) {
      if (!el) continue;
      const handler = () => {
        // The auto-advance inherits the direction the reader last asked for.
        s.dir = step;
        show(s, wrap(s, step), true);
        // Restart the countdown so a click always buys a full interval.
        resume(s);
      };
      el.addEventListener("click", handler);
      cleanups.push(() => el.removeEventListener("click", handler));
    }

    // WCAG 2.2.2: reading the caption or tabbing to the arrows holds the slide.
    const hold = (held: boolean) => () => {
      s.held = held;
      if (held) pause(s);
      else resume(s);
    };
    for (const [type, held] of [
      ["mouseenter", true],
      ["mouseleave", false],
      ["focusin", true],
      ["focusout", false],
    ] as const) {
      const handler = hold(held);
      s.section.addEventListener(type, handler);
      cleanups.push(() => s.section.removeEventListener(type, handler));
    }

    // A background tab should not burn through the slides unseen.
    const onVisibility = () => (document.hidden ? pause(s) : resume(s));
    document.addEventListener("visibilitychange", onVisibility);
    cleanups.push(() => document.removeEventListener("visibilitychange", onVisibility));

    // The controls are real <button>s carrying aria-labels already, so keyboard
    // activation comes free and no roles are added. What the markup does NOT
    // say is that the three slides are one region whose content swaps, which is
    // the part a screen reader needs to make sense of the buttons.
    track.setAttribute("role", "region");
    track.setAttribute("aria-roledescription", "carousel");
    track.setAttribute("aria-label", "Gallery");
    show(s, s.at);
    holdTallest(track, slides);
    // A slide's height follows the width its text wraps at.
    const onResize = () => holdTallest(track, slides);
    window.addEventListener("resize", onResize);
    cleanups.push(() => window.removeEventListener("resize", onResize));
    // And on the webfont: it swaps in late on a slow line, and the slides'
    // text rewraps (review round 3).
    void document.fonts?.ready.then(onResize);
    resume(s);

    cleanups.push(() => {
      pause(s);
      for (const t of s.timers) clearTimeout(t);
      s.timers = [];
    });
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}
