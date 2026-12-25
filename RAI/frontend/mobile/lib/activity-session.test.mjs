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
    export const AppState = {
      addEventListener: (type, listener) => {
        globalThis.appStateListeners.add(listener);
        return { remove: () => globalThis.appStateListeners.delete(listener) };
      },
    };
    export const Linking = { openURL: async (url) => globalThis.openedUrls.push(url) };
    export const Platform = { OS: 'android' };
    export const ScrollView = 'ScrollView', Text = 'Text', View = 'View';
    export const TouchableOpacity = 'TouchableOpacity';`,
  'expo-router': `export const router = { push: (path) => globalThis.openedUrls.push(path) };`,
  'react-native-safe-area-context': `export const SafeAreaView = 'SafeAreaView';`,
  'react-native-maps': `${component('MapView')} export const Marker = 'Marker', Polyline = 'Polyline';`,
  'lucide-react-native': `export const ChevronRight = 'i', Footprints = 'i', MapPinned = 'i', Smartphone = 'i';`,
  'components/cards/DashboardSectionCard': component('SectionCard'),
  'components/cards/RoutePreviewCard': component('RoutePreviewCard'),
  'components/ui/PrimaryButton': component('PrimaryButton'),
  'constants/theme': `export const colors = {}, layout = {};`,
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
    export const getForegroundPermissionsAsync = async () => ({ status: globalThis.permission });
    export const requestForegroundPermissionsAsync = getForegroundPermissionsAsync;
    export const hasServicesEnabledAsync = async () => globalThis.servicesEnabled;
    export const getCurrentPositionAsync = () => globalThis.getPosition();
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

async function openScreen(t, savedRoute = [], overrides = {}) {
  t.mock.timers.enable({
    apis: ['setTimeout', 'setInterval', 'Date'],
    now: new Date(2026, 0, 5, 12),
  });
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const watchers = new Set();
  Object.assign(globalThis, {
    permission: 'granted',
    servicesEnabled: true,
    getPosition: async () => {
      if (permission !== 'granted' || !servicesEnabled) throw new Error('Location unavailable');
      return { coords: { latitude: 0, longitude: 0 } };
    },
    appStateListeners: new Set(),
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
      if (!servicesEnabled) throw new Error('Location services are disabled');
      watchers.add(callback);
      return { remove: () => watchers.delete(callback) };
    },
    ...overrides,
  });

  let screen;
  async function mountScreen() {
    const { default: ActivityScreen } = await import(`../app/(app)/activity.tsx?${launch}`);
    await act(async () => {
      screen = create(createElement(ActivityScreen));
    });
    await act(async () => t.mock.timers.tick(2000));
  }
  launch++;
  await mountScreen();
  t.after(() => act(async () => screen.unmount()));

  return {
    watchers,
    restart: async () => {
      await act(async () => screen.unmount());
      launch++;
      await mountScreen();
    },
    // The same app process shows a new screen, as after a logout and login.
    reopen: async () => {
      await act(async () => screen.unmount());
      await mountScreen();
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
    resume: () =>
      act(async () => {
        await Promise.all([...appStateListeners].map((listener) => listener('active')));
      }),
    links: () => screen.root.findAllByProps({ accessibilityRole: 'link' }),
    unmount: () => act(async () => screen.unmount()),
    button: (title) => screen.root.findByProps({ title }).props.onPress,
    variant: (title) => screen.root.findByProps({ title }).props.variant,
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
  await app.press('Finish Activity');
  assertTotals(1100, 500 + 222, 20);

  // The second workout starts 5.5 km away. Neither the first route nor the gap may count.
  await app.press('Start Activity');
  assert.deepEqual(app.drawnRoute(), []);
  await app.moveTo(46.05, 46.05 + STEP);
  assert.deepEqual(app.drawnRoute(), [46.05, 46.05 + STEP]);
  assert.equal(JSON.parse(storage[ROUTE_KEY]).length, 2);
  await app.spend(5, 50);
  await app.press('Finish Activity');
  assertTotals(1150, 500 + 222 + 111, 25);
  assert.equal(app.watchers.size, 0);
});

test('shows live time, distance and average pace that match the saved workout', async (t) => {
  const app = await openScreen(t);
  assert.doesNotMatch(app.text(), /Avg min\/km/);

  await app.press('Start Activity');
  assert.match(app.text(), /0:00\nTime\n0\.00\nKilometres\n--\nAvg min\/km/);
  await app.spend(1 / 60, 0);
  assert.match(app.text(), /0:01\nTime\n0\.00\nKilometres\n--\n/);
  await app.spend(1 / 60, 0);
  assert.match(app.text(), /0:02\nTime/);

  await app.moveTo(46);
  assert.match(app.text(), /0\.00\nKilometres\n--\n/); // one position is not a distance yet
  await app.moveTo(46 + STEP, 46 + 2 * STEP);
  await app.spend(10 - 2 / 60, 0);
  assert.match(app.text(), /10:00\nTime\n0\.22\nKilometres\n45:03\nAvg min\/km/);
  assert.match(app.text(), /0\.50 km\n10 active min/); // the daily totals stay separate
  assert.equal(app.variant('Finish Activity'), 'danger');

  await app.press('Finish Activity');
  assertTotals(1000, 500 + 222, 20);
  assert.doesNotMatch(app.text(), /Avg min\/km/);
  assert.equal(app.variant('Start Activity'), 'primary');

  await app.spend(3, 0);
  await app.press('Start Activity');
  assert.match(app.text(), /0:00\nTime\n0\.00\nKilometres\n--\n/);
  await app.spend(65, 0);
  assert.match(app.text(), /1:05:00\nTime/);
});

test('runs the workout timer only while tracking', async (t) => {
  const app = await openScreen(t);
  const { setInterval, clearInterval } = globalThis;
  const running = new Set();
  globalThis.setInterval = (...args) => {
    const timer = setInterval(...args);
    running.add(timer);
    return timer;
  };
  globalThis.clearInterval = (timer) => {
    running.delete(timer);
    clearInterval(timer);
  };
  t.after(() => Object.assign(globalThis, { setInterval, clearInterval }));

  const { watchPosition } = globalThis;
  let ready;
  globalThis.watchPosition = async (callback) => {
    await new Promise((resolve) => (ready = resolve));
    return watchPosition(callback);
  };
  await app.press('Start Activity');
  assert.doesNotMatch(app.text(), /Avg min\/km/);
  await app.press('Cancel Start');
  await act(async () => ready());
  assert.equal(running.size, 0);

  globalThis.watchPosition = watchPosition;
  await app.press('Start Activity');
  await app.spend(1, 0);
  await app.moveTo(46, 46 + STEP);
  assert.equal(running.size, 1); // renders do not add timers
  await app.press('Finish Activity');
  assert.equal(running.size, 0);

  await app.press('Start Activity');
  assert.equal(running.size, 1);
  await app.unmount();
  assert.equal(running.size, 0);
});

test('does not count a route restored after an app restart', async (t) => {
  const app = await openScreen(
    t,
    [46, 46 + STEP].map((latitude) => ({ latitude, longitude: 15 }))
  );
  assert.equal(app.drawnRoute().length, 2);

  await app.press('Start Activity');
  await app.moveTo(46.05, 46.05 + STEP);
  await app.press('Finish Activity');
  assertTotals(1000, 500 + 111, 10);
});

test('cancels a start, and removes its GPS watcher when that becomes ready later', async (t) => {
  const app = await openScreen(t);
  const { watchPosition } = globalThis;
  let ready;
  globalThis.watchPosition = async (callback) => {
    await new Promise((resolve) => (ready = resolve));
    return watchPosition(callback);
  };
  await app.press('Start Activity');
  assert.match(app.text(), /Starting workout/);
  await app.spend(3, 0);
  await app.press('Cancel Start');
  assert.match(app.text(), /Ready to start/);
  await act(async () => ready());
  assert.equal(app.watchers.size, 0);
  assert.match(app.text(), /Ready to start/);
  assert.equal(posts.length, 0);
  assert.equal(storage[PENDING_KEY], undefined);

  globalThis.watchPosition = watchPosition;
  await app.press('Start Activity');
  await app.moveTo(46, 46 + STEP);
  await app.press('Finish Activity');
  assertTotals(1000, 500 + 111, 10);
});

test('opens GymmerAR only when no activity is in progress', async (t) => {
  const app = await openScreen(t);
  const arButton = 'AR Workout';
  await app.press('Start Activity');
  await app.press(arButton);
  assert.deepEqual([alerts, openedUrls], [['Activity in progress'], []]);
  await app.press('Finish Activity');
  await app.press(arButton);
  assert.deepEqual(openedUrls, ['gymmerar://workout']);
});

async function completeWorkout(app) {
  await app.press('Start Activity');
  await app.moveTo(46, 46 + STEP, 46 + 2 * STEP);
  await app.spend(10, 100);
  await app.press('Finish Activity');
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
    const stop = app.button('Finish Activity');
    stops = [stop(), stop()];
  });
  assert.match(app.text(), /Saving: 2026-01-05, 222 m, 10 min/);
  assert.match(app.text(), /1100 steps today/);
  assert.match(app.text(), /0\.72 km\n20 active min/);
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
  await app.press('Finish Activity');
  assert.match(app.text(), /Not saved: /);
  await app.press('Retry');
  assert.match(app.text(), /Not saved: /);

  globalThis.http = backend;
  await app.restart();
  assert.match(app.text(), /Not saved: 2026-01-05, 222 m, 10 min/);
  assert.match(app.text(), /1100 steps today/);
  assert.match(app.text(), /0\.72 km\n20 active min/);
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
  assert.match(app.text(), /0\.72 km\n20 active min/);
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

test('explains denied permission, links to the permissions screen and recovers', async (t) => {
  const app = await openScreen(t, [], { permission: 'denied' });
  assert.match(app.text(), /GPS: No access/);
  await app.press('Start Activity');
  assert.match(app.text(), /Location access denied/);
  assert.doesNotMatch(app.text(), /Searching for GPS/);
  assert.match(app.text(), /Ready to start/);
  assert.equal(app.watchers.size, 0);
  assert.equal(posts.length, 0);
  await app.press('Location Permissions');
  assert.deepEqual(openedUrls, ['/permissions']);

  await app.resume();
  assert.match(app.text(), /GPS: No access/);
  permission = 'granted';
  await app.resume();
  assert.match(app.text(), /GPS: Signal OK/);
  assert.ok(!app.has('Location Permissions'));
  await completeWorkout(app);
  assertTotals(1100, 722, 20);
});

test('explains disabled location services and recovers', async (t) => {
  // iOS reports the permission as denied too while the services are off.
  const app = await openScreen(t, [], { servicesEnabled: false, permission: 'denied' });
  assert.match(app.text(), /GPS: Turned off/);
  permission = 'granted';
  await app.press('Start Activity');
  assert.match(app.text(), /GPS: Turned off/);
  assert.match(app.text(), /Location services are off/);
  assert.match(app.text(), /Ready to start/);
  assert.ok(!app.has('Location Permissions'));

  servicesEnabled = true;
  await completeWorkout(app);
  assertTotals(1100, 722, 20);
});

test('recovers from a watcher that fails to start, and times only the successful start', async (t) => {
  const app = await openScreen(t);
  const { watchPosition } = globalThis;
  globalThis.watchPosition = async () => {
    throw new Error('Play services error');
  };
  await app.press('Start Activity');
  assert.match(app.text(), /GPS: Unavailable/);
  assert.match(app.text(), /Ready to start/);
  assert.equal(posts.length, 0);
  assert.equal(storage[PENDING_KEY], undefined);

  let ready;
  globalThis.watchPosition = async (callback) => {
    await new Promise((resolve) => (ready = resolve));
    return watchPosition(callback);
  };
  await app.spend(30, 0);
  await app.press('Start Activity');
  await app.spend(5, 0);
  await act(async () => ready());
  assert.match(app.text(), /Workout in progress/);
  assert.match(app.text(), /GPS: Searching/);
  await app.moveTo(46, 46 + STEP);
  assert.match(app.text(), /GPS: Signal OK/);
  await app.spend(10, 0);
  await app.press('Finish Activity');
  assertTotals(1000, 611, 20);
});

test('keeps the pending workout when the start that would discard it fails', async (t) => {
  const app = await openScreen(t);
  globalThis.http = failPosts;
  await completeWorkout(app);
  permission = 'denied';
  await app.press('Start Activity');
  await app.answer('Discard and start');
  assert.ok(storage[PENDING_KEY]);
  assert.match(app.text(), /Not saved: /);
  assert.ok(app.has('Retry'));
});

test('shows that GPS is searching until the first position', async (t) => {
  const app = await openScreen(t, [], { getPosition: () => new Promise(() => {}) });
  assert.match(app.text(), /GPS: Searching/);
  assert.match(app.text(), /Searching for GPS signal/);
});

test('links once to Connected Devices and shows no technical diagnostics', async (t) => {
  const app = await openScreen(t);
  assert.doesNotMatch(app.text(), /MQTT|User ID|u1|Diagnostics/);
  assert.equal(app.links().length, 1);
  await act(async () => app.links()[0].props.onPress());
  assert.deepEqual(openedUrls, ['/connected-devices']);
});

test('stops GPS updates when the screen is closed', async (t) => {
  const app = await openScreen(t);
  await app.press('Start Activity');
  assert.equal(app.watchers.size, 1);
  await app.unmount();
  assert.equal(app.watchers.size, 0);
});

test('completes the whole lifecycle without losing or repeating a workout', async (t) => {
  const app = await openScreen(t, [], { servicesEnabled: false });
  await app.press('Start Activity');
  assert.match(app.text(), /Ready to start/);
  await app.press('AR Workout'); // a failed start does not block AR
  assert.deepEqual([openedUrls, alerts], [['gymmerar://workout'], []]);
  servicesEnabled = true;
  await app.resume();
  assert.equal(app.watchers.size, 0); // coming back does not start tracking

  // Switching tabs or apps keeps the screen mounted, so the workout goes on.
  await app.press('Start Activity');
  await app.moveTo(46, 46 + STEP);
  await app.spend(4, 40);
  await app.resume();
  assert.equal(app.watchers.size, 1);
  await app.moveTo(46 + 2 * STEP);
  await app.spend(6, 60);
  assert.match(app.text(), /1100 steps today/);
  assert.match(app.text(), /0\.50 km\n10 active min/); // a running workout is not counted yet
  await app.press('AR Workout');
  assert.deepEqual([openedUrls.length, alerts], [1, ['Activity in progress']]);
  globalThis.http = offline;
  await app.press('Finish Activity');
  assert.match(app.text(), /Not saved: 2026-01-05, 222 m, 10 min/);

  await app.restart();
  assert.match(app.text(), /Ready to start/);
  assert.equal(app.watchers.size, 0);
  globalThis.http = backend;
  await app.press('Retry');
  assertTotals(1100, 722, 20);

  await app.press('Start Activity');
  await app.moveTo(46.05, 46.05 + STEP);
  await app.spend(5, 50);
  await app.press('Finish Activity');
  assertTotals(1150, 833, 25);
  assert.equal(posts.length, 2);

  await app.reopen();
  assert.match(app.text(), /Ready to start/);
  assert.equal(app.watchers.size, 0);
  assert.match(app.text(), /1150 steps today/);
  assert.ok(!app.has('Retry'));
  await app.press('AR Workout');
  assert.equal(openedUrls.length, 2);
  assert.equal(posts.length, 2);
});
