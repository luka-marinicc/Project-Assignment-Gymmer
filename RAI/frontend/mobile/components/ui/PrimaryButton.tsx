import { Pressable, Text } from 'react-native';

type PrimaryButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  busy?: boolean;
};

const variants = {
  primary: { button: 'bg-accent active:bg-accentLight', label: 'text-text' },
  secondary: {
    button: 'border border-muted bg-sidebar active:bg-card',
    label: 'text-textOnDark',
  },
  danger: { button: 'bg-dangerHover active:bg-dangerText', label: 'text-white' },
};

export default function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
}: PrimaryButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      className={`items-center rounded-xl py-4 ${variants[variant].button} ${disabled ? 'opacity-50' : ''}`}>
      <Text className={`text-base font-semibold ${variants[variant].label}`}>{title}</Text>
    </Pressable>
  );
}
