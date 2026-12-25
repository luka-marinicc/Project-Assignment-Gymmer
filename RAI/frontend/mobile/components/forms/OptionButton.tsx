import { Text, TouchableOpacity } from 'react-native';

type OptionButtonProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  inRow?: boolean;
};

export default function OptionButton({
  label,
  selected,
  onPress,
  inRow = false,
}: OptionButtonProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      className={`rounded-xl border px-4 py-4 ${inRow ? 'flex-1' : ''} ${selected ? 'border-accent bg-card' : 'border-muted bg-white'}`}>
      <Text
        className={`${inRow ? 'text-center font-semibold' : 'font-medium'} ${selected ? 'text-textOnDark' : 'text-text'}`}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}
