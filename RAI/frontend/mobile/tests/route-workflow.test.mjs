import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test, { afterEach, beforeEach } from 'node:test';

import ts from 'typescript';

// Runs the real Activity screen. Only the native modules, the network and the login are replaced.
const root = new URL('../', import.meta.url);
const stubs = {
  'react-native': `
    export const View = 'View', Text = 'Text', ScrollView = 'ScrollView', Pressable = 'Pressable';
    export const TouchableOpacity = 'TouchableOpacity';
    export const Platform = { OS: 'android' };
    export const Alert = { alert: (title) => device.alerts.push(title) };
    export const Linking = { openURL: async (url) => { device.links.push(url); } };
    export const AppState = { addEventListener: () => ({ remove() {} }) };`,
  'react-native-safe-area-context': `export const SafeAreaView = 'SafeAreaView';`,
  'react-native-maps': `
    import { createElement, useState } from 'react';
    let mounted = 0;
    export default function Map(props) {
      const [mountId] = useState(() => ++mounted); // shows whether the map was recreated
      return createElement('MapView', { ...props, mountId });
    }
    export const Marker = 'Marker', Polyline = 'Polyline';`,
  'lucide-react-native': `
    const Icon = () => null;
    export { Icon as ChevronRight, Icon as Footprints, Icon as MapPinned, Icon as Smartphone };`,
  'expo-router': `export const router = { push() {} };`,
  'expo-document-picker': `export const getDocumentAsync = async () => device.picked;`,
  'expo-file-system': `
    export class File {
      constructor(uri) {
        this.exists = uri in device.files;
        this.size = device.files[uri]?.length;
        this.contentUri = uri.replace('file:///cache', 'content://gymmer');
        this.text = async () => device.files[uri];
      }
    }`,
  'expo-intent-launcher': `
    export const startActivityAsync = async (action, params) => { device.intents.push({ action, ...params }); };`,
  'expo-location': `
    export const Accuracy = { High: 4 };
    export const requestForegroundPermissionsAsync = async () => ({ status: 'granted' });
    export const getCurrentPositionAsync = async () => ({ coords: { latitude: 46, longitude: 15 } });
    export const watchPositionAsync = async (options, onLocation) => {
      device.onLocation = onLocation;
      return { remove() { device.onLocation = null; } };
    };`,
  'expo-sensors': `
    export const Accelerometer = {
      setUpdateInterval() {},
      addListener(onMotion) { device.onMotion = onMotion; return { remove() {} }; },
    };`,
  '@react-native-async-storage/async-storage': `
    export default { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };`,
  axios: `
    export default {
      get: async (url) => ({
        data: url.endsWith('/history')
          ? { points: [{ ...device.totals, date: device.today }] }
          : device.totals,
      }),
      post: async (url, data) => { device.saved.push(data); return { data }; },
    };`,
  './auth': `export const getAuthToken = async () => 'secret-token';`,
  './_layout': `
    export const useGlobalData = () =>
      ({ userId: 'user', deviceId: 'phone' });`,
};

