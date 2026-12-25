using System;
using UnityEngine;

/// <summary>Measures the live workout distance from GPS. Tracking must be started separately with GPS.StartTracking.</summary>
public class WorkoutDistance : MonoBehaviour
{
    private readonly GPSDistanceCalculator calculator = new GPSDistanceCalculator();
    private RouteWorkout route; // null in a free workout
    private bool isActive;

    public bool HasFix => calculator.HasFix;
    public double TotalDistance => calculator.TotalDistance; // metres

    /// <param name="route">Optional. Distance then starts with RouteWorkout.Start, so the way there does not count.</param>
    public void StartWorkout(RouteWorkout route = null)
    {
        this.route = route;
        // shortcut: compares GPS time with the phone clock, revisit if phones with a wrong clock must work.
        calculator.Reset(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0);
        isActive = true;
    }

    /// <summary>Stops adding distance. TotalDistance stays available until the next StartWorkout.</summary>
    public void StopWorkout() => isActive = false;

    private void Update() => ReadGps(Time.realtimeSinceStartupAsDouble);

    private void ReadGps(double now)
    {
        var gps = GPS.Instance;
        if (!isActive || gps == null || !calculator.IsNewFix(gps.timestamp))
        {
            return;
        }

        if (route != null)
        {
            route.AddFix(gps.latitude, gps.longitude, now);
            if (route.RouteStatus == RouteStatus.WaitingForStart)
            {
                return;
            }
        }

        calculator.AddFix(gps.latitude, gps.longitude, gps.timestamp);
    }
}
