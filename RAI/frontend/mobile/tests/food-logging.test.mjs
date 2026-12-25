import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test, { afterEach, beforeEach } from 'node:test';

import ts from 'typescript';

// Runs the real food screens. Only the native modules, the network and the login are replaced.
const root = new URL('../', import.meta.url);
const stubs = {
  'react-native': `
    export const View = 'View', Text = 'Text', TextInput = 'TextInput', ScrollView = 'ScrollView';
    export const Pressable = 'Pressable', TouchableOpacity = 'TouchableOpacity';
    export const TouchableWithoutFeedback = 'TouchableWithoutFeedback';
    export const KeyboardAvoidingView = 'KeyboardAvoidingView';
    export const ActivityIndicator = 'ActivityIndicator';
    export const Platform = { OS: 'android' };
    export const Keyboard = { dismiss() {} };
    export const Alert = { alert: (title, text, buttons) => device.alerts.push({ title, text, buttons }) };`,
  'react-native-safe-area-context': `export const SafeAreaView = 'SafeAreaView';`,
  'lucide-react-native': `
    const Icon = () => null; export { Icon as ArrowLeft, Icon as Camera, Icon as ImagePlus };`,
  'expo-router': `
    import { useEffect } from 'react';
    export const router = { back() { device.wentBack++; } };
    export const useLocalSearchParams = () => ({ mealType: 'lunch' });
    export const useNavigation = () => ({ isFocused: () => device.focused });
    export const useFocusEffect = (effect) => useEffect(effect, [effect]);`,
  'expo-image-picker': `
    export const requestCameraPermissionsAsync = async () => ({ granted: device.cameraAllowed });
    const picked = async () => ({ canceled: false, assets: [{ uri: 'file:///photo.jpg' }] });
    export { picked as launchCameraAsync, picked as launchImageLibraryAsync };`,
  axios: `
    const call = (method) => async (url, ...rest) => {
      const data = method === 'post' || method === 'patch' ? rest.shift() : undefined;
      const request = { method, url, data, ...rest[0] };
      device.requests.push(request);
      return { data: await device.respond(request) };
    };
    export const create = () =>
      ({ get: call('get'), post: call('post'), patch: call('patch'), delete: call('delete') });
    export const isAxiosError = (error) => !!error.response;`,
  './auth': `export const getAuthToken = async () => 'secret-token';`,
  'lib/auth': `export const getAuthToken = async () => 'secret-token';`,
};

