using System;

/// <summary>Adds up the distance between GPS fixes. Does not depend on a GPS device.</summary>
public class GPSDistanceCalculator
{
    public const double EarthRadius = 6371000; // metres

    private double startTime;
    private double lastLatitude;
    private double lastLongitude;
    private double lastTimestamp;

    /// <summary>True after the first fix of the workout.</summary>
    public bool HasFix { get; private set; }
    public double TotalDistance { get; private set; } // metres

    /// <summary>Clears the distance. Fixes measured before startTime (seconds since 1970, UTC) are ignored.</summary>
    public void Reset(double startTime)
    {
        this.startTime = startTime;
        HasFix = false;
        TotalDistance = 0;
    }

    /// <summary>False for a fix from before the start and for a repeated fix.</summary>
    public bool IsNewFix(double timestamp) => timestamp >= startTime && (!HasFix || timestamp > lastTimestamp);

    /// <summary>Adds the distance from the previous fix. The first fix is the starting point.</summary>
    public void AddFix(double latitude, double longitude, double timestamp)
    {
        if (!IsNewFix(timestamp))
        {
            return;
        }

        if (HasFix)
        {
            TotalDistance += CalculateDistance(lastLatitude, lastLongitude, latitude, longitude);
        }

        lastLatitude = latitude;
        lastLongitude = longitude;
        lastTimestamp = timestamp;
        HasFix = true;
    }

    /// <summary>Haversine distance in metres between two points in degrees.</summary>
    public static double CalculateDistance(double lat1, double lon1, double lat2, double lon2)
    {
        double dLat = DegreesToRadians(lat2 - lat1);
        double dLon = DegreesToRadians(lon2 - lon1);
        lat1 = DegreesToRadians(lat1);
        lat2 = DegreesToRadians(lat2);

        double a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                   Math.Sin(dLon / 2) * Math.Sin(dLon / 2) * Math.Cos(lat1) * Math.Cos(lat2);
        double c = 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
        return EarthRadius * c;
    }

    public static double DegreesToRadians(double degrees) => degrees * Math.PI / 180;
}
