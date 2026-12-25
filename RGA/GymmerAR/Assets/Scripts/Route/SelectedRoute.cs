using System;
using System.IO;
using UnityEngine;

/// <summary>
/// Holds the received GPX route in memory only. It stays available in all scenes and through login, and is lost
/// when the app closes.
/// </summary>
public static class SelectedRoute
{
    public const int MaxFileSize = 5 * 1024 * 1024; // bytes, the same limit as in the mobile app

    /// <summary>A valid GPX file for <see cref="RouteWorkout"/>. Null when no route is selected.</summary>
    public static byte[] Gpx { get; private set; }

    /// <summary>Zero when no route is selected.</summary>
    public static double LengthMetres { get; private set; }

    /// <summary>Validates and selects a GPX file. An invalid file keeps the current route.</summary>
    /// <exception cref="FormatException">The file is too large or is not a valid GPX file.</exception>
    /// <exception cref="ArgumentException">The route has no length.</exception>
    public static void Select(byte[] gpx)
    {
        if (gpx.Length > MaxFileSize)
        {
            throw new FormatException("The GPX file is larger than 5 MiB.");
        }

        using (var stream = new MemoryStream(gpx))
        {
            LengthMetres = new RouteGeometry(GpxParser.Parse(stream)).TotalDistance;
            Gpx = gpx;
        }
    }

    // Domain reload is disabled in this project, so statics survive between Play sessions.
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
    public static void Clear()
    {
        Gpx = null;
        LengthMetres = 0;
    }
}
