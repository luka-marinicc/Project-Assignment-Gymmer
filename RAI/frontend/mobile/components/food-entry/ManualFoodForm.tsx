import { Text, TextInput, TouchableOpacity, View } from 'react-native';

import FormError from 'components/ui/FormError';
import PrimaryButton from 'components/ui/PrimaryButton';
import { colors } from 'constants/theme';
import type { ManualFoodErrors } from 'utils/food-input';

export type ManualFoodFormValues = {
  name: string;
  brand: string;
  calories_per_100g: string;
  protein_g_per_100g: string;
  carbs_g_per_100g: string;
  fat_g_per_100g: string;
};

type ManualFoodFormProps = {
  values: ManualFoodFormValues;
  errors: ManualFoodErrors;
  isSubmitting: boolean;
  submitError: string | null;
  onChange: (values: ManualFoodFormValues) => void;
  onBack: () => void;
  onCreate: () => void;
};

export default function ManualFoodForm({
  values,
  errors,
  isSubmitting,
  submitError,
  onChange,
  onBack,
  onCreate,
}: ManualFoodFormProps) {
  function updateField(key: keyof ManualFoodFormValues, value: string) {
    onChange({
      ...values,
      [key]: value,
    });
  }

  return (
    <View>
      <View className="mb-6">
        <Text className="text-2xl font-bold text-text">Create Food</Text>

        <Text className="mt-2 text-sm text-textMuted">
          Add a food manually when search does not return a match.
        </Text>
      </View>

      <View className="gap-4">
        <View>
          <TextInput
            value={values.name}
            onChangeText={(value) => updateField('name', value)}
            maxLength={255}
            placeholder="Food name"
            accessibilityLabel="Food name"
            placeholderTextColor={colors.textMuted}
            className="rounded-xl border border-muted bg-background px-4 py-4 text-text"
          />
          <FormError message={errors.name} />
        </View>

        <TextInput
          value={values.brand}
          maxLength={255}
          onChangeText={(value) => updateField('brand', value)}
          placeholder="Brand"
          accessibilityLabel="Brand"
          placeholderTextColor={colors.textMuted}
          className="rounded-xl border border-muted bg-background px-4 py-4 text-text"
        />

        <View>
          <TextInput
            value={values.calories_per_100g}
            onChangeText={(value) => updateField('calories_per_100g', value)}
            placeholder="Calories per 100g"
            accessibilityLabel="Calories per 100 grams"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            className="rounded-xl border border-muted bg-background px-4 py-4 text-text"
          />
          <FormError message={errors.calories_per_100g} />
        </View>

        <View>
          <TextInput
            value={values.protein_g_per_100g}
            onChangeText={(value) => updateField('protein_g_per_100g', value)}
            placeholder="Protein per 100g"
            accessibilityLabel="Protein per 100 grams, in grams"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            className="rounded-xl border border-muted bg-background px-4 py-4 text-text"
          />
          <FormError message={errors.protein_g_per_100g} />
        </View>

        <View>
          <TextInput
            value={values.carbs_g_per_100g}
            onChangeText={(value) => updateField('carbs_g_per_100g', value)}
            placeholder="Carbs per 100g"
            accessibilityLabel="Carbs per 100 grams, in grams"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            className="rounded-xl border border-muted bg-background px-4 py-4 text-text"
          />
          <FormError message={errors.carbs_g_per_100g} />
        </View>

        <View>
          <TextInput
            value={values.fat_g_per_100g}
            onChangeText={(value) => updateField('fat_g_per_100g', value)}
            placeholder="Fats per 100g"
            accessibilityLabel="Fats per 100 grams, in grams"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            className="rounded-xl border border-muted bg-background px-4 py-4 text-text"
          />
          <FormError message={errors.fat_g_per_100g} />
        </View>
      </View>

      <View className="mt-6 gap-4">
        <PrimaryButton
          title={isSubmitting ? 'Creating...' : 'Create Food'}
          onPress={onCreate}
          disabled={isSubmitting}
          busy={isSubmitting}
        />
        <FormError message={submitError} />

        <TouchableOpacity onPress={onBack} hitSlop={12} accessibilityRole="button">
          <Text className="text-center text-sm font-semibold text-accentText">Back to search</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
