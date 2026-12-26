# FIT Health Club: launch handoff

For the operator. Everything below came up while rebuilding tbpfit.com from its Blux site, and is the client's, the operator's or Worthe IT's to answer. Nothing here was "fixed" in the rebuild: the site carries the live copy as written (AUTONOMY stop 6). The questions for the client go through Tim; no agent contacts Worthe.

Preview: https://fit-health-club.netlify.app (production deploy of `main`). Prismic repository: `fit-health-club`. Live: https://www.tbpfit.com/ (fithealthclub.com is an unrelated business).

## What an editor gets in Prismic

Each of the five pages is the live page's own markup and stylesheet, frozen, with its words and pictures filled from a **`frozen_page` document** whose uid is the path: `home` for `/`, then `the-pointe`, `the-tower`, `media-studios` and `pinnacle` (operator, 12-14, home base `decisions/2026-12-14-2209-p1-145-switch-to-frozen-page.md`). The four location pages each have their own frozen template and their own document, not one shared template: their bands differ (Media Studios and Pinnacle have a photo strip with arrows, the other two do not). Each entry in a document's "slots" list is one piece of text or one image, keyed by where it sits (`s2.t3`, `h.i5`). An editor changes text and swaps images; bands cannot be added, removed or reordered.

- **The header and footer are copied into every document.** The menu, the four addresses and phone numbers, and the footer links are slots (`h.*`) on each of the five documents, so a change to one of them (a new phone number, say) has to be made five times. The Blux site had the same shell on every page; it just kept one copy.
- **Text is plain.** Bold, italics, links and lists typed into a slot are not shown, and a second paragraph joins the first.
- **A new photograph of another shape needs a developer's step.** Each photograph is downloaded at the width it was measured to paint, and some bands draw a wider (more panoramic) photograph larger than the one it replaces, so it can look soft. After such a swap is published, re-run `node scripts/frozen/measure-image-widths.mjs` against a fresh build (the steps are at the top of that file) and commit the changed `<uid>.widths.json`. The automatic checks judge the photographs the site launched with, so they do not notice a swap. A photograph of the same shape, or a taller one in a wide band, needs nothing.
- **Images:** the alt text is the image field's own. The rebuild wrote one for every photograph, in `scripts/seed/alt-text.json`, each marked for client review.
- **Not editable in Prismic:** every link target (the Mindbody booking links, the phone numbers the `tel:` links dial, the email links) and the form's fields. Each is a code edit in `src/lib/frozen-page/frozen/<uid>.html`. The Regarding options' labels are slots, but the value each sends is fixed in the template: renaming an option in Prismic changes what a visitor reads, not what the submission says.
- **Meta descriptions** are new (live has none) and drafted from each page's own text, in each document's `meta_description` field, for client review:
  - `/`: "Never break your commitment with our network of health clubs within The Burbank Portfolio: The Tower, The Pointe, Media Studios and Pinnacle."
  - `/the-pointe` and `/the-tower`: "<Name> offers a unique fitness facility with up-to-date equipment and full member services. Monthly membership $49/mo; personal training from $55."
  - `/media-studios` and `/pinnacle`: "<Name> offers a unique fitness facility with up-to-date equipment and newly renovated facilities, along with full member services."
- A Prismic publish rebuilds the site through the Netlify build hook; the change is live a few minutes later.

## The contact form

The form on `/` (Name, Email, Phone Number, Subject, Regarding, Message) posted to Blux. It now posts to the fleet's form service (`@reddoorla/maintenance/forms`, `/api/forms/fit-health-club`), with Turnstile and a honeypot, and works without JavaScript too. **Until launch, every submission goes to the operator, not to FIT** (pre-launch routing). The client's recipient is set at launch: see question 1.

## Questions for the client

