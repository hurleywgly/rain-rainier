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

---

## Round 5 — Living Plates & Remaining Codex Fixes

### 1. Codex Blockers Fixed *(commit `f8ab8e0`)*
1. **Honest `UNKNOWN` state (`types/weather.ts`, `lib/weather-service.ts`, `components/WeatherOverlay.tsx`):** Added `WeatherDisplayState = WeatherState | 'UNKNOWN'`. Whenever `hasPrecipitation === null` (partial NWS missing `textDescription`, partial METAR missing `wxString`/`rawOb`), `determineWeatherState` returns `'UNKNOWN'` and renders `"Seattle, Conditions Unknown."` + `"Precipitation status unavailable"` — never `"It's Dry."`.
2. **Partial METAR `clouds: []` protection (`lib/weather-service.ts`):** Empty `metar.clouds` no longer overwrites valid NWS `cloudCeilingFt` / `cloudCoverPct` with `null` / `0%` unless `metar.rawOb` explicitly reports `CLR`, `SKC`, `CAVOK`, or `NCD`.
3. **Sub-1s meaningful first paint & hedged upstream race (`app/page.tsx`, `lib/weather-service.ts`):** Removed the full-screen blocking `<LoadingState />` spinner on initial load; renders the Seattle frame, headline, metrics shell, and footer immediately (hydrating last known weather from `sessionStorage` on repeat visits, or immediate `?state=` scene in dev). On the server, `fetchWeatherData` runs NWS and METAR concurrently with a `3s` timeout cap and a `650ms` secondary grace window once one upstream responds with usable data, so one slow source never blocks `/api/weather`.
4. **Freeze-proof dual-deck video loop & non-remounting scene transitions (`lib/video-loop.ts`, `components/BackgroundVideo.tsx`):** Replaced `outgoingState` remounting with a stable-key scene queue (`appendSceneTransition` / `pruneOutgoingScenes`), added deferred `1.4s` Deck B warm-up, versioned handoff promises (`handoffVersionRef`), and unconditional active-deck restart on `ended` or rejected `play()` so the video can never freeze on its last frame.

### 2. Low-Memory "Living Plate" System *(commits `c694ddb`, `71c6aec`)*
- Converted all 8 candidate plates to high-fidelity WebP (`quality: 91, smartSubsample: false`, `1376×768`) while keeping source PNGs and leaving `public/` untouched:
  - `rainier-out-1.webp`: **237.3 KB** (PNG 1,905 KB) | `rainier-out-2.webp`: **98.0 KB** (PNG 1,608 KB)
  - `dry-1.webp`: **154.3 KB** (PNG 1,716 KB) | `dry-2.webp`: **124.7 KB** (PNG 1,577 KB)
  - `raining-1.webp`: **258.0 KB** (PNG 1,942 KB) | `raining-2.webp`: **343.3 KB** (PNG 2,286 KB)
  - `snowing-1.webp`: **290.6 KB** (PNG 2,071 KB) | `snowing-2.webp`: **272.8 KB** (PNG 2,076 KB)
- Built a **24fps WebGL region-masked fragment shader** (`components/LivingPlate.tsx` + standalone `creative/plates/living-plate.js`) where all motion lives inside the photograph's pixels (water ripple displacement on Lake Union / Elliott Bay / Puget Sound / Green Lake, alpenglow warming on Rainier's snowfields, dual-phase flow-advected cloud drift on Dry, rain cadence + wet sheen on Raining, light-tinted multi-depth snowfall + lamp breath on Snowing). Auto-pauses off-screen (`IntersectionObserver`) and when tab hidden (`visibilitychange`), renders static WebP under `prefers-reduced-motion`, and falls back to periodic CSS breathing when opened over `file://`.
- Wired into `creative/plates/index.html` and live app behind dev-only `?plates=new` via `/api/dev-plate/[file]` (returns `404` outside development).

### Approach Comparison Table

