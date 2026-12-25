import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test, { afterEach, beforeEach } from 'node:test';

import ts from 'typescript';

// Runs the real Notifications screen. Only the native modules are replaced.
const root = new URL('../', import.meta.url);
const stubs = {
  'react-native': `
    export const View = 'View', Text = 'Text', ScrollView = 'ScrollView', Switch = 'Switch';
    export const Pressable = 'Pressable', TouchableOpacity = 'TouchableOpacity';
    export const Platform = { OS: 'android' };
    export const Alert = { alert: (title, text, buttons) => device.alerts.push({ title, buttons }) };
    export const Linking = { openSettings: () => { device.openedSettings = true; } };`,
  'react-native-safe-area-context': `export const SafeAreaView = 'SafeAreaView';`,
  'lucide-react-native': `const Icon = () => null; export { Icon as ArrowLeft, Icon as Clock };`,
  'expo-router': `export const router = { back() { device.wentBack = true; } };`,
  '@react-native-community/datetimepicker': `export default 'DateTimePicker';`,
  '@react-native-async-storage/async-storage': `
    export default {
      getItem: async (key) => device.storage[key] ?? null,
      setItem: async (key, value) => {
        if (device.storageFails) throw new Error('disk full');
        device.storage[key] = value;
      },
    };`,
  'expo-notifications': `
    let nextId = 0;
    export const SchedulableTriggerInputTypes = { CALENDAR: 'calendar', DAILY: 'daily' };
    export const AndroidImportance = { NONE: 2, HIGH: 6 };
    export const setNotificationChannelAsync = async (id, channel) => {
      device.channels[id] ??= channel; // Android keeps the importance the user chose
    };
    export const getNotificationChannelAsync = async (id) => device.channels[id] ?? null;
    export const getPermissionsAsync = async () => ({ granted: device.granted });
    export const requestPermissionsAsync = async () => {
      device.permissionRequests.push(Object.keys(device.channels));
      device.granted ||= device.grantsOnRequest;
      return { granted: device.granted };
    };
    export const getAllScheduledNotificationsAsync = async () => [...device.scheduled];
    export const scheduleNotificationAsync = async ({ content, trigger }) => {
      if (trigger.type !== 'daily') throw new Error('Trigger of type ' + trigger.type + ' is not supported on Android.');
      if (content.title === device.failsFor) throw new Error('scheduling failed');
      const identifier = String(nextId++);
      device.scheduled.push({ identifier, content, trigger });
      return identifier;
    };
    export const cancelScheduledNotificationAsync = async (id) => {
      device.scheduled = device.scheduled.filter(({ identifier }) => identifier !== id);
    };`,
};

