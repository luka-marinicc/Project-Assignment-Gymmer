import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Switch,
  TouchableOpacity,
  Alert,
  Linking,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Clock } from 'lucide-react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import BackButton from 'components/ui/BackButton';
import PrimaryButton from 'components/ui/PrimaryButton';
import { loadReminders, saveReminders } from 'lib/reminders';

const formatTime = (time: Date) =>
  time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function NotificationsScreen() {
  const [isEnabled, setIsEnabled] = useState({ nutrition: false, activity: false });
  const [nutritionTime, setNutritionTime] = useState(new Date());
  const [activityTime, setActivityTime] = useState(new Date());
  const [show, setShow] = useState<{ type: 'nutrition' | 'activity' | null }>({ type: null });

  const [isBusy, setIsBusy] = useState(true); // while the settings load or save
  const isSaving = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const showActiveReminders = useCallback(async () => {
    try {
      const saved = await loadReminders();
      setIsEnabled(saved.isEnabled);
      if (saved.nutritionTime) setNutritionTime(saved.nutritionTime);
      if (saved.activityTime) setActivityTime(saved.activityTime);
      setError(
        saved.isInactive
          ? 'Some reminders you turned on are not active. Turn them on and save again.'
          : null
      );
    } catch (e) {
      console.error('Error loading reminders:', e);
      setIsEnabled({ nutrition: false, activity: false });
      setError('Your reminders could not be loaded. Set them again and save.');
    }
  }, []);

  useEffect(() => {
    showActiveReminders().finally(() => setIsBusy(false));
  }, [showActiveReminders]);

  const handleSave = async () => {
    if (isSaving.current) return;
    isSaving.current = true;
    setIsBusy(true);

    try {
      if (await saveReminders({ isEnabled, nutritionTime, activityTime })) {
        Alert.alert('Saved', 'Your settings have been updated!');
        router.back();
        return;
      }
      await showActiveReminders();
      setError('Your changes were not saved, because notifications are blocked for Gymmer.');
      Alert.alert(
        'Notifications Blocked',
        'Allow notifications for Gymmer in your phone settings, then turn on the reminders again.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]
      );
    } catch (e) {
      console.error('Error saving reminders:', e);
      await showActiveReminders();
      setError('Your reminders could not be updated. The switches show which ones are active.');
    } finally {
      isSaving.current = false;
      setIsBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center px-6 pb-2 pt-4">
        <BackButton />
        <Text className="text-2xl font-bold text-text">Notifications</Text>
      </View>

      <ScrollView className="flex-1 px-6 pt-6">
        <View className="gap-6 rounded-3xl border border-muted bg-card p-6">
          {/* NUTRITION */}
          <View>
            <View className="mb-4 flex-row items-center justify-between">
              <Text
                accessible={false}
                importantForAccessibility="no"
                className="text-base font-bold text-textOnDark">
                Nutrition Reminders
              </Text>
              <Switch
                accessibilityLabel="Nutrition Reminders"
                value={isEnabled.nutrition}
                disabled={isBusy}
                onValueChange={(val) => setIsEnabled((prev) => ({ ...prev, nutrition: val }))}
                trackColor={{ true: '#00a97f' }}
              />
            </View>

            {isEnabled.nutrition && (
              <TouchableOpacity
                onPress={() => setShow({ type: 'nutrition' })}
                accessibilityRole="button"
                accessibilityLabel={`Nutrition reminder time, ${formatTime(nutritionTime)}`}
                className="flex-row items-center rounded-xl border border-muted bg-sidebar p-4">
                <Clock size={20} color="#00a97f" />
                <Text className="ml-3 font-semibold text-textOnDark">
                  {formatTime(nutritionTime)}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* ACTIVITY */}
          <View>
            <View className="mb-4 flex-row items-center justify-between">
              <Text
                accessible={false}
                importantForAccessibility="no"
                className="text-base font-bold text-textOnDark">
                Activity Reminders
              </Text>
              <Switch
                accessibilityLabel="Activity Reminders"
                value={isEnabled.activity}
                disabled={isBusy}
                onValueChange={(val) => setIsEnabled((prev) => ({ ...prev, activity: val }))}
                trackColor={{ true: '#00a97f' }}
              />
            </View>

            {isEnabled.activity && (
              <TouchableOpacity
                onPress={() => setShow({ type: 'activity' })}
                accessibilityRole="button"
                accessibilityLabel={`Activity reminder time, ${formatTime(activityTime)}`}
                className="flex-row items-center rounded-xl border border-muted bg-sidebar p-4">
                <Clock size={20} color="#00a97f" />
                <Text className="ml-3 font-semibold text-textOnDark">
                  {formatTime(activityTime)}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {show.type && (
          <DateTimePicker
            value={show.type === 'nutrition' ? nutritionTime : activityTime}
            mode="time"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={(e, date) => {
              setShow({ type: null });
              if (date) {
                if (show.type === 'nutrition') setNutritionTime(date);
                else setActivityTime(date);
              }
            }}
          />
        )}

        <View className="mt-8">
          {error && (
            <Text accessibilityRole="alert" className="mb-4 text-sm text-dangerText">
              {error}
            </Text>
          )}
          <PrimaryButton
            title={isSaving.current ? 'Saving...' : 'Save Preferences'}
            onPress={handleSave}
            disabled={isBusy}
            busy={isBusy}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
