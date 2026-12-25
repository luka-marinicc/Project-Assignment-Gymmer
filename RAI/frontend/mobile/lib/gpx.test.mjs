import assert from 'node:assert/strict';
import test from 'node:test';

import { calculateRouteDistance, parseGpx } from './gpx.ts';

// Same cases as GpxParserTests.cs in GymmerAR.
const GPX11 = "xmlns='http://www.topografix.com/GPX/1/1'";
const GPX10 = "xmlns='http://www.topografix.com/GPX/1/0'";
const SEGMENT = "<trkseg><trkpt lat='46.1' lon='15.1'/><trkpt lat='46.2' lon='15.2'/></trkseg>";
const ROUTE = "<rte><rtept lat='46.1' lon='15.1'/><rtept lat='46.2' lon='15.2'/></rte>";
const EXPECTED = [
  { latitude: 46.1, longitude: 15.1 },
  { latitude: 46.2, longitude: 15.2 },
];

const gpx = (body, xmlns = GPX11) =>
  `<?xml version='1.0' encoding='UTF-8'?><gpx version='1.1' creator='test' ${xmlns}>${body}</gpx>`;

test('parses the supported track and route formats', () => {
  for (const xmlns of [GPX11, GPX10, '']) {
    assert.deepEqual(parseGpx(gpx(`<trk>${SEGMENT}</trk>`, xmlns)).points, EXPECTED);
    assert.deepEqual(parseGpx(gpx(ROUTE, xmlns)).points, EXPECTED);
  }
  const ignored = `<wpt lat='1' lon='1'/><trk><trkseg/>${SEGMENT}</trk>`;
  assert.deepEqual(parseGpx(gpx(ignored)).points, EXPECTED);
  assert.deepEqual(parseGpx('\uFEFF' + gpx(ROUTE)).points, EXPECTED);

  const prefixed =
    "<g:gpx xmlns:g='http://www.topografix.com/GPX/1/1'><g:rte>" +
    "<g:rtept lat='46.1' lon='15.1'/><g:rtept lat='46.2' lon='15.2'/></g:rte></g:gpx>";
  assert.deepEqual(parseGpx(prefixed).points, EXPECTED);
});

test('keeps order, repeats, precision and number formats', () => {
  const body =
    "<trk><trkseg><trkpt lat='46.123456789012' lon='-15.987654321098'><ele>high</ele></trkpt>" +
    "<trkpt lat='-90' lon='180'/><trkpt lat=' +4.61e1 ' lon='.5'/>" +
    "<trkpt lat='46.123456789012' lon='-15.987654321098'/></trkseg></trk>";
  assert.deepEqual(parseGpx(gpx(body)).points, [
    { latitude: 46.123456789012, longitude: -15.987654321098 },
    { latitude: -90, longitude: 180 },
    { latitude: 46.1, longitude: 0.5 },
    { latitude: 46.123456789012, longitude: -15.987654321098 },
  ]);
});

test('prefers the name of the line, then the name of the file', () => {
  const track = (name) =>
    `<trk>${name}<extensions><x:name xmlns:x='http://example.com'>No</x:name></extensions>${SEGMENT}</trk>`;
  const metadata = '<metadata><name>File</name><author><name>Author</name></author></metadata>';
  const named = track('<name> Ptuj &amp; <![CDATA[Lake]]> </name>');
  assert.equal(parseGpx(gpx(metadata + named)).name, 'Ptuj & Lake');
  assert.equal(parseGpx(gpx('<rte><name>Empty</name></rte>' + metadata + track(''))).name, 'File');
  assert.equal(parseGpx(gpx('<name>Old</name>' + track(''), GPX10)).name, 'Old');
  assert.equal(parseGpx(gpx(track(''))).name, '');
});

test('rejects unsupported files', () => {
  const dtd = "<!DOCTYPE gpx [<!ENTITY e SYSTEM 'file:///c:/windows/win.ini'>]><gpx>&e;</gpx>";
  for (const [xml, message] of [
    ['', /not valid XML/],
    ['plain text', /not valid XML/],
    ['<gpx><trk>', /not valid XML/],
    [dtd, /not valid XML/],
    ['<kml/>', /not a GPX file/],
    ["<gpx xmlns='http://example.com'/>", /not a GPX file/],
    [gpx(''), /no track or route points/],
    [gpx('<trk><trkseg/></trk><rte/>'), /no track or route points/],
    [gpx("<wpt lat='1' lon='1'/>"), /no track or route points/],
    [gpx("<rte><rtept lat='1' lon='1'/></rte>"), /only 1 point/],
    [gpx(`<trk>${SEGMENT}${SEGMENT}</trk>`), /not continuous/],
    [gpx(`<trk>${SEGMENT}</trk><trk>${SEGMENT}</trk>`), /not continuous/],
    [gpx(ROUTE + ROUTE), /not continuous/],
    [gpx(`${ROUTE}<trk>${SEGMENT}</trk>`), /not continuous/],
  ]) {
    assert.throws(() => parseGpx(xml), { message }, xml);
  }
});

test('rejects invalid coordinates', () => {
  for (const [attributes, message] of [
    ["lon='1'", /point 2 has no latitude/],
    ["lat='1'", /point 2 has no longitude/],
    ["lat='' lon='1'", /invalid latitude/],
    ["lat='north' lon='1'", /invalid latitude/],
    ["lat='46,5' lon='1'", /invalid latitude/],
    ["lat='0x10' lon='1'", /invalid latitude/],
    ["lat='NaN' lon='1'", /invalid latitude/],
    ["lat='1\u00a0' lon='1'", /invalid latitude/],
    ["lat='90.0001' lon='1'", /invalid latitude/],
    ["lat='1' lon='-180.0001'", /invalid longitude/],
    ["lat='1' lon='Infinity'", /invalid longitude/],
  ]) {
    const body = `<rte><rtept lat='1' lon='1'/><rtept ${attributes}/></rte>`;
    assert.throws(() => parseGpx(gpx(body)), { message }, attributes);
  }
});

test('calculates the haversine distance', () => {
  const point = (latitude, longitude) => ({ latitude, longitude });
  const degree = (6371000 * Math.PI) / 180;
  const close = (points, expected) =>
    assert.ok(Math.abs(calculateRouteDistance(points) - expected) < 0.01);
  close([point(0, 0), point(1, 0), point(1, 0), point(0, 0)], 2 * degree);
  close([point(0, 179.5), point(0, -179.5)], degree);
  assert.equal(calculateRouteDistance([point(1, 1), point(1, 1)]), 0);
});
