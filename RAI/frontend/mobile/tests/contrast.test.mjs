import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

import { colors } from '../constants/theme.ts';

const tailwindColors = createRequire(import.meta.url)('../tailwind.config.js').theme.extend.colors;

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const blend = (top, bottom, alpha) =>
  toRgb(top).map((value, i) => value * alpha + toRgb(bottom)[i] * (1 - alpha));

function luminance(rgb) {
  const [r, g, b] = rgb
    .map((value) => value / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

const accentTint = blend(colors.accent, colors.white, 0.1);
const accentTintPressed = blend(colors.accent, colors.white, 0.2);

// [text token, surface name, surface]
const pairs = [
  ...['textMuted', 'accentText', 'dangerText'].flatMap((text) => [
    [text, 'white', colors.white],
    [text, 'background', colors.background],
  ]),
  ['textMuted', 'accent tint', accentTint],
  ['accentText', 'accent tint', accentTint],
  ['accentText', 'pressed accent tint', accentTintPressed],
  ['textMuted', 'successSoft', colors.successSoft],
  ['textMuted', 'warningSoft', colors.warningSoft],
  ['textMuted', 'dangerSoft', colors.dangerSoft],
  ['accentText', 'successSoft', colors.successSoft],
  ['warningText', 'warningSoft', colors.warningSoft],
  ['warningText', 'background', colors.background],
  ['dangerText', 'dangerSoft', colors.dangerSoft],
  ['text', 'warningSoft', colors.warningSoft],
  ['text', 'successSoft', colors.successSoft],
  ['textOnDark', 'card', colors.card],
  ['textOnDark', 'sidebar', colors.sidebar],
  ['muted', 'card', colors.card],
  ['muted', 'sidebar', colors.sidebar],
  ['accentLight', 'card', colors.card],
  ['text', 'primary button', colors.accent],
  ['text', 'pressed primary button', colors.accentLight],
  ['white', 'danger button', colors.dangerHover],
  ['white', 'pressed danger button', colors.dangerText],
];

for (const [text, name, surface] of pairs) {
  const ratio = contrast(toRgb(colors[text]), Array.isArray(surface) ? surface : toRgb(surface));
  test(`${text} on ${name} is readable (${ratio.toFixed(2)}:1)`, () => {
    assert.ok(ratio >= 4.5);
  });
}

test('the Tailwind colours match the theme colours', () => {
  const { white, ...themeColors } = colors;
  assert.deepEqual(tailwindColors, themeColors);
});
