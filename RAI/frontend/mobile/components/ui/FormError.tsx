import { Text } from 'react-native';

export default function FormError({ message }: { message?: string | null }) {
  if (!message) return null;

  return (
    <Text accessibilityRole="alert" className="mt-2 text-sm text-dangerText">
      {message}
    </Text>
  );
}
