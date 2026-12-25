import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import LoggedFoodEntry from 'components/food-entry/LoggedFoodEntry';
import ScreenHeader from 'components/ui/ScreenHeader';
import ScreenMessage from 'components/ui/ScreenMessage';
import { colors } from 'constants/theme';
import { getAuthToken } from 'lib/auth';
import { getDashboard } from 'lib/dashboard';
import { getFoodById } from 'lib/food';
import { DashboardMeal } from 'types/dashboard';
import { Food } from 'types/food';
import { getErrorMessage, getErrorStatus } from 'utils/errors';

function formatMealTitle(mealType: string) {
  return mealType
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export default function MealDetailsScreen() {
  const { mealType } = useLocalSearchParams<{ mealType: string }>();

  const [meal, setMeal] = useState<DashboardMeal | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [foodsById, setFoodsById] = useState<Record<string, Food>>({});

  const loadMeal = useCallback(async () => {
    try {
      setError(null);

      const token = await getAuthToken();

      if (!token) {
        router.replace('/(auth)/login');
        return;
      }

      const dashboard = await getDashboard(token);

      const selectedMeal = dashboard.meals.find((item) => item.meal_type === mealType) ?? null;

      if (selectedMeal) {
        const uniqueFoodIds = [...new Set(selectedMeal.entries.map((entry) => entry.food_id))];

        // An entry stays visible with its own totals when its food cannot be loaded.
        const results = await Promise.allSettled(
          uniqueFoodIds.map((foodId) => getFoodById(foodId))
        );
        const foods = results.flatMap((result) =>
          result.status === 'fulfilled' ? [result.value] : []
        );

        setFoodsById(
          foods.reduce<Record<string, Food>>((acc, food) => {
            acc[food.id] = food;
            return acc;
          }, {})
        );
      }

      setMeal(selectedMeal);
    } catch (error) {
      if (getErrorStatus(error) === 401) {
        router.replace('/(auth)/login');
        return;
      }

      setError(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [mealType]);

  useFocusEffect(
    useCallback(() => {
      loadMeal();
    }, [loadMeal])
  );

  const title = formatMealTitle(mealType ?? 'Meal');

  if (isLoading || error || !meal) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <ScreenHeader title={title} />
        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color={colors.accent} />
            <Text className="mt-4 text-textMuted">Loading meal...</Text>
          </View>
        ) : (
          <ScreenMessage
            title={error ? 'Could not load meal details.' : 'Meal not found.'}
            message={error}
            onAction={() => {
              setIsLoading(true);
              loadMeal();
            }}
          />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScreenHeader title={title} />
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          className="flex-1 px-6"
          contentContainerStyle={{ paddingTop: 16, paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled">
          <View className="mb-6">
            <Text className="text-base text-textMuted">
              View nutrition totals and logged entries.
            </Text>
          </View>

          <View className="mb-6 rounded-3xl bg-white p-6 shadow-sm">
            <Text className="mb-4 text-lg font-semibold text-text">Meal Summary</Text>

            <View className="flex-row flex-wrap gap-4">
              <Text className="text-sm text-textMuted">{meal.total_calories} kcal</Text>
              <Text className="text-sm text-textMuted">P {meal.total_protein_g}g</Text>
              <Text className="text-sm text-textMuted">C {meal.total_carbs_g}g</Text>
              <Text className="text-sm text-textMuted">F {meal.total_fat_g}g</Text>
            </View>

            <Text className="mt-4 text-sm text-textMuted">Entries: {meal.entry_count}</Text>
          </View>

          <View className="rounded-3xl bg-white p-6 shadow-sm">
            <Text className="mb-4 text-lg font-semibold text-text">Entries</Text>

            {meal.entries.length === 0 ? (
              <Text className="text-sm text-textMuted">No entries logged for this meal.</Text>
            ) : (
              <View className="gap-4">
                {meal.entries.map((entry) => (
                  <LoggedFoodEntry
                    key={entry.id}
                    entry={entry}
                    food={foodsById[entry.food_id]}
                    onChanged={loadMeal}
                  />
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
