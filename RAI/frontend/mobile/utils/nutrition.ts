import { colors } from 'constants/theme';

export type TargetStatus = 'missing' | 'inProgress' | 'onTarget' | 'above';

// The API sends no percentage when the target is missing or 0.
export function getTargetStatus(percent: number | null): TargetStatus {
  if (percent === null) return 'missing';
  if (percent < 90) return 'inProgress';
  if (percent < 105) return 'onTarget';

  return 'above';
}

export function getTargetStatusText(
  percent: number | null,
  remaining: number | null,
  unit: string,
  belowTargetText = (amount: string) => `In progress, ${amount} left`
) {
  const rounded = Math.round((remaining ?? 0) * 10) / 10;
  const amount = `${Math.abs(rounded)}${unit}`;

  switch (getTargetStatus(percent)) {
    case 'missing':
      return 'No target set';
    case 'inProgress':
      return belowTargetText(amount);
    case 'onTarget':
      if (rounded === 0) return 'On target';
      return `On target, ${amount} ${rounded > 0 ? 'left' : 'over'}`;
    case 'above':
      return `Above target by ${amount}`;
  }
}

export function getTargetStatusColors(percent: number | null) {
  switch (getTargetStatus(percent)) {
    case 'missing':
      return { backgroundColor: colors.white, textColor: colors.textMuted };
    case 'inProgress':
      return { backgroundColor: colors.white, textColor: colors.text };
    case 'onTarget':
      return { backgroundColor: colors.successSoft, textColor: colors.accentText };
    case 'above':
      return { backgroundColor: colors.warningSoft, textColor: colors.warningText };
  }
}
