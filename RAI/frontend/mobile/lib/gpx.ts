import { SaxesParser } from 'saxes';

import type { RoutePoint } from 'types/route';

// Accepts the same files as GpxParser.cs in GymmerAR. Keep both in sync.
const NAMESPACES = [
  'http://www.topografix.com/GPX/1/1',
  'http://www.topografix.com/GPX/1/0',
  '', // some tools omit the namespace
];

// Number() alone would also accept '', '0x10' and 'Infinity'.
const DECIMAL = /^[ \t-\r]*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?[ \t-\r]*$/i;

const EARTH_RADIUS_METERS = 6371000; // same as GPSDistanceCalculator.cs

type RawPoint = { lat?: string; lon?: string };
type Owner = { name: string };

/** Reads the one continuous track or route of a GPX file. Throws an Error with a message for the user. */
export function parseGpx(xml: string): { name: string; points: RoutePoint[] } {
  // Every track segment and every route is a separate line.
  const lines: { owner: Owner; points: RawPoint[] }[] = [];
  const file: Owner = { name: '' };
  let owner = file;
  let namespace = '';
  let rootError = '';
  const path: string[] = [];

  function addName(text: string) {
    const current = path.join('/');
    if (current === 'gpx/trk/name' || current === 'gpx/rte/name') {
      owner.name += text;
    } else if (current === 'gpx/metadata/name' || current === 'gpx/name') {
      file.name += text;
    }
  }

  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => {
    throw new Error('DTD is not allowed');
  });
  parser.on('text', addName);
  parser.on('cdata', addName);
  parser.on('opentag', (tag) => {
    if (path.length === 0) {
      namespace = tag.uri;
      if (tag.local !== 'gpx' || !NAMESPACES.includes(namespace)) {
        rootError = 'This is not a GPX file.';
      }
    }

    // Elements from other namespaces, such as extensions, never match a path.
    path.push(tag.uri === namespace ? tag.local : '?');
    switch (path.join('/')) {
      case 'gpx/trk':
        owner = { name: '' };
        break;
      case 'gpx/rte':
        owner = { name: '' };
        lines.push({ owner, points: [] });
        break;
      case 'gpx/trk/trkseg':
        lines.push({ owner, points: [] });
        break;
      case 'gpx/trk/trkseg/trkpt':
      case 'gpx/rte/rtept':
        lines[lines.length - 1].points.push({
          lat: tag.attributes.lat?.value,
          lon: tag.attributes.lon?.value,
        });
        break;
    }
  });
  parser.on('closetag', () => {
    path.pop();
  });

  try {
    parser.write(xml).close();
  } catch {
    throw new Error('The file is not valid XML.');
  }
  if (rootError) {
    throw new Error(rootError);
  }

  // Empty segments and routes do not break continuity.
  const filled = lines.filter((line) => line.points.length > 0);
  if (filled.length === 0) {
    throw new Error('The GPX file has no track or route points.');
  }
  if (filled.length > 1) {
    throw new Error(
      `The route is not continuous: the file has ${filled.length} separate track segments or routes, expected 1.`
    );
  }
  const [line] = filled;
  if (line.points.length < 2) {
    throw new Error('The route has only 1 point, at least 2 are required.');
  }

  return {
    name: line.owner.name.trim() || file.name.trim(),
    points: line.points.map((point, index) => ({
      latitude: parseDegrees(point.lat, 'latitude', 90, index + 1),
      longitude: parseDegrees(point.lon, 'longitude', 180, index + 1),
    })),
  };
}

function parseDegrees(text: string | undefined, label: string, limit: number, number: number) {
  if (text === undefined) {
    throw new Error(`Route point ${number} has no ${label}.`);
  }
  const degrees = DECIMAL.test(text) ? Number(text) : NaN;
  if (!(Math.abs(degrees) <= limit)) {
    throw new Error(`Route point ${number} has an invalid ${label}.`);
  }
  return degrees;
}

/** Haversine length in metres, the same calculation as RouteGeometry.cs in GymmerAR. */
export function calculateRouteDistance(points: RoutePoint[]) {
  let distance = 0;
  for (let i = 1; i < points.length; i++) {
    const lat1 = toRadians(points[i - 1].latitude);
    const lat2 = toRadians(points[i].latitude);
    const dLat = lat2 - lat1;
    const dLon = toRadians(points[i].longitude - points[i - 1].longitude);
    const a = Math.sin(dLat / 2) ** 2 + Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
    distance += EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  return distance;
}

function toRadians(degrees: number) {
  return (degrees * Math.PI) / 180;
}
