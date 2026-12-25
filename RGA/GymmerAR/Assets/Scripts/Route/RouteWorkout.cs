using System;
using System.IO;

/// <summary>
/// A workout along a GPX route against a virtual partner. The caller supplies GPS fixes and the time, so it needs
/// no scene. Times are in seconds from any clock that never goes back, such as Time.realtimeSinceStartupAsDouble.
/// </summary>
public class RouteWorkout : IWorkoutProgress
{
    // The route is completed this close to its end, because GPS error can hide the last metres. A short route uses
    // a part of its length, otherwise it would be completed near the start.
    private const double MaxFinishRadius = RouteProgress.StartRadius; // metres along the route
    private const double FinishRadiusShare = 0.1; // of the route length

    // The user must also travel this part of the route length. The end of a loop or of a very short route is so
    // close to the start that GPS error alone could complete it.
    private const double MinTravelledShare = 0.5;

    private readonly RouteGeometry route;
    private readonly RouteProgress progress;
    private readonly GPSDistanceCalculator travelled = new GPSDistanceCalculator(); // from the route start
    private double? startTime; // null until the user reaches the start

    /// <param name="gpx">GPX file. The caller closes the stream.</param>
    /// <param name="targetPace">Partner pace in decimal minutes per kilometre.</param>
    /// <exception cref="System.FormatException">The GPX file is not valid.</exception>
    /// <exception cref="System.ArgumentException">The route has no length or the pace is not positive.</exception>
    public RouteWorkout(Stream gpx, double targetPace)
    {
        route = new RouteGeometry(GpxParser.Parse(gpx));
        progress = new RouteProgress(route);
        Partner = new VirtualPartner(this, targetPace, route.TotalDistance);
    }

    /// <summary>Partner progress and the signed gap: positive when the user is behind, negative when ahead.</summary>
    public VirtualPartner Partner { get; }

    /// <summary>Partner position in degrees.</summary>
    public (double Latitude, double Longitude) PartnerPosition => route.GetPosition(Partner.DistanceMetres);

    /// <summary>Partner direction in degrees clockwise from north.</summary>
    public double PartnerBearing => route.GetBearing(Partner.DistanceMetres);

    public double RouteLengthMetres => route.TotalDistance;

    /// <summary>Time since the user reached the start. Runs while off the route and stops at completion.</summary>
    public double ElapsedSeconds { get; private set; }

    /// <summary>User progress along the route, not the GPS distance travelled.</summary>
    public double DistanceMetres => progress.ProgressMetres;

    public RouteStatus RouteStatus => progress.Status;

    /// <summary>See <see cref="RouteProgress.DistanceFromRoute"/>.</summary>
    public double? DistanceFromRoute => progress.DistanceFromRoute;

    /// <summary>True when the user has finished the route. The workout then stays unchanged until Reset.</summary>
    public bool IsCompleted { get; private set; }

    /// <summary>Adds a new GPS fix in degrees. Call in time order, without fixes from before the workout.</summary>
    public void AddFix(double latitude, double longitude, double now)
    {
        if (IsCompleted)
        {
            return;
        }

        progress.AddFix(latitude, longitude);
        if (RouteStatus == RouteStatus.WaitingForStart)
        {
            return;
        }

        if (startTime == null)
        {
            travelled.Reset(now);
        }

        travelled.AddFix(latitude, longitude, now);
        UpdateTime(now);
        double finishRadius = Math.Min(MaxFinishRadius, RouteLengthMetres * FinishRadiusShare);
        IsCompleted = DistanceMetres >= RouteLengthMetres - finishRadius
            && travelled.TotalDistance >= RouteLengthMetres * MinTravelledShare;
    }

    /// <summary>Moves the partner between GPS fixes. Does nothing before the start and after completion.</summary>
    public void UpdateTime(double now)
    {
        if (IsCompleted || RouteStatus == RouteStatus.WaitingForStart)
        {
            return;
        }

        startTime ??= now;
        ElapsedSeconds = now - startTime.Value;
    }

    /// <summary>Prepares the same route for a new workout. The user must return to the start.</summary>
    public void Reset()
    {
        progress.Reset();
        startTime = null;
        ElapsedSeconds = 0;
        IsCompleted = false;
    }
}
