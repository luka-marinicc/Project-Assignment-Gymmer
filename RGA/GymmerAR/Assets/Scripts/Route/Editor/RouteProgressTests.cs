using System;
using System.Linq;
using NUnit.Framework;

/// <summary>Edit Mode tests with simulated fixes, in metres east and north of the route start.</summary>
public class RouteProgressTests
{
    private const double Latitude = 46.55;
    private const double Longitude = 15.64;
    private const double DegreesPerMetre = 180 / (Math.PI * GPSDistanceCalculator.EarthRadius);
    private const double Tolerance = 0.1; // metres
    private const double Step = 5; // metres between fixes

    private RouteProgress progress;
    private (double East, double North) user;

    [Test]
    public void StraightRoute()
    {
        Start((0, 0), (0, 1000));
        WalkTo(8, 300);
        AssertOnRoute(300, 8);
        WalkTo(0, 1000);
        AssertOnRoute(1000, 0);
        WalkTo(0, 1015);
        AssertOnRoute(1000, 15); // never beyond the finish
    }

    [Test]
    public void WalkingBackReducesProgress()
    {
        Start((0, 0), (0, 1000));
        WalkTo(0, 300);
        WalkTo(0, 200);
        AssertOnRoute(200, 0);
    }

    [Test]
    public void TurningRoute()
    {
        Start((0, 0), (0, 200), (0, 200), (200, 200)); // with a duplicate point at the turn
        WalkTo(0, 195);
        AssertOnRoute(195, 0);
        WalkTo(0, 200);
        AssertOnRoute(200, 0);
        WalkTo(100, 200);
        AssertOnRoute(300, 0);
        WalkTo(100, 190);
        AssertOnRoute(300, 10);
    }

    [Test]
    public void CutCorner()
    {
        Start((0, 0), (0, 200), (200, 200));
        WalkTo(0, 170);
        WalkTo(30, 200);
        WalkTo(100, 200);
        AssertOnRoute(300, 0);
    }

    [Test]
    public void MustStartNearBeginning()
    {
        Start((0, 0), (0, 1000));
        Assert.That(progress.DistanceFromRoute, Is.Null);

        Fix(0, 500); // on the route, but not at the start
        Assert.That(progress.Status, Is.EqualTo(RouteStatus.WaitingForStart));
        Assert.That(progress.DistanceFromRoute, Is.EqualTo(500).Within(Tolerance));
        Assert.That(progress.ProgressMetres, Is.Zero);

        Fix(0, RouteProgress.StartRadius + 1);
        Assert.That(progress.Status, Is.EqualTo(RouteStatus.WaitingForStart));

        Fix(3, 10);
        AssertOnRoute(10, 3);
    }

    [Test]
    public void OffRouteKeepsProgressUntilReturn()
    {
        Start((0, 0), (0, 1000));
        WalkTo(0, 300);
        WalkTo(RouteProgress.OffRouteDistance - 1, 300);
        AssertOnRoute(300, 24);
        WalkTo(100, 300);
        AssertOffRoute(300, 100);
        WalkTo(100, 500); // parallel to the route
        AssertOffRoute(300, 100);
        WalkTo(0, 500);
        AssertOnRoute(500, 0);
    }

    [Test]
    public void ReturnsBehindLastProgress()
    {
        Start((0, 0), (0, 1000));
        WalkTo(0, 300);
        WalkTo(100, 300);
        WalkTo(100, 200);
        WalkTo(0, 200);
        AssertOnRoute(200, 0);
    }

    [Test]
    public void ContinuesAfterGpsGap()
    {
        Start((0, 0), (0, 1000));
        WalkTo(0, 300);
        Fix(0, 600);
        AssertOnRoute(600, 0);
    }

    [Test]
    public void RepeatedFixChangesNothing()
    {
        Start((0, 0), (0, 1000));
        WalkTo(5, 300);
        for (int i = 0; i < 100; i++)
        {
            Fix(5, 300);
        }

        AssertOnRoute(300, 5);
    }

    [TestCase(0, TestName = "Progress: out and back on the same path")]
    [TestCase(10, TestName = "Progress: out and back on two sides of a street")]
    public void OutAndBack(double width)
    {
        Start((0, 0), (0, 500), (width, 500), (width, 0));
        double travelled = 0;
        foreach (var (east, north) in new[] { (0.0, 500.0), (width, 500.0), (width, 0.0) })
        {
            double startEast = user.East, startNorth = user.North;
            double length = Length(east - startEast, north - startNorth);
            for (double done = Step; done <= length; done += Step)
            {
                Fix(startEast + (east - startEast) * done / length, startNorth + (north - startNorth) * done / length);
                AssertOnRoute(travelled + done, 0);
            }

            travelled += length;
        }
    }

    [TestCase(0, 3, TestName = "Progress: GPS noise, running out and back on the same path")]
    [TestCase(10, 3, TestName = "Progress: GPS noise, running out and back on two sides of a street")]
    [TestCase(0, 1.5, TestName = "Progress: GPS noise, walking out and back on the same path")]
    [TestCase(10, 1.5, TestName = "Progress: GPS noise, walking out and back on two sides of a street")]
    public void OutAndBackWithNoise(double width, double step)
    {
        for (int seed = 0; seed < 200; seed++)
        {
            var random = new System.Random(seed);
            Start((0, 0), (0, 300), (width, 300), (width, 0));
            double length = 600 + width;
            for (double travelled = 0; travelled <= length; travelled += step)
            {
                double east = Math.Min(width, Math.Max(0, travelled - 300));
                double north = travelled < 300 ? travelled : Math.Min(300, length - travelled);
                Fix(east + Noise(random), north + Noise(random));
                Assert.That(progress.ProgressMetres, Is.EqualTo(travelled).Within(50), $"Seed {seed}");
            }

            Assert.That(progress.Status, Is.EqualTo(RouteStatus.OnRoute), $"Seed {seed}");
            Assert.That(progress.ProgressMetres, Is.EqualTo(length).Within(15), $"Seed {seed}");
        }
    }

