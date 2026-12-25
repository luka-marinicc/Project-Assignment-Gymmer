import assert from "node:assert/strict";
import { test } from "node:test";
import { getLoggedAverage, getTargetStatus, getTargetStatusText } from "./nutrition.js";

const day = (date, entry_count, total_calories) => ({ date, entry_count, total_calories });

test("average skips unlogged and future days but keeps logged zeros", () => {
  const days = [
    day("2026-12-21", 2, 2000),
    day("2026-12-22", 0, 0),
    day("2026-12-23", 1, 0),
    day("2026-12-24", 3, 1000),
    day("2026-12-25", 1, 9000),
  ];
  assert.deepEqual(getLoggedAverage(days, "2026-12-24"), { calories: 1000, dayCount: 3 });
  assert.equal(getLoggedAverage([day("2026-12-22", 0, 0)], "2026-12-24"), null);
});

test("target status separates a missing target from zero progress", () => {
  assert.deepEqual(
    [null, 0, 89.99, 90, 104.99, 105].map(getTargetStatus),
    ["missing", "inProgress", "inProgress", "onTarget", "onTarget", "above"]
  );
  assert.equal(getTargetStatusText(null, null, "g", true), "No target set");
  assert.equal(getTargetStatusText(0, 2200, " kcal", true), "In progress, 2,200 kcal left");
  assert.equal(getTargetStatusText(50, 1100, " kcal", false), "1,100 kcal below target");
  assert.equal(getTargetStatusText(102, -3.04, "g", true), "On target, 3g over");
  assert.equal(getTargetStatusText(120, -30, "g", true), "Above target by 30g");
});
