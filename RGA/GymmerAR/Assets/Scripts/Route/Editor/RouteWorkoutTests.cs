using System;
using System.IO;
using System.Linq;
using System.Text;
using NUnit.Framework;

/// <summary>Edit Mode tests of a complete route workout, from GPX text and simulated fixes.</summary>
public class RouteWorkoutTests
{
    private const double Latitude = 46.55;
    private const double Longitude = 15.64;
    private const double DegreesPerMetre = 180 / (Math.PI * GPSDistanceCalculator.EarthRadius);
    private const double Tolerance = 0.1; // metres
    private const double TargetPace = 5; // min/km, 10 m in 3 s

    private RouteWorkout workout;
    private (double East, double North) user;
    private double clock;

    [SetUp]
    public void SetUp()
    {
        // 600 m: 200 m north, 200 m east, 200 m south.
        CreateWorkout((0, 0), (0, 200), (200, 200), (200, 0));
        clock = 1000;
    }

    private void CreateWorkout(params (double East, double North)[] route)
    {
        string points = string.Concat(route.Select(point =>
        {
            var (latitude, longitude) = ToDegrees(point.East, point.North);
            return FormattableString.Invariant($"<trkpt lat='{latitude:R}' lon='{longitude:R}'/>");
        }));
        string gpx = "<gpx xmlns='http://www.topografix.com/GPX/1/1'><trk><trkseg>" + points + "</trkseg></trk></gpx>";
        using (var stream = new MemoryStream(Encoding.UTF8.GetBytes(gpx)))
        {
            workout = new RouteWorkout(stream, TargetPace);
        }
    }

    [Test]
    public void OnlyStartBeginsTheWorkout()
    {
        var start = ToDegrees(0, 0);
        workout.AddFix(start.Latitude, start.Longitude, clock);
        workout.UpdateTime(clock + 60);
        Assert.That(workout.IsAtStart, Is.True);
        AssertState(RouteStatus.WaitingForStart, seconds: 0, userMetres: 0, partnerMetres: 0);

        var (latitude, longitude) = ToDegrees(0, -30);
        Assert.That(workout.Start(latitude, longitude, clock + 60), Is.False);
        Assert.That(workout.IsAtStart, Is.False);

        Assert.That(workout.Start(start.Latitude, start.Longitude, clock + 90), Is.True);
        Assert.That(workout.Start(start.Latitude, start.Longitude, clock + 95), Is.False);
        workout.UpdateTime(clock + 100);
        Assert.That(workout.ElapsedSeconds, Is.EqualTo(10));
    }

    [TestCase(15, false, TestName = "Completion: 15 m route")]
    [TestCase(35, false, TestName = "Completion: 35 m route")]
    [TestCase(15, true, TestName = "Completion: 60 m loop")]
    [TestCase(100, true, TestName = "Completion: 400 m loop")]
    public void IsNotCompletedAtTheStart(double side, bool loop)
    {
        (double East, double North)[] route = loop
            ? new[] { (0.0, 0.0), (0, side), (side, side), (side, 0), (0, 0) }
            : new[] { (0.0, 0.0), (0, side) };
        CreateWorkout(route);

        // The first fix can be anywhere in the start radius, also beyond the end of a short route.
        foreach (var (east, north) in new[] { (0, 19), (0, -19), (19, 0), (-19, 0) })
        {
            workout.Reset();
            Fix(east, north);
            Assert.That(workout.RouteStatus, Is.EqualTo(RouteStatus.OnRoute));
            Assert.That(workout.IsCompleted, Is.False);
        }

        // Standing at the start with GPS error.
        workout.Reset();
        for (int i = 0; i < 120; i++)
        {
            clock++;
            Fix(5 * Math.Sin(i * 2.4), 5 * Math.Cos(i * 2.4));
            Assert.That(workout.IsCompleted, Is.False, $"fix {i}");
        }

        user = (0, 0);
        foreach (var (east, north) in route.Skip(1))
        {
            Assert.That(workout.IsCompleted, Is.False);
            WalkTo(east, north, 30);
        }

        Assert.That(workout.IsCompleted, Is.True);
    }

