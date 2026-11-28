import test from "node:test";
import assert from "node:assert/strict";
import { timeColor, timePaletteColor } from "../src/math.js";

test("time colors remain finite in empty scenes and extreme deficits", () => {
  for (const gradientMode of ["auto", "fixed"])
    for (const timePalette of ["classic", "viridis", "heat", "ice"])
      for (const value of [0, 1e-22, 1e-9, 1]) {
        const color = timeColor(
          value,
          { gradientMode, timePalette, sensitivity: 1e9, gamma: 0.2 },
          0,
        );
        assert.ok(color.every((c) => Number.isFinite(c) && c >= 0 && c <= 1));
      }
});
test("palette reversal, bands and threshold window have distinct predictable results", () => {
  const settings = {
    gradientMode: "fixed",
    sensitivity: 1,
    gamma: 1,
    timePalette: "viridis",
  };
  assert.deepEqual(timeColor(0, settings), timePaletteColor(0, "viridis"));
  assert.deepEqual(
    timeColor(0, { ...settings, timeReverse: true }),
    timePaletteColor(1, "viridis"),
  );
  assert.deepEqual(
    timeColor(-Math.log(0.6), { ...settings, timeLow: 0.5 }),
    timePaletteColor(0, "viridis"),
  );
  const bands = { ...settings, timeBands: 5 };
  assert.deepEqual(
    timeColor(-Math.log(0.51), bands),
    timeColor(-Math.log(0.49), bands),
  );
});
