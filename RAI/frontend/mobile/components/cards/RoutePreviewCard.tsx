import { memo } from 'react';
import { Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

import DashboardSectionCard from 'components/cards/DashboardSectionCard';
import PrimaryButton from 'components/ui/PrimaryButton';
import { getRouteRegion } from 'lib/route-region';
import type { ImportedRoute } from 'types/route';

type RoutePreviewCardProps = {
  route: ImportedRoute;
  onStart?: (route: ImportedRoute) => void;
};

const CENTER = { x: 0.5, y: 0.5 };

function RoutePreviewCard({ route, onStart }: RoutePreviewCardProps) {
  const { name, points, distanceMeters } = route;

  return (
    <DashboardSectionCard title="Imported Route" subtitle={name}>
      <View className="h-64 overflow-hidden rounded-3xl border border-muted bg-card">
        {/* The map reads initialRegion only once, so a new route needs a new map. */}
        <MapView
          key={route.fileUri}
          style={{ width: '100%', height: '100%' }}
          initialRegion={getRouteRegion(points)}
          rotateEnabled={false}
          pitchEnabled={false}
          toolbarEnabled={false}>
          <Polyline coordinates={points} strokeColor="#00a97f" strokeWidth={5} lineJoin="round" />

          {/* On a loop the smaller start marker stays visible on top of the finish marker. */}
          <Marker coordinate={points[points.length - 1]} title="Finish" anchor={CENTER} zIndex={1}>
            <View className="h-6 w-6 rounded-full border-2 border-white bg-danger" />
          </Marker>
          <Marker coordinate={points[0]} title="Start" anchor={CENTER} zIndex={2}>
            <View className="h-4 w-4 rounded-full border-2 border-white bg-accent" />
          </Marker>
        </MapView>
      </View>

      <View className="mt-4 flex-row items-center gap-4">
        <View className="flex-row items-center gap-2">
          <View className="h-3 w-3 rounded-full bg-accent" />
          <Text className="text-sm text-text">Start</Text>
        </View>
        <View className="flex-row items-center gap-2">
          <View className="h-3 w-3 rounded-full bg-danger" />
          <Text className="text-sm text-text">Finish</Text>
        </View>
      </View>

      <Text className="mt-4 font-semibold text-text">
        Total distance: {(distanceMeters / 1000).toFixed(2)} km
      </Text>

      {onStart && (
        <View className="mt-4">
          <PrimaryButton
            title="Start as activity"
            variant="secondary"
            onPress={() => onStart(route)}
          />
        </View>
      )}
    </DashboardSectionCard>
  );
}

// The Activity screen renders on every step, and a route can have thousands of points.
export default memo(RoutePreviewCard);
