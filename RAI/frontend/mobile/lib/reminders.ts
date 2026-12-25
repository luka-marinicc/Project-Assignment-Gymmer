import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

export type ReminderSettings = {
  isEnabled: { nutrition: boolean; activity: boolean };
  nutritionTime: Date;
  activityTime: Date;
};

const SETTINGS_KEY = 'notif_settings';
const CHANNEL_ID = 'default';

const REMINDERS = {
  nutrition: { title: 'Gymmer: Time to Eat!', body: "Don't forget to log your meal." },
  activity: { title: 'Gymmer: Time to Move!', body: 'Time for some physical activity.' },
};

function scheduleDaily(content: Notifications.NotificationContentInput, time: Date) {
  return Notifications.scheduleNotificationAsync({
    content,
    trigger: {
      // Android rejects calendar triggers. A daily trigger repeats on both platforms.
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: time.getHours(),
      minute: time.getMinutes(),
      channelId: CHANNEL_ID,
    },
  });
}

/** Android users can block one channel while the app keeps its permission. iOS has no channels. */
async function isChannelBlocked() {
  const channel = await Notifications.getNotificationChannelAsync(CHANNEL_ID);
  // eslint-disable-next-line import/namespace -- false positive, the linter cannot parse this SDK 58 export
  return channel?.importance === Notifications.AndroidImportance.NONE;
}

async function requestNotificationAccess() {
  // Android 13 shows the permission dialog only after the app has a channel.
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Reminders',
    // eslint-disable-next-line import/namespace -- same false positive
    importance: Notifications.AndroidImportance.HIGH,
  });
  const { granted } = await Notifications.requestPermissionsAsync();
  return granted && !(await isChannelBlocked());
}

/**
 * Loads the saved settings. A reminder is only enabled if the system will deliver it, and
 * isInactive tells that a reminder the user turned on will not be delivered.
 */
export async function loadReminders() {
  const saved = JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? '{}');
  const { granted } = await Notifications.getPermissionsAsync();
  const isAllowed = granted && !(await isChannelBlocked());
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();

  const isActive = (type: keyof typeof REMINDERS) =>
    isAllowed &&
    !!saved.isEnabled?.[type] &&
    scheduled.some(({ content }) => content.title === REMINDERS[type].title);
  const isEnabled = { nutrition: isActive('nutrition'), activity: isActive('activity') };

  return {
    isEnabled,
    nutritionTime: saved.nutritionTime ? new Date(saved.nutritionTime) : undefined,
    activityTime: saved.activityTime ? new Date(saved.activityTime) : undefined,
    isInactive:
      (!!saved.isEnabled?.nutrition && !isEnabled.nutrition) ||
      (!!saved.isEnabled?.activity && !isEnabled.activity),
  };
}

/**
 * Schedules the enabled reminders and saves the settings. Returns false if the system blocks
 * notifications. The previous reminders and settings stay if this or anything else fails.
 */
export async function saveReminders(settings: ReminderSettings): Promise<boolean> {
  const { isEnabled, nutritionTime, activityTime } = settings;

  if ((isEnabled.nutrition || isEnabled.activity) && !(await requestNotificationAccess())) {
    return false;
  }

  const previous = await Notifications.getAllScheduledNotificationsAsync();
  const added: string[] = [];
  try {
    if (isEnabled.nutrition) added.push(await scheduleDaily(REMINDERS.nutrition, nutritionTime));
    if (isEnabled.activity) added.push(await scheduleDaily(REMINDERS.activity, activityTime));
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    await Promise.allSettled(added.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
    throw error;
  }

  // Last, so that a failure above cannot leave the user without the previous reminders.
  await Promise.all(
    previous.map(({ identifier }) => Notifications.cancelScheduledNotificationAsync(identifier))
  );
  return true;
}
