import { useRef, useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';

import FormError from 'components/ui/FormError';
import PrimaryButton from 'components/ui/PrimaryButton';
import { colors } from 'constants/theme';
import { deleteFoodEntry, updateFoodEntry } from 'lib/food-entry';
import { DashboardEntry } from 'types/dashboard';
import { Food } from 'types/food';
import { getQuantityError, parseDecimal } from 'utils/food-input';

type LoggedFoodEntryProps = {
  entry: DashboardEntry;
  food?: Food;
  /** Reloads the meal, so that the totals match the entries. */
  onChanged: () => Promise<void>;
};

export default function LoggedFoodEntry({ entry, food, onChanged }: LoggedFoodEntryProps) {
  const [quantityG, setQuantityG] = useState<string | null>(null); // null while not editing
  const isBusyRef = useRef(false); // blocks a second tap before the buttons are disabled
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = food?.name ?? 'Unknown food';

  async function run(action: () => Promise<unknown>, errorMessage: string) {
    if (isBusyRef.current) return;
    isBusyRef.current = true;
    setIsBusy(true);
    setError(null);

    try {
      await action();
      await onChanged();
      setQuantityG(null);
    } catch {
      setError(errorMessage);
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  }

  function handleSave(value: string) {
    const quantityError = getQuantityError(value);
    if (quantityError) {
      setError(quantityError);
      return;
    }

    run(
      () => updateFoodEntry(entry.id, { quantity_g: parseDecimal(value) }),
      'Could not update the entry. Try again.'
    );
  }

  function handleDelete() {
    Alert.alert('Delete entry?', `${name} (${entry.quantity_g}g) will be removed from this meal.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          run(() => deleteFoodEntry(entry.id), 'Could not delete the entry. Try again.'),
      },
    ]);
  }

  return (
    <View className="rounded-2xl border border-muted bg-background p-4">
      <Text className="font-semibold text-text">{name}</Text>

      <Text className="mt-1 text-sm text-textMuted">
        {food?.brand ?? 'Unknown brand'} · {entry.quantity_g}g
      </Text>

      <View className="mt-3 flex-row flex-wrap gap-4">
        <Text className="text-sm text-textMuted">{entry.calories} kcal</Text>
        <Text className="text-sm text-textMuted">P {entry.protein_g}g</Text>
        <Text className="text-sm text-textMuted">C {entry.carbs_g}g</Text>
        <Text className="text-sm text-textMuted">F {entry.fat_g}g</Text>
      </View>

      {quantityG === null ? (
        <View className="mt-3 flex-row gap-6">
          <TouchableOpacity
            onPress={() => {
              setError(null);
              setQuantityG(String(entry.quantity_g));
            }}
            disabled={isBusy}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${name}`}>
            <Text className="text-sm font-semibold text-accentText">Edit</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleDelete}
            disabled={isBusy}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${name}`}
            accessibilityState={{ busy: isBusy }}>
            <Text className="text-sm font-semibold text-dangerText">
              {isBusy ? 'Deleting...' : 'Delete'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View className="mt-4 gap-3">
          <TextInput
            value={quantityG}
            onChangeText={(value) => {
              setError(null);
              setQuantityG(value);
            }}
            editable={!isBusy}
            accessibilityState={{ disabled: isBusy }}
            autoFocus
            accessibilityLabel={`Quantity of ${name} in grams`}
            placeholder="Quantity (g)"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            className="rounded-xl border border-muted bg-white px-4 py-4 text-text"
          />

          <PrimaryButton
            title={isBusy ? 'Saving...' : 'Save Quantity'}
            onPress={() => handleSave(quantityG)}
            disabled={isBusy}
            busy={isBusy}
          />

          <TouchableOpacity
            onPress={() => {
              setError(null);
              setQuantityG(null);
            }}
            disabled={isBusy}
            hitSlop={12}
            accessibilityRole="button">
            <Text className="text-center text-sm font-semibold text-accentText">Cancel</Text>
          </TouchableOpacity>
        </View>
      )}

      <FormError message={error} />
    </View>
  );
}
