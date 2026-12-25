import { Activity, MapPinned, Radio, Smartphone, Footprints } from 'lucide-react-native';
import { Alert, AppState, Linking, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { router } from 'expo-router';
import { useState, useEffect, useRef, useCallback, type RefObject } from 'react';

import DashboardSectionCard from 'components/cards/DashboardSectionCard';
import DashboardStatCard from 'components/cards/DashboardStatCard';
import RoutePreviewCard from 'components/cards/RoutePreviewCard';
import PrimaryButton from 'components/ui/PrimaryButton';
import { colors, layout } from 'constants/theme';
import { useGlobalData } from './_layout';
import { useStepCounter } from 'lib/step-counter';
import { useLocationTracker } from 'lib/location-tracker';
import { fetchActivityData, type DailyTotals } from 'lib/activity';
import {
  DISTANCE_TOLERANCE,
  loadPendingWorkout,
  removePendingWorkout,
  savePendingWorkout,
  storePendingWorkout,
  toLocalDate,
  type PendingWorkout,
} from 'lib/pending-workout';
import { openRouteInAr } from 'lib/ar-route';
import { importRoute } from 'lib/route-import';
import type { ImportedRoute } from 'types/route';

const GYMMER_AR_URL = 'gymmerar://workout';
const LOCATION_PROBLEMS = {
  denied: {
    label: 'No access',
    title: 'Location access denied',
    message: 'Gymmer needs location access to track your route. Allow it in Location Permissions.',
  },
  disabled: {
    label: 'Turned off',
    title: 'Location services are off',
    message: 'Turn on location in your phone settings, then start the activity.',
  },
  failed: {
    label: 'Unavailable',
    title: 'GPS is not available',
    message: 'Could not get your location. Start the activity to try again.',
  },
};
const SAVE_LABELS = { saving: 'Saving', saved: 'Saved', failed: 'Not saved' };

function calculateDistance(points: { latitude: number; longitude: number }[]) {
  let distance = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const lat1 = points[i].latitude;
    const lon1 = points[i].longitude;
    const lat2 = points[i + 1].latitude;
    const lon2 = points[i + 1].longitude;
    distance += Math.sqrt(Math.pow(lat2 - lat1, 2) + Math.pow(lon2 - lon1, 2)) * 111000;
  }
  return distance;
}

function formatMinutes(totalSeconds: number) {
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

function formatElapsed(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  if (!hours) return formatMinutes(totalSeconds);
  return `${hours}:${formatMinutes(totalSeconds % 3600).padStart(5, '0')}`;
}

type WorkoutStatsProps = { startTimeRef: RefObject<number | null>; distanceMeters: number };

/** Mounted only while tracking, so every workout starts from zero and the timer stops with it. */
function WorkoutStats({ startTimeRef, distanceMeters }: WorkoutStatsProps) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      // Read from the clock, because timers pause while the app is in the background.
      if (startTimeRef.current) setElapsedMs(Date.now() - startTimeRef.current);
    }, 1000);
    return () => clearInterval(timer);
  }, [startTimeRef]);

  const elapsed = formatElapsed(Math.floor(elapsedMs / 1000));
  const kilometres = (distanceMeters / 1000).toFixed(2);
  // A distance shown as 0.00 has no meaningful pace. Milliseconds per metre equal seconds per kilometre.
  const pace =
    Number(kilometres) > 0 ? formatMinutes(Math.round(elapsedMs / distanceMeters)) : null;

  const stats = [
    { label: 'Time', value: elapsed, spoken: `Elapsed time ${elapsed}` },
    { label: 'Kilometres', value: kilometres, spoken: `Distance ${kilometres} kilometres` },
    {
      label: 'Avg min/km',
      value: pace ?? '--',
      spoken: pace ? `Average pace ${pace} minutes per kilometre` : 'Average pace unavailable',
    },
  ];

  return (
    <View className="flex-row rounded-2xl bg-sidebar p-4">
      {stats.map(({ label, value, spoken }) => (
        <View key={label} accessible accessibilityLabel={spoken} className="flex-1 items-center">
          <Text
            className="text-2xl font-bold text-textOnDark"
            style={{ fontVariant: ['tabular-nums'] }}
            numberOfLines={1}
            adjustsFontSizeToFit>
            {value}
          </Text>
          <Text className="mt-1 text-center text-sm text-muted">{label}</Text>
        </View>
      ))}
    </View>
  );
}