registerHooks({
  resolve(specifier, context, next) {
    if (stubs[specifier]) {
      return {
        url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`,
        shortCircuit: true,
      };
    }
    // Imports such as 'lib/food' start at the project folder, and all omit the extension.
    const base = specifier.startsWith('.') ? context.parentURL : root;
    for (const extension of ['.ts', '.tsx']) {
      const url = new URL(specifier + extension, base);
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

const { createElement } = await import('react');
const { act, create } = (await import('react-test-renderer')).default;
const { default: FoodEntryModal } = await import(new URL('app/food-entry.tsx', root));
const { default: MealDetailsScreen } = await import(new URL('app/meal-details.tsx', root));

const RICE = { id: 'rice', name: 'Rice', brand: null, calories_per_100g: 130 };
const SOUP = { id: 'soup', name: 'Soup', brand: null, calories_per_100g: 50 };

let screen;
let device; // the state of the replaced native modules and the fake backend

/** Answers like the backend. A test sets device.fails to make matching requests fail. */
async function respond({ method, url, params, data }) {
  if (device.fails?.(method, url)) throw new Error('Network Error');
  if (url === '/foods' && method === 'post') return { ...data, id: 'created', brand: null };
  if (url === '/foods') {
    return [RICE, SOUP].filter(({ name }) => name.toLowerCase().includes(params.query));
  }
  if (url.startsWith('/foods/')) return [RICE, SOUP].find(({ id }) => url.endsWith(id));
  if (url === '/users/me/food-recognition') return { predictions: device.predictions };
  if (url === '/users/me/food-entries') return {};

  const calories = ({ food_id, quantity_g }) =>
    (quantity_g * (food_id === 'rice' ? RICE : SOUP).calories_per_100g) / 100;
  if (url === '/users/me/dashboard') {
    const entries = device.entries.map((entry) => ({ ...entry, calories: calories(entry) }));
    const total_calories = entries.reduce((sum, entry) => sum + entry.calories, 0);
    return {
      meals: [{ meal_type: 'lunch', entries, entry_count: entries.length, total_calories }],
    };
  }

  const entry = device.entries.find(({ id }) => url === `/users/me/food-entries/${id}`);
  if (!entry) throw Object.assign(new Error('Not found'), { response: { status: 404 } });
  if (method === 'patch') Object.assign(entry, data);
  if (method === 'delete') device.entries = device.entries.filter((item) => item !== entry);
  return entry;
}

beforeEach((t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  device = globalThis.device = {
    alerts: [],
    cameraAllowed: true,
    entries: [
      { id: 'e1', food_id: 'rice', quantity_g: 200 },
      { id: 'e2', food_id: 'soup', quantity_g: 100 },
    ],
    fails: null,
    focused: true,
    predictions: [],
    requests: [],
    respond,
    wentBack: 0,
  };
});

afterEach(() => act(async () => screen.unmount()));

const open = (component) =>
  act(async () => {
    screen = create(createElement(component));
  });
const textOf = (node) =>
  typeof node === 'string' ? node : node.children.map((child) => textOf(child)).join('');
const shows = (text) => textOf(screen.root).includes(text);
const buttons = (title) =>
  screen.root.findAll(
    (node) =>
      ['Pressable', 'TouchableOpacity'].includes(node.type) && textOf(node).startsWith(title)
  );
const press = (title, index = 0) =>
  act(async () => {
    const { disabled, onPress } = buttons(title)[index].props;
    if (!disabled) await onPress();
  });
const input = (placeholder) =>
  screen.root.findAllByType('TextInput').find(({ props }) => props.placeholder === placeholder);
const type = (placeholder, text) => act(async () => input(placeholder).props.onChangeText(text));
const sent = (method, url) =>
  device.requests.filter((request) => request.method === method && request.url.startsWith(url));

async function search(t, text) {
  await type('Chicken breast...', text);
  await act(async () => t.mock.timers.tick(400));
}

async function selectRice(t) {
  await search(t, 'rice');
  await press('Rice');
}

test('logs a food once with a decimal comma and repeated taps', async (t) => {
  await open(FoodEntryModal);
  assert.ok(!shows('barcode'));
  await selectRice(t);
  await type('100', '12,5');
  const { onPress } = buttons('Create Entry')[0].props;
  await act(async () => Promise.all([onPress(), onPress()]));

  const requests = sent('post', '/users/me/food-entries');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].data.food_id, 'rice');
  assert.equal(requests[0].data.quantity_g, 12.5);
  assert.equal(requests[0].data.meal_type, 'lunch');
  assert.equal(device.wentBack, 1);
});

test('shows input errors only after a submission and sends nothing', async (t) => {
  await open(FoodEntryModal);
  assert.ok(!shows('Select a food first.'));
  await press('Create Entry');
  assert.ok(shows('Select a food first.'));

  await selectRice(t);
  await type('100', '0');
  await press('Create Entry');
  assert.ok(shows('Enter a quantity greater than 0.'));
  await type('100', '80');
  assert.ok(!shows('Enter a quantity greater than 0.'));
  assert.equal(sent('post', '/').length, 0);
});

test('keeps the input when saving fails, so the user can try again', async (t) => {
  await open(FoodEntryModal);
  await selectRice(t);
  await type('100', '80');
  device.fails = (method) => method === 'post';
  await press('Create Entry');
  assert.ok(shows('Could not save the entry.'));
  assert.equal(device.wentBack, 0);

  device.fails = null;
  await press('Create Entry');
  assert.equal(device.wentBack, 1);
});

test('does not leave another screen when the modal closed while saving', async (t) => {
  await open(FoodEntryModal);
  await selectRice(t);
  await type('100', '80');
  device.focused = false;
  await press('Create Entry');
  assert.equal(device.wentBack, 0);
});

test('tells a failed search from an empty one and retries it', async (t) => {
  await open(FoodEntryModal);
  await type('Chicken breast...', 'rice');
  assert.ok(shows('Searching...'));
  assert.ok(!shows('No foods found.')); // nothing was searched yet
  device.fails = () => true;
  await act(async () => t.mock.timers.tick(400));
  assert.ok(shows('Could not search foods.'));
  assert.ok(!shows('No foods found.'));

  device.fails = null;
  await press('Try again');
  await act(async () => t.mock.timers.tick(400));
  assert.ok(shows('Rice'));
  assert.ok(!shows('Could not search foods.'));

  await search(t, 'pizza');
  assert.ok(shows('No foods found.'));
});

test('ignores a slow response of an older search', async (t) => {
  await open(FoodEntryModal);
  let finishSlow;
  device.respond = () => new Promise((resolve) => (finishSlow = resolve));
  await search(t, 'rice');
  device.respond = respond;
  await search(t, 'soup');
  await act(async () => finishSlow([RICE]));
  assert.equal(buttons('Rice').length, 0);
  assert.equal(buttons('Soup').length, 1);
});

test('validates a manual food and reports a failed creation', async (t) => {
  await open(FoodEntryModal);
  await search(t, 'pizza');
  await press("Can't find it?");
  await type('Food name', 'Pizza');
  await press('Create Food');
  assert.equal(textOf(screen.root).split('Enter a number, 0 or more.').length - 1, 4);
  assert.equal(sent('post', '/foods').length, 0);

  await type('Calories per 100g', '266');
  await type('Protein per 100g', '11,4');
  await type('Carbs per 100g', '33');
  await type('Fats per 100g', '0');
  device.fails = () => true;
  await press('Create Food');
  assert.ok(shows('Could not create the food.'));

  device.fails = null;
  await press('Create Food');
  assert.equal(sent('post', '/foods').at(-1).data.protein_g_per_100g, 11.4);
  assert.ok(shows('Selected food'));
});

test('explains why a photo gave no foods', async () => {
  await open(FoodEntryModal);
  device.cameraAllowed = false;
  await press('Camera');
  assert.ok(shows('Allow camera access'));

  await press('Gallery');
  assert.ok(shows('No food was recognized'));

  device.fails = () => true;
  await press('Gallery');
  assert.ok(shows('Could not recognize the photo.'));

  device.fails = null;
  device.predictions = [{ label: 'rice', confidence: 0.9, candidates: [RICE] }];
  await press('Gallery');
  assert.ok(shows('Rice'));
  assert.ok(!shows('Could not recognize'));
});

test('shows a meal although one of its foods cannot be loaded', async () => {
  device.fails = (method, url) => url === '/foods/soup';
  await open(MealDetailsScreen);
  assert.ok(shows('Rice'));
  assert.ok(shows('Unknown food'));
  assert.ok(shows('310 kcal'));
});

test('loads the meal again after an error', async () => {
  device.fails = () => true;
  await open(MealDetailsScreen);
  assert.ok(shows('Could not load meal details.'));
  device.fails = null;
  await press('Try again');
  assert.ok(shows('310 kcal'));
});

test('edits a logged quantity once and refreshes the totals', async () => {
  await open(MealDetailsScreen);
  await press('Edit');
  assert.equal(input('Quantity (g)').props.value, '200');
  await type('Quantity (g)', '0');
  await press('Save Quantity');
  assert.ok(shows('Enter a quantity greater than 0.'));

  await type('Quantity (g)', '100,5');
  const { onPress } = buttons('Save Quantity')[0].props;
  await act(async () => Promise.all([onPress(), onPress()]));

  const requests = sent('patch', '/');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/users/me/food-entries/e1');
  assert.deepEqual(requests[0].data, { quantity_g: 100.5 });
  assert.equal(requests[0].headers.Authorization, 'Bearer secret-token');
  assert.ok(shows('100.5g'));
  assert.ok(shows('180.65 kcal')); // 130.65 for the rice and 50 for the soup
  assert.equal(input('Quantity (g)'), undefined);
});

test('keeps the typed quantity when the update fails', async () => {
  await open(MealDetailsScreen);
  await press('Edit');
  await type('Quantity (g)', '50');
  device.fails = (method) => method === 'patch';
  await press('Save Quantity');
  assert.ok(shows('Could not update the entry.'));
  assert.equal(input('Quantity (g)').props.value, '50');
  assert.ok(shows('310 kcal'));

  await press('Cancel');
  assert.ok(shows('200g'));
  assert.ok(!shows('Could not update the entry.'));
});

const answer = (title) =>
  act(async () =>
    device.alerts
      .at(-1)
      .buttons.find(({ text }) => text === title)
      .onPress?.()
  );

test('deletes an entry only after a confirmation and refreshes the totals', async () => {
  await open(MealDetailsScreen);
  await press('Delete');
  assert.match(device.alerts[0].text, /Rice \(200g\)/);
  await answer('Cancel');
  assert.equal(sent('delete', '/').length, 0);

  await press('Delete');
  await answer('Delete');
  assert.deepEqual(
    sent('delete', '/').map(({ url }) => url),
    ['/users/me/food-entries/e1']
  );
  assert.ok(!shows('Rice'));
  assert.ok(shows('50 kcal'));
  assert.ok(shows('Entries: 1'));

  await press('Delete');
  await answer('Delete');
  assert.ok(shows('No entries logged for this meal.'));
});

test('keeps an entry when the deletion fails', async () => {
  await open(MealDetailsScreen);
  device.fails = (method) => method === 'delete';
  await press('Delete');
  await answer('Delete');
  assert.ok(shows('Could not delete the entry.'));
  assert.ok(shows('Rice'));
});

test('refreshes when the entry was already deleted', async () => {
  await open(MealDetailsScreen);
  device.entries.shift();
  await press('Delete');
  await answer('Delete');
  assert.ok(!shows('Rice'));
  assert.ok(!shows('Could not delete the entry.'));
});

test('the food entry form is reachable and labelled for screen readers', async (t) => {
  await open(FoodEntryModal);
  // Without this, the whole form is one accessibility element.
  assert.equal(screen.root.findByType('TouchableWithoutFeedback').props.accessible, false);
  assert.equal(buttons('')[0].props.accessibilityLabel, 'Close food entry');

  const quantity = () => screen.root.findByProps({ accessibilityLabel: 'Quantity in grams' }).props;
  assert.equal(quantity().accessibilityState.disabled, true);
  await selectRice(t);
  assert.equal(quantity().accessibilityState.disabled, false);

  for (const { props } of buttons('')) assert.equal(props.accessibilityRole, 'button');
  for (const { props } of screen.root.findAllByType('TextInput'))
    assert.ok(props.accessibilityLabel);
});
