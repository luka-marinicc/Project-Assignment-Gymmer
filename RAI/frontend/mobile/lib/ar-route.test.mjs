import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Replaces the native modules, which do not run in Node.
const stubs = {
  'expo-file-system':
    'export class File { constructor(uri) { Object.assign(this, globalThis.files[uri] ?? { exists: false }); } }',
  'expo-intent-launcher':
    'export const startActivityAsync = (...args) => globalThis.startActivity(...args);',
};
registerHooks({
  resolve: (specifier, context, next) =>
    stubs[specifier]
      ? { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true }
      : next(specifier, context),
});
const { openRouteInAr } = await import('./ar-route.ts');

const FILE = 'file:///cache/DocumentPicker/1.gpx';
const CONTENT = 'content://app.FileSystemFileProvider/cached_expo_files/DocumentPicker/1.gpx';
globalThis.files = { [FILE]: { exists: true, contentUri: CONTENT } };

test('sends only the content URI with read permission to GymmerAR', async () => {
  const calls = [];
  globalThis.startActivity = async (...args) => calls.push(args);
  await openRouteInAr(FILE);
  assert.deepEqual(calls, [
    [
      'com.gymmer.gymmerar.action.START_ROUTE',
      {
        data: CONTENT,
        type: 'application/gpx+xml',
        flags: 1,
        packageName: 'com.gymmer.gymmerar',
        className: 'com.unity3d.player.UnityPlayerGameActivity',
      },
    ],
  ]);
});

test('does not launch when the cached file is gone', async () => {
  globalThis.startActivity = () => assert.fail('launched');
  await assert.rejects(openRouteInAr('file:///cache/missing.gpx'), /Import the route again/);
});

test('explains why GymmerAR did not open', async () => {
  for (const [nativeMessage, expected] of [
    [
      'Unable to find explicit activity class {com.gymmer.gymmerar/x}; have you',
      /Install or update/,
    ],
    ['No Activity found to handle Intent { act=x }', /Install or update/],
    ['IntentLauncher activity is already started. You need to wait', /already opened/],
    ['Permission Denial', /^Error: Could not open GymmerAR\.$/],
  ]) {
    globalThis.startActivity = async () => {
      throw new Error(nativeMessage);
    };
    await assert.rejects(openRouteInAr(FILE), expected);
  }
});
