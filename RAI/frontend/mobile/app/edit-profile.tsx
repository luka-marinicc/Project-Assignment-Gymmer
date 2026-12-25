import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import AuthTextInput from 'components/forms/AuthTextInput';
import OptionButton from 'components/forms/OptionButton';
import PrimaryButton from 'components/ui/PrimaryButton';
import ScreenHeader from 'components/ui/ScreenHeader';
import ScreenMessage from 'components/ui/ScreenMessage';
import { colors } from 'constants/theme';
import { getAuthToken } from 'lib/auth';
import { getProfile, updateProfile } from 'lib/profile';
import { ActivityLevel, GoalType, Sex } from 'types/profile';
import { getErrorMessage, getErrorStatus, PROFILE_ERRORS } from 'utils/errors';

export default function EditProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [goalWeightKg, setGoalWeightKg] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<Sex>('male');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('moderate');
  const [goalType, setGoalType] = useState<GoalType>('lose_weight');

  const activityOptions: { label: string; value: ActivityLevel }[] = [
    { label: 'Sedentary', value: 'sedentary' },
    { label: 'Light', value: 'light' },
    { label: 'Moderate', value: 'moderate' },
    { label: 'Active', value: 'active' },
    { label: 'Very active', value: 'very_active' },
  ];

  const goalOptions: { label: string; value: GoalType }[] = [
    { label: 'Lose weight', value: 'lose_weight' },
    { label: 'Maintain weight', value: 'maintain_weight' },
    { label: 'Gain weight', value: 'gain_weight' },
  ];

  const loadProfile = useCallback(async () => {
    try {
      setError(null);

      const token = await getAuthToken();
      if (!token) {
        router.replace('/(auth)/login');
        return;
      }

      const profileData = await getProfile(token);

      setHeightCm(profileData.height_cm?.toString() || '');
      setWeightKg(profileData.weight_kg?.toString() || '');
      setGoalWeightKg(profileData.goal_weight_kg?.toString() || '');
      setAge(profileData.age?.toString() || '');
      setSex(profileData.sex || 'male');
      setActivityLevel(profileData.activity_level || 'moderate');
      setGoalType(profileData.goal_type || 'lose_weight');
    } catch (error) {
      const status = getErrorStatus(error);
      if (status === 401) {
        router.replace('/(auth)/login');
        return;
      }
      // Without a profile the form starts empty, and saving creates the profile.
      if (status !== 404) setError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  async function handleSave() {
    if (!heightCm || !weightKg || !goalWeightKg || !age) {
      Alert.alert('Missing fields', 'Fill in all profile fields.');
      return;
    }

    const token = await getAuthToken();
    if (!token) {
      router.replace('/(auth)/login');
      return;
    }

    try {
      const data = {
        age: Number(age),
        sex,
        height_cm: Number(heightCm),
        weight_kg: Number(weightKg),
        goal_weight_kg: Number(goalWeightKg),
        activity_level: activityLevel,
        goal_type: goalType,
      };

      console.log('Sending data:', data);

      await updateProfile(token, data);
      router.back();
    } catch (error) {
      Alert.alert('Update failed', getErrorMessage(error, PROFILE_ERRORS));
    }
  }

  if (loading || error) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <ScreenHeader title="Edit Profile" />
        {loading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        ) : (
          <ScreenMessage
            title="Could not load your profile."
            message={error}
            onAction={() => {
              setLoading(true);
              loadProfile();
            }}
          />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScreenHeader title="Edit Profile" />

      <ScrollView className="flex-1 px-6 pt-4" showsVerticalScrollIndicator={false}>
        <View className="mb-6">
          <Text className="text-base text-textMuted">
            Update your body stats to recalculate your nutrition targets.
          </Text>
        </View>

        <View className="rounded-3xl bg-white p-6 shadow-sm">
          <AuthTextInput
            label="Height (cm)"
            placeholder="180"
            value={heightCm}
            onChangeText={setHeightCm}
            keyboardType="numeric"
          />

          <AuthTextInput
            label="Weight (kg)"
            placeholder="85"
            value={weightKg}
            onChangeText={setWeightKg}
            keyboardType="numeric"
          />

          <AuthTextInput
            label="Goal weight (kg)"
            placeholder="79"
            value={goalWeightKg}
            onChangeText={setGoalWeightKg}
            keyboardType="numeric"
          />

          <AuthTextInput
            label="Age"
            placeholder="22"
            value={age}
            onChangeText={setAge}
            keyboardType="numeric"
          />

          <View className="mb-5">
            <Text className="mb-2 text-sm font-medium text-text">Sex</Text>
            <View accessibilityRole="radiogroup" className="flex-row gap-3">
              <OptionButton
                label="Male"
                selected={sex === 'male'}
                onPress={() => setSex('male')}
                inRow
              />

              <OptionButton
                label="Female"
                selected={sex === 'female'}
                onPress={() => setSex('female')}
                inRow
              />
            </View>
          </View>

          <View className="mb-5">
            <Text className="mb-2 text-sm font-medium text-text">Activity Level</Text>
            <View accessibilityRole="radiogroup" className="gap-3">
              {activityOptions.map((option) => (
                <OptionButton
                  key={option.value}
                  label={option.label}
                  selected={activityLevel === option.value}
                  onPress={() => setActivityLevel(option.value)}
                />
              ))}
            </View>
          </View>

          <View className="mb-6">
            <Text className="mb-2 text-sm font-medium text-text">Goal</Text>
            <View accessibilityRole="radiogroup" className="gap-3">
              {goalOptions.map((option) => (
                <OptionButton
                  key={option.value}
                  label={option.label}
                  selected={goalType === option.value}
                  onPress={() => setGoalType(option.value)}
                />
              ))}
            </View>
          </View>
        </View>

        <View className="mb-10 mt-6 gap-3">
          <PrimaryButton title="Save changes" onPress={handleSave} />

          <TouchableOpacity
            onPress={() => router.back()}
            accessibilityRole="button"
            className="items-center rounded-2xl border border-muted bg-sidebar py-4">
            <Text className="font-bold text-textOnDark">Cancel without saving</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
