import assert from 'node:assert/strict';
import test from 'node:test';

import { getRouteRegion } from './route-region.ts';

const point = (latitude, longitude) => ({ latitude, longitude });

function assertShows(points) {
  const region = getRouteRegion(points);
  for (const { latitude, longitude } of points) {
    const east = longitude - region.longitude;
    const offset = Math.abs(east - 360 * Math.round(east / 360));
    assert.ok(Math.abs(latitude - region.latitude) < region.latitudeDelta / 2);
    assert.ok(offset < region.longitudeDelta / 2);
  }
  return region;
}

function assertClose(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);
}

test('shows the whole route with padding', () => {
  // The middle points reach further than the start and finish.
  const region = assertShows([point(46.1, 15.2), point(46.5, 15.1), point(46.2, 15.9)]);
  assertClose(region.latitude, 46.3);
  assertClose(region.longitude, 15.5);
  assertClose(region.latitudeDelta, 0.5);
  assertClose(region.longitudeDelta, 1);

  assertShows([point(-33.9, -70.7), point(-33.2, -70.1)]);
  assertShows([point(-0.1, -0.1), point(0.1, 0.1)]);
});

test('does not zoom in too far on a short or straight route', () => {
  const region = assertShows([point(46.1, 15.1), point(46.1, 15.10001)]);
  assertClose(region.latitudeDelta, 0.002);
  assertClose(region.longitudeDelta, 0.002);
});

test('stays narrow across the 180 degree meridian', () => {
  for (const points of [
    [point(-17, 179.8), point(-17.1, -179.8)],
    [point(-17, -179.8), point(-17.1, 179.8)],
  ]) {
    const region = assertShows(points);
    assertClose(region.longitudeDelta, 0.5);
    assertClose(Math.abs(region.longitude), 180);
  }
});

test('keeps extreme routes inside the valid map range', () => {
  const world = [-170, -60, 60, 170].map((longitude) => point(0, longitude));
  for (const points of [world, [point(-90, 0), point(90, 0)], [point(89, 0), point(90, 1)]]) {
    const region = getRouteRegion(points);
    assert.ok(Math.abs(region.latitude) + region.latitudeDelta / 2 <= 90);
    assert.ok(region.latitudeDelta > 0);
    assert.ok(region.longitudeDelta > 0 && region.longitudeDelta < 360);
  }
});
