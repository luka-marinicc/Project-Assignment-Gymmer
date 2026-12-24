export type RoutePoint = {
  latitude: number;
  longitude: number;
};

export type ImportedRoute = {
  name: string;
  points: RoutePoint[];
  distanceMeters: number;
};
