using System;
using UnityEngine;

/// <summary>Measures the live workout distance from GPS. Tracking must be started separately with GPS.StartTracking.</summary>
public class WorkoutDistance : MonoBehaviour
{
    private readonly GPSDistanceCalculator calculator = new GPSDistanceCalculator();
    private bool isActive;

    public bool HasFix => calculator.HasFix;
    public double TotalDistance => calculator.TotalDistance; // metres

    public void StartWorkout()
    {
        // shortcut: compares GPS time with the phone clock, revisit if phones with a wrong clock must work.
        calculator.Reset(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0);
        isActive = true;
    }

    /// <summary>Stops adding distance. TotalDistance stays available until the next StartWorkout.</summary>
    public void StopWorkout() => isActive = false;

    private void Update()
    {
        var gps = GPS.Instance;
        if (isActive && gps != null)
        {
            calculator.AddFix(gps.latitude, gps.longitude, gps.timestamp);
        }
    }
}
