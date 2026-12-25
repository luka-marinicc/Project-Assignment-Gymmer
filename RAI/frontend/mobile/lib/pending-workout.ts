import AsyncStorage from '@react-native-async-storage/async-storage';

import { fetchDailyTotals, syncActivityData, type DailyTotals } from './activity';
import { getAuthToken } from './auth';

export type PendingWorkout = DailyTotals & {
  /** Local calendar day of the workout, YYYY-MM-DD. */
  date: string;
  /** Daily totals of the last POST. It may have been stored even if no response arrived. */
  attempted?: DailyTotals;
};

/**
 * unclear: the server totals differ from those of an unanswered POST. Other clients can raise
 * or lower them, so they do not show whether the workout is included. Only the user can decide.
 */
export type SaveResult =
  | { status: 'saved'; totals: DailyTotals }
  | { status: 'failed' }
  | { status: 'unclear'; totals: DailyTotals };

// GymmerAR sends the totals through JSON again, which can round the distance.
export const DISTANCE_TOLERANCE = 0.01;

const storageKey = (userId: string) => `@gymmer_pending_workout_${userId}`;

// Outlive the screen, so that a remounted one sees the same workout and joins a running save.
const workouts = new Map<string, PendingWorkout | null>();
const runningSaves = new Map<string, Promise<SaveResult>>();

export function toLocalDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`;
}

export async function loadPendingWorkout(userId: string) {
  if (!workouts.has(userId)) {
    let stored: PendingWorkout | null = null;
    try {
      stored = JSON.parse((await AsyncStorage.getItem(storageKey(userId))) ?? 'null');
    } catch (error) {
      console.error('Could not load the pending workout:', error);
    }
    if (!workouts.has(userId)) workouts.set(userId, stored);
  }
  return workouts.get(userId) ?? null;
}

/** Keeps the workout in memory even when writing to the storage throws. */
export async function storePendingWorkout(userId: string, workout: PendingWorkout) {
  workouts.set(userId, workout);
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(workout));
}

export async function removePendingWorkout(userId: string) {
  workouts.set(userId, null);
  try {
    await AsyncStorage.removeItem(storageKey(userId));
  } catch (error) {
    console.error('Could not remove the pending workout:', error);
  }
}

/** Adds the pending workout to its day. addAnyway is the user's answer to an unclear result. */
export function savePendingWorkout(userId: string, addAnyway = false) {
  let save = runningSaves.get(userId);
  if (!save) {
    save = submit(userId, addAnyway)
      .catch((error): SaveResult => {
        console.error('Could not save the workout:', error);
        return { status: 'failed' };
      })
      .finally(() => runningSaves.delete(userId));
    runningSaves.set(userId, save);
  }
  return save;
}

async function submit(userId: string, addAnyway: boolean): Promise<SaveResult> {
  const workout = await loadPendingWorkout(userId);
  // One token for both requests, so that a login in between cannot mix two accounts.
  const token = await getAuthToken();
  if (!workout || !token) return { status: 'failed' };

  const current = await fetchDailyTotals(workout.date, token);
  if (!current) return { status: 'failed' };

  const { attempted } = workout;
  if (attempted && !addAnyway) {
    const steps = current.steps - attempted.steps;
    const distance = current.distanceMeters - attempted.distanceMeters;
    const minutes = current.activeMinutes - attempted.activeMinutes;

    if (steps === 0 && minutes === 0 && Math.abs(distance) < DISTANCE_TOLERANCE) {
      await removePendingWorkout(userId);
      return { status: 'saved', totals: current };
    }
    return { status: 'unclear', totals: current };
  }

  const totals = {
    steps: current.steps + workout.steps,
    distanceMeters: current.distanceMeters + workout.distanceMeters,
    activeMinutes: current.activeMinutes + workout.activeMinutes,
  };
  // Must be stored before the POST: without it a retry could count the workout twice.
  await storePendingWorkout(userId, { ...workout, attempted: totals });
  if (!(await syncActivityData(workout.date, totals, token))) return { status: 'failed' };

  await removePendingWorkout(userId);
  return { status: 'saved', totals };
}
