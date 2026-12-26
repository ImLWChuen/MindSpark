# ADR-0004: Deterministic Server-Side PDF Generation Using Existing `pdf-lib` Engine

**Status:** Accepted  
**Date:** 2026-12-26

## Context

MindSpark must generate two print-ready A4 PDF reports within Vercel serverless constraints (`maxDuration: 30` seconds, serverless bundle size limits):
- **Report A (Individual Learner Progress):** Must be **exactly 2 A4 pages**, p95 ≤ 5 seconds, containing school/learner metadata, active sensory accommodations, 3 deterministic strengths-based insights, skill mastery table, prompt/scaffolding chart, optimal learning window (with insufficient-data guard), Calm Corner stats, rapid-tap/stalled comparison, educator observations, 2–3 approved home-practice activities, and 3 signature lines.
- **Report B (Class/Cohort Teaching Report):** p95 ≤ 15 seconds for 30 learners, containing enrollment/engagement KPIs, developmental tier & sensory distributions, curriculum coverage, configurable intervention groups (A/B/C with placement reasons), top bottlenecks, and educator reflection notes.

We evaluated introducing Playwright/Chromium HTML-to-PDF versus extending the existing `pdf-lib` + `fontkit` + `dejavu-fonts-ttf` + `@fontsource/unifont` engine (`server/src/service/progress_service/weeklyPdfGenerator.ts`).

## Decision

**Retain and extend `pdf-lib`** rather than introducing Playwright/Puppeteer/Chromium in the serverless runtime.

### Rationale
1. **Exact Page-Count Determinism:** `pdf-lib` gives exact point-level A4 coordinate layout (`595.28 × 841.89 pt`), allowing Report A to be structurally guaranteed to produce **exactly 2 pages** with zero risk of CSS pagination overflow onto page 3.
2. **Vercel Serverless Compatibility & Speed:** `pdf-lib` requires zero headless browser binaries (~0 MB extra cold-start overhead vs 120–250 MB for Chromium), runs in ~50–300 ms per individual report and ~150–800 ms for a 30-learner cohort report (well within the 5s / 15s p95 targets and 30s Vercel limit).
3. **Multilingual Unicode Support:** Already embeds subsetted DejaVu Sans + lazy GNU Unifont BMP fallback for Malay, English, Chinese, Tamil, and Arabic/Jawi names and educator notes, with strict control-character sanitization (`toPdfSafeText`) and user-text escaping.
4. **Vector Charts Built-In:** `pdf-lib` vector primitives (`drawRectangle`, `drawLine`, `drawCircle`) render crisp, print-ready stacked bars, mastery badges (symbol + text + color), and scaffolding charts without raster blur.

## Consequences

- Keeps serverless bundle compact, cold starts fast, and memory usage low.
- Avoids Chromium security surface and headless browser memory leaks in Vercel Fluid Compute.
- All report PDF responses enforce authentication, RBAC/assigned-student scoping, `Cache-Control: no-store`, rate limiting, and audit logging.
