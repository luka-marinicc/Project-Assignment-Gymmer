import { useState, useEffect, useRef } from 'react';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sendLocationUpdate } from './mqtt';

export function useLocationTracker(userId: string | null | undefined, deviceId?: string) {
  const [isTracking, setIsTracking] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<{
    latitude: number;
    longitude: number;
    accuracy?: number | null;
    speed?: number | null;
  } | null>(null);
  const [route, setRoute] = useState<{ latitude: number; longitude: number }[]>([]);
  const [subscription, setSubscription] = useState<Location.LocationSubscription | null>(null);
  // Changes on every start and stop, so that late GPS results cannot reach another workout.
  const sessionId = useRef(0);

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
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const location = await Location.getCurrentPositionAsync({});
          setCurrentLocation({
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
          });
        }
      } catch (error) {
        console.error('Error loading route:', error);
      }
    }

    loadSavedRoute();
  }, [userId]);

  async function startTracking() {
    if (!userId) {
      console.log('Cannot start tracking: No user ID');
      return;
    }

    const ROUTE_KEY = `@gymmer_route_coords_${userId}`;
    const session = ++sessionId.current;
    const { status } = await Location.requestForegroundPermissionsAsync();

    if (status !== 'granted') {
      console.log('Location permission denied.');
      return;
    }

    if (session !== sessionId.current) return;

    setRoute([]);
    setIsTracking(true);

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
      return;
    }

    setSubscription(sub);
  }

  function stopTracking() {
    sessionId.current++;
    if (subscription) {
      subscription.remove();
      setSubscription(null);
    }
    setIsTracking(false);
  }

  return { isTracking, currentLocation, route, startTracking, stopTracking };
}
