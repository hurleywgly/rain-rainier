# Rain or Rainier — Staged Update Proposal & Implementation Log

Branch: `neon/staged-update` (based on `origin/main` at `536d79c`)  
Scope: Grounded in `rain-or-rainier-prd.md`, `PLAN.md`, `README.md`, `Documents/*`, and the existing Next.js codebase. Zero new APIs, zero new UI controls.

---

## Ranked Improvements

### 1. Fix Weather Data Correctness & Source Consistency *(Implemented — commit `b870854`)*

- **What:**
  - Change `WeatherData` readings (`temperature`, `feelsLike`, `precipitationChance`, `visibility`) in `types/weather.ts` from `number` to `number | null`, removing the `|| 0` coercions and zeroed error fallbacks in `lib/weather-service.ts`. Render `—` (with `aria-label="Unavailable"` and no misleading unit) in `components/WeatherOverlay.tsx` when a reading is missing, while preserving genuine `0` readings (and preventing `-0`).
  - Keep `temperature` and `feelsLike` paired from the same observation source: use NWS as primary for both (since only NWS supplies `windChill` and `heatIndex`), and fall back to METAR `temp` for both only when NWS temperature is missing.
  - Fix adjacent extraction/state bugs in the same pipeline:
    - Guard METAR numeric fields (`temp`, `relh`, `clouds[].base`) with finite-number checks so JSON `null` cannot coerce to `32°F` (`(null * 9/5) + 32`).
    - Parse METAR `visib` safely for numbers, `"10+"`, `"0"`, and statute-mile fractions (`"1/2"`, `"1 1/2"`, `"M1/4"`), and stop dropping valid `0` values via truthy checks.
    - Fix the inverted meters-to-feet check in `findCloudCeiling` (previously kept `< 1000` meters unconverted instead of converting meters AGL to feet).
    - Fix `determineWeatherState` so active precipitation with a missing temperature classifies as `SNOWING` (when snow is described/coded) or `RAINING` instead of falling through to `DRY`.
    - Prevent non-precipitating METAR `wxString` values (e.g. `"BR"`, `"FG"`) from erasing NWS precipitation detection, and recognize additional METAR precipitation codes (`SH`, `PL`, `GR`, `GS`, `SG`).
- **Why:**
  - `lib/weather-service.ts:69-72, 81-84` coerced missing readings to `0`, making unavailable data display as `0°` / `0 mi` in `components/WeatherOverlay.tsx:150-161` — directly violating `Documents/complete_implementation_guide.txt:119` ("Handle missing data (return 'unknown' vs 'not visible')").
  - `lib/weather-service.ts:169-180` populated `temperature` and `feelsLike` from NWS (hourly), then `lib/weather-service.ts:210-212` overwrote only `temperature` with METAR (20–30 min), producing cross-source drift (e.g. colder/warmer `feelsLike` with no wind chill or heat index, or `0°` `feelsLike` when NWS is down).
  - `lib/weather-service.ts:239-243` inverted the meters-to-feet conversion documented in `Documents/complete_implementation_guide.txt:38` (`base.value (meters AGL)`) and `Documents/mount_rainier_visibility_implementation.txt:141`.
  - `lib/weather-service.ts:457-478` fell through to `'DRY'` whenever `hasPrecipitation` was true and `temperature` was `null`, hurting the `>90%` state detection target in `rain-or-rainier-prd.md:178`.
- **Risk:** Low. Narrow API shape change (`number` → `number | null` on `WeatherData`); all in-repo consumers (`components/WeatherOverlay.tsx`, `app/api/test-weather/route.ts`) are updated and typechecked. No external APIs or UI controls added.
- **Effort:** Small–Medium (1–2 hours).

---

### 2. Test Rainier Visibility Thresholds & Preserve PR #2 Production Tuning *(Implemented — commit `46f9141`, corrected in Round 2)*

