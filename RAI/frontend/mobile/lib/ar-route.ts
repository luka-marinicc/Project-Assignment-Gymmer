import { File } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';

// Handoff contract with GymmerAR, documented in RGA/GymmerAR/README.md. Keep both in sync.
const ACTION = 'com.gymmer.gymmerar.action.START_ROUTE';
const MIME_TYPE = 'application/gpx+xml';
const PACKAGE = 'com.gymmer.gymmerar';
const ACTIVITY = 'com.unity3d.player.UnityPlayerGameActivity';
const FLAG_GRANT_READ_URI_PERMISSION = 1;

/** Opens GymmerAR with an imported GPX file. Android only. Throws an Error with a message for the user. */
export async function openRouteInAr(fileUri: string) {
  // The file is in the private cache, which Android can clear at any time.
  const file = new File(fileUri);
  if (!file.exists) {
    throw new Error('The route file is no longer available. Import the route again.');
  }

  try {
    // Naming the activity keeps other apps from receiving the route.
    await IntentLauncher.startActivityAsync(ACTION, {
      data: file.contentUri,
      type: MIME_TYPE,
      flags: FLAG_GRANT_READ_URI_PERMISSION,
      packageName: PACKAGE,
      className: ACTIVITY,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    // Android 13+ reports the same error when GymmerAR does not declare ACTION.
    if (/unable to find explicit activity|no activity found/i.test(message)) {
      throw new Error('Install or update the GymmerAR app to start this route.');
    }
    // expo-intent-launcher allows one launch at a time and can miss the end of the previous one.
    if (/already started/i.test(message)) {
      throw new Error(
        'GymmerAR was already opened. Switch to it, or restart Gymmer and try again.'
      );
    }
    throw new Error('Could not open GymmerAR.');
  }
}
