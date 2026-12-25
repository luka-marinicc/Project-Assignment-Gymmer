import axios from 'axios';
import { getAuthToken } from './auth';

const API_URL = process.env.EXPO_PUBLIC_API_URL;

// Without a timeout an unanswered request would leave a workout in the Saving state.
const SAVE_TIMEOUT_MS = 15000;

export type DailyTotals = { steps: number; distanceMeters: number; activeMinutes: number };

export async function fetchActivityData() {
  if (!API_URL) return null;
  try {
    const token = await getAuthToken();
    if (!token) return null;
    const response = await axios.get(`${API_URL}/users/me/activity/`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.data;
  } catch (error: any) {
    // Only the message: the whole error contains the access token.
    console.error('Error fetching activity:', error?.message);
    return null;
  }
}

/** Totals of one day, or null when they are unknown. The server only lists the last 30 days. */
export async function fetchDailyTotals(date: string, token: string): Promise<DailyTotals | null> {
  if (!API_URL) return null;
  try {
    const response = await axios.get(`${API_URL}/users/me/activity/history`, {
      params: { range: '30d' },
      headers: { Authorization: `Bearer ${token}` },
      timeout: SAVE_TIMEOUT_MS,
    });
    const day = response.data.points.find((point: { date: string }) => point.date === date);
    if (!day) return null;
    return {
      steps: day.steps,
      distanceMeters: day.distance_meters,
      activeMinutes: day.active_minutes,
    };
  } catch (error: any) {
    console.error('Error fetching daily totals:', error?.message);
    return null;
  }
}

/**
 * Replaces the totals of the day. No result means that the outcome is unknown.
 *
 * The API has no session ID or version check, so the app cannot rule out that:
 * - a change by another client between reading the totals and this call is overwritten,
 * - a timed out call reaches the server late and overwrites newer totals.
 */
export async function syncActivityData(date: string, totals: DailyTotals, token: string) {
  if (!API_URL) return;
  try {
    const response = await axios.post(
      `${API_URL}/users/me/activity/`,
      {
        date,
        steps: totals.steps,
        distance_meters: totals.distanceMeters,
        active_minutes: totals.activeMinutes,
      },
      { headers: { Authorization: `Bearer ${token}` }, timeout: SAVE_TIMEOUT_MS }
    );
    return response.data;
  } catch (error: any) {
    console.error('Error syncing activity:', error?.message);
  }
}