    [Test]
    public void TurningBackEarlyContinuesOnWayBack()
    {
        Start((0, 0), (0, 500), (0, 0));
        WalkTo(0, 492);
        WalkTo(0, 300);
        AssertOnRoute(700, 0);
        WalkTo(0, 0);
        AssertOnRoute(1000, 0);
    }

    [Test]
    public void GpsErrorTowardsNeighbouringSegmentDoesNotJump()
    {
        Start((0, 0), (0, 500), (10, 500), (10, 0));
        WalkTo(0, 250);
        Fix(9, 255); // 1 m from the way back
        AssertOnRoute(255, 9);
        WalkTo(0, 500);
        WalkTo(10, 500);
        WalkTo(10, 250);
        Fix(1, 245); // 1 m from the way out
        AssertOnRoute(765, 9);
    }

    [Test]
    public void GpsOutlierDoesNotSwitchOverlappingSegments()
    {
        Start((0, 0), (0, 500), (0, 0));
        WalkTo(0, 400);
        Fix(1000, 400);
        AssertOffRoute(400, 1000);
        Fix(0, 405);
        AssertOnRoute(405, 0);
    }

    [Test]
    public void LoopStartsAtZeroAndFinishesAtFullLength()
    {
        Start((0, 0), (0, 200), (200, 200), (200, 0), (0, 0));
        Fix(0, 0);
        AssertOnRoute(0, 0);
        WalkTo(0, 200);
        WalkTo(200, 200);
        WalkTo(200, 0);
        WalkTo(0, 0);
        AssertOnRoute(800, 0);
    }

    [Test]
    public void CrossingKeepsSegmentAndWrongBranchIsOffRoute()
    {
        // North through (0, 200), around a loop and back through it to the west.
        var route = new (double, double)[] { (0, 0), (0, 400), (200, 400), (200, 200), (-200, 200) };
        Start(route);
        WalkTo(0, 200);
        AssertOnRoute(200, 0);
        WalkTo(0, 300);
        AssertOnRoute(300, 0);

        Start(route);
        WalkTo(0, 200);
        WalkTo(-100, 200); // skips the loop
        Assert.That(progress.Status, Is.EqualTo(RouteStatus.OffRoute));
        Assert.That(progress.ProgressMetres, Is.EqualTo(200).Within(RouteProgress.OffRouteDistance));
    }

    [Test]
    public void ResetRequiresNewStart()
    {
        Start((0, 0), (0, 1000));
        WalkTo(0, 300);
        WalkTo(100, 300);
        progress.Reset();
        Assert.That(progress.Status, Is.EqualTo(RouteStatus.WaitingForStart));
        Assert.That(progress.ProgressMetres, Is.Zero);
        Assert.That(progress.DistanceFromRoute, Is.Null);

        Fix(0, 300);
        Assert.That(progress.Status, Is.EqualTo(RouteStatus.WaitingForStart));
        Fix(0, 0);
        AssertOnRoute(0, 0);
    }

    [TestCase(double.NaN, 15)]
    [TestCase(46, double.PositiveInfinity)]
    [TestCase(91, 15)]
    public void RejectsInvalidCoordinates(double latitude, double longitude)
    {
        Start((0, 0), (0, 1000));
        Assert.Throws<ArgumentOutOfRangeException>(() => progress.AddFix(latitude, longitude));
    }

    private void Start(params (double East, double North)[] route)
    {
        progress = new RouteProgress(new RouteGeometry(route.Select(point => ToDegrees(point.East, point.North))));
        user = (0, 0);
    }

    private void WalkTo(double east, double north)
    {
        var (startEast, startNorth) = user;
        double length = Length(east - startEast, north - startNorth);
        for (double done = 0; done < length; done += Step)
        {
            Fix(startEast + (east - startEast) * done / length, startNorth + (north - startNorth) * done / length);
        }

        Fix(east, north);
    }

    private void Fix(double east, double north)
    {
        user = (east, north);
        var (latitude, longitude) = ToDegrees(east, north);
        progress.AddFix(latitude, longitude);
    }

    private void AssertOnRoute(double progressMetres, double distanceFromRoute) =>
        AssertState(RouteStatus.OnRoute, progressMetres, distanceFromRoute);

    private void AssertOffRoute(double progressMetres, double distanceFromRoute) =>
        AssertState(RouteStatus.OffRoute, progressMetres, distanceFromRoute);

    private void AssertState(RouteStatus status, double progressMetres, double distanceFromRoute)
    {
        Assert.That(progress.Status, Is.EqualTo(status));
        Assert.That(progress.ProgressMetres, Is.EqualTo(progressMetres).Within(Tolerance));
        Assert.That(progress.DistanceFromRoute, Is.EqualTo(distanceFromRoute).Within(Tolerance));
    }

    /// <summary>GPS error up to 8 metres, usually below 4.</summary>
    private static double Noise(System.Random random) => 8 * (random.NextDouble() + random.NextDouble() - 1);

    private static double Length(double east, double north) => Math.Sqrt(east * east + north * north);

    private static (double Latitude, double Longitude) ToDegrees(double east, double north) =>
        (Latitude + north * DegreesPerMetre,
            Longitude + east * DegreesPerMetre / Math.Cos(Latitude * Math.PI / 180));
}
