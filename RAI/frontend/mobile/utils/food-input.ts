import type { ManualFoodFormValues } from 'components/food-entry/ManualFoodForm';

export type ManualFoodErrors = Partial<Record<keyof ManualFoodFormValues, string>>;

/** Reads a decimal number with a dot or a comma. Returns NaN for anything else. */
export function parseDecimal(value: string): number {
  const text = value.trim().replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
}

export function getQuantityError(value: string): string | null {
  return parseDecimal(value) > 0 ? null : 'Enter a quantity greater than 0.';
}

export function getManualFoodErrors(values: ManualFoodFormValues): ManualFoodErrors {
  const errors: ManualFoodErrors = {};
  if (!values.name.trim()) errors.name = 'Enter a food name.';

  for (const key of [
    'calories_per_100g',
    'protein_g_per_100g',
    'carbs_g_per_100g',
    'fat_g_per_100g',
  ] as const) {
    if (Number.isNaN(parseDecimal(values[key]))) errors[key] = 'Enter a number, 0 or more.';
  }
  return errors;
}