    [Test]
    public void CompleteWorkoutWithTurnsAndDetour()
    {
        Assert.That(workout.RouteLengthMetres, Is.EqualTo(600).Within(Tolerance));

        // Walking to the start takes no workout time.
        user = (0, -100);
        WalkTo(0, -30, 60);
        AssertState(RouteStatus.WaitingForStart, seconds: 0, userMetres: 0, partnerMetres: 0);
        AssertPartner(0, 0, 0);

        Fix(0, 0);
        AssertState(RouteStatus.OnRoute, 0, 0, 0);

        // Faster than the partner on the first leg.
        WalkTo(0, 150, 30);
        AssertState(RouteStatus.OnRoute, 30, 150, 100);
        Assert.That(workout.Partner.UserStatus, Is.EqualTo(PartnerStatus.Ahead));
        AssertPartner(0, 100, 0);

        WalkTo(0, 200, 15);
        WalkTo(50, 200, 15);
        AssertState(RouteStatus.OnRoute, 60, 250, 200);
        AssertPartner(0, 200, 90); // at the first turn

        // Detour: progress stays, while the time and the partner continue.
        WalkTo(50, 300, 30);
        AssertState(RouteStatus.OffRoute, 90, 250, 300);
        Assert.That(workout.DistanceFromRoute, Is.EqualTo(100).Within(Tolerance));
        Assert.That(workout.Partner.UserStatus, Is.EqualTo(PartnerStatus.Behind));
        AssertPartner(100, 200, 90);

        WalkTo(100, 300, 15);
        WalkTo(100, 200, 30);
        AssertState(RouteStatus.OnRoute, 135, 300, 450);
        AssertPartner(200, 150, 180);

        // The partner moves between fixes and waits at the finish.
        workout.UpdateTime(clock + 15);
        AssertState(RouteStatus.OnRoute, 150, 300, 500);
        WalkTo(200, 200, 60);
        AssertState(RouteStatus.OnRoute, 195, 400, 600);
        Assert.That(workout.Partner.HasFinished, Is.True);
        AssertPartner(200, 0, 180);
        Assert.That(workout.IsCompleted, Is.False);

        WalkTo(200, 25, 35);
        Assert.That(workout.IsCompleted, Is.False);
        Fix(200, 15);
        Assert.That(workout.IsCompleted, Is.True);
        AssertState(RouteStatus.OnRoute, 230, 585, 600);

        // The result stays after the finish.
        WalkTo(400, 0, 60);
        workout.UpdateTime(clock);
        Assert.That(workout.IsCompleted, Is.True);
        AssertState(RouteStatus.OnRoute, 230, 585, 600);

        workout.Reset();
        Assert.That(workout.IsCompleted, Is.False);
        workout.UpdateTime(clock);
        Fix(200, 0); // still at the finish
        AssertState(RouteStatus.WaitingForStart, 0, 0, 0);

        user = (0, 0);
        WalkTo(0, 100, 30);
        AssertState(RouteStatus.OnRoute, 30, 100, 100);
        Assert.That(workout.Partner.UserStatus, Is.EqualTo(PartnerStatus.OnTarget));
    }

    // At a constant speed, in 20 steps.
    private void WalkTo(double east, double north, double seconds)
    {
        var (startEast, startNorth) = user;
        double startClock = clock;
        for (int i = 0; i <= 20; i++)
        {
            clock = startClock + seconds * i / 20;
            Fix(startEast + (east - startEast) * i / 20, startNorth + (north - startNorth) * i / 20);
        }
    }

    private void Fix(double east, double north)
    {
        user = (east, north);
        var (latitude, longitude) = ToDegrees(east, north);
        if (!workout.Start(latitude, longitude, clock)) // starts as soon as the user is near the beginning
        {
            workout.AddFix(latitude, longitude, clock);
        }
    }

    private void AssertState(RouteStatus status, double seconds, double userMetres, double partnerMetres)
    {
        Assert.That(workout.RouteStatus, Is.EqualTo(status));
        Assert.That(workout.ElapsedSeconds, Is.EqualTo(seconds).Within(1e-6));
        Assert.That(workout.DistanceMetres, Is.EqualTo(userMetres).Within(Tolerance));
        Assert.That(workout.Partner.DistanceMetres, Is.EqualTo(partnerMetres).Within(Tolerance));
        Assert.That(workout.Partner.DifferenceMetres, Is.EqualTo(partnerMetres - userMetres).Within(Tolerance));
    }

    private void AssertPartner(double east, double north, double bearing)
    {
        var (latitude, longitude) = ToDegrees(east, north);
        var partner = workout.PartnerPosition;
        Assert.That(GPSDistanceCalculator.CalculateDistance(
            partner.Latitude, partner.Longitude, latitude, longitude), Is.LessThan(Tolerance));
        Assert.That(workout.PartnerBearing, Is.EqualTo(bearing).Within(0.01));
    }

    private static (double Latitude, double Longitude) ToDegrees(double east, double north) =>
        (Latitude + north * DegreesPerMetre,
            Longitude + east * DegreesPerMetre / Math.Cos(Latitude * Math.PI / 180));
}
