## home

`/` on live against `/` (after publish) or `/dev/frozen/home` (before it). Measured on live 2026-12-15 at 1440, settled after a full scroll; the frozen template is `src/lib/frozen-page/frozen/home.html`.

### Section census

15 live bands (`page-block-0` to `-14`), the header and the footer. No anchors are set (as the Tower's): page-diff falls back to its own cut.

| live id         | y at 1440 | h    | what                                                                                                    |
| --------------- | --------- | ---- | ------------------------------------------------------------------------------------------------------- |
| `page-block-0`  | 0         | 810  | hero photograph, no text; the header sits under it at load                                              |
| `page-block-1`  | 810       | 593  | "Never break your commitment…" (serif), Join Now, Membership Rates                                      |
| `page-block-2`  | 1403      | 273  | "Four Locations" and the four names                                                                     |
| `page-block-3`  | 1675      | 601  | the four-slide location slider (no arrows, no auto-advance; portrait photographs at 600px and narrower) |
| `page-block-4`  | 2276      | 615  | "We support your commitment…", Join Now                                                                 |
| `page-block-5`  | 2891      | 810  | photograph                                                                                              |
| `page-block-6`  | 3701      | 592  | Fitness Facilities, five services                                                                       |
| `page-block-7`  | 4292      | 164  | Join Now                                                                                                |
| `page-block-8`  | 4456      | 936  | Membership Rates and Packages                                                                           |
| `page-block-9`  | 5392      | 810  | photograph                                                                                              |
| `page-block-10` | 6202      | 1312 | classes, eleven tiles                                                                                   |
| `page-block-11` | 7513      | 164  | Join Now                                                                                                |
| `page-block-12` | 7677      | 1058 | Contact Us and the form (six fields, Turnstile here)                                                    |
| `page-block-13` | 8735      | 593  | "Come be a part of it…", Join Now                                                                       |
| `page-block-14` | –         | 0    | "Pick A Location", hidden; the Join Now overlay                                                         |
| `footer0`       | 9328      | 401  | shared chrome                                                                                           |

Page height: 9542 at 1280 at load, 9463 once the header is fixed (it leaves the flow).