| Approach | Asset Size (4 states total) | Est. Runtime RAM / VRAM | CPU / GPU Load | Loop Seam Quality |
|---|---:|---|---|---|
| **WebP + WebGL Living Plate (`?plates=new`)** *(Recommended)* | **893 KB** total (`125–273 KB` each; 95–97% smaller than MP4) | **~4–6 MB VRAM** (1 decoded `1376×768` RGBA texture + 1 framebuffer) | **Very Low** (24fps cap, single pass; 0% when hidden/off-screen; ~1–3% mobile GPU) | **Mathematically seamless** (`C∞` periodic `8–11s` `sin/cos` + integer wrap; zero seam) |
| **WebP + CSS Breathing Fallback (`file://`)** | **893 KB** total | **~4 MB** (1 decoded image bitmap) | **Minimal** (compositor-only `transform`/`filter`) | **Seamless** (periodic alternate ease), but no per-region water/cloud/rain motion |
| **Current Production MP4 Dual-Deck Loops (`public/videos/`)** | **23,366 KB** (`4,077–7,465 KB` each + `956 KB` posters) | **~35–65 MB** (2 hardware H.264 decoder pipelines + frame buffers during dissolve) | **Moderate** (continuous 30fps video decode + 2× decode during 1.3s seam dissolve) | **Softened** via 1.25–1.45s A/B optical dissolve (real footage motion, heavier bandwidth/battery) |
| **Generative Video (`gemini-omni-1.2-flash` + ffmpeg web encode)** | **~4–10 MB** est. (`1–2.5 MB` each @ 720p CRF 24 + posters) | **~20–35 MB** (single 720p H.264 decoder) | **Low–Moderate** (single 24fps 720p hardware decode) | **Near-seamless** (1.0s ffmpeg `xfade` tail-to-head blend; real organic cloud/water physics) |

### Round 5 Recommendation per State
- **Rainier Out:** `rainier-out-1.webp` (`237.3 KB`, 10s loop) — WebGL Living Plate is crisp, instant, and authentic (alpenglow breath + Elliott Bay shimmer).
- **Dry:** `dry-2.webp` (`124.7 KB`, 10s loop) — Lake Union Space Needle reflection ripple + sky cloud advection look photographic and ultra-light.
- **Raining:** `raining-1.webp` (`258.0 KB`, 8s loop) — Puget Sound ferry water ripples + rain cadence hold together cleanly without heavy video payloads.
- **Snowing:** `snowing-2.webp` (`272.8 KB`, 9s loop) — Green Lake twilight water ripple + lamp-tinted falling snow feel magical at 273 KB.

---

## Round 6 — Veo / Gemini Omni Video Loops

### Model Discovery & Pricing Confirmation
- Live `GET /v1beta/models` confirmed **all `veo-*` preview/GA models (`veo-3.1-fast-generate-preview`, `veo-3.1-fast-generate-001`, `veo-3.0-fast-generate-001`, `veo-2.0-generate-001`) return `404 Not Found`** on the Gemini Developer API.
- The active replacement listed by the API is **`gemini-omni-1.2-flash`** (alongside `gemini-omni-1.1-flash` and `gemini-omni-flash-preview`), invoked asynchronously via **`POST /v1beta/interactions`**.
- Published pricing (`ai.google.dev`): `$12.00 / 1M` video output tokens (`5,792 tokens/sec` at `720p`) → **`~$0.07/sec`** (`~$0.57` per 8-second 720p clip, well under the `$0.30/sec` limit; **paid tier only, no Free Tier**).

