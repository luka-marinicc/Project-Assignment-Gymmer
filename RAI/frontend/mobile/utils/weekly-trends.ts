import type { WeeklyNutritionDay } from 'types/dashboard';
import { getTargetStatus, getTargetStatusText } from 'utils/nutrition';

type WeeklyTrendDayDisplay = {
  date: string;
  shortLabel: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  entryCount: number;
  caloriesPercent: number | null;
  statusText: string;
};

type WeeklyTrendSummary = {
  overallAdherencePercent: number | null;
  targetHitDays: number;
  averageCalories: number;
  averageProtein: number;
};

function formatShortWeekday(dateString: string) {
  return new Date(dateString).toLocaleDateString('en-US', {
    weekday: 'short',
  });
}

// 100 on target, and 1 point less for each percent below or above it.
function getAdherencePercent(caloriesPercent: number) {
  return Math.max(0, 100 - Math.abs(caloriesPercent - 100));
}

export function prepareWeeklyTrendDisplay(days: WeeklyNutritionDay[]) {
  const displayDays: WeeklyTrendDayDisplay[] = days.map((day) => {
    return {
      date: day.date,
      shortLabel: formatShortWeekday(day.date),
      calories: day.total_calories,
      protein: day.total_protein_g,
      carbs: day.total_carbs_g,
      fats: day.total_fat_g,
      entryCount: day.entry_count,
      caloriesPercent: day.calories_percent,
      statusText:
        day.calories_percent !== null && day.entry_count === 0
          ? 'Nothing logged'
          : getTargetStatusText(
              day.calories_percent,
              day.calories_remaining,
              ' kcal',
              (amount) => `${amount} below target`
            ),
    };
  });

  const targetHitDays = displayDays.filter(
    (day) => getTargetStatus(day.caloriesPercent) === 'onTarget'
  ).length;

  const adherencePercents = displayDays.flatMap((day) =>
    day.caloriesPercent === null ? [] : [getAdherencePercent(day.caloriesPercent)]
  );

  const overallAdherencePercent =
    adherencePercents.length > 0
      ? Math.round(
          adherencePercents.reduce((sum, percent) => sum + percent, 0) / adherencePercents.length
        )
      : null;

  const averageCalories =
    displayDays.length > 0
      ? Math.round(displayDays.reduce((sum, day) => sum + day.calories, 0) / displayDays.length)
      : 0;

  const averageProtein =
    displayDays.length > 0
      ? Math.round(displayDays.reduce((sum, day) => sum + day.protein, 0) / displayDays.length)
      : 0;

  return {
    days: displayDays,
    summary: {
      overallAdherencePercent,
      targetHitDays,
      averageCalories,
      averageProtein,
    },
  };
}