registerHooks({
  resolve(specifier, context, next) {
    if (stubs[specifier]) {
      return {
        url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`,
        shortCircuit: true,
      };
    }
    // Imports such as 'lib/reminders' start at the project folder and omit the extension.
    for (const extension of ['.ts', '.tsx']) {
      const url = new URL(specifier + extension, root);
      if (url.protocol === 'file:' && existsSync(url)) return { url: url.href, shortCircuit: true };
    }
    return next(specifier, context);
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
const { default: NotificationsScreen } = await import(new URL('app/notifications.tsx', root));

const EAT = 'Gymmer: Time to Eat!';
const MOVE = 'Gymmer: Time to Move!';
const NUTRITION = 0;
const ACTIVITY = 1;

let screen;
let device; // the state of the replaced native modules

beforeEach((t) => {
  t.mock.method(console, 'error', () => {});
  device = globalThis.device = {
    alerts: [],
    channels: {},
    failsFor: null,
    granted: false,
    grantsOnRequest: true,
    permissionRequests: [],
    scheduled: [],
    storage: {},
    storageFails: false,
  };
});

afterEach(() => act(async () => screen.unmount()));

const open = () =>
  act(async () => {
    screen = create(createElement(NotificationsScreen));
  });
const textOf = (node) =>
  typeof node === 'string' ? node : node.children.map((child) => textOf(child)).join('');
const shows = (text) => textOf(screen.root).includes(text);
const switches = () => screen.root.findAllByType('Switch').map((node) => node.props.value);
const toggle = (index, value) =>
  act(async () => screen.root.findAllByType('Switch')[index].props.onValueChange(value));
const saveButton = () => screen.root.findByType('Pressable');
const save = () => act(async () => saveButton().props.onPress());
const scheduled = () =>
  device.scheduled.map(({ content, trigger }) => [content.title, trigger.hour, trigger.minute]);

async function setTime(index, hour, minute) {
  // The first touchable is the back button. The others open the time picker.
  await act(async () => screen.root.findAllByType('TouchableOpacity')[index + 1].props.onPress());
  const date = new Date(2026, 0, 1, hour, minute);
  await act(async () => screen.root.findByType('DateTimePicker').props.onChange({}, date));
}

async function saveNutritionAt(hour, minute) {
  await open();
  await toggle(NUTRITION, true);
  await setTime(NUTRITION, hour, minute);
  await save();
}

test('shows no reminder as enabled before the user saves one', async () => {
  await open();
  assert.deepEqual(switches(), [false, false]);
  assert.deepEqual(device.permissionRequests, []);
});

test('schedules a daily reminder for each enabled type at the chosen time', async () => {
  await open();
  await toggle(NUTRITION, true);
  await toggle(ACTIVITY, true);
  await setTime(NUTRITION, 8, 30);
  await setTime(ACTIVITY, 18, 5);
  await save();

  assert.deepEqual(scheduled(), [
    [EAT, 8, 30],
    [MOVE, 18, 5],
  ]);
  assert.ok(device.scheduled.every(({ trigger }) => trigger.channelId in device.channels));
  // Android 13 needs the channel before the permission dialog.
  assert.deepEqual(device.permissionRequests, [['default']]);
  assert.equal(device.alerts[0].title, 'Saved');
  assert.ok(device.wentBack);

  await open();
  assert.deepEqual(switches(), [true, true]);
});

test('replaces the previous reminder and removes a disabled one', async () => {
  await saveNutritionAt(8, 30);
  await saveNutritionAt(9, 0);
  assert.deepEqual(scheduled(), [[EAT, 9, 0]]);

  await open();
  await toggle(NUTRITION, false);
  await save();
  assert.deepEqual(scheduled(), []);
  assert.equal(device.permissionRequests.length, 2); // turning off needs no permission
});

test('does not enable reminders without the permission', async () => {
  device.grantsOnRequest = false;
  await saveNutritionAt(8, 30);

  assert.deepEqual(scheduled(), []);
  assert.deepEqual(device.storage, {});
  assert.deepEqual(switches(), [false, false]);
  assert.ok(shows('notifications are blocked'));
  assert.ok(!device.wentBack);
  assert.deepEqual(
    device.alerts.map(({ title }) => title),
    ['Notifications Blocked']
  );
  device.alerts[0].buttons.find(({ text }) => text === 'Open Settings').onPress();
  assert.ok(device.openedSettings);
});

test('does not enable reminders when the Android channel is blocked', async () => {
  device.channels.default = { importance: 2 };
  await saveNutritionAt(8, 30);

  assert.deepEqual(scheduled(), []);
  assert.deepEqual(switches(), [false, false]);
});

for (const [name, fail] of [
  ['one reminder cannot be scheduled', () => (device.failsFor = MOVE)],
  ['the settings cannot be saved', () => (device.storageFails = true)],
]) {
  test(`keeps the previous reminders when ${name}`, async () => {
    await saveNutritionAt(8, 30);
    const { storage } = structuredClone({ storage: device.storage });
    device.alerts = [];
    device.wentBack = false;

    await open();
    fail();
    await setTime(NUTRITION, 10, 0);
    await toggle(ACTIVITY, true);
    await save();

    assert.deepEqual(scheduled(), [[EAT, 8, 30]]);
    assert.deepEqual(device.storage, storage);
    assert.deepEqual(switches(), [true, false]);
    assert.ok(shows('could not be updated'));
    assert.deepEqual(device.alerts, []);
    assert.ok(!device.wentBack);
    assert.ok(!saveButton().props.disabled); // the user can try again
  });
}

test('shows saved reminders that are not scheduled or not allowed as off', async () => {
  // Earlier versions saved the settings although Android rejected the reminder.
  device.granted = true;
  device.storage.notif_settings = JSON.stringify({ isEnabled: { nutrition: true } });
  await open();
  assert.deepEqual(switches(), [false, false]);
  assert.ok(shows('are not active'));

  await saveNutritionAt(8, 30);
  device.granted = false; // turned off in the phone settings
  await open();
  assert.deepEqual(switches(), [false, false]);
  assert.ok(shows('are not active'));
});

test('recovers from unreadable settings', async () => {
  device.storage.notif_settings = '{broken';
  await open();
  assert.deepEqual(switches(), [false, false]);
  assert.ok(shows('could not be loaded'));

  await toggle(NUTRITION, true);
  await setTime(NUTRITION, 7, 0);
  await save();
  assert.deepEqual(scheduled(), [[EAT, 7, 0]]);
});

test('schedules once when the user taps save twice', async () => {
  await open();
  await toggle(NUTRITION, true);
  const { onPress } = saveButton().props;
  await act(async () => Promise.all([onPress(), onPress()]));
  assert.equal(device.scheduled.length, 1);
});