registerHooks({
  resolve(specifier, context, next) {
    if (stubs[specifier]) {
      return {
        url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`,
        shortCircuit: true,
      };
    }
    // Imports such as 'lib/gpx' start at the project folder, and all omit the extension.
    const base = specifier.startsWith('.') ? context.parentURL : root;
    for (const extension of ['.ts', '.tsx']) {
      const url = new URL(specifier + extension, base);
      if (url.protocol === 'file:' && existsSync(url)) {
        return { url: url.href, shortCircuit: true };
      }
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

process.env.EXPO_PUBLIC_API_URL = 'http://localhost';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.IS_REACT_NATIVE_TEST_ENVIRONMENT = true; // hides the renderer's deprecation notice

const { createElement } = await import('react');
const { act, create } = (await import('react-test-renderer')).default;
const { default: ActivityScreen } = await import(new URL('app/(app)/activity.tsx', root));

const GPX = readFileSync(new URL('lake-loop.gpx', import.meta.url), 'utf8');
const POINTS = [...GPX.matchAll(/<trkpt lat="(.+?)" lon="(.+?)">/g)].map(([, lat, lon]) => ({
  latitude: Number(lat),
  longitude: Number(lon),
}));
const OTHER_GPX = "<gpx><rte><rtept lat='45' lon='14'/><rtept lat='45.01' lon='14'/></rte></gpx>";

let screen;
let device; // the state of the replaced native modules

beforeEach(async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  device = globalThis.device = {
    picked: { canceled: true },
    files: {
      'file:///cache/lake.gpx': GPX,
      'file:///cache/other.gpx': OTHER_GPX,
      'file:///cache/broken.gpx': GPX.slice(0, 500),
    },
    today: new Date().toLocaleDateString('sv'), // local YYYY-MM-DD
    totals: { steps: 1000, distance_meters: 500, active_minutes: 10 },
    alerts: [],
    links: [],
    intents: [],
    saved: [],
  };
  await act(async () => {
    screen = create(createElement(ActivityScreen));
  });
  await act(async () => t.mock.timers.tick(2000)); // the screen waits for the sensors
});

afterEach(() => act(async () => screen.unmount()));

const textOf = (node) =>
  typeof node === 'string' ? node : node.children.map((child) => textOf(child)).join('');
const shows = (text) => textOf(screen.root).includes(text);
const button = (title) =>
  screen.root.findAllByType('Pressable').find((node) => textOf(node) === title);
const press = (title) => act(async () => button(title).props.onPress());

async function pick(name, title) {
  device.picked = { canceled: false, assets: [{ uri: `file:///cache/${name}`, name }] };
  await press(title);
}

/** The Live Route map comes first, the preview of the imported route second. */
function mapData(index) {
  const map = screen.root.findAllByType('MapView')[index];
  return {
    region: map.props.initialRegion,
    lines: map.findAllByType('Polyline').map((line) => line.props.coordinates),
    markers: map
      .findAllByType('Marker')
      .map(({ props }) => ({ title: props.title, coordinate: props.coordinate })),
  };
}

const previewMountId = () => screen.root.findAllByType('MapView')[1].props.mountId;

test('imports a GPX route, previews it and sends it to GymmerAR', async () => {
  await pick('lake.gpx', 'Import route');

  assert.ok(shows('Lake loop – jutranji tek'));
  assert.ok(shows('Total distance: 4.58 km')); // calculated by RouteGeometry.cs in GymmerAR
  const { region, lines, markers } = mapData(1);
  assert.equal(POINTS.length, 40);
  assert.deepEqual(lines, [POINTS]);
  assert.deepEqual(markers, [
    { title: 'Finish', coordinate: POINTS.at(-1) },
    { title: 'Start', coordinate: POINTS[0] },
  ]);
  for (const { latitude, longitude } of POINTS) {
    assert.ok(Math.abs(latitude - region.latitude) < region.latitudeDelta / 2);
    assert.ok(Math.abs(longitude - region.longitude) < region.longitudeDelta / 2);
  }

  await press('Start as activity');
  assert.equal(device.intents.length, 1);
  assert.equal(device.intents[0].data, 'content://gymmer/lake.gpx');
  assert.doesNotMatch(JSON.stringify(device.intents), /secret-token|trkpt|Lake loop/);
  assert.deepEqual(device.links, []);
  assert.deepEqual(device.alerts, []);
});

test('cancels, rejects, replaces and removes a route', async () => {
  await press('Import route'); // cancelled
  assert.ok(!shows('Imported Route'));
  assert.deepEqual(device.alerts, []);

  await pick('lake.gpx', 'Import route');
  const imported = mapData(1);
  const importedMountId = previewMountId();

  device.picked = { canceled: true };
  await press('Replace route');
  assert.deepEqual(mapData(1), imported);
  assert.deepEqual(device.alerts, []);

  await pick('broken.gpx', 'Replace route');
  assert.deepEqual(mapData(1), imported);
  assert.deepEqual(device.alerts, ['Route not imported']);
  assert.equal(previewMountId(), importedMountId); // keeps the user's zoom

  await pick('other.gpx', 'Replace route');
  assert.ok(shows('other')); // the file has no route name
  assert.ok(!shows('Lake loop'));
  assert.equal(mapData(1).lines[0].length, 2);
  assert.ok(Math.abs(mapData(1).region.latitude - 45.005) < 1e-9);
  assert.notEqual(previewMountId(), importedMountId); // a new map fits the new route
  await press('Start as activity');
  assert.equal(device.intents[0].data, 'content://gymmer/other.gpx');

  await press('Remove route');
  assert.ok(!shows('Imported Route'));
  assert.equal(button('Start as activity'), undefined);
  assert.equal(button('Remove route'), undefined);
  assert.ok(button('Import route'));
});

test('keeps activity tracking and free AR workouts separate from the imported route', async () => {
  await press('Start Activity');
  await pick('lake.gpx', 'Import route');

  const tracked = [46, 46.001].map((latitude) => ({ latitude, longitude: 15 }));
  await act(async () => tracked.forEach((coords) => device.onLocation({ coords })));
  await act(async () => device.onMotion({ x: 0, y: 0, z: 1.5 }));
  const live = mapData(0).lines[0].map(({ latitude, longitude }) => ({ latitude, longitude }));
  assert.deepEqual(live, tracked);
  assert.deepEqual(mapData(1).lines, [POINTS]);

  await press('Start as activity');
  await press('AR Workout');
  assert.deepEqual(device.alerts, ['Activity in progress', 'Activity in progress']);
  assert.deepEqual([device.intents, device.links], [[], []]);

  await press('Finish Activity');
  assert.equal(device.onLocation, null);
  assert.equal(device.saved.length, 1);
  const { distance_meters: distance, ...totals } = device.saved[0];
  assert.deepEqual(totals, { date: device.today, steps: 1001, active_minutes: 10 });
  assert.ok(Math.abs(distance - 611) < 0.01); // 500 m before, 111 m tracked

  await press('AR Workout');
  assert.deepEqual(device.links, ['gymmerar://workout']);
  assert.deepEqual(device.intents, []);
  assert.ok(shows('Lake loop – jutranji tek'));
});
