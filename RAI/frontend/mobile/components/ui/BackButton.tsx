import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { TouchableOpacity } from 'react-native';

import { colors } from 'constants/theme';

export default function BackButton() {
  return (
    <TouchableOpacity
      onPress={() => router.back()}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel="Go back"
      className="-ml-2 mr-4 rounded-full bg-card p-2">
      <ArrowLeft size={24} color={colors.accent} />
    </TouchableOpacity>
  );
}
