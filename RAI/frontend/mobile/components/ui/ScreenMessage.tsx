import { Text, View } from 'react-native';

import PrimaryButton from 'components/ui/PrimaryButton';

type ScreenMessageProps = {
  title: string;
  message?: string | null;
  actionTitle?: string;
  onAction: () => void;
};

/** Fills a screen that has nothing to show, and offers the next step. */
export default function ScreenMessage({
  title,
  message,
  actionTitle = 'Try again',
  onAction,
}: ScreenMessageProps) {
  return (
    <View className="flex-1 justify-center px-6">
      <View accessibilityRole="alert" accessible className="mb-6">
        <Text className="text-center text-lg font-semibold text-text">{title}</Text>
        {message ? (
          <Text className="mt-2 text-center text-base text-textMuted">{message}</Text>
        ) : null}
      </View>
      <PrimaryButton title={actionTitle} onPress={onAction} />
    </View>
  );
}
