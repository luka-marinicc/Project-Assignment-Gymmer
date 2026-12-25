// The history endpoint fills days without a record with zeros, so an all-zero
// point means that nothing was recorded.
export const isRecorded = (point) =>
  point.steps > 0 || point.distance_meters > 0 || point.active_minutes > 0;

export const formatMinutes = (minutes) =>
  minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
