// Target statuses, limits and wording follow RAI/frontend/mobile/utils/nutrition.ts.

export const roundAmount = (value) => Math.round(value * 10) / 10;

// The API sends no percentage when the target is missing or 0.
export function getTargetStatus(percent) {
  if (percent == null) return "missing";
  if (percent < 90) return "inProgress";
  if (percent < 105) return "onTarget";
  return "above";
}

export function getTargetStatusText(percent, remaining, unit, isToday) {
  const rounded = roundAmount(remaining ?? 0);
  const amount = `${Math.abs(rounded).toLocaleString("en-US")}${unit}`;

  switch (getTargetStatus(percent)) {
    case "missing":
      return "No target set";
    case "inProgress":
      return isToday ? `In progress, ${amount} left` : `${amount} below target`;
    case "onTarget":
      if (rounded === 0) return "On target";
      return `On target, ${amount} ${rounded > 0 ? "left" : "over"}`;
    default:
      return `Above target by ${amount}`;
  }
}

// Averages only days with logged entries, up to and including today.
export function getLoggedAverage(days, today) {
  const logged = days.filter((day) => day.entry_count > 0 && day.date <= today);
  if (logged.length === 0) return null;

  const total = logged.reduce((sum, day) => sum + day.total_calories, 0);
  return { calories: Math.round(total / logged.length), dayCount: logged.length };
}