- **What:**
  - Export `VISIBILITY_THRESHOLDS`, `VISIBILITY_WEIGHTS`, and the pure extraction, decision-tree, scoring, and state-determination functions from `lib/weather-service.ts`.
  - Add a zero-dependency test suite (`tests/weather-visibility.test.ts`, invoked via `npm test` using `node --test`) verifying the 5 CSV parameter weights (35/30/20/10/5), PR #2's tuned production thresholds (`visibility >= 10 mi`, `cloudCeilingFt >= 12,000 ft` critical / `>= 14,000 ft` optimal, `cloudCoverPct <= 75%` critical / `<= 25%` optimal, `humidityPct < 70%` optimal / `< 85%` moderate), state priority, and parameter extraction edge cases.
- **Why (including Round 2 correction):**
  - Round 1 commit `46f9141` tightened `lib/weather-service.ts` to the original `Documents/parameter_thresholds.csv` cutoffs (cloud cover `< 40%`, ceiling `> 12,000 ft` / `> 15,000 ft`, humidity `< 60%`). However, `origin/main` (PR #2, "Adjust Rainier visibility thresholds") intentionally tuned those production values (notably cloud cover `<= 75%`, ceiling `>= 12,000 ft` / `>= 14,000 ft`, humidity `< 70%`) so "Rainier is Out" fires reliably on partially cloudy Seattle days with high broken clouds. The CSV is the original spec PR #2 was tuned from; the PR #2 production values are the source of truth and have been restored while retaining the named constants, meter/feet fix, and automated tests.
- **Risk:** Low. Restores exact `origin/main` visibility tuning while keeping full automated test coverage.
- **Effort:** Small–Medium (1–2 hours).

---

### 3. Responsive Tablet Layout for Portrait & Landscape (`640px–1279px`) *(Implemented — commit `1ce05f7`)*

- **What:**
  - Replace the non-monotonic headline sizes in `components/WeatherOverlay.tsx` with a smooth, monotonic `clamp()` progression across `sm`, `md`, `lg`, and `xl` so the headline never shrinks when crossing from `md` (768px) to `lg` (1024px) and `"Rainier is Out."` fits cleanly without awkward multi-line collisions on iPad portrait (`768–834px`) and landscape (`1024–1180px`).
  - Smooth horizontal and vertical container padding (`px-6 sm:px-10 md:px-14 lg:px-20 xl:px-36`, tuned vertical padding for shorter `1024×768` landscape tablets).
  - Use a dedicated, balanced **2×2 grid** for the four metrics on `sm`/`md` (`640–1023px`, pairing Temperature + Feels Like on row 1 and Precipitation + Visibility on row 2), preserving the hero-temp + 3-column mobile layout (`<640px`) and transitioning to a 4-across horizontal row at `lg:` (`1024px+`) with safe gaps so `100%` / `Precipitation` never clip.
  - Align `components/Footer.tsx` horizontal padding with `WeatherOverlay` across all breakpoints and render non-interactive inline attribution on landscape tablets (`1024–1279px`) without adding any new controls.
- **Why:**
  - `rain-or-rainier-prd.md:110-115` requires full responsiveness across all screen sizes, portrait and landscape orientations, and appropriate typography scaling.
  - Previously, `components/WeatherOverlay.tsx:97-101` shrank the headline at `lg:` (`md:text-8xl` 96px → `lg:clamp(72px..)` 72px; `md:text-9xl` 128px → `lg:clamp(96px..)` 107.5px), and `components/WeatherOverlay.tsx:86, 149-163` packed 4 large metrics into a single `flex-row` inside heavy `sm:px-20` / `lg:px-36` gutters, causing horizontal clipping/overflow at 640px, 768px, and 1024px (where `body` has `overflow-hidden` in `app/globals.css:7`).
  - `components/Footer.tsx:9, 61` used misaligned right offsets (`lg:right-24` vs overlay `lg:px-36`) and collapsed to the mobile info-icon toggle all the way up to `1279px`.
- **Risk:** Low. Presentation-only Tailwind layout adjustments in `components/WeatherOverlay.tsx` and `components/Footer.tsx`; preserves mobile (`<640px`) and large desktop (`1280px+`) art direction and adds zero controls.
- **Effort:** Small (~1 hour).

---

### 4. Graceful Stale-Cache Fallback & Parallel NWS/METAR Fetching *(Proposed — not implemented)*

- **What:**
  - Fetch NWS and METAR concurrently via `Promise.all` in `lib/weather-service.ts:102-139` instead of awaiting them sequentially.
  - Retain the last known good `WeatherData` on both client (`app/page.tsx:77-79, 124-144`) and server (`lib/weather-service.ts`) so a transient API failure or background refresh error keeps showing the last valid weather state tagged `dataStatus: 'stale'` instead of replacing the screen with `"Weather Unavailable"` / a Retry button.
  - Recompute `timeAgo` in `components/WeatherOverlay.tsx:74` on a 30–60s client tick so `"Updated X mins ago"` advances accurately while displaying cached/stale data.
- **Why:**
  - `rain-or-rainier-prd.md:105` targets `<3s` initial page load; sequential fetches double worst-case timeout latency (20s vs 10s).
  - `rain-or-rainier-prd.md:118-120` explicitly calls for falling back to cached weather state and handling errors invisibly.
  - `DataStatus = 'stale'` is already defined (`types/weather.ts:9`) and rendered in the UI (`components/WeatherOverlay.tsx:75, 124-132`), but is never emitted anywhere in `lib/weather-service.ts` or `app/page.tsx`.
- **Risk:** Low–Medium. In-memory server caching is best-effort across ephemeral serverless instances, so client-side last-good retention is the reliable primary layer.
- **Effort:** Small–Medium (1–2 hours).

---

### 5. Real NWS Gridpoint Precipitation Probability & Continuous `skyCover` for Ballard (98117) *(Proposed — not implemented)*

- **What:**
  - Wire up the NWS Point Forecast Grid endpoint already specified in `Documents/complete_implementation_guide.txt:43-45` and `Documents/mount_rainier_visibility_implementation.txt:16` (`https://api.weather.gov/points/47.6792,-122.3860` → forecast gridpoint, still NWS-only with no new APIs) to supply true `0–100%` `probabilityOfPrecipitation` and continuous `skyCover` (`Documents/parameter_thresholds.csv:4`).
  - Reconcile the 10–15 min cache cadence in `rain-or-rainier-prd.md:84, 216` / `Documents/complete_implementation_guide.txt:113-114` (and `If-Modified-Since` conditional requests) with the current 60s `revalidate` and polling cadence (`app/api/weather/route.ts:4`, `app/page.tsx:11`), which was explicitly preserved in commit `1be99a0`.
- **Why:**
  - `rain-or-rainier-prd.md:76` specifies "Precipitation Percentage (%)", whereas `lib/weather-service.ts:71` currently outputs a binary `0` or `100` based only on active precipitation.
  - `Documents/parameter_thresholds.csv:4` cites `NWS skyCover` as the cloud cover source, which avoids the coarse jumps (`12.5%` / `37.5%` / `75%` / `100%`) inferred from METAR cloud layer codes.
- **Risk:** Medium. Introduces a two-step NWS gridpoint lookup (or hardcoded SEW gridpoint coordinates) with additional latency and failure modes, and changes the meaning of `precipitationChance` (note `app/api/test-weather/route.ts:11` currently infers `hasPrecipitation` from `precipitationChance > 0`).
- **Effort:** Medium (2–3 hours).

---

## Verification

Environment: Node `v24.22.1` (workspace `.nvmrc` specifies `22.23.4`), Next.js `15.5.28`, TypeScript `5.x`.

| Check | Command | Result | Notes |
|---|---|---|---|
| Dependency install | `npm install` | **PASS** (exit 0) | Added 120 packages in 5s; existing `npm audit` warning (9 vulnerabilities: 4 moderate, 5 high) and 2 `allowScripts` warnings (`core-js`, `fsevents`) untouched. |
| Automated tests | `npm test` (`node --test tests/*.test.ts`) | **PASS** (exit 0) | 3 suites, 16 tests, 16 passed, 0 failed (~124 ms). Emits benign Node `MODULE_TYPELESS_PACKAGE_JSON` warning because `package.json` omits `"type": "module"`. |
| TypeScript check | `npx tsc --noEmit` | **PASS** (exit 0) | Zero type errors across app, lib, components, and `tests/weather-visibility.test.ts`. |
| Production build | `npm run build` | **PASS** (exit 0) | Compiled in 2.9s, type validation passed, 7/7 static pages generated (`/`, `/_not-found`, `/api/weather` with `Revalidate 1m`, `/api/test-weather` dynamic). Pre-existing Next.js notice: `ESLint must be installed in order to run during builds` (`eslint` is not in `package.json`). |

### Not Verified
- **Visual browser rendering across physical/emulated viewports (390px, 640px, 768×1024, 820×1180, 1024×768, 1440×900):** Layout calculations and Tailwind breakpoint rules were verified analytically against container gutters and font metrics, not inspected in a headless browser screenshot pass.
- **Live upstream NWS / METAR HTTP calls:** No live requests to `api.weather.gov` or `aviationweather.gov` were made during Round 1 verification; extraction and threshold behavior were verified via unit tests against realistic NWS/METAR fixtures and `Documents/parameter_thresholds.csv`.
- **`npm run lint`:** `eslint` is not installed in `package.json` (pre-existing).

---

## Round 2 — Threshold Correction & Creative Pass

### 1. Restored PR #2 Production Visibility Thresholds *(commit `9763d36`)*
- **What & Why:** Restored `origin/main`'s deliberately tuned PR #2 visibility cutoffs (`cloudCoverPct <= 75%`, `cloudCeilingFt >= 12,000 ft` critical / `>= 14,000 ft` optimal, `humidityPct < 70%` optimal / `< 85%` moderate) while retaining the named `VISIBILITY_THRESHOLDS` / `VISIBILITY_WEIGHTS` constants, meters-to-feet conversion fix, and `npm test` suite. Updated `tests/weather-visibility.test.ts` to assert both the CSV weights (35/30/20/10/5) and PR #2's tuned production cutoffs so "Rainier is Out" fires accurately on partially cloudy days with high broken decks.

### 2. Video Feel, Colour Grading, Seamless Loops & Canvas Atmosphere *(commits `0af7089`, `7b47520`)*
- **What & Why:**
  - **Photography-calibrated grading (`lib/season-theme.ts`):** Inspected all 4 source plates (`public/images/*.png`) and tuned per-state CSS filmic filters, colour grades, directional `lightBloom` overlays (upper-right golden alpenglow matching sunlight on Rainier's glacier face; pewter-slate mist on Dry; deep evergreen wet forest contrast on Raining; crisp blue-slate winter scrim on Snowing), and focal `object-position` values (`52% 42%`, `38% 48%`, `46% 50%`, `58% 54%`) so portrait mobile crops frame the hero subject cleanly.
  - **Zero-seam dual-deck loop dissolve (`components/BackgroundVideo.tsx`):** Added an A/B dual `<video>` deck that starts the standby deck `1.15s` before clip end and dissolves smoothly on top while keeping the outgoing deck opaque underneath (eliminating hard-cut loop seams and preventing poster bleed-through at dissolve midpoint), pausing the inactive deck after dissolve to save CPU/battery.
  - **Smooth state crossfades & fast first frame (`components/BackgroundVideo.tsx`, `components/LoadingState.tsx`):** Mounted outgoing and incoming `SceneLayer`s across a `1250ms` crossfade when weather state changes; replaced CSS `background-image` posters with eager `fetchPriority="high"` `<img>` plates with slow Ken Burns drift while video buffers; unified all plates and `LoadingState` with subtle SVG `fractalNoise` 35mm film grain (`opacity: 0.032–0.04`).
  - **Canvas atmospheric particle engine (`components/Atmosphere.tsx`):** Upgraded flat CSS repeating bars to a DPR-capped `<canvas>` + CSS atmosphere renderer (3-plane ~14° slanted rain matching the real footage angle, 3-plane sinusoidal drifting snow with soft foreground bokeh flakes, alpenglow sunshafts + golden motes, and multi-plane marine haze), pausing when hidden and drawing a single deterministic static frame under `prefers-reduced-motion: reduce`.

### 3. Depth Parallax & Editorial Typography Rhythm *(commit `4291782`)*
- **What & Why:**
  - Added `lib/use-subtle-parallax.ts` driving damped pointer parallax via CSS custom properties (`--px`, `--py`, zero React re-renders, automatic idle RAF stop, disabled on touch devices and `prefers-reduced-motion`) across three planes: media (`-10px/-7px`, `scale(1.035)`), atmosphere (`-18px/-12px`), and directional light bloom (`+12px/+8px`).
  - Tightened Didot headline leading (`0.92`), tracking (`-0.048em`), optical left margin (`-ml-[0.025em]`), subtle accent-glowing status dot (`animate-dot-pulse`), and left-to-right `scaleX` hairline rule reveal (`animate-rule-reveal`), preserving all existing copy, tone, fonts, and zero-control UX.

### 4. Creative Derivatives (`creative/`, *commits `fe5fc7b`, `7b47520`*)
Self-contained HTML files runnable directly by opening in a browser (using relative `../public/fonts`, `../public/images`, and `../public/videos` with `prefers-reduced-motion` support and zero buttons/controls):
- **Animated Share Cards (1200×630):** `creative/share-rainier-out.html`, `creative/share-dry.html`, `creative/share-raining.html`, `creative/share-snowing.html`
- **Seasonal Poster Frames (1080×1350):** `creative/poster-rainier-out.html`, `creative/poster-dry.html`, `creative/poster-raining.html`, `creative/poster-snowing.html`
- **Looping Ambient Wall Display:** `creative/ambient-wall.html` (cycles all 4 states every 18s with smooth scene and typography crossfades, video/poster fallback, canvas atmosphere, and live Seattle local time)

### What Was Tried & Dropped
- **Simultaneous fade-out/fade-in on dual video decks:** Dropped during self-review (`7b47520`) because fading both decks simultaneously produces 75% combined alpha at midpoint, allowing the static poster underneath to ghost through. Replaced with an opaque bottom outgoing deck + top incoming dissolve (`z-10`) for 100% continuous luminance.
- **Removing poster Ken Burns drift immediately on `onCanPlay`:** Dropped in `7b47520` because stripping `.animate-poster-drift` as the video started fading in caused a slight scale snap behind the semi-transparent incoming video.
- **Parallax shifting on foreground typography:** Considered and dropped; keeping type stationary while shifting media, atmosphere, and light planes preserves instant legibility and feels far more refined.
- **Pure CSS repeating-linear-gradient rain/snow tiling:** Replaced with organic multi-plane canvas rendering to eliminate visible repeating grid patterns and match the real footage's ~14° rain slant.

### Round 2 Verification

| Check | Command | Result | Notes |
|---|---|---|---|
| Automated tests | `npm test` | **PASS** (exit 0) | 3 suites, 16/16 passed (~119 ms), covering PR #2 tuned thresholds, CSV weights, extraction, and state priority. |
| TypeScript check | `npx tsc --noEmit` | **PASS** (exit 0) | Zero type errors across app, components, lib, and tests. |
| Production build | `npm run build` | **PASS** (exit 0) | Compiled in 1.7s, typecheck passed, 7/7 static pages generated (`/` 7.42 kB / 110 kB First Load JS; `/api/weather` `Revalidate 1m`). |
| Live dev server smoke check | `npm run dev` + Node `fetch` | **PASS** | HTTP 200 on `/?state=DRY`, `/?state=RAINING`, `/?state=RAINIER_OUT`, `/?state=SNOWING`, `/api/weather` (returned live Seattle reading: `RAINIER_OUT`, 59°F, 10 mi, `fresh`), all 4 `/images/*.webp`, and all 4 `/videos/*.mp4`; zero server/compile warnings. |

### Could Not Complete / Blocked
- **Visual browser screenshots (`creative/screens/` at 390px and 1440px):** No browser automation tools (e.g., Playwright/browser MCP tools) are available in this Antigravity CLI session, and no headless browser package is installed in `package.json`. Per hard limits (no installing unrequested tools or invoking binaries outside this workspace), live PNG screenshots in `creative/screens/` could not be captured. Source photography plates (`public/images/*.png`) were inspected directly via `read_file`, live dev routes/assets were verified via `npm run dev` + HTTP checks, and a code/compositing self-review iteration was executed and committed (`7b47520`).

---

## Round 3 — Fast Text Paint, Reduced-Motion Fidelity & 390px Footer Fix

### Root Causes Identified
1. **Delayed headline & metrics / Visibility still fading in (8–14s on 375px phone, several seconds on 1440px desktop):**
   - **Long entrance duration + deep stagger (`app/globals.css`, `components/WeatherOverlay.tsx`):** `.animate-rise` ran for `900ms` from `opacity: 0` (`animation-fill-mode: both`) with stagger delays up to `480ms` on `Visibility` (`1380ms` total after mount), and `.animate-rule-reveal` ran for `1050ms` after a `250ms` delay (`1300ms`). Under `prefers-reduced-motion: reduce`, `animation-duration: 0.01ms` left `animation-delay` untouched, keeping text invisible during the delay.
   - **Initial media & compositing contention (`components/BackgroundVideo.tsx`, `components/Atmosphere.tsx`, `app/globals.css`):** Round 2 mounted two `<video>` elements and called `.load()` on both immediately with `preload="auto"` on Deck A (competing with fonts and `/api/weather` for bandwidth and video decoders on 5–7.6 MB MP4s), used `decoding="sync"` on the WebP poster `<img>`, started the 60fps canvas loop synchronously on frame 0, and composited a full-screen `feTurbulence` SVG overlay with `mix-blend-mode: overlay` without explicit `z-0 isolate` on the background container.
   - **Sequential upstream API fetches (`lib/weather-service.ts`):** `fetchWeatherData()` awaited NWS and then METAR sequentially with `10s` timeouts each (up to 20s worst case, uncached in `next dev`), delaying `weatherData` before `WeatherOverlay` could mount.
2. **Right-edge clipping of `"Built by @rywigs"` at 390px (`components/Footer.tsx`, `components/WeatherOverlay.tsx`, `app/globals.css`):**
   - `html` lacked `overflow-hidden max-w-full`, `WeatherOverlay` lacked `overflow-x-clip` / `min-w-0` on metrics, and `Footer` lacked explicit `w-full max-w-[100vw] box-border` and safe-area-aware horizontal padding — allowing wide mobile headline/metric states to push the fixed footer slightly past the 390px visual viewport edge.

### Fixes Applied
- **Fast, unblocked text entrance (`<= 550ms` total):**
  - Shortened `.animate-rise` to `360ms` (8px lift) and `.animate-rule-reveal` to `400ms`, and compressed staggers to `0 / 40 / 70 / 90 / 100 / 130 / 160 / 190ms` so headline, status, hairline rule, and all four metrics (including `Visibility`) settle completely by `550ms` after mount.
  - Updated `@media (prefers-reduced-motion: reduce)` to set `animation: none !important; animation-delay: 0ms !important; transition: none !important;` so all text displays immediately on frame 0 with no animation.
- **Eliminated media/API contention while keeping grading, atmosphere, parallax, and optical loop dissolve:**
  - `BackgroundVideo`: added explicit `z-0 isolate`, switched poster to `decoding="async"`, kept Deck A on `preload="metadata"` (removed redundant `deckA.load()`), set Deck B to `preload="none"` and lazy-loaded Deck B only when Deck A approaches the loop dissolve window (`remaining <= 2.5 × LOOP_CROSSFADE_SEC`).
  - `Atmosphere`: yielded canvas RAF startup by `120ms` so initial text paint gets full main-thread priority; simplified `.season-grain` to a compact `120×120` tile with `contain: strict` and no expensive `mix-blend-mode: overlay` stall.
  - `lib/weather-service.ts`: parallelized NWS + METAR fetches via `Promise.all` with `5s` per-request timeout plus a 60-second in-memory cache and in-flight deduplication (matching `revalidate = 60` in `app/api/weather/route.ts`).
- **375px / 390px footer & mobile fit:**
  - Locked `html, body` to `overflow-hidden max-w-full` and `WeatherOverlay` to `w-full max-w-full overflow-x-clip` with fluid mobile headline clamping (`clamp(42px, 11.5vw, 48px)` / `clamp(50px, 14.5vw, 64px)`) and compact mobile metric spacing (`gap-3`, `min-w-0`).
  - Constrained `Footer` to `fixed inset-x-0 bottom-0 z-20 w-full max-w-[100vw] box-border` with safe-area-aware left/right padding and `shrink-0 whitespace-nowrap text-sm sm:text-base` on `"Built by @rywigs"`.

### Round 3 Verification

| Check | Command | Result | Notes |
|---|---|---|---|
| Automated tests | `npm test` | **PASS** (exit 0) | 3 suites, 16/16 tests passed. |
| TypeScript check | `npx tsc --noEmit` | **PASS** (exit 0) | Zero type errors. |
| Production build | `npm run build` | **PASS** (exit 0) | Clean Next.js 15.5.28 production build; 7/7 static pages generated. |

---

## Round 4 — creative

### 1. Codex Review High-Severity & Polish Fixes *(commit `6b000ac`)*
- **METAR ceiling decoded feet (`lib/weather-service.ts`, `tests/weather-visibility.test.ts`):** Removed the erroneous `* 100` multiplier in `parseMETARCeiling` because Aviation Weather Center JSON already provides `clouds[].base` in feet AGL (`BKN032` → `3200`). Added tests confirming `BKN032` (`3200 ft`) fails the `>= 12,000 ft` ceiling gate and yields `DRY` rather than `RAINIER_OUT`.
- **Unknown precipitation & empty/unusable responses (`types/weather.ts`, `lib/weather-service.ts`, `app/api/weather/route.ts`, `app/page.tsx`):** Changed `WeatherParameters.hasPrecipitation` to `boolean | null` and `WeatherData.state` to `WeatherState | null`. When NWS fails and METAR returns `[]` or unusable `[{}]`, `buildWeatherHttpResponse` returns HTTP `503` with `Cache-Control: no-store`, `dataStatus: 'error'`, `state: null`, and `precipitationChance: null` — never `DRY`, `'fresh'`, or `0%`. On partial responses lacking precipitation info, `precipitationChance` stays `null` and Rainier visibility cannot pass. Added 4 API-level tests covering empty, unusable, and partial NWS/METAR payloads.
- **State-change scene leak, mid-dissolve wrap & iOS Low Power Mode (`components/BackgroundVideo.tsx`):** Replaced `activeState` state with `prevStateRef` plus a dedicated `useEffect([outgoingState, reducedMotion])` cleanup timer so changing state never cancels unmounting the outgoing scene's videos and canvas. Removed native `loop` attributes (replaced with `ended` fallback) so outgoing decks never jump to frame 0 mid-dissolve, and switched deck reveal from `onCanPlay` to `onPlaying` so refused autoplay never displays a stalled video over the poster.
- **Short-landscape fit (`667×375`) & accessible unavailable labels (`components/WeatherOverlay.tsx`, `app/globals.css`):** Added `@media (max-height: 500px) and (min-width: 500px)` compact single-row layout rules and `<span className="sr-only">{label} unavailable</span>` for screen readers.

### 2. Vivid Live Scenes & Loop Craft *(commit `3e0e50d`)*
- **Pulled back dulling haze, colour washes, and heavy scrims (`lib/season-theme.ts`, `components/Atmosphere.tsx`, `app/globals.css`):**
  - **Dry:** Reversed Round 2's desaturation (`0.88` → `saturate(1.14) brightness(1.04) contrast(1.07)`), removed both full-width grey haze bars and Dry canvas motes, and replaced them with a single localized upper-sky cloud drift (`opacity: 0.42`).
  - **Snowing:** Lifted snow brightness and contrast (`contrast(1.08) saturate(1.08) brightness(1.02)`), cut the slate-blue full-frame wash by ~75%, and tightened readability scrims to focused text corners so the snowy path and bench stay crisp and luminous on mobile.
  - **Rainier Out & Raining:** Boosted natural saturation/clarity (`saturate(1.15–1.16)`, lifted Raining brightness `0.93 → 0.99`), focused scrims tightly behind text zones, and cut grain to `0.014–0.018`.
- **Loop craft living inside the scene (`components/BackgroundVideo.tsx`, `components/Atmosphere.tsx`, `app/globals.css`):**
  - Tuned per-state `playbackRate` (`0.94` Rainier Out, `0.92` Dry, `0.98` Raining, `0.90` Snowing) and eased optical dissolves (`1.25–1.45s` `ease-in-out`).
  - Added subtle in-scene luminance breathing animations (`.season-life--*`) directly on the media plate and an organic 14-second rain shower cadence swell in `Atmosphere.tsx`, all disabled under `prefers-reduced-motion`.

### 3. Seasonal Candidate Plates, Picker & Refreshed Derivatives *(commit `7d9e77a`)*
- **8 new 16:9 Seattle candidate plates (`creative/plates/`, `public/` untouched):** Generated 2 photorealistic candidates per weather state (`1376×768` PNG) with naturally calm, deeper upper-left skies and grounded lower-left foregrounds so cream Didot text pops without heavy scrims:
  - `creative/plates/rainier-out-1.png`, `creative/plates/rainier-out-2.png`
  - `creative/plates/dry-1.png`, `creative/plates/dry-2.png`
  - `creative/plates/raining-1.png`, `creative/plates/raining-2.png`
  - `creative/plates/snowing-1.png`, `creative/plates/snowing-2.png`
- **Plate Picker & Notes:** Created `creative/plates/index.html` (side-by-side comparison of current production plates vs both candidates with live Didot/Gotham typography preview) and `creative/plates/notes.md`.
- **Refreshed Derivatives:** Updated `creative/share-*.html`, `creative/poster-*.html`, and `creative/ambient-wall.html` to showcase the recommended candidate plates, vivid pulled-back grading, and per-state loop pacing.

### Recommended Plates per State (for Ryan's Pick)
1. **Rainier Out — `creative/plates/rainier-out-1.png` (Queen Anne Golden Hour):** Unites both Seattle icons (Space Needle + molten-gold Rainier) with Rainier framed cleanly on the right third and deep cobalt sky upper-left for zero-effort Didot legibility.
2. **Dry — `creative/plates/dry-2.png` (Glassy Lake Union Overcast):** Year-round Pacific Northwest pewter-slate reflection of the Space Needle; calm upper-left sky and dark evergreen lower-left eliminate the dulling haze/scrim problem on mobile.
3. **Raining — `creative/plates/raining-1.png` (Rain on Puget Sound):** Classic green-and-white Washington State Ferry gliding through rain-rippled dark-teal water framed by dark wet cedar boughs on the left — unmistakably Seattle with built-in text contrast.
4. **Snowing — `creative/plates/snowing-2.png` (Green Lake Blue Hour):** Preserves the Green Lake park-bench soul of the current plate while solving its bright-white mobile scrim issue naturally via blue-hour sky and dark reflective lake water on the left.

### What Was Tried & Dropped
- **Heavy dual-band Dry haze + Dry canvas dust motes:** Dropped because they veiled the Space Needle and autumn skyline on mobile; replaced with a single high-sky cloud drift and zero canvas particles on Dry.
- **Full-frame colour washes and wide `0.80–0.88` scrims on Snowing:** Dropped because they turned sparkling white snow grey on phones; replaced with focused corner scrims and luminous snow contrast.
- **Native `<video loop>` alongside A/B crossfades:** Dropped because the outgoing deck could wrap back to frame 0 mid-dissolve; replaced with `ended` fallback plus `onPlaying` readiness gating.

### Round 4 Verification

| Check | Command | Result | Notes |
|---|---|---|---|
| Automated tests | `npm test` | **PASS** (exit 0) | 4 suites, 21/21 tests passed (including BKN032 METAR ceiling & empty/unusable/partial API tests). |
| TypeScript check | `npx tsc --noEmit` | **PASS** (exit 0) | Zero type errors. |
| Production build | `npm run build` | **PASS** (exit 0) | Compiled in 1.7s, typecheck passed, 7/7 static pages generated. |

### Could Not Complete / Blocked
- **Browser screenshots in `creative/screens/` (390px and 1440px before/after):** Browser automation tools are still not exposed in this Antigravity CLI session and no headless browser package is installed in the workspace. Every generated plate (`creative/plates/*.png`) and current production plate (`public/images/*.png`) was visually inspected directly via `read_file`.



