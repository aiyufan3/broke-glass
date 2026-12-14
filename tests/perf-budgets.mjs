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
   * eight paradigms (2026-12-13), 562 B left. A ninth needs a measured raise here, stated in this comment.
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
  /** CPU slowdown, on a 390 × 844 phone at dpr 3: the size a phone shows a specimen at. */
  rate: 4,
  /**
   * rAF median while the FieldOS probe moves, ms. Measured locally (2026-12-13): 49.9 at the commit before the shaded
   * relief, 66.6 with the relief redrawn whole on every such frame, 16.7 with only the probe's cells laid again. The
   * budget is the earlier commit's number, so FieldOS may not be slower there than the plate it replaced. No Linux run yet.
   */
  probeMedianMs: 50,
  /**
   * rAF median while the camera falls into a well after a FieldOS module is selected, from the tap until it has
   * landed, ms. Measured locally (2026-12-14) over the 1400 ms after the tap: 49.9–50.0 at the commit before the shaded
   * relief, 66.7 with every frame of the fall laid whole and its last stretch at full resolution, 33.3 with the layer
   * laid at half resolution until the camera rests and the intermediate contours given way as it falls. From the tap
   * until landed: 33.4 (p95 50.0–66.7). The first CI run (GitHub Linux runner, 2026-12-14) measured 83.4 from the tap
   * until landed, a slower machine than the local one, so the local number of the earlier commit cannot be its budget
   * there. Both commits' production bundles side by side, locally, over the 1400 ms after the tap, at equal slowdown:
   * x4 50.0 before / 33.3 now, x8 100.0 / 83.3, x12 150.0 / 116.7. At x8 the relief measures what CI measured, so the
   * budget is the earlier commit's number at x8: the fall may not be slower on CI than the plate it replaced.
   */
  fallMedianMs: 100,
}
