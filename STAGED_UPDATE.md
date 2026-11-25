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

### 2. Align Visibility Thresholds with `Documents/parameter_thresholds.csv` & Add Automated Tests *(Implemented — commit `46f9141`)*

- **What:**
  - Export `VISIBILITY_THRESHOLDS`, `VISIBILITY_WEIGHTS`, and the pure extraction, decision-tree, scoring, and state-determination functions from `lib/weather-service.ts`.
  - Reconcile threshold drift against `Documents/parameter_thresholds.csv` and `Documents/rainier_flowchart.png`:
    - Cloud ceiling critical `> 12,000 ft` (strict `<= 12000` fails decision tree) and optimal `> 15,000 ft or clear` (`scoreCeiling` awards 100 above 15,000 ft or `null`).
    - Cloud cover critical `< 40%` (`>= 40` fails decision tree — so `SCT` 37.5% passes while `BKN` 75% fails) and optimal `< 25%` (`scoreCloudCover` awards 100 below 25%).
    - Relative humidity optimal `< 60%` (100), critical `< 70%` (70), `< 85%` (40), else 0.
  - Add a zero-dependency test suite (`tests/weather-visibility.test.ts`, invoked via `npm test` using `node --test`) that parses `Documents/parameter_thresholds.csv` directly and verifies all 5 weights (35/30/20/10/5), critical/optimal boundaries, state priority, and parameter extraction edge cases.
- **Why:**
  - The repository had no automated tests (`package.json` had no `test` script; `PLAN.md:42` called for testing logic with mock data across all 4 states).
  - `lib/weather-service.ts:360, 368, 420, 429, 441` had drifted from `Documents/parameter_thresholds.csv:2-6`, `Documents/complete_implementation_guide.txt:12-17`, and `Documents/rainier_flowchart.png`: notably allowing `cloudCoverPct` up to `75%` (`BKN` broken sky) and exact `12,000 ft` ceiling to pass as `RAINIER_OUT`, and awarding optimal scores at `>= 14,000 ft`, `<= 25%`, and `< 70%` humidity.
  - Note: `Documents/mount_rainier_visibility_implementation.txt:272, 341, 357, 376` and `README.md:80` still reflect the older looser thresholds (`<= 75%` cloud cover), and `rain-or-rainier-prd.md:241, 247` lists `≤ 33°F` / `≥ 80%` vs `PLAN.md:22, 24` and `complete_implementation_guide.txt:104` (`≤ 32°F` / `≥ 70`). This commit uses `Documents/parameter_thresholds.csv` as the tested source of truth for parameter thresholds and preserves the `≤ 32°F` / `≥ 70` state cutoffs from `PLAN.md` and `complete_implementation_guide.txt`.
- **Risk:** Low–Medium. Tightening cloud cover from `<= 75%` to `< 40%` eliminates `RAINIER_OUT` false positives on broken-sky (`BKN`) days, which matches the CSV and flowchart; still worth validating against real Ballard observations (`rain-or-rainier-prd.md:179`).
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
- **Live upstream NWS / METAR HTTP calls:** No live requests to `api.weather.gov` or `aviationweather.gov` were made during verification; extraction and threshold behavior were verified via unit tests against realistic NWS/METAR fixtures and `Documents/parameter_thresholds.csv`.
- **`npm run lint`:** `eslint` is not installed in `package.json` (pre-existing).
