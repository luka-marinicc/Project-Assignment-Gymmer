import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({
  resolve: (specifier, context, next) =>
    next(
      /^(constants|utils)\//.test(specifier)
        ? new URL(`../${specifier}.ts`, import.meta.url).href
        : specifier,
      context
    ),
});

const { colors } = await import('../constants/theme.ts');
const { getTargetStatus, getTargetStatusColors, getTargetStatusText } =
  await import('../utils/nutrition.ts');
const { prepareWeeklyTrendDisplay } = await import('../utils/weekly-trends.ts');

// [case, percent, remaining, status, text]
const cases = [
  ['missing target', null, null, 'missing', 'No target set'],
  ['target of 0', null, -20, 'missing', 'No target set'],
  ['zero intake', 0, 2000, 'inProgress', 'In progress, 2000 kcal left'],
  ['partial progress', 69, 620, 'inProgress', 'In progress, 620 kcal left'],
  ['just below the target range', 89.99, 200.2, 'inProgress', 'In progress, 200.2 kcal left'],
  ['start of the target range', 90, 200, 'onTarget', 'On target, 200 kcal left'],
  ['exact target', 100, 0, 'onTarget', 'On target'],
  ['slightly over', 104.99, -99.8, 'onTarget', 'On target, 99.8 kcal over'],
  ['end of the target range', 105, -100, 'above', 'Above target by 100 kcal'],
  ['far above target', 200, -2000, 'above', 'Above target by 2000 kcal'],
  ['floating point noise', 50, 0.1 + 0.2, 'inProgress', 'In progress, 0.3 kcal left'],
];

for (const [name, percent, remaining, status, text] of cases) {
  test(`daily progress: ${name}`, () => {
    assert.equal(getTargetStatus(percent), status);
    assert.equal(getTargetStatusText(percent, remaining, ' kcal'), text);
  });
}

test('unfinished progress is neutral', () => {
  assert.deepEqual(getTargetStatusColors(0), {
    backgroundColor: colors.white,
    textColor: colors.text,
  });
});

const week = (percents) =>
  prepareWeeklyTrendDisplay(
    percents.map((percent, i) => ({
      date: `2026-12-${21 + i}`,
      total_calories: (percent ?? 50) * 20,
      total_protein_g: 0,
      total_carbs_g: 0,
      total_fat_g: 0,
      entry_count: percent === 0 ? 0 : 1,
      calorie_target: percent === null ? null : 2000,
      calories_remaining: percent === null ? null : 2000 - percent * 20,
      calories_percent: percent,
    }))
  );

test('weekly adherence counts only days in the target range', () => {
  const { days, summary } = week([0, 50, 89.99, 90, 100, 105, 200]);

  assert.equal(summary.targetHitDays, 2);
  // (0 + 50 + 89.99 + 90 + 100 + 95 + 0) / 7
  assert.equal(summary.overallAdherencePercent, 61);
  assert.deepEqual(
    [0, 1, 4, 6].map((i) => days[i].statusText),
    ['Nothing logged', '1000 kcal below target', 'On target', 'Above target by 2000 kcal']
  );
});

test('a week of large overshoots has no adherence', () => {
  const { summary } = week(Array(7).fill(250));
  assert.equal(summary.targetHitDays, 0);
  assert.equal(summary.overallAdherencePercent, 0);
});

test('a week without a target has no adherence percentage', () => {
  const { days, summary } = week(Array(7).fill(null));
  assert.equal(summary.overallAdherencePercent, null);
  assert.equal(summary.targetHitDays, 0);
  assert.equal(days[0].statusText, 'No target set');
});
