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
    export const Alert = { alert: (title) => globalThis.alerts.push(title) };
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
  'lib/activity': `
    export const fetchActivityData = async () => ({ ...globalThis.server });
    export const syncActivityData = async (steps, distance_meters, active_minutes) =>
      (globalThis.server = { steps, distance_meters, active_minutes });`,
  '@react-native-async-storage/async-storage': `export default {
    getItem: async (key) => globalThis.storage[key] ?? null,
    setItem: async (key, value) => { globalThis.storage[key] = value; },
  };`,
  'expo-location': `
    export const Accuracy = { High: 4 };
    export const requestForegroundPermissionsAsync = async () => ({ status: 'granted' });
    export const getCurrentPositionAsync = async () => ({ coords: { latitude: 0, longitude: 0 } });
    export const watchPositionAsync = (options, callback) => globalThis.watchPosition(callback);`,
};
registerHooks({
  resolve(specifier, context, next) {
    if (stubs[specifier]) {
      // Relative to this file, so that a stub can import react.
      const url = new URL(`./stub.mjs?${encodeURIComponent(specifier)}`, import.meta.url).href;
      return { url, shortCircuit: true };
    }
    if (specifier === 'lib/location-tracker')
      return next('./location-tracker.ts', { ...context, parentURL: import.meta.url });
    return next(specifier, context);
  },
  load(url, context, next) {
    const stub = url.split('/stub.mjs?')[1];
    if (stub) {
      return { format: 'module', source: stubs[decodeURIComponent(stub)], shortCircuit: true };
    }
    if (!url.endsWith('.tsx')) return next(url, context);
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
const { default: ActivityScreen } = await import('../app/(app)/activity.tsx');

const ROUTE_KEY = '@gymmer_route_coords_u1';
const STEP = 0.001; // degrees of latitude, 111 m in the app's distance formula

async function openScreen(t, savedRoute = []) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date(2026, 0, 5, 12) });
  t.mock.method(console, 'log', () => {});
  const watchers = new Set();
  Object.assign(globalThis, {
    alerts: [],
    openedUrls: [],
    server: { steps: 1000, distance_meters: 500, active_minutes: 10 },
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
  await act(async () => {
    screen = create(createElement(ActivityScreen));
  });
  await act(async () => t.mock.timers.tick(2000));
  t.after(() => act(async () => screen.unmount()));

  return {
    watchers,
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

function assertTotals(steps, distance, minutes) {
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
