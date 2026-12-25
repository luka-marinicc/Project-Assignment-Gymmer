using System;

public enum RouteStatus
{
    WaitingForStart,
    OnRoute,
    OffRoute
}

/// <summary>
/// Follows the user along a route from GPS coordinates. Progress is a place on the route, not the distance the
/// user travelled: it decreases when the user walks back. Create one per workout or call Reset.
/// </summary>
public class RouteProgress
{
    /// <summary>The user must come this close to the first route point to start.</summary>
    public const double StartRadius = 20; // metres, the largest GPS error that GPS accepts

    /// <summary>The user is off the route beyond this distance.</summary>
    public const double OffRouteDistance = 25; // metres, above StartRadius so that a started user is on the route

    // Progress can change by the distance the user moved plus this margin for GPS error and cut corners.
    private const double SearchMargin = 20; // metres

    // One metre away from the expected progress counts as much as half a metre away from the route. This selects
    // the right segment where segments overlap. Below 1, so that the nearest point wins on a single segment.
    private const double ProgressWeight = 0.5;

    private readonly RouteGeometry route;
    private (double Latitude, double Longitude) lastFix;

    // The last fix that moved progress forward. Comparing with it, instead of with the previous fix, shows that a
    // user who turned back just before a turnaround is on the way back.
    private (double Latitude, double Longitude) forwardFix;
    private double forwardProgress; // metres
    private double movedSinceForwardFix; // metres

    public RouteProgress(RouteGeometry route)
    {
        this.route = route ?? throw new ArgumentNullException(nameof(route));
        Reset();
    }

    public RouteStatus Status { get; private set; }

    /// <summary>Metres from the route start. Keeps the last valid value while the user is off the route.</summary>
    public double ProgressMetres { get; private set; }

    /// <summary>
    /// Metres to the route start while waiting, otherwise to the part of the route the user can have reached.
    /// Null before the first fix.
    /// </summary>
    public double? DistanceFromRoute { get; private set; }

    /// <summary>Prepares for a new workout. The user must start near the route beginning again.</summary>
    public void Reset()
    {
        Status = RouteStatus.WaitingForStart;
        ProgressMetres = 0;
        DistanceFromRoute = null;
        forwardProgress = 0;
        movedSinceForwardFix = 0;
    }

    /// <summary>Adds a GPS fix in degrees. Call in time order. Repeated fixes do no harm.</summary>
    /// <param name="canStart">False only updates the distance from the route beginning while waiting for the start.</param>
    public void AddFix(double latitude, double longitude, bool canStart = true)
    {
        // Also rejects NaN.
        if (!(Math.Abs(latitude) <= 90 && Math.Abs(longitude) <= 180))
        {
            throw new ArgumentOutOfRangeException(nameof(latitude), $"Invalid coordinates: {latitude}, {longitude}.");
        }

        var fix = (latitude, longitude);
        if (Status == RouteStatus.WaitingForStart)
        {
            DistanceFromRoute = Distance(route.GetPosition(0), fix);
            if (!canStart || DistanceFromRoute > StartRadius)
            {
                return;
            }

            lastFix = forwardFix = fix;
        }

        movedSinceForwardFix += Distance(lastFix, fix);
        lastFix = fix;

        double reach = movedSinceForwardFix + SearchMargin;
        // Assume that the user moved forward. The straight line ignores GPS outliers since the forward fix.
        double expected = forwardProgress + Distance(forwardFix, fix);
        double nearest = double.PositiveInfinity;
        double bestCost = double.PositiveInfinity;
        (double Distance, double DistanceFromRoute) best = default;
        foreach (var candidate in route.Project(
            latitude, longitude, forwardProgress - reach, forwardProgress + reach))
        {
            nearest = Math.Min(nearest, candidate.DistanceFromRoute);
            double cost = candidate.DistanceFromRoute + ProgressWeight * Math.Abs(candidate.Distance - expected);
            if (candidate.DistanceFromRoute <= OffRouteDistance && cost < bestCost)
            {
                bestCost = cost;
                best = candidate;
            }
        }

        if (double.IsPositiveInfinity(bestCost))
        {
            Status = RouteStatus.OffRoute;
            DistanceFromRoute = nearest;
            return;
        }

        Status = RouteStatus.OnRoute;
        ProgressMetres = best.Distance;
        DistanceFromRoute = best.DistanceFromRoute;
        if (ProgressMetres >= forwardProgress)
        {
            forwardFix = fix;
            forwardProgress = ProgressMetres;
            movedSinceForwardFix = 0;
        }
    }

    private static double Distance(
        (double Latitude, double Longitude) from, (double Latitude, double Longitude) to) =>
        GPSDistanceCalculator.CalculateDistance(from.Latitude, from.Longitude, to.Latitude, to.Longitude);
}
