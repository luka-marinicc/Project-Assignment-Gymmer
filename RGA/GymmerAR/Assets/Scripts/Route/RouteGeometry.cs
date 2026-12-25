using System;
using System.Collections.Generic;
using System.Linq;

/// <summary>
/// Distances, positions and directions along a route. Points are joined by great circles, which match the
/// Haversine distance. Distances are in metres from the start and are clamped to the route.
/// </summary>
public class RouteGeometry
{
    private const double StartLength = 10; // metres

    private readonly (double Latitude, double Longitude)[] points;
    private readonly double[] cumulativeDistances;

    /// <param name="points">Coordinates in degrees, from <see cref="GpxParser"/>.</param>
    /// <exception cref="ArgumentException">The route has no length.</exception>
    public RouteGeometry(IEnumerable<(double Latitude, double Longitude)> points)
    {
        this.points = points.ToArray();
        cumulativeDistances = new double[this.points.Length];
        for (int i = 1; i < this.points.Length; i++)
        {
            var (fromLatitude, fromLongitude) = this.points[i - 1];
            var (toLatitude, toLongitude) = this.points[i];
            cumulativeDistances[i] = cumulativeDistances[i - 1] +
                GPSDistanceCalculator.CalculateDistance(fromLatitude, fromLongitude, toLatitude, toLongitude);
        }

        TotalDistance = cumulativeDistances.LastOrDefault();
        if (!(TotalDistance > 0)) // also rejects NaN
        {
            throw new ArgumentException("The route must have a length greater than zero.", nameof(points));
        }
    }

    /// <summary>Distance from the start to each point, including duplicate points.</summary>
    public IReadOnlyList<double> CumulativeDistances => Array.AsReadOnly(cumulativeDistances);

    public double TotalDistance { get; }

    /// <summary>
    /// Direction in which the route leaves the start, in degrees clockwise from north. Uses the first metres and not
    /// the first segment, because recorded routes often start with GPS noise.
    /// </summary>
    public double StartBearing => CalculateBearing(points[0], GetPosition(Math.Min(StartLength, TotalDistance / 2)));

    /// <summary>Position in degrees at a distance along the route.</summary>
    public (double Latitude, double Longitude) GetPosition(double distance)
    {
        int end = FindSegmentEnd(distance);
        if (distance <= 0)
        {
            return points[0];
        }

        if (distance >= TotalDistance)
        {
            return points[points.Length - 1];
        }

        // Travel from the segment start along its initial bearing.
        double angle = (distance - cumulativeDistances[end - 1]) / GPSDistanceCalculator.EarthRadius;
        double bearing = GPSDistanceCalculator.DegreesToRadians(CalculateBearing(points[end - 1], points[end]));
        double startLatitude = GPSDistanceCalculator.DegreesToRadians(points[end - 1].Latitude);
        double sinLatitude = Math.Sin(startLatitude) * Math.Cos(angle) +
                             Math.Cos(startLatitude) * Math.Sin(angle) * Math.Cos(bearing);
        double latitude = Math.Asin(Math.Max(-1, Math.Min(1, sinLatitude)));
        double longitudeChange = Math.Atan2(
            Math.Sin(bearing) * Math.Sin(angle) * Math.Cos(startLatitude),
            Math.Cos(angle) - Math.Sin(startLatitude) * sinLatitude);

        // IEEERemainder wraps the longitude to -180..180 when the route crosses the 180th meridian.
        return (RadiansToDegrees(latitude),
            Math.IEEERemainder(points[end - 1].Longitude + RadiansToDegrees(longitudeChange), 360));
    }

    /// <summary>
    /// Direction of travel in degrees clockwise from north, 0 to 360. At a turn it is the direction after
    /// the turn, at the finish the direction of arrival.
    /// </summary>
    public double GetBearing(double distance)
    {
        // shortcut: one bearing per segment, about 0.1 degrees off after 10 km; recalculate at the position for longer segments
        int end = FindSegmentEnd(distance);
        return CalculateBearing(points[end - 1], points[end]);
    }

