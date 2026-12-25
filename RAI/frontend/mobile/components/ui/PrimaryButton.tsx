import { Pressable, Text } from 'react-native';

type PrimaryButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'danger';
  disabled?: boolean;
};

const variants = {
  primary: 'bg-accent active:bg-accentHover',
  danger: 'bg-danger active:bg-dangerHover',
};

export default function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
}: PrimaryButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      className={`items-center rounded-xl py-4 ${variants[variant]} ${disabled ? 'opacity-50' : ''}`}>
      <Text className="text-base font-semibold text-textOnDark">{title}</Text>
    </Pressable>
  );
}
