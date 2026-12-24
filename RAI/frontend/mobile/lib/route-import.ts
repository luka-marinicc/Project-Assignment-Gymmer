import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

import { calculateRouteDistance, parseGpx } from 'lib/gpx';
import type { ImportedRoute } from 'types/route';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

/** Lets the user pick a GPX file. Returns null on cancel, throws an Error with a message for the user. */
export async function importRoute(): Promise<ImportedRoute | null> {
  // Devices report different MIME types for GPX, so show all files and validate the content.
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*' });
  if (result.canceled) {
    return null;
  }

  const [asset] = result.assets;
  const file = new File(asset.uri);
  if (Math.max(asset.size ?? 0, file.size) > MAX_FILE_SIZE_BYTES) {
    throw new Error('The file is larger than 5 MiB.');
  }

  const xml = await file.text().catch(() => {
    throw new Error('Could not read the selected file.');
  });
  const { name, points } = parseGpx(xml);
  const distanceMeters = calculateRouteDistance(points);
  if (!(distanceMeters > 0)) {
    throw new Error('The route must be longer than zero metres.');
  }

  return {
    fileUri: asset.uri,
    name: name || asset.name.replace(/\.gpx$/i, ''),
    points,
    distanceMeters,
  };
}
