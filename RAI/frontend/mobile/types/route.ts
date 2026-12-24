export type RoutePoint = {
  latitude: number;
  longitude: number;
};

export type ImportedRoute = {
  fileUri: string; // unique for every import
  name: string;
  points: RoutePoint[];
  distanceMeters: number;
};
