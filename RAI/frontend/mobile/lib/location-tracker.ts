import { useState, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sendLocationUpdate } from './mqtt';

export type LocationProblem = 'denied' | 'disabled' | 'failed';

async function findAccessProblem(): Promise<LocationProblem | null> {
  // First, because iOS also reports the permission as denied while location services are off.
  if (!(await Location.hasServicesEnabledAsync())) return 'disabled';
  const { status } = await Location.getForegroundPermissionsAsync();
  return status === 'granted' ? null : 'denied';
}

async function explainFailure(error: unknown): Promise<LocationProblem> {
  console.log('Location is not available:', error);
  return (await findAccessProblem().catch(() => null)) ?? 'failed';
}

async function requestPermission() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') throw new Error('Location permission denied.');
}

export function useLocationTracker(userId: string | null | undefined, deviceId?: string) {
  const [isStarting, setIsStarting] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [problem, setProblem] = useState<LocationProblem | null>(null);
  const [currentLocation, setCurrentLocation] = useState<{
    latitude: number;
    longitude: number;
    accuracy?: number | null;
    speed?: number | null;
  } | null>(null);
  const [route, setRoute] = useState<{ latitude: number; longitude: number }[]>([]);
  const subscription = useRef<Location.LocationSubscription | null>(null);
  // Changes on every start and stop, so that late GPS results cannot reach another workout.
  const sessionId = useRef(0);

  async function showCurrentLocation(canPrompt: boolean) {
    const session = sessionId.current;
    try {
      if (canPrompt) await requestPermission();
      const { coords } = await Location.getCurrentPositionAsync({
        mayShowUserSettingsDialog: canPrompt,
      });
      // A workout may have found a newer position in the meantime.
      setCurrentLocation(
        (prev) => prev ?? { latitude: coords.latitude, longitude: coords.longitude }
      );
    } catch (error) {
      const reason = await explainFailure(error);
      if (session === sessionId.current) setProblem(reason);
    }
  }

  useEffect(() => {
    async function loadSavedRoute() {
      if (!userId) return;

      const ROUTE_KEY = `@gymmer_route_coords_${userId}`;
      const DATE_KEY = `@gymmer_route_date_${userId}`;

      try {
        const savedRoute = await AsyncStorage.getItem(ROUTE_KEY);
        const savedDate = await AsyncStorage.getItem(DATE_KEY);
        const today = new Date().toDateString();

        if (savedDate === today && savedRoute) {
          setRoute(JSON.parse(savedRoute));
        } else {
          await AsyncStorage.setItem(DATE_KEY, today);
          await AsyncStorage.setItem(ROUTE_KEY, JSON.stringify([]));
          setRoute([]);
        }
      } catch (error) {
        console.error('Error loading route:', error);
      }
      await showCurrentLocation(true);
    }

    loadSavedRoute();
    return stopTracking;
  }, [userId]);

  // The user may have fixed the access in the phone settings or on the permissions screen.
  useEffect(() => {
    if (problem !== 'denied' && problem !== 'disabled') return;

    const appStateSubscription = AppState.addEventListener('change', async (state) => {
      if (state !== 'active') return;
      const session = sessionId.current;
      const remaining = await findAccessProblem().catch(() => problem);
      if (session !== sessionId.current) return;
      setProblem(remaining);
      // No prompts here: closing one makes the app active again.
      if (!remaining) await showCurrentLocation(false);
    });
    return () => appStateSubscription.remove();
  }, [problem]);

  /** Resolves to true once GPS updates are running, and to false after a failure or stopTracking. */
  async function startTracking() {
    if (!userId) {
      console.log('Cannot start tracking: No user ID');
      return false;
    }

    const ROUTE_KEY = `@gymmer_route_coords_${userId}`;
    const session = ++sessionId.current;
    setProblem(null);
    setIsStarting(true);

    try {
      await requestPermission();
      if (session !== sessionId.current) return false;

      setRoute([]);
      const sub = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 2000,
          distanceInterval: 2,
        },
        (newLocation) => {
          if (session !== sessionId.current) return;

          const coords = {
            latitude: newLocation.coords.latitude,
            longitude: newLocation.coords.longitude,
            accuracy: newLocation.coords.accuracy,
            speed: newLocation.coords.speed,
          };

          setCurrentLocation(coords);

          if (userId && deviceId) {
            sendLocationUpdate(userId, deviceId, coords);
          }

          setRoute((prevRoute) => {
            const updatedRoute = [...prevRoute, coords];

            AsyncStorage.setItem(ROUTE_KEY, JSON.stringify(updatedRoute)).catch((err) =>
              console.error('Error saving route:', err)
            );

            return updatedRoute;
          });
        }
      );

      if (session !== sessionId.current) {
        sub.remove();
        return false;
      }

      subscription.current = sub;
      setIsStarting(false);
      setIsTracking(true);
      return true;
    } catch (error) {
      const reason = await explainFailure(error);
      if (session === sessionId.current) {
        setIsStarting(false);
        setProblem(reason);
      }
      return false;
    }
  }

  /** Also cancels a start that is still in progress. */
  function stopTracking() {
    sessionId.current++;
    subscription.current?.remove();
    subscription.current = null;
    setIsStarting(false);
    setIsTracking(false);
  }

  return {
    isStarting,
    isTracking,
    problem,
    currentLocation,
    route,
    startTracking,
    stopTracking,
  };
}