    /// <summary>
    /// Projects a position onto every segment between two distances along the route. Returns the nearest point
    /// of each segment as its distance along the route and its distance from the position.
    /// </summary>
    public IEnumerable<(double Distance, double DistanceFromRoute)> Project(
        double latitude, double longitude, double fromDistance, double toDistance)
    {
        fromDistance = Math.Max(0, fromDistance);
        toDistance = Math.Min(TotalDistance, toDistance);
        for (int end = FindSegmentEnd(fromDistance);
             end < points.Length && cumulativeDistances[end - 1] <= toDistance; end++)
        {
            double segmentStart = cumulativeDistances[end - 1];
            double segmentEnd = cumulativeDistances[end];
            if (segmentStart == segmentEnd)
            {
                continue; // duplicate point
            }

            // Along-track distance: the part of the way to the position that follows the segment.
            var (startLatitude, startLongitude) = points[end - 1];
            double angle = GPSDistanceCalculator.CalculateDistance(
                startLatitude, startLongitude, latitude, longitude) / GPSDistanceCalculator.EarthRadius;
            double turn = GPSDistanceCalculator.DegreesToRadians(
                CalculateBearing(points[end - 1], (latitude, longitude)) - CalculateBearing(points[end - 1], points[end]));
            double along = Math.Atan2(Math.Sin(angle) * Math.Cos(turn), Math.Cos(angle)) *
                           GPSDistanceCalculator.EarthRadius;

            double distance = Math.Max(Math.Max(segmentStart, fromDistance),
                Math.Min(Math.Min(segmentEnd, toDistance), segmentStart + along));
            var (routeLatitude, routeLongitude) = GetPosition(distance);
            yield return (distance,
                GPSDistanceCalculator.CalculateDistance(latitude, longitude, routeLatitude, routeLongitude));
        }
    }

    /// <summary>Index of the point that ends the segment at this distance. The segment always has a length.</summary>
    private int FindSegmentEnd(double distance)
    {
        if (double.IsNaN(distance))
        {
            throw new ArgumentOutOfRangeException(nameof(distance), "The distance must be a number.");
        }

        // Binary search for the first point beyond the distance, or the first point at the finish.
        // Duplicate points share a cumulative distance, so they never end a segment.
        distance = Math.Max(0, distance);
        int low = 1;
        int high = points.Length - 1;
        while (low < high)
        {
            int middle = (low + high) / 2;
            if (cumulativeDistances[middle] > distance || cumulativeDistances[middle] >= TotalDistance)
            {
                high = middle;
            }
            else
            {
                low = middle + 1;
            }
        }

        return low;
    }

    private static double CalculateBearing(
        (double Latitude, double Longitude) from, (double Latitude, double Longitude) to)
    {
        double lat1 = GPSDistanceCalculator.DegreesToRadians(from.Latitude);
        double lat2 = GPSDistanceCalculator.DegreesToRadians(to.Latitude);
        double dLon = GPSDistanceCalculator.DegreesToRadians(to.Longitude - from.Longitude);

        double east = Math.Sin(dLon) * Math.Cos(lat2);
        double north = Math.Cos(lat1) * Math.Sin(lat2) - Math.Sin(lat1) * Math.Cos(lat2) * Math.Cos(dLon);
        return (RadiansToDegrees(Math.Atan2(east, north)) + 360) % 360;
    }

    /// <summary>
    /// Metres east and north of a reference position. Keeps the distance and the bearing from the reference.
    /// </summary>
    public static (double East, double North) ToLocal(
        (double Latitude, double Longitude) reference, (double Latitude, double Longitude) position)
    {
        double distance = GPSDistanceCalculator.CalculateDistance(
            reference.Latitude, reference.Longitude, position.Latitude, position.Longitude);
        double bearing = GPSDistanceCalculator.DegreesToRadians(CalculateBearing(reference, position));
        return (distance * Math.Sin(bearing), distance * Math.Cos(bearing));
    }

    private static double RadiansToDegrees(double radians) => radians * 180 / Math.PI;
}
