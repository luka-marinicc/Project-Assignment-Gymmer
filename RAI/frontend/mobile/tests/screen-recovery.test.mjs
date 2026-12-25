import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test, { afterEach, beforeEach } from 'node:test';

import ts from 'typescript';

// Runs the real screens and lib functions. Only the native modules and the network are replaced.
const root = new URL('../', import.meta.url);
const icons = ['ArrowLeft', 'Bell', 'Dumbbell', 'MapPin', 'Smartphone', 'Target', 'User'];
const deviceIcons = ['Watch', 'Headphones', 'HelpCircle', 'Radio'];
const stubs = {
  'react-native': `
    export const View = 'View', Text = 'Text', TextInput = 'TextInput', ScrollView = 'ScrollView';
    export const Pressable = 'Pressable', TouchableOpacity = 'TouchableOpacity', Image = 'Image';
    export const KeyboardAvoidingView = 'KeyboardAvoidingView';
    export const ActivityIndicator = 'ActivityIndicator';
    export const Platform = { OS: 'android' };
    export const Alert = { alert: (title, text) => app.alerts.push([title, text]) };`,
  'react-native-safe-area-context': `export const SafeAreaView = 'SafeAreaView';`,
  'lucide-react-native': [...icons, ...deviceIcons]
    .map((name) => `export const ${name} = () => null;`)
    .join('\n'),
  'expo-router': `
    import { useEffect } from 'react';
    export const Link = 'Link';
    export const router = {
      back: () => app.routes.push('back'),
      push: (to) => app.routes.push(to),
      replace: (to) => app.routes.push(to),
    };
    export const useLocalSearchParams = () => ({ mealType: 'lunch' });
    export const useFocusEffect = (effect) => useEffect(effect, [effect]);`,
  '@react-native-async-storage/async-storage': `
    export default { getItem: async () => app.token, setItem: async () => {}, removeItem: async () => {} };`,
  axios: `
    const call = (method) => async (url, data) => {
      app.requests.push([method, url, data]);
      return { data: await app.respond(method, url) };
    };
    export const create = () =>
      ({ get: call('get'), post: call('post'), put: call('put'), patch: call('patch') });
    export const isAxiosError = (error) => !!error.isAxiosError;`,
  'lib/devices': `
    export const registerCurrentPhone = async () => {};
    export const heartbeatCurrentPhone = async () => {};
    export const getConnectedDevices = async () => app.respond('get', '/devices');
    export const getActiveDeviceCount = async () => app.respond('get', '/active-count');`,
  'paho-mqtt': `
    class Client {
      constructor() { app.mqttClients.push(this); }
      isConnected() { return !!this.connected; }
      connect(options) { this.options = options; }
      disconnect() { this.connected = false; }
    }
    export default { Client, Message: class {} };`,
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
      const base = specifier.startsWith('.') ? context.parentURL : root;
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
process.env.EXPO_PUBLIC_MQTT_BROKER_URL = 'broker.test';
globalThis.IS_REACT_NATIVE_TEST_ENVIRONMENT = true; // hides the renderer's deprecation notice
Object.assign(globalThis, { require: () => 0 }); // images, without changing the global types

const { createElement } = await import('react');
const { act, create } = (await import('react-test-renderer')).default;
const load = async (path) => (await import(new URL(path, root))).default;

const LUNCH = { meal_type: 'lunch', entries: [], entry_count: 0, total_calories: 0 };
const TARGETS = {
  calorie_target: 2150,
  protein_target_g: 150,
  carbs_target_g: 200,
  fat_target_g: 70,
};
const DATA = {
  '/users/me/dashboard': {
    summary: {},
    targets: null,
    remaining: null,
    progress: null,
    meals: [LUNCH],
  },
  '/users/me/profile': { height_cm: 181, weight_kg: 80, goal_weight_kg: 78, age: 30 },
  '/users/me/nutrition-target': TARGETS,
  '/auth/me': { username: 'ana', email: 'ana@example.com', profile_completed: true },
  '/devices': [],
  '/active-count': 2,
};

const OFFLINE = Object.assign(new Error('Network Error'), { isAxiosError: true });
const failed = (status) =>
  Object.assign(new Error(`status code ${status}`), {
    isAxiosError: true,
    response: { status, data: { detail: 'RAW_SERVER_TEXT' } },
  });

let app;
let screen;
beforeEach(() => {
  app = globalThis.app = {
    alerts: [],
    mqttClients: [],
    requests: [],
    routes: [],
    token: 'secret-token',
    error: null,
    async respond(method, url) {
      if (this.error) throw this.error;
      const path = Object.keys(DATA).find((key) => url === key);
      return path ? DATA[path] : { days: [] };
    },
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
const button = (title) =>
  screen.root.findAll(
    (node) => ['Pressable', 'TouchableOpacity'].includes(node.type) && textOf(node) === title
  )[0];
const press = (title) => act(async () => button(title).props.onPress());
const backButtons = () =>
  screen.root.findAll(
    ({ type, props }) => type === 'TouchableOpacity' && props.accessibilityLabel === 'Go back'
  );
const hasInput = (value) =>
  screen.root.findAllByType('TextInput').some(({ props }) => props.value === value);

// [name, file, error title, has a back button, whether the loaded content is visible]
const screens = [
  [
    'Nutrition',
    'app/(app)/nutrition.tsx',
    'Could not load your nutrition.',
    false,
    () => shows("Today's Nutrition"),
  ],
  [
    'Meal details',
    'app/meal-details.tsx',
    'Could not load meal details.',
    true,
    () => shows('No entries logged for this meal.'),
  ],
  [
    'Edit profile',
    'app/edit-profile.tsx',
    'Could not load your profile.',
    true,
    () => hasInput('181'),
  ],
  [
    'Nutrition targets',
    'app/nutrition-targets.tsx',
    'Could not load your nutrition targets.',
    true,
    () => hasInput('2150'),
  ],
  [
    'Devices',
    'app/connected-devices.tsx',
    'Could not load your devices.',
    true,
    () => shows('There are currently no active devices.'),
  ],
];

for (const [name, file, title, hasBack, isLoaded] of screens) {
  test(`${name}: loading, error, retry and success`, async () => {
    const component = await load(file);
    const respond = app.respond;
    const pending = [];
    app.respond = () => new Promise((_, reject) => pending.push(reject));
    await open(component);
    assert.equal(screen.root.findAllByType('ActivityIndicator').length, 1);
    assert.equal(backButtons().length, hasBack ? 1 : 0);

    app.respond = async () => {
      throw OFFLINE;
    };
    await act(async () => pending.forEach((reject) => reject(OFFLINE)));
    assert.ok(shows(title));
    assert.ok(shows('Check your internet connection'));
    assert.equal(isLoaded(), false);
    assert.equal(backButtons().length, hasBack ? 1 : 0);

    await press('Try again');
    assert.ok(shows(title));

    app.respond = respond;
    await press('Try again');
    assert.equal(shows(title), false);
    assert.equal(isLoaded(), true);
  });

  test(`${name}: an expired session opens the login screen`, async () => {
    app.error = failed(401);
    await open(await load(file));
    assert.deepEqual(app.routes, ['/(auth)/login']);
  });
}

test('Profile: keeps the menu and Log out when the user cannot be loaded', async () => {
  app.error = failed(500);
  await open(await load('app/(app)/profile.tsx'));
  assert.ok(shows('Profile unavailable'));
  assert.ok(shows('Gymmer is not available right now.'));
  assert.ok(shows('Edit Profile') && button('Log out'));
  assert.equal(shows('Profile setup incomplete'), false);
  assert.equal(shows('Theme') || shows('Nalaganje') || shows('RAW_SERVER_TEXT'), false);

  app.error = null;
  await press('Try again');
  assert.ok(shows('ana@example.com') && shows('Profile completed.'));
});

test('Devices: follows the existing MQTT connection without opening another', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const mqtt = await import(new URL('lib/mqtt.ts', root));
  const connect = () =>
    act(async () => {
      mqtt.disconnectMqtt();
      mqtt.connectMqtt('user', 'phone', () => {});
    });
  const succeed = () =>
    act(async () => {
      const client = app.mqttClients.at(-1);
      client.connected = true;
      client.options.onSuccess();
    });

  await open(await load('app/connected-devices.tsx'));
  assert.ok(shows('MQTTOffline'));
  assert.ok(shows('Live devices2'));
  assert.equal(app.mqttClients.length, 0);

  await connect();
  assert.ok(shows('MQTTOffline'));
  await succeed();
  assert.ok(shows('MQTTOnline'));

  await act(async () => {
    const [client] = app.mqttClients;
    client.connected = false;
    client.onConnectionLost({ errorCode: 8, errorMessage: 'lost' });
  });
  assert.ok(shows('MQTTOffline'));

  await connect();
  await succeed();
  assert.ok(shows('MQTTOnline'));
  await connect(); // the app returned from the background
  assert.ok(shows('MQTTOffline'));
  await succeed();

  await act(async () => screen.unmount());
  assert.equal(mqtt.isMqttConnected(), true); // leaving the screen keeps the connection
  assert.equal(app.mqttClients.length, 3);
  mqtt.disconnectMqtt();
});

test('Devices: shows the device list when only the live count fails', async () => {
  const { respond } = app;
  app.respond = async (method, url) => {
    if (url === '/active-count') throw OFFLINE;
    return respond.call(app, method, url);
  };
  await open(await load('app/connected-devices.tsx'));
  assert.ok(shows('Live devices--'));
  assert.ok(shows('There are currently no active devices.'));
});

test('Nutrition targets: a user without targets is sent to the profile form', async () => {
  app.error = failed(404);
  await open(await load('app/nutrition-targets.tsx'));
  assert.ok(shows('No nutrition targets yet.'));
  await press('Edit Profile');
  assert.deepEqual(app.routes, ['/edit-profile']);
});

test('Nutrition targets: a failed save keeps the values and the screen', async () => {
  await open(await load('app/nutrition-targets.tsx'));
  const calories = screen.root
    .findAllByType('TextInput')
    .find(({ props }) => props.accessibilityLabel === 'Daily Calories');
  await act(async () => calories.props.onChangeText('2300'));
  app.error = failed(500);
  await press('Save changes');
  assert.deepEqual(app.alerts, [
    ['Update failed', 'Gymmer is not available right now. Try again later.'],
  ]);
  assert.ok(hasInput('2300'));
  assert.deepEqual(app.routes, []);

  app.error = null;
  await press('Save changes');
  const saved = { ...TARGETS, calorie_target: 2300 };
  assert.deepEqual(app.requests.at(-1).slice(0, 3), ['patch', '/users/me/nutrition-target', saved]);
  assert.deepEqual(app.routes, ['back']);
});

test('Edit profile: a user without a profile gets the form', async () => {
  app.error = failed(404);
  await open(await load('app/edit-profile.tsx'));
  assert.ok(button('Save changes'));
});

test('Edit profile: explains rejected values', async () => {
  await open(await load('app/edit-profile.tsx'));
  app.error = failed(422);
  await press('Save changes');
  assert.match(app.alerts[0][1], /^Check your values\./);
});

for (const [name, file, messages] of [
  [
    'Login',
    'app/(auth)/login.tsx',
    { 401: /^Incorrect email or password/, 422: /^Enter a valid email/, 500: /not available/ },
  ],
  [
    'Register',
    'app/(auth)/register.tsx',
    { 409: /already exists/, 422: /^Use a username/, 500: /not available/ },
  ],
]) {
  test(`${name}: explains failures without raw server text`, async () => {
    await open(await load(file));
    for (const [status, message] of Object.entries(messages)) {
      app.error = failed(Number(status));
      await act(async () => screen.root.findByType('Pressable').props.onPress());
      assert.match(app.alerts.at(-1)[1], message);
    }
    app.error = OFFLINE;
    await act(async () => screen.root.findByType('Pressable').props.onPress());
    assert.match(app.alerts.at(-1)[1], /^Could not reach Gymmer/);
    assert.equal(JSON.stringify(app.alerts).includes('RAW_SERVER_TEXT'), false);
    assert.deepEqual(app.routes, []);
  });
}

test('Login: a successful login opens Nutrition', async () => {
  await open(await load('app/(auth)/login.tsx'));
  await act(async () => screen.root.findByType('Pressable').props.onPress());
  assert.deepEqual([app.routes, app.alerts], [['/(app)/nutrition'], []]);
});
