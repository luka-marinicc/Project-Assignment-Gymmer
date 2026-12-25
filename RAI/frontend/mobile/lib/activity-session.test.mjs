import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import ts from 'typescript';

// Runs the real activity screen and location tracker. Only native modules, UI and network are replaced.
const component = (name) => `export default '${name}';`;
const stubs = {
  'react-native': `
    export const Alert = { alert: (title, message, buttons) => {
      globalThis.alerts.push(title);
      globalThis.alertButtons = buttons;
    } };
    export const AppState = { addEventListener: () => ({ remove() {} }) };
    export const Linking = { openURL: async (url) => globalThis.openedUrls.push(url) };
    export const Platform = { OS: 'android' };
    export const ScrollView = 'ScrollView', Text = 'Text', View = 'View';`,
  'react-native-safe-area-context': `export const SafeAreaView = 'SafeAreaView';`,
  'react-native-maps': `${component('MapView')} export const Marker = 'Marker', Polyline = 'Polyline';`,
  'lucide-react-native': `export const Activity = 'i', MapPinned = 'i', Radio = 'i', Smartphone = 'i', Footprints = 'i';`,
  'components/cards/DashboardSectionCard': component('SectionCard'),
  'components/cards/DashboardStatCard': component('StatCard'),
  'components/cards/RoutePreviewCard': component('RoutePreviewCard'),
  'components/ui/PrimaryButton': component('PrimaryButton'),
  'constants/theme': `export const layout = {};`,
  './_layout': `export const useGlobalData = () => ({ userId: 'u1', deviceId: 'd1' });`,
  './mqtt': `export const sendLocationUpdate = () => {};`,
  'lib/ar-route': `export const openRouteInAr = async () => {};`,
  'lib/route-import': `export const importRoute = async () => null;`,
  'lib/step-counter': `
    import { useState } from 'react';
    export function useStepCounter() {
      const [steps, setSteps] = useState(0);
      globalThis.walk = (count) => setSteps((prev) => prev + count);
      return steps;
    }`,
  './auth': `export const getAuthToken = async () => 'token';`,
  axios: `export default {
    get: async (url) => ({ data: await globalThis.http('GET', url) }),
    post: async (url, body) => ({ data: await globalThis.http('POST', url, body) }),
  };`,
  '@react-native-async-storage/async-storage': `export default {
    getItem: async (key) => globalThis.storage[key] ?? null,
    setItem: async (key, value) => { globalThis.storage[key] = value; },
    removeItem: async (key) => { delete globalThis.storage[key]; },
  };`,
  'expo-location': `
    export const Accuracy = { High: 4 };
    export const requestForegroundPermissionsAsync = async () => ({ status: 'granted' });
    export const getCurrentPositionAsync = async () => ({ coords: { latitude: 0, longitude: 0 } });
    export const watchPositionAsync = (options, callback) => globalThis.watchPosition(callback);`,
};
// A new number gives the app modules fresh state, like a restarted app.
let launch = 0;
registerHooks({
  resolve(specifier, context, next) {
    if (stubs[specifier]) {
      // Relative to this file, so that a stub can import react.
      const url = new URL(`./stub.mjs?${encodeURIComponent(specifier)}`, import.meta.url).href;
      return { url, shortCircuit: true };
    }
    const module = specifier.match(/^(?:lib|\.)\/(location-tracker|activity|pending-workout)$/);
    if (module)
      return next(`./${module[1]}.ts?${launch}`, { ...context, parentURL: import.meta.url });
    return next(specifier, context);
  },
  load(url, context, next) {
    const stub = url.split('/stub.mjs?')[1];
    if (stub) {
      return { format: 'module', source: stubs[decodeURIComponent(stub)], shortCircuit: true };
    }
    if (!url.includes('.tsx')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
process.env.EXPO_PUBLIC_API_URL = 'http://api';

const PENDING_KEY = '@gymmer_pending_workout_u1';
const TODAY = '2026-01-05';

// Same contract as the backend: history lists days up to the server's today, POST replaces totals.
function backend(method, url, body) {
  if (method === 'POST') {
    const { date, ...totals } = body;
    posts.push(body);
    days[date ?? TODAY] = totals;
    return { ...totals, date };
  }
  const empty = { steps: 0, distance_meters: 0, active_minutes: 0 };
  if (!url.endsWith('/history')) return { ...(days[serverToday] ?? empty), date: serverToday };
  return {
    points: ['2026-01-04', '2026-01-05', '2026-01-06']
      .filter((date) => date <= serverToday)
      .map((date) => ({ ...(days[date] ?? empty), date })),
  };
}
const offline = () => {
  throw new Error('Network Error');
};
const failPosts = (method, ...args) => (method === 'POST' ? offline() : backend(method, ...args));
const loseResponse = (method, ...args) => {
  const response = backend(method, ...args);
  return method === 'POST' ? offline() : response;
};

const ROUTE_KEY = '@gymmer_route_coords_u1';
const STEP = 0.001; // degrees of latitude, 111 m in the app's distance formula

async function openScreen(t, savedRoute = []) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date(2026, 0, 5, 12) });
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const watchers = new Set();
  Object.assign(globalThis, {
    alerts: [],
    openedUrls: [],
    days: { [TODAY]: { steps: 1000, distance_meters: 500, active_minutes: 10 } },
    serverToday: TODAY,
    posts: [],
    http: backend,
    storage: {
      [ROUTE_KEY]: JSON.stringify(savedRoute),
      '@gymmer_route_date_u1': new Date().toDateString(),
    },
    watchPosition: async (callback) => {
      watchers.add(callback);
      return { remove: () => watchers.delete(callback) };
    },
  });

  let screen;
  async function launchApp() {
    const { default: ActivityScreen } = await import(`../app/(app)/activity.tsx?${++launch}`);
    await act(async () => {
      screen = create(createElement(ActivityScreen));
    });
    await act(async () => t.mock.timers.tick(2000));
  }
  await launchApp();
  t.after(() => act(async () => screen.unmount()));

  return {
    watchers,
    restart: async () => {
      await act(async () => screen.unmount());
      await launchApp();
    },
    answer: (text) =>
      act(async () => {
        await alertButtons.find((button) => button.text === text).onPress();
      }),
    text: () =>
      screen.root
        .findAllByType('Text')
        .map((node) => [node.props.children].flat().join(''))
        .join('\n'),
    button: (title) => screen.root.findByProps({ title }).props.onPress,
    has: (title) => screen.root.findAllByProps({ title }).length > 0,
    press: (title) =>
      act(async () => {
        await screen.root.findByProps({ title }).props.onPress();
      }),
    moveTo: (...latitudes) =>
      act(async () => {
        for (const latitude of latitudes) {
          watchers.forEach((callback) => callback({ coords: { latitude, longitude: 15 } }));
        }
      }),
    spend: (minutes, steps) =>
      act(async () => {
        t.mock.timers.tick(minutes * 60000);
        globalThis.walk(steps);
      }),
    drawnRoute: () =>
      screen.root
        .findAllByType('Polyline')
        .flatMap((line) => line.props.coordinates.map((c) => c.latitude)),
  };
}

function assertTotals(steps, distance, minutes, date = TODAY) {
  const server = days[date];
  assert.equal(server.steps, steps);
  assert.ok(
    Math.abs(server.distance_meters - distance) < 0.01,
    `${server.distance_meters} m, expected ${distance} m`
  );
  assert.equal(server.active_minutes, minutes);
}

test('adds only its own distance, minutes and steps for each of two consecutive workouts', async (t) => {
  const app = await openScreen(t);

  await app.press('Start Activity');
  await app.moveTo(46, 46 + STEP, 46 + 2 * STEP);
  await app.spend(10, 100);
  await app.press('Stop Activity');
  assertTotals(1100, 500 + 222, 20);

  // The second workout starts 5.5 km away. Neither the first route nor the gap may count.
  await app.press('Start Activity');
  assert.deepEqual(app.drawnRoute(), []);
  await app.moveTo(46.05, 46.05 + STEP);
  assert.deepEqual(app.drawnRoute(), [46.05, 46.05 + STEP]);
  assert.equal(JSON.parse(storage[ROUTE_KEY]).length, 2);
  await app.spend(5, 50);
  await app.press('Stop Activity');
  assertTotals(1150, 500 + 222 + 111, 25);
  assert.equal(app.watchers.size, 0);
});

test('does not count a route restored after an app restart', async (t) => {
  const app = await openScreen(
    t,
    [46, 46 + STEP].map((latitude) => ({ latitude, longitude: 15 }))
  );
  assert.equal(app.drawnRoute().length, 2);

  await app.press('Start Activity');
  await app.moveTo(46.05, 46.05 + STEP);
  await app.press('Stop Activity');
  assertTotals(1000, 500 + 111, 10);
});

test('removes a GPS watcher that becomes ready after its workout was stopped', async (t) => {
  const app = await openScreen(t);
  const { watchPosition } = globalThis;
  let ready;
  globalThis.watchPosition = async (callback) => {
    await new Promise((resolve) => (ready = resolve));
    return watchPosition(callback);
  };
  await app.press('Start Activity');
  await app.press('Stop Activity');
  await act(async () => ready());
  assert.equal(app.watchers.size, 0);

  globalThis.watchPosition = watchPosition;
  await app.press('Start Activity');
  await app.moveTo(46, 46 + STEP);
  await app.press('Stop Activity');
  assertTotals(1000, 500 + 111, 10);
});

test('opens GymmerAR only when no activity is in progress', async (t) => {
  const app = await openScreen(t);
  const arButton = 'AR Workout';
  await app.press('Start Activity');
  await app.press(arButton);
  assert.deepEqual([alerts, openedUrls], [['Activity in progress'], []]);
  await app.press('Stop Activity');
  await app.press(arButton);
  assert.deepEqual(openedUrls, ['gymmerar://workout']);
});

async function completeWorkout(app) {
  await app.press('Start Activity');
  await app.moveTo(46, 46 + STEP, 46 + 2 * STEP);
  await app.spend(10, 100);
  await app.press('Stop Activity');
}

test('shows Saving, then Saved, and posts once for repeated taps', async (t) => {
  const app = await openScreen(t);
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  globalThis.http = async (method, ...args) => {
    if (method === 'POST') await gate;
    return backend(method, ...args);
  };
  await app.press('Start Activity');
  await app.moveTo(46, 46 + 2 * STEP);
  await app.spend(10, 100);
  let stops;
  await act(async () => {
    const stop = app.button('Stop Activity');
    stops = [stop(), stop()];
  });
  assert.match(app.text(), /Saving: 2026-01-05, 222 m, 10 min/);
  assert.match(app.text(), /1100 steps today/);
  assert.ok(storage[PENDING_KEY]);

  await app.press('Start Activity');
  assert.deepEqual(alerts, ['Saving workout']);

  // Steps taken while saving stay for the next save.
  await app.spend(0, 7);
  await act(async () => {
    release();
    await Promise.all(stops);
  });
  assert.match(app.text(), /Saved: /);
  assert.match(app.text(), /1107 steps today/);
  assert.equal(posts.length, 1);
  assertTotals(1100, 722, 20);
  assert.equal(storage[PENDING_KEY], undefined);
});

test('keeps a workout that failed offline and saves it after an app restart', async (t) => {
  const app = await openScreen(t);
  await app.press('Start Activity');
  await app.moveTo(46, 46 + 2 * STEP);
  await app.spend(10, 100);
  globalThis.http = offline;
  await app.press('Stop Activity');
  assert.match(app.text(), /Not saved: /);
  await app.press('Retry');
  assert.match(app.text(), /Not saved: /);

  globalThis.http = backend;
  await app.restart();
  assert.match(app.text(), /Not saved: 2026-01-05, 222 m, 10 min/);
  assert.match(app.text(), /1100 steps today/);
  assert.equal(posts.length, 0);

  // Another client added a workout in the meantime.
  days[TODAY] = { steps: 1000, distance_meters: 800, active_minutes: 15 };
  await app.press('Retry');
  assert.match(app.text(), /Saved: /);
  assertTotals(1100, 1022, 25);
  assert.ok(!app.has('Retry'));

  await app.restart();
  assert.doesNotMatch(app.text(), /aved: /);
});

test('retries a POST that never reached the server', async (t) => {
  const app = await openScreen(t);
  globalThis.http = failPosts;
  await completeWorkout(app);
  globalThis.http = backend;
  await app.press('Retry');
  assert.deepEqual(alerts, ['Was this workout saved?']);
  await app.answer('No, add it');
  assertTotals(1100, 722, 20);
});

test('does not add a workout again when only the response was lost', async (t) => {
  const app = await openScreen(t);
  globalThis.http = loseResponse;
  await completeWorkout(app);
  assert.match(app.text(), /Not saved: /);
  globalThis.http = backend;
  await app.restart();
  assert.match(app.text(), /1100 steps today/);
  await app.press('Retry');
  assert.match(app.text(), /Saved: /);
  assert.equal(posts.length, 1);
  assertTotals(1100, 722, 20);
});

test('does not add a saved workout again when other totals became lower and higher', async (t) => {
  const app = await openScreen(t);
  globalThis.http = loseResponse;
  await completeWorkout(app);
  assertTotals(1100, 722, 20);
  globalThis.http = backend;
  // Another client lowered the steps and added its own distance and minutes.
  days[TODAY] = { steps: 1050, distance_meters: 1722, active_minutes: 40 };
  await app.press('Retry');
  assert.equal(posts.length, 1);
  assertTotals(1050, 1722, 40);
  assert.deepEqual(alerts, ['Was this workout saved?']);
  assert.match(app.text(), /Not saved: /);
  assert.ok(storage[PENDING_KEY]);
});

test('asks when the totals do not show whether the lost attempt is included', async (t) => {
  for (const [answer, expected] of [
    ['Yes, included', [1100, 1722, 40]],
    ['No, add it', [1200, 1944, 50]],
  ]) {
    await t.test(answer, async (t) => {
      const app = await openScreen(t);
      globalThis.http = loseResponse;
      await completeWorkout(app);
      globalThis.http = backend;
      days[TODAY] = { steps: 1100, distance_meters: 1722, active_minutes: 40 };
      await app.press('Retry');
      assert.deepEqual(alerts, ['Was this workout saved?']);
      assert.match(app.text(), /Not saved: /);
      assert.equal(posts.length, 1);
      await app.answer(answer);
      assert.match(app.text(), /Saved: /);
      assertTotals(...expected);
      assert.equal(storage[PENDING_KEY], undefined);
    });
  }
});

test('starts another session only after the pending workout is saved or discarded', async (t) => {
  const app = await openScreen(t);
  globalThis.http = failPosts;
  await completeWorkout(app);
  await app.press('Start Activity');
  assert.deepEqual(alerts, ['Last workout not saved']);
  assert.equal(app.watchers.size, 0);
  assert.ok(storage[PENDING_KEY]);

  await app.answer('Discard and start');
  assert.equal(app.watchers.size, 1);
  assert.equal(storage[PENDING_KEY], undefined);
});

test('saves to the day of the workout, and never guesses the totals of an unknown day', async (t) => {
  const app = await openScreen(t);
  globalThis.http = offline;
  await completeWorkout(app);

  globalThis.http = backend;
  serverToday = '2026-01-04';
  await app.press('Retry');
  assert.match(app.text(), /Not saved: /);
  assert.equal(posts.length, 0);

  serverToday = '2026-01-06';
  days['2026-01-06'] = { steps: 5, distance_meters: 6, active_minutes: 7 };
  await app.press('Retry');
  assertTotals(1100, 722, 20);
  assertTotals(5, 6, 7, '2026-01-06');
});

test('does not show or save the pending workout of another user', async (t) => {
  const app = await openScreen(t);
  storage['@gymmer_pending_workout_u2'] = JSON.stringify({
    date: TODAY,
    steps: 1,
    distanceMeters: 1,
    activeMinutes: 1,
  });
  await app.restart();
  assert.ok(!app.has('Retry'));
  await completeWorkout(app);
  assertTotals(1100, 722, 20);
  assert.ok(storage['@gymmer_pending_workout_u2']);
});