1. **Who should the contact form go to?** The live form posts to Blux, which does not say where it forwards. The location pages' "E-mail Us" links decode to `rguess@aagfitness.com`, and the coaches' records name `thepointe@lifestart.net`; both are leads, not an answer.
2. **The Pointe's zip code.** The footer on every page and the Pointe's own page say "Burbank, CA 92505". Burbank is 91505 (the Tower's, on the same street, is 91505); 92505 is Riverside. Carried as live has it.
3. **Every footer phone link dials a different number from the one it shows.** Carried as live has them (the shown number is a Prismic slot, the dialled one is in the template):

   | Location      | Shown          | Dials          |
   | ------------- | -------------- | -------------- |
   | The Tower     | (818) 955-7200 | (872) 722-9054 |
   | The Pinnacle  | (818) 848-9500 | (818) 848-9500 |
   | The Pointe    | (818) 333-7000 | (818) 333-7000 |
   | Media Studios | (818) 563-2600 | (872) 772-9054 |

   The Tower's and Media Studios' links dial a Chicago (872) number; the two (872) numbers also differ from each other by one digit. Which numbers are right?

4. **Terms and Conditions, Privacy Policy, Disclaimer.** The live footer names all three, with no pages behind them. The rebuild links "Privacy Policy" to a new `/privacy` page; Terms and Disclaimer stay unlinked text, as live has them, until the client supplies the text (no agent writes legal copy).
5. **The privacy policy names Reddoor for now.** `/privacy` gives the legal name **Reddoor Creative** and contact **info@reddoorla.com**, as on the Tower, because the live site names no owner and no privacy contact. Worthe should give the legal entity and a privacy contact. Changing them is a one-line edit to `src/lib/site-config.json`.
6. **Copy typos, carried as written:** "Fuctional Training Area" (a center feature) and "ArmS & Abs" (a class name).
7. **Alt text and meta descriptions for review** (above), each marked `clientReview: true` in `scripts/seed/alt-text.json`.

## Findings on the live site (for the client's information)

- **The coaches' "Contact" addresses come from a feed script.** On every location page, live's markup has each coach's "Contact" link as `mailto:{{email}}`, a Blux placeholder that live's own script fills from its data after the page loads: Troy Ferguson (the Pointe) is `thepointe@lifestart.net`, Rachel Guess (all four) is `rguess@aagfitness.com`. The rebuild gives each its own editable field in Prismic with those addresses, so visitors get the same links as on live. Confirm they are still right.
- **Unfilled placeholders an editor will see.** Each location page's gallery and coach list carry a hidden prototype item whose fields hold Blux's unfilled `{{media}}`, `{{title}}`, `{{body}}` and `{{email}}` (12 `{{media}}` slots across the four pages). No visitor sees them, on live or the rebuild; an editor sees them in Prismic and should leave them.
- **Media Studios' address opens the Pinnacle on the map.** The footer's "2255 N Ontario St." links to the same Google Maps short link as the Pinnacle's (`goo.gl/maps/2Xv8aLxuiLE2`, which opens 3400 W Olive Ave). Carried as live has it; the fix is a code edit in each template.
- **The Mindbody links carry 2018 dates.** The class and booking links (studio ids `408209` the Pointe, `462260` Pinnacle, `686202` the Tower, `933878` Media Studios) carry a stale `date=` (10/31/2018 on most, 12/3/2018 and 1/2/2019 on a few). Mindbody opens on that date's schedule. They stay links, as live has them.
- **Photos:** several are stock, the same photos recur across the four location galleries, and the "Functional Training" tile shows a bench row rather than a functional-training area. Carried as live has them.
- **Live's orange text is hard to read.** The brand orange `#fd802c` as text is 2.53:1 on white and 3.15:1 on the slate bands, below the 4.5:1 WCAG AA asks of text. The rebuild darkens it to `#c85102` as text (and `#feb381` on slate); borders, buttons' outlines and underlines keep live's orange. This is the operator's choice to keep or revert (one line in `src/lib/frozen-page/FrozenPage.svelte`).
- **The live site's analytics tag is dead.** Its only tag is `UA-67566170-3`, a Universal Analytics property Google shut down in 2024. The rebuild ships no analytics; a GA4 property is a launch decision (runbook step 7).
- apex, `www` and `http` all answer 200 on live, so search engines see duplicates. The rebuild's primary address is the apex, with `www` redirecting to it (fleet rule).

## The serif face (font finding)

Live sets its serif text (the lines under the band headings, the price notes, the coaches' names) in **FreightText**, served from Blux's Adobe Fonts kit `lstb`. FreightText is a commercial face (Darden Studio's, sold through Adobe Fonts and directly); nothing on our side licenses it, and Blux's kit stops working when Blux does. The rebuild serves **FreightText Pro** at the same weight (Book, 400) from Reddoor's own Adobe Fonts kit, `noj4tji`, since 12-17 (#22; before that it self-hosted Source Serif 4 as a stand-in). It wraps where live's does: on all five pages, at 1280, 900 and 390, every serif text box, every band and the page height are the same as on the build that matched live on 12-16 (measured 12-26, no differences). The face depends on that kit staying published on Reddoor's Adobe account: without it the text falls back to the browser's own serif. The sans-serif text is Montserrat (SIL Open Font License), self-hosted.

## DNS for batch 2 (FIT Health Club)

Worthe IT makes these changes in Cloudflare (the account shared with worthe.com), asked by the operator through Tim. No agent sends the request.

Read on 12-15 (DNS over HTTPS): the apex `tbpfit.com` and `www` each answer Cloudflare proxy addresses (A `172.67.199.154`, `104.21.36.209`; AAAA `2606:4700:3030::ac43:c79a`, `2606:4700:3032::6815:24d1`), so both are proxied (orange cloud) today. There is **no MX** record. The apex has one TXT, a `google-site-verification` record.

1. Remove every A, AAAA and CNAME record on the apex `tbpfit.com` and on `www`.
2. Add:

| Name                | Type  | Value                         | Proxy                                                 |
| ------------------- | ----- | ----------------------------- | ----------------------------------------------------- |
| `tbpfit.com` (apex) | A     | `75.2.60.5`                   | DNS only (grey), so Netlify can issue the certificate |
| `www`               | CNAME | `fit-health-club.netlify.app` | DNS only (grey)                                       |

**Do not touch the TXT record** (the Google site verification). The apex becomes the primary address and `www` redirects to it (fleet rule). Read A, AAAA, MX and TXT before and after, for the launch notes. Blux stays paid and serving until 14 days after the batch with no rollback.
