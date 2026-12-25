import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test, { afterEach } from 'node:test';

import ts from 'typescript';

const root = new URL('../', import.meta.url);
const stubs = {
  'react-native': `
    export const View = 'View', Text = 'Text', TextInput = 'TextInput', ScrollView = 'ScrollView';
    export const Pressable = 'Pressable', TouchableOpacity = 'TouchableOpacity';
    export const ActivityIndicator = 'ActivityIndicator';
    export const Alert = { alert() {} };`,
  'react-native-safe-area-context': `export const SafeAreaView = 'SafeAreaView';`,
  'lucide-react-native': `export const ArrowLeft = () => null;`,
  'expo-router': `
    import { useEffect } from 'react';
    export const router = { back: () => opened.push('back'), push: (to) => opened.push(to) };
    export const useFocusEffect = (effect) => useEffect(effect, [effect]);`,
  axios: `export const isAxiosError = () => false;`,
  'lib/auth': `export const getAuthToken = async () => 'secret-token';`,
  'lib/profile': `
    export const getProfile = async () => ({ sex: 'female', activity_level: 'light' });
    export const updateProfile = async () => {};`,
  'lib/dashboard': `
    export const getWeeklyNutritionDashboard = async () => null;
    export const getDashboard = async () => ({
      summary: {}, targets: null, remaining: null, progress: null,
      meals: [{ meal_type: 'breakfast', total_calories: 300, entry_count: 1 }],
    });`,
};

registerHooks({
  resolve(specifier, context, next) {
    if (stubs[specifier]) {
      return {
        url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`,
        shortCircuit: true,
      };
    }
    for (const extension of ['.ts', '.tsx']) {
      const url = new URL(specifier + extension, root);
      if (url.protocol === 'file:' && existsSync(url)) return { url: url.href, shortCircuit: true };
    }
    // Stubs are data URLs, which cannot find packages on their own.
    const parentURL = context.parentURL?.startsWith('data:') ? root.href : context.parentURL;
    return next(specifier, { ...context, parentURL });
  },
  load(url, context, next) {
    if (!/\.tsx?$/.test(url)) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: 99 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.IS_REACT_NATIVE_TEST_ENVIRONMENT = true; // hides the renderer's deprecation notice
const opened = (globalThis.opened = []);

const { createElement } = await import('react');
const { act, create } = (await import('react-test-renderer')).default;
const load = async (path) => (await import(new URL(path, root))).default;
const AuthTextInput = await load('components/forms/AuthTextInput.tsx');
const BackButton = await load('components/ui/BackButton.tsx');
const PrimaryButton = await load('components/ui/PrimaryButton.tsx');
const EditProfileScreen = await load('app/edit-profile.tsx');
const NutritionScreen = await load('app/(app)/nutrition.tsx');

let screen;
const open = (component, props) =>
  act(async () => {
    screen = create(createElement(component, props));
  });
const textOf = (node) =>
  typeof node === 'string' ? node : node.children.map((child) => textOf(child)).join('');
const touchables = (node = screen.root) => node.findAllByType('TouchableOpacity');

afterEach(() => act(async () => screen.unmount()));

test('PrimaryButton communicates its role, disabled state and busy state', async () => {
  await open(PrimaryButton, { title: 'Saving...', onPress() {}, disabled: true, busy: true });
  const { props } = screen.root.findByType('Pressable');
  assert.equal(props.accessibilityRole, 'button');
  assert.deepEqual(props.accessibilityState, { disabled: true, busy: true });
});

test('AuthTextInput names the input and does not read its label twice', async () => {
  await open(AuthTextInput, { label: 'Email', placeholder: '', value: '', onChangeText() {} });
  assert.equal(screen.root.findByType('TextInput').props.accessibilityLabel, 'Email');
  const label = screen.root.findByType('Text').props;
  assert.equal(label.accessible, false);
  assert.equal(label.importantForAccessibility, 'no');
});

test('BackButton has a name, a role and a 48 point touch target', async () => {
  await open(BackButton);
  const { props } = touchables()[0];
  assert.equal(props.accessibilityRole, 'button');
  assert.equal(props.accessibilityLabel, 'Go back');
  assert.ok(24 + 2 * 8 + 2 * props.hitSlop >= 48); // icon, p-2 padding, hitSlop
  props.onPress();
  assert.equal(opened.pop(), 'back');
});

test('profile options are radio buttons that follow the selection', async () => {
  await open(EditProfileScreen);
  const radios = () => touchables().filter(({ props }) => props.accessibilityRole === 'radio');
  const checked = () =>
    radios()
      .filter(({ props }) => props.accessibilityState.checked)
      .map(textOf);

  assert.equal(radios().length, 10);
  assert.equal(
    screen.root.findAll(
      ({ type, props }) => type === 'View' && props.accessibilityRole === 'radiogroup'
    ).length,
    3
  );
  assert.deepEqual(checked(), ['Female', 'Light', 'Lose weight']);

  await act(async () =>
    radios()
      .find((node) => textOf(node) === 'Male')
      .props.onPress()
  );
  assert.deepEqual(checked(), ['Male', 'Light', 'Lose weight']);
});

test('meal cards have two separate actions', async () => {
  await open(NutritionScreen);
  const buttons = touchables();
  assert.equal(buttons.length, 2);
  for (const button of buttons) {
    assert.equal(button.props.accessibilityRole, 'button');
    assert.deepEqual(touchables(button), [button]); // no button inside another
  }

  const [details, addEntry] = buttons;
  assert.match(textOf(details), /^Breakfast300 kcal.*View details$/);
  assert.equal(addEntry.props.accessibilityLabel, 'Add Entry to Breakfast');

  details.props.onPress();
  addEntry.props.onPress();
  assert.deepEqual(opened.splice(0), [
    { pathname: '/meal-details', params: { mealType: 'breakfast' } },
    { pathname: '/food-entry', params: { mealType: 'breakfast' } },
  ]);
});
