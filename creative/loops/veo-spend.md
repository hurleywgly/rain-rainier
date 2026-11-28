# Round 6 — Generative Video Spend Log

- **Hard Budget Cap:** `$10.00 USD`
- **Model Discovery (live `GET /v1beta/models` on 2026-11-26):**
  - `veo-3.1-fast-generate-preview`, `veo-3.1-fast-generate-001`, `veo-3.0-fast-generate-001`, and `veo-2.0-generate-001` all return **`404 Model is not found`** on the Gemini Developer API (`v1beta`).
  - Live replacement video models listed by the API: `gemini-omni-1.2-flash`, `gemini-omni-1.1-flash`, `gemini-omni-flash-preview`.
- **Published Pricing (`ai.google.dev`):** `gemini-omni-1.2-flash` bills at `$12.00 / 1M` video output tokens (`5,792 tokens/sec` at `720p` → **`~$0.07/sec`**, well below the `$0.30/sec` limit; **no Free Tier available**). Estimated cost per `8s` `720p` clip: **`$0.57`** (including input image/text tokens).
- **Audio:** Prompt requests silent ambient video; `scripts/loop-encode.mjs` strips any audio stream (`-an`).
- **Blocker Status:** Generation is currently **blocked** because the configured `GEMINI_API_KEY` belongs to a **Free Tier** project where `gemini-omni-1.2-flash` / `gemini-omni-1.1-flash` have quota `limit: 0` (`429 RESOURCE_EXHAUSTED`, `$0.00` charged). Stopped immediately per budget & access-control rules.

| # | Timestamp (UTC) | State / Output | Model | Seconds | Resolution | Est. Cost | Running Total | Notes |
|---|---|---|---|---:|---|---:|---:|---|
| 1 | 2026-11-26T05:26:41Z | `rainier-out` (attempt 1, PNG input) | `gemini-omni-1.2-flash` | 8 | 720p | $0.00 | $0.00 | Failed immediately (`RESOURCE_EXHAUSTED`); API confirmed zero charge. |
| 2 | 2026-11-26T05:27:38Z | `rainier-out` (attempt 1, WebP input) | `gemini-omni-1.2-flash` | 8 | 720p | $0.00 | $0.00 | Failed immediately (`RESOURCE_EXHAUSTED`); API confirmed zero charge. |
| 3 | 2026-11-26T05:28:20Z | Diagnostic probe (`1.1-flash` + `1.2-flash`) | `gemini-omni-1.1-flash` | 3 | 720p | $0.00 | $0.00 | Confirmed `generate_content_free_tier_requests limit: 0` on this key (Free Tier; billing not enabled). Stopped. |
| 4 | 2026-11-28T06:34:41Z | `rainier-out-1` test clip (PNG input) → `raw/rainier-out-1.mp4` | `gemini-omni-1.2-flash` | 8 | 720p | $0.57 | $0.57 | Paid key (…g1Fo, Tier 1). Success, 4.8 MB, 50s. Clouds fade in after frame 0 — loop needs crossfade. |
| 5 | 2026-11-28T06:36:10Z | `dry-2` (PNG input) → `raw/dry-2.mp4` | `gemini-omni-1.2-flash` | 8 | 720p | $0.57 | $1.14 | Success. |
| 6 | 2026-11-28T06:36:10Z | `raining-1` (PNG input) → `raw/raining-1.mp4` | `gemini-omni-1.2-flash` | 8 | 720p | $0.57 | $1.71 | Success. |
| 7 | 2026-11-28T06:36:10Z | `snowing-2` (PNG input) → `raw/snowing-2.mp4` | `gemini-omni-1.2-flash` | 8 | 720p | $0.57 | $2.28 | Success. |

**Total Spent:** **`$2.28 USD`** (est.) (out of `$10.00 USD` cap).
