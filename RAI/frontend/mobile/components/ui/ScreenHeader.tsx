import { Text, View } from 'react-native';

import BackButton from 'components/ui/BackButton';

export default function ScreenHeader({ title }: { title: string }) {
  return (
    <View className="flex-row items-center px-6 pb-2 pt-4">
      <BackButton />
      <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-text">
        {title}
      </Text>
    </View>
  );
}
