import { Text, TextInput, View } from 'react-native';

import { colors } from 'constants/theme';

type AuthTextInputProps = {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
};

export default function AuthTextInput({
  label,
  placeholder,
  value,
  onChangeText,
  secureTextEntry = false,
  keyboardType = 'default',
  autoCapitalize = 'none',
}: AuthTextInputProps) {
  return (
    <View className="mb-4">
      <Text
        accessible={false}
        importantForAccessibility="no"
        className="mb-2 text-sm font-medium text-text">
        {label}
      </Text>

      <TextInput
        accessibilityLabel={label}
        className="rounded-xl border border-muted bg-white px-4 py-4 text-text"
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
      />
    </View>
  );
}
