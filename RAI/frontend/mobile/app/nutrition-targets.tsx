import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, TouchableOpacity, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { fetchNutritionTargets, updateNutritionTargets } from 'lib/nutrition';
import AuthTextInput from 'components/forms/AuthTextInput';
import PrimaryButton from 'components/ui/PrimaryButton';
import ScreenHeader from 'components/ui/ScreenHeader';
import ScreenMessage from 'components/ui/ScreenMessage';
import { colors } from 'constants/theme';
import { getErrorMessage, getErrorStatus } from 'utils/errors';

export default function NutritionTargetsScreen() {
  const [targets, setTargets] = useState<any>({
    calorie_target: 0,
    protein_target_g: 0,
    carbs_target_g: 0,
    fat_target_g: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isMissing, setIsMissing] = useState(false);

  const loadTargets = useCallback(async () => {
    try {
      setError(null);

      const data = await fetchNutritionTargets();
      if (data) {
        setTargets({
          calorie_target: data.calorie_target || 0,
          protein_target_g: data.protein_target_g || 0,
          carbs_target_g: data.carbs_target_g || 0,
          fat_target_g: data.fat_target_g || 0,
        });
      }
    } catch (e) {
      const status = getErrorStatus(e);
      if (status === 401) {
        router.replace('/(auth)/login');
      } else if (status === 404) {
        setIsMissing(true);
      } else {
        setError(getErrorMessage(e));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTargets();
  }, [loadTargets]);

  async function handleSave() {
    setLoading(true);
    try {
      await updateNutritionTargets(targets);
      router.back();
    } catch (e) {
      Alert.alert(
        'Update failed',
        getErrorMessage(e, {
          422: 'Calories must be greater than 0.',
        })
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScreenHeader title="Nutrition Targets" />

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : error ? (
        <ScreenMessage
          title="Could not load your nutrition targets."
          message={error}
          onAction={() => {
            setLoading(true);
            loadTargets();
          }}
        />
      ) : isMissing ? (
        <ScreenMessage
          title="No nutrition targets yet."
          message="Fill in your profile, and Gymmer will calculate them for you."
          actionTitle="Edit Profile"
          onAction={() => router.replace('/edit-profile')}
        />
      ) : (
        <ScrollView className="flex-1 px-6 pt-4">
          <Text className="mb-6 text-textMuted">Set your daily macro and calorie goals.</Text>

          <View className="rounded-3xl bg-white p-6 shadow-sm">
            {[
              { key: 'calorie_target', label: 'Daily Calories' },
              { key: 'protein_target_g', label: 'Protein (g)' },
              { key: 'carbs_target_g', label: 'Carbs (g)' },
              { key: 'fat_target_g', label: 'Fats (g)' },
            ].map((field) => (
              <AuthTextInput
                key={field.key}
                label={field.label}
                placeholder="0"
                value={targets[field.key]?.toString()}
                onChangeText={(val) => setTargets({ ...targets, [field.key]: parseInt(val) || 0 })}
                keyboardType="numeric"
              />
            ))}
          </View>

          <View className="mb-10 mt-8 gap-3">
            <PrimaryButton title="Save changes" onPress={handleSave} />

            <TouchableOpacity
              onPress={() => router.back()}
              accessibilityRole="button"
              className="items-center rounded-2xl border border-muted bg-sidebar py-4">
              <Text className="font-bold text-textOnDark">Cancel without saving</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
