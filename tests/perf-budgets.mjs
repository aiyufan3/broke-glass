/*
 * Every performance budget in one place. scripts/check-bundle.mjs and tests/perf.spec.mjs read
 * these and nothing else, so tightening a budget is a one-line change here.
 *
 * How the numbers were set: measure first, then add headroom. Byte budgets were set about 20 % over
 * the measured build, enough then for one more paradigm folder (each adds roughly 20–30 kB of JS)
 * and not enough for an accidental dependency. Eight paradigms have spent most of it: each byte
 * budget states what is left. Timing budgets are CI numbers: they are set from the slower of a
 * local run and a Linux amd64 container under emulation, which is slower than the GitHub runner,
 * then widened so the first week cannot be flaky. Frame metrics are the median of several runs.
 * Start wide, tighten once CI history shows the spread.
 */

export const bundle = {
  /** dist/ in bytes, every file. Measured 1,170,933 B (six paradigms, 2026-11-27); 1,328,691 B with eight (2026-12-13). */
  totalBytes: 1_400_000,
  /**
   * Largest single JavaScript file in dist/assets, which holds every engine. Measured 367,140 B; 429,438 B with
   * eight paradigms (2026-12-13), 562 B left; 429,980 B with FieldOS and WetwareOS redrawn (2026-12-14), 20 B left;
   * 427,633 B once Vite's unused modulepreload polyfill and three registry fields nothing read came out
   * (2026-12-14), 2,367 B left; 428,297 B with the FieldOS fall laid straight onto its canvas and the probe's contours
   * marched again only in its own rows (2026-12-15), 1,703 B left; 429,882 B with the music and the install sheet
   * (2026-12-16), 118 B left; 428,514 B once Vite's preload helper became the import itself, and 429,772 B with the
   * cross-device fixes (2026-12-17), 228 B left.
   * A ninth needs a measured raise here, stated in this comment.
   */
  largestScriptBytes: 430_000,
}

export const gallery = {
  /** Window observed after the index has loaded. The index draws its plates once, as SVG, and runs no engine. */
  observeMs: 3000,
  /** No single long task may exceed this while the index sits on screen. Measured: none at all, locally and emulated. */
  longestTaskMs: 200,
  /** Sum of all long-task durations in the window. Measured 0 ms; the budget allows one slow GC or font pass. */
  totalLongTaskMs: 300,
}

export const focus = {
  /** Runs per paradigm; each statistic is the median across runs. */
  runs: 3,
  /** Frames discarded after the paradigm mounts, then the window measured. */
  warmupMs: 800,
  sampleMs: 2000,
  /**
   * rAF interval, ms. 60 Hz is 16.7 ms. Measured on all six paradigms, locally and in the emulated
   * Linux amd64 container: median 16.7, p95 16.7–16.8. AeroOS, added later, was measured locally only
   * (2026-12-13): median 16.7, p95 16.8. These are CI ceilings, not targets.
   */
  medianFrameMs: 20,
  p95FrameMs: 50,
}

export const throttled = {
  /**
   * CPU slowdown, on a 390 × 844 phone at dpr 3: the size a phone shows a specimen at. Each budget below is a whole
   * number of 60 Hz vsyncs, and each frame interval is read in whole vsyncs before its median is taken: the timestamps
   * are coarsened, so 3 vsyncs read 50.0 or 50.1.
   */
  rate: 4,
  /**
   * rAF median while the FieldOS probe moves, ms. Measured locally (2026-12-13): 49.9 at the commit before the shaded
   * relief, 66.6 with the relief redrawn whole on every such frame, 16.7 with only the probe's cells laid again. The
   * budget is the earlier commit's number, so FieldOS may not be slower there than the plate it replaced. On CI it
   * measured 33.4 on most runs and 50.0 on one (2026-12-14), on the budget itself: locally it took 2 vsyncs at x13 and
   * up to 3 at x14 (41.7 to 49.9), 50.0 at x16. With the contours marched again only in the rows round the probe it
   * measures locally x14 33.3, x16 49.9, x18 50.0 (2026-12-15).
   */
  probeMedianMs: 50,
  /**
   * rAF median while the camera falls into a well after a FieldOS module is selected, ms, from the tap until the fall
   * reads 1.00 (open ≥ .995, short of the landing itself). The relief as first written measured 83.4 on the first CI
   * run (GitHub Linux runner, 2026-12-14) and 83.3 locally at 8x. The plate it replaced measured 50.0 locally at 4x and
   * 100.0 at 8x (over the 1400 ms after the tap), so on CI it would take about 100. In flight the ground is sampled at
   * every other grid point and its floor filled to the shore. With a dense screen's map then laid into a layer at half
   * resolution it measured 50.0 and 50.1 on CI (2026-12-14), on the budget itself: locally that is x10 to x12 (x9 33.4,
   * x13 66.7), and its slowest frame, the tap's, took 133.4 on CI as at x10 to x11 locally. Laid straight onto the
   * canvas at one pixel to the CSS pixel, with no intermediate contour built once it is drawn at no weight, it measures
   * locally x4 16.7, x8 33.3, x10 33.3, x11 33.4, x12 33.4 to 50.0, x13 50.0 (2026-12-14). The budget is held at 50,
   * half what the replaced plate would take on CI.
   */
  fallMedianMs: 50,
}