function alertActivityInProgress() {
  Alert.alert('Activity in progress', 'Finish the current activity before starting an AR workout.');
}

export default function ActivityScreen() {
  const { mqttConnected, activeDevicesCount, userId, deviceId } = useGlobalData();

  const rawLocalSteps = useStepCounter();

  const lastRawSteps = useRef(rawLocalSteps);
  const isInitialized = useRef(false);
  const sessionStartTimeRef = useRef<number | null>(null);

  const [serverTotals, setServerTotals] = useState<DailyTotals>({
    steps: 0,
    distanceMeters: 0,
    activeMinutes: 0,
  });

  const [sessionSteps, setSessionSteps] = useState(0);
  const [isReady, setIsReady] = useState(false);

  // The last completed workout. It is pending until its status is 'saved'.
  const [workout, setWorkout] = useState<PendingWorkout | null>(null);
  const [saveStatus, setSaveStatus] = useState<'saving' | 'saved' | 'failed'>('failed');

  const [importedRoute, setImportedRoute] = useState<ImportedRoute | null>(null);
  const isImporting = useRef(false);

  const { isStarting, isTracking, problem, currentLocation, route, startTracking, stopTracking } =
    useLocationTracker(userId, deviceId);
  const isActivityInProgress = isStarting || isTracking;
  const locationProblem = problem && LOCATION_PROBLEMS[problem];
  const hasGpsSignal = !problem && (isTracking ? route.length > 0 : !!currentLocation);
  const gpsStatus = locationProblem
    ? locationProblem.label
    : hasGpsSignal
      ? 'Signal OK'
      : 'Searching';

  useEffect(() => {
    if (!userId) return;

    async function loadServerTotals() {
      const data = await fetchActivityData();
      if (data) {
        setServerTotals({
          steps: data.steps || 0,
          distanceMeters: data.distance_meters || 0,
          activeMinutes: data.active_minutes || 0,
        });
      }
    }
    loadServerTotals();

    let isCurrentUser = true;
    setWorkout(null);
    loadPendingWorkout(userId).then((pending) => {
      if (!isCurrentUser || !pending) return;
      setWorkout(pending);
      setSaveStatus('failed');
    });

    // GymmerAR may have saved a workout while this app was in the background.
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadServerTotals();
    });

    setSessionSteps(0);
    lastRawSteps.current = rawLocalSteps;
    isInitialized.current = false;
    setIsReady(false);

    const timer = setTimeout(() => {
      isInitialized.current = true;
      setIsReady(true);
    }, 2000);

    return () => {
      isCurrentUser = false;
      clearTimeout(timer);
      appStateSubscription.remove();
    };
  }, [userId]);

  useEffect(() => {
    const diff = rawLocalSteps - lastRawSteps.current;

    if (diff > 0) {
      if (!isInitialized.current) {
        isInitialized.current = true;
        setIsReady(true);
      } else {
        setSessionSteps((prev) => prev + diff);
      }
    }

    lastRawSteps.current = rawLocalSteps;
  }, [rawLocalSteps]);

  function getTodayTotal(key: keyof DailyTotals) {
    const saved = serverTotals[key];
    if (!workout || saveStatus === 'saved' || workout.date !== toLocalDate(new Date())) {
      return saved;
    }
    // An unanswered save may already be part of the server totals.
    const isIncluded = workout.attempted && saved >= workout.attempted[key] - DISTANCE_TOLERANCE;
    return isIncluded ? saved : saved + workout[key];
  }

  async function saveWorkout(completed: PendingWorkout, addAnyway = false) {
    if (!userId) return;
    setSaveStatus('saving');
    const result = await savePendingWorkout(userId, addAnyway);

    if (result.status === 'saved') {
      setSaveStatus('saved');
      if (completed.date === toLocalDate(new Date())) setServerTotals(result.totals);
      return;
    }

    setWorkout((await loadPendingWorkout(userId)) ?? completed);
    setSaveStatus('failed');
    if (result.status === 'unclear') {
      const { distanceMeters, activeMinutes } = result.totals;
      Alert.alert(
        'Was this workout saved?',
        `The server did not confirm the last attempt and its totals do not match it. For ${completed.date} it now has ${Math.round(distanceMeters)} m and ${activeMinutes} min. Is this workout included?`,
        [
          { text: 'Decide later', style: 'cancel' },
          {
            text: 'Yes, included',
            onPress: async () => {
              await removePendingWorkout(userId);
              setSaveStatus('saved');
              if (completed.date === toLocalDate(new Date())) setServerTotals(result.totals);
            },
          },
          { text: 'No, add it', onPress: () => saveWorkout(completed, true) },
        ]
      );
    }
  }

  async function startActivity() {
    if (!userId || !(await startTracking())) return;
    sessionStartTimeRef.current = Date.now();
    setWorkout(null);
    console.log('Activity started');
    // Only now, so that a failed start does not cost the workout the user agreed to discard.
    await removePendingWorkout(userId);
  }

  async function handleToggleActivity() {
    if (!userId) return;

    if (isStarting) {
      stopTracking();
      return;
    }

    if (isTracking) {
      // A second tap before the next render: the workout is already completed.
      if (!sessionStartTimeRef.current) return;

      stopTracking();
      console.log('Activity stopped. Route length:', route.length);

      const completed: PendingWorkout = {
        date: toLocalDate(new Date()),
        steps: sessionSteps,
        distanceMeters: calculateDistance(route),
        activeMinutes: Math.round((Date.now() - sessionStartTimeRef.current) / 60000),
      };
      sessionStartTimeRef.current = null;
      setWorkout(completed);
      setSaveStatus('saving');
      // Steps taken from now on belong to the next save.
      setSessionSteps((prev) => prev - completed.steps);

      try {
        await storePendingWorkout(userId, completed);
      } catch (error) {
        console.error('Could not store the completed workout:', error);
      }
      await saveWorkout(completed);
      return;
    }

    if (!(await loadPendingWorkout(userId))) {
      startActivity();
    } else if (saveStatus === 'saving') {
      Alert.alert('Saving workout', 'Wait until your last workout is saved.');
    } else {
      Alert.alert(
        'Last workout not saved',
        'Retry saving it before you start a new activity, or discard it.',
        [
          { text: 'Keep it', style: 'cancel' },
          {
            text: 'Discard and start',
            style: 'destructive',
            onPress: startActivity,
          },
        ]
      );
    }
  }

  async function handleOpenAr() {
    if (isActivityInProgress) {
      alertActivityInProgress();
      return;
    }

    try {
      await Linking.openURL(GYMMER_AR_URL);
    } catch {
      Alert.alert('GymmerAR is not installed', 'Install the GymmerAR app to start an AR workout.');
    }
  }

  // Stable between renders, so that the memoized preview card does not redraw the map.
  const handleStartRoute = useCallback(
    async (selectedRoute: ImportedRoute) => {
      if (isActivityInProgress) {
        alertActivityInProgress();
        return;
      }

      try {
        await openRouteInAr(selectedRoute.fileUri);
      } catch (error) {
        Alert.alert(
          'Route not started',
          error instanceof Error ? error.message : 'Could not open GymmerAR.'
        );
      }
    },
    [isActivityInProgress]
  );

  async function handleImportRoute() {
    // A second tap must not open another picker.
    if (isImporting.current) return;
    isImporting.current = true;

    try {
      const imported = await importRoute();
      if (imported) setImportedRoute(imported);
    } catch (error) {
      Alert.alert(
        'Route not imported',
        error instanceof Error ? error.message : 'Could not read the selected file.'
      );
    } finally {
      isImporting.current = false;
    }
  }

  if (!userId || !isReady) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-background">
        <Text className="text-lg text-textMuted">Syncing device sensors...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView
        className="flex-1 px-6"
        contentContainerClassName="py-8"
        contentContainerStyle={{
          paddingTop: 32,
          paddingBottom: layout.floatingTabBarSafePadding + 140,
        }}
        showsVerticalScrollIndicator={false}>
        <View className="mb-6">
          <Text className="text-4xl font-bold text-text">Activity</Text>
          <Text className="mt-3 text-base text-textMuted">
            Start a workout and follow your route.
          </Text>
        </View>

        <View className="mb-4 rounded-3xl bg-white px-5 py-4 shadow-sm">
          <View className="flex-row items-center gap-3">
            <Footprints size={20} color={colors.accent} />
            <Text className="flex-1 text-xl font-bold text-text">
              {getTodayTotal('steps') + sessionSteps} steps today
            </Text>
          </View>
          <View className="mt-2 flex-row flex-wrap gap-x-6 gap-y-1">
            <Text className="text-base text-textMuted">
              {(getTodayTotal('distanceMeters') / 1000).toFixed(2)} km
            </Text>
            <Text className="text-base text-textMuted">
              {getTodayTotal('activeMinutes')} active min
            </Text>
          </View>
        </View>

        <View className="mb-6 gap-4 rounded-3xl bg-card p-5 shadow-sm">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text className="text-xl font-bold text-textOnDark">
              {isTracking
                ? 'Workout in progress'
                : isStarting
                  ? 'Starting workout'
                  : 'Ready to start'}
            </Text>
            <View className="flex-row items-center gap-2 rounded-full bg-sidebar px-3 py-1.5">
              <View
                className={`h-2 w-2 rounded-full ${hasGpsSignal ? 'bg-accentLight' : 'bg-warning'}`}
              />
              <Text className="text-sm font-semibold text-textOnDark">GPS: {gpsStatus}</Text>
            </View>
          </View>

          {isTracking && (
            <WorkoutStats
              startTimeRef={sessionStartTimeRef}
              distanceMeters={calculateDistance(route)}
            />
          )}

          <PrimaryButton
            title={isTracking ? 'Finish Activity' : isStarting ? 'Cancel Start' : 'Start Activity'}
            variant={isTracking ? 'danger' : 'primary'}
            onPress={handleToggleActivity}
          />

          {locationProblem && (
            <View className="gap-3 rounded-2xl bg-warningSoft p-4">
              <Text className="text-center text-text" accessibilityLiveRegion="polite">
                {locationProblem.title}. {locationProblem.message}
              </Text>
              {problem === 'denied' && (
                <PrimaryButton
                  title="Location Permissions"
                  onPress={() => router.push('/permissions')}
                />
              )}
            </View>
          )}

          {workout && (
            <View
              className={`gap-3 rounded-2xl p-4 ${saveStatus === 'failed' ? 'bg-warningSoft' : 'bg-successSoft'}`}>
              <Text
                className="text-center font-semibold text-text"
                accessibilityLiveRegion="polite">
                {SAVE_LABELS[saveStatus]}: {workout.date}, {Math.round(workout.distanceMeters)} m,{' '}
                {workout.activeMinutes} min
              </Text>
              {saveStatus === 'failed' && !isStarting && (
                <PrimaryButton title="Retry" onPress={() => saveWorkout(workout)} />
              )}
            </View>
          )}

          {Platform.OS === 'android' && (
            <PrimaryButton title="AR Workout" variant="secondary" onPress={handleOpenAr} />
          )}
        </View>

        <View className="mb-6">
          <DashboardSectionCard
            title="Live Route"
            subtitle={isTracking ? 'Route tracking is active.' : 'Map of your current location.'}>
            <View className="h-64 overflow-hidden rounded-3xl border border-muted bg-card">
              {currentLocation ? (
                <MapView
                  style={{ width: '100%', height: '100%' }}
                  initialRegion={{
                    latitude: currentLocation.latitude,
                    longitude: currentLocation.longitude,
                    latitudeDelta: 0.005,
                    longitudeDelta: 0.005,
                  }}
                  region={
                    isTracking
                      ? {
                          latitude: currentLocation.latitude,
                          longitude: currentLocation.longitude,
                          latitudeDelta: 0.005,
                          longitudeDelta: 0.005,
                        }
                      : undefined
                  }>
                  <Marker coordinate={currentLocation}>
                    <View className="h-4 w-4 rounded-full border-2 border-white bg-accent shadow-md" />
                  </Marker>

                  {route.length > 0 && (
                    <Polyline
                      coordinates={route}
                      strokeColor="#00a97f"
                      strokeWidth={5}
                      lineJoin="round"
                    />
                  )}
                </MapView>
              ) : (
                <View className="flex-1 items-center justify-center">
                  <MapPinned size={42} color="#00a97f" />
                  <Text className="mt-4 text-lg font-semibold text-textOnDark">
                    {locationProblem ? locationProblem.title : 'Searching for GPS signal...'}
                  </Text>
                </View>
              )}
            </View>
          </DashboardSectionCard>
        </View>

        {importedRoute && (
          <View className="mb-6">
            <RoutePreviewCard
              route={importedRoute}
              onStart={Platform.OS === 'android' ? handleStartRoute : undefined}
            />
          </View>
        )}

        <View className="mb-8 gap-4">
          <PrimaryButton
            title={importedRoute ? 'Replace route' : 'Import route'}
            variant="secondary"
            onPress={handleImportRoute}
          />
          {importedRoute && (
            <PrimaryButton
              title="Remove route"
              variant="danger"
              onPress={() => setImportedRoute(null)}
            />
          )}
        </View>

        <Text className="mb-4 text-xl font-bold text-text">Diagnostics</Text>
        <View className="mb-4 flex-row gap-4">
          <DashboardStatCard
            title="Activity"
            value={isTracking ? 'Active' : isStarting ? 'Starting' : 'Idle'}
            description={
              isTracking ? 'Tracking route' : isStarting ? 'Waiting for GPS' : 'No session'
            }
            icon={<Activity size={20} color={isTracking ? '#00a97f' : '#64748b'} />}
          />
          <DashboardStatCard
            title="MQTT"
            value={mqttConnected ? 'Online' : 'Offline'}
            description="Broker"
            icon={<Radio size={20} color={mqttConnected ? '#00a97f' : '#ef4444'} />}
          />
        </View>

        <View className="mb-4 flex-row gap-4">
          <DashboardStatCard
            title="GPS"
            value={gpsStatus}
            description={hasGpsSignal ? 'Locked' : 'No signal'}
            icon={<MapPinned size={20} color={hasGpsSignal ? '#00a97f' : '#f59e0b'} />}
          />
          <DashboardStatCard
            title="Devices"
            value={`${activeDevicesCount}`}
            description="Active"
            icon={<Smartphone size={20} color="#00a97f" />}
          />
        </View>

        <DashboardSectionCard
          title="Connected Devices"
          subtitle="Heartbeat and device status are displayed here.">
          <View className="rounded-2xl border border-muted bg-background p-4">
            <Text className="mb-3 font-semibold text-text">
              Currently active devices: {activeDevicesCount}
            </Text>
            <Text className="mt-3 text-xs text-textMuted">User ID: {userId}</Text>
          </View>
        </DashboardSectionCard>
      </ScrollView>
    </SafeAreaView>
  );
}
