import type { RoutePoint } from 'types/route';

const PADDING = 1.25; // leaves room for the markers
const MIN_DELTA = 0.002; // about 200 m, so that a short route is not zoomed in too far
const MAX_LATITUDE = 85; // Mercator maps end here
const MAX_LONGITUDE_DELTA = 359; // at 360 the east and west edges are the same longitude

/** Returns the map region that shows the whole route, also when it crosses the 180° meridian. */
export function getRouteRegion(points: RoutePoint[]) {
  let south = MAX_LATITUDE;
  let north = -MAX_LATITUDE;
  let longitude = points[0].longitude;
  let west = longitude;
  let east = longitude;

  for (const point of points) {
    const latitude = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, point.latitude));
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);

    // Take the shorter way from the previous point, so longitude can go past 180 here.
    longitude += wrapLongitude(point.longitude - longitude);
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
  }

  const latitude = (south + north) / 2;
  return {
    latitude,
    longitude: wrapLongitude((west + east) / 2),
    latitudeDelta: Math.min(
      Math.max((north - south) * PADDING, MIN_DELTA),
      2 * (90 - Math.abs(latitude)) // the region must not go past a pole
    ),
    longitudeDelta: Math.min(Math.max((east - west) * PADDING, MIN_DELTA), MAX_LONGITUDE_DELTA),
  };
}

function wrapLongitude(degrees: number) {
  return degrees - 360 * Math.round(degrees / 360);
}