### Blocker & Spend Summary
- Built `scripts/gen-loop.mjs` (reads `process.env.GEMINI_API_KEY` without ever printing it, enforces the `$10.00` hard cap against `creative/loops/veo-spend.md`, polls `/v1beta/interactions/{id}`, downloads MP4), `scripts/loop-encode.mjs` (ffmpeg `xfade` seamless loop + 720p silent H.264 `-an -movflags +faststart` + WebP poster), and wired `?plates=veo` in dev mode (falling back cleanly to the Living Plate until MP4s are generated).
- Testing the first clip (`rainier-out-1`) returned immediate **`429 RESOURCE_EXHAUSTED`** because the configured `GEMINI_API_KEY` is on the **Free Tier** (`generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0` for `gemini-omni-1.2-flash`). Per budget and access-control limits, generation stopped immediately at **`$0.00` spent**.
- Full call log: `creative/loops/veo-spend.md`.

### Spend Table

| # | State | Model | Duration / Res | Est. Cost | Running Total | Result |
|---|---|---|---:|---:|---:|---|
| 1 | `rainier-out` (PNG) | `gemini-omni-1.2-flash` | 8s / 720p | $0.00 | $0.00 | Blocked (`RESOURCE_EXHAUSTED`, Free Tier `limit: 0`) |
| 2 | `rainier-out` (WebP) | `gemini-omni-1.2-flash` | 8s / 720p | $0.00 | $0.00 | Blocked (`RESOURCE_EXHAUSTED`, Free Tier `limit: 0`) |
| 3 | Diagnostic probe | `gemini-omni-1.1-flash` | 3s / 720p | $0.00 | $0.00 | Confirmed Free Tier `limit: 0` on key; stopped |

**Total Spent:** **`$0.00 USD`** (of `$10.00 USD` cap).

### Recommendation: Living Plate vs Generative Video (per State)
- **Dry (`dry-2`) & Rainier Out (`rainier-out-1`):** **Prefer Living Plate WebP (`125–237 KB`)** — both scenes are calm architectural/mountain compositions where pixel-level water shimmer, alpenglow warming, and cloud advection achieve 100% seamless zero-cost loops at ~5% of the file size and ~10% of the VRAM of video.
- **Raining (`raining-1`) & Snowing (`snowing-2`):** **Worth testing `gemini-omni-1.2-flash` once billing is enabled on `GEMINI_API_KEY`** (est. ~$1.14 total for both 8s 720p clips via `scripts/gen-loop.mjs` + `scripts/loop-encode.mjs`) — organic falling rain splashes on Puget Sound and snowflakes drifting around the Green Lake lamp are where real generative video physics can shine most; until generated, the Living Plates provide an immediate, ultra-light baseline.

### Round 5 & 6 Verification

| Check | Command | Result | Notes |
|---|---|---|---|
| Automated tests | `npm test` | **PASS** (exit 0) | 5 suites, 26/26 tests passed (includes UNKNOWN state, partial METAR clouds[], 650ms hedged upstream race, and dual-deck loop/scene queue tests). |
| TypeScript check | `npx tsc --noEmit` | **PASS** (exit 0) | Zero type errors. |
| Production build | `npm run build` | **PASS** (exit 0) | Compiled cleanly, typecheck passed, 7/7 static pages generated (`/` 13.7 kB / 116 kB First Load JS). |

### Could Not Complete / Blocked (Rounds 5 & 6)
- **Paid video generation (`creative/loops/*-veo-*.mp4`):** Blocked by Free Tier `limit: 0` (`RESOURCE_EXHAUSTED`) on the current `GEMINI_API_KEY` for `gemini-omni-1.2-flash` / `1.1-flash` (and all `veo-*` models are 404 retired on `v1beta`). Ready to execute immediately once billing is enabled on the key (`node scripts/gen-loop.mjs ...` + `node scripts/loop-encode.mjs ...`).
- **Browser screenshots (`creative/screens/round5/`, `creative/screens/round6/`):** No browser automation tools are exposed in this CLI session and no headless browser package is installed in the workspace.

---

## Round 7 — social preview

