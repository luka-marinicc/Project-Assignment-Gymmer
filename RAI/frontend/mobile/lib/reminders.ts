import * as Notifications from 'expo-notifications';

export type ReminderSettings = {
  isEnabled: { nutrition: boolean; activity: boolean };
  nutritionTime: Date;
  activityTime: Date;
};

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

/** Replaces all scheduled reminders with the enabled ones. */
export async function scheduleReminders(settings: ReminderSettings) {
  // Does nothing on iOS, which has no channels.
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Reminders',
    importance: Notifications.AndroidImportance.HIGH,
  });

  await Notifications.cancelAllScheduledNotificationsAsync();

  if (settings.isEnabled.nutrition) {
    await scheduleDaily(REMINDERS.nutrition, settings.nutritionTime);
  }
  if (settings.isEnabled.activity) {
    await scheduleDaily(REMINDERS.activity, settings.activityTime);
  }
}