### Before / After
- **`public/og-image.png`:**
  - **Before:** 1680×945 (`598 KB`) 4-panel montage of the old production backgrounds with duplicated placeholder metrics (`58° 58° 60% 5mi` / `1mi`) and cramped small typography.
  - **After:** Exact **1200×630** (`490 KB`, `< 600 KB` limit) single-scene hero card generated reproducibly via `scripts/build-og-image.mjs` from `creative/plates/rainier-out-1.png` (`1376×768`, trimmed 10px top / 36px bottom to exact 1.91:1). Leaves the golden-hour Space Needle, downtown skyline, Elliott Bay, and alpenglow Mount Rainier completely vivid with zero scrims, placing `"Seattle,"` / `"Rainier is Out."` in cream Didot Bold (`#FAF6C2`, native FreeType render of `public/fonts/Didot-Bold.ttf` with soft letter-only shadow) inside the open upper-left sky safe zone (`x=80`, `y=48..198`) clear of both landmarks and X/LinkedIn/iMessage center crops.
  - **Square OG decision (`og-square.png`):** Intentionally omitted. A single 1200×630 landscape card is the native ratio across X `summary_large_image`, LinkedIn, Slack, Discord, and iMessage, avoids scrapers selecting an unexpected secondary image, and keeps both the Space Needle and Mount Rainier in frame without cropping off half the panorama.
- **`app/layout.tsx` metadata:**
  - **Before:** Description used hype words (`"Find out instantly with beautiful, real-time Seattle weather."`), `openGraph.title` repeated `"| Seattle Weather"`, `openGraph.images` declared `1680×945` and described the old 4-panel image, and `twitter.images` lacked `alt`.
  - **After:** Short OG/Twitter title (`"Rain or Rainier"`), plain/wry 98-char description with zero hype words or emoji, `metadataBase` + canonical `/`, `openGraph.images` updated to `1200×630` with accurate `alt`, `twitter` `summary_large_image` with `@rywigs` creator and matching `alt`, and `viewport.themeColor: "#1c222b"`.

### 3 Description Copy Options (≤ 155 chars, no hype words, no emoji)
1. **Wired (98 chars):** `"Is it raining, or is Rainier out? The only two Seattle weather questions, live from NWS and METAR."`
2. **Ultra-spare (93 chars):** `"Is it raining, or is Rainier out? Live Seattle conditions from NWS and Sea-Tac. Nothing else."`
3. **Utility-forward (116 chars):** `"Is it raining, or is Rainier out? Real-time Seattle weather and Mount Rainier visibility, scored from NWS and METAR."`

*(Note: External files outside this repo—`~/ryos/packages/ryan-voice/VOICE.md`, `~/ryos/output/agy-neon-test/og-source-rainier.png`, and `~/Downloads/rain-or-rainier-gifs/`—were not accessible due to workspace-only read permissions, so copy was grounded in the prompt's voice guidance + repo docs and the image was built directly from `creative/plates/rainier-out-1.png`.)*

### Round 7 Verification

| Check | Command | Result | Notes |
|---|---|---|---|
| Image dimensions & size | `ffprobe` + `stat` on `public/og-image.png` | **PASS** | `1200×630` PNG, `501,750` bytes (`490.0 KB`, `< 600 KB`). Visually inspected via `read_file`. |
| Automated tests | `npm test` | **PASS** (exit 0) | 5 suites, 26/26 tests passed. |
| TypeScript check | `npx tsc --noEmit` | **PASS** (exit 0) | Zero type errors. |
| Production build | `npm run build` | **PASS** (exit 0) | Compiled cleanly, typecheck passed, 7/7 static pages generated. |
| Built HTML `<head>` tags | Inspected `.next/server/app/index.html` | **PASS** | Confirmed exact `og:title`, `og:description`, `og:url`, `og:site_name`, `og:locale`, `og:type`, `og:image` (`https://rain-or-rainier.netlify.app/og-image.png`), `og:image:width` (`1200`), `og:image:height` (`630`), `og:image:alt`, `twitter:card` (`summary_large_image`), `twitter:creator` (`@rywigs`), `twitter:title`, `twitter:description`, `twitter:image`, `twitter:image:alt`, and `theme-color`. |





