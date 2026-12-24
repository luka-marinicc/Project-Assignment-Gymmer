using System;
using System.Reflection;
using NUnit.Framework;
using UnityEngine;

/// <summary>Edit Mode tests with simulated fixes. They need no GPS hardware, Vuforia or backend.</summary>
public class GPSWorkoutTests
{
    private const double Latitude = 46.55;
    private const double Longitude = 15.64;
    private const double DegreesPerMetre = 180 / (Math.PI * 6371000); // along a meridian

    private GPSDistanceCalculator calculator;
    private GameObject gpsObject;
    private GameObject sessionObject;
    private GPS gps;
    private WorkoutDistance workoutDistance;
    private WorkoutSession session;
    private double gpsTime; // later than the workout start, so simulated fixes are fresh

    [SetUp]
    public void SetUp()
    {
        calculator = new GPSDistanceCalculator();
        calculator.Reset(100);

        gpsObject = new GameObject("GPS");
        gps = gpsObject.AddComponent<GPS>();
        SetProperty("Instance", gps);

        sessionObject = new GameObject("Session");
        session = sessionObject.AddComponent<WorkoutSession>();
        workoutDistance = sessionObject.GetComponent<WorkoutDistance>();
        Invoke(session, "Awake"); // Unity does not call Awake or Update in Edit Mode.

        gpsTime = DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 60;
    }

    [TearDown]
    public void TearDown()
    {
        UnityEngine.Object.DestroyImmediate(sessionObject);
        UnityEngine.Object.DestroyImmediate(gpsObject);
        SetProperty("Instance", null);
    }

    [TestCase(0, 0, 1, 0, 111194.93, 0.01, TestName = "Haversine: one degree of latitude")]
    [TestCase(0, 0, 0, 1, 111194.93, 0.01, TestName = "Haversine: one degree of longitude at the equator")]
    [TestCase(36.12, -86.67, 33.94, -118.40, 2886444.44, 0.01, TestName = "Haversine: Nashville to Los Angeles airport")]
    [TestCase(Latitude, Longitude, Latitude, Longitude, 0, 0, TestName = "Haversine: identical coordinates")]
    public void CalculateDistance(double lat1, double lon1, double lat2, double lon2, double expected, double tolerance)
    {
        Assert.That(GPSDistanceCalculator.CalculateDistance(lat1, lon1, lat2, lon2), Is.EqualTo(expected).Within(tolerance));
    }

    [Test]
    public void FirstFixIsStartingPoint()
    {
        AddFixAt(0, 100);
        Assert.That(calculator.HasFix, Is.True);
        Assert.That(calculator.TotalDistance, Is.Zero);
    }

    [Test]
    public void RepeatedTimestampIsIgnored()
    {
        AddFixAt(0, 100);
        AddFixAt(10, 105);
        AddFixAt(10, 105);
        AddFixAt(50, 105);
        Assert.That(calculator.TotalDistance, Is.EqualTo(10).Within(0.001));
    }

    [Test]
    public void OutOfOrderFixIsIgnored()
    {
        AddFixAt(0, 100);
        AddFixAt(10, 105);
        AddFixAt(50, 103);
        AddFixAt(20, 110);
        Assert.That(calculator.TotalDistance, Is.EqualTo(20).Within(0.001));
    }

    [Test]
    public void StaleFixIsNotStartingPoint()
    {
        AddFixAt(-500, 99);
        Assert.That(calculator.HasFix, Is.False);
        AddFixAt(0, 100);
        AddFixAt(10, 105);
        Assert.That(calculator.TotalDistance, Is.EqualTo(10).Within(0.001));
    }

    [Test]
    public void ResetClearsDistanceAndPreviousFix()
    {
        AddFixAt(0, 100);
        AddFixAt(10, 105);
        calculator.Reset(200);
        Assert.That(calculator.TotalDistance, Is.Zero);

        AddFixAt(500, 200);
        Assert.That(calculator.TotalDistance, Is.Zero, "No jump from the previous workout");
    }

    [Test]
    public void AveragePaceOf400MetresIn144SecondsIsSix()
    {
        Assert.That(WorkoutSession.CalculatePace(144, 400), Is.EqualTo(6).Within(1e-9));
    }

    [Test]
    public void PaceIsUnavailableWithoutDistance()
    {
        Assert.That(WorkoutSession.CalculatePace(60, 0), Is.Null);
    }

    [Test]
    public void Simulated400MetreRoute()
    {
        session.StartWorkout();
        RunRoute(1000);

        Assert.That(session.DistanceMetres, Is.EqualTo(400).Within(0.5));
        Assert.That(session.ElapsedSeconds, Is.EqualTo(144).Within(1e-6));
        Assert.That(session.AveragePace, Is.EqualTo(6).Within(0.01));
    }

    [Test]
    public void TimeStartsAtFirstFreshFix()
    {
        session.StartWorkout();
        Tick(1000);
        Fix(0, 0, gpsTime - 3600, 1010); // cached reading from before the workout
        Assert.That(session.ElapsedSeconds, Is.Zero);

        Fix(0, 0, gpsTime, 1020);
        Assert.That(session.ElapsedSeconds, Is.Zero);

        Tick(1030);
        Assert.That(session.ElapsedSeconds, Is.EqualTo(10));
        Assert.That(session.AveragePace, Is.Null, "Standing still has no pace");
    }

    [Test]
    public void StopPreservesFinalValues()
    {
        session.StartWorkout();
        RunRoute(1000);
        double distance = session.DistanceMetres;

        session.StopWorkout();
        Fix(1000, 1000, gpsTime + 500, 2000);

        Assert.That(session.IsActive, Is.False);
        Assert.That(gps.Status, Is.EqualTo(GPSStatus.Stopped));
        Assert.That(session.ElapsedSeconds, Is.EqualTo(144).Within(1e-6));
        Assert.That(session.DistanceMetres, Is.EqualTo(distance));
    }

    [Test]
    public void NewWorkoutResetsSession()
    {
        session.StartWorkout();
        RunRoute(1000);
        session.StopWorkout();
        session.StartWorkout();
        Tick(3000);

        Assert.That(session.ElapsedSeconds, Is.Zero);
        Assert.That(session.DistanceMetres, Is.Zero);
        Assert.That(session.AveragePace, Is.Null);
    }

    [TestCase(60, 160, 166.667, 6.667, PartnerStatus.Behind, TestName = "Partner: user is 6.7 m behind")]
    [TestCase(60, 200, 166.667, -33.333, PartnerStatus.Ahead, TestName = "Partner: user is ahead")]
    [TestCase(72, 200, 200, 0, PartnerStatus.OnTarget, TestName = "Partner: user is on target")]
    [TestCase(360, 900, 1000, 100, PartnerStatus.Behind, TestName = "Partner: reaches the target distance")]
    [TestCase(600, 900, 1000, 100, PartnerStatus.Behind, TestName = "Partner: stops at the target distance")]
    public void PartnerProgress(double seconds, double userMetres, double partnerMetres, double difference, PartnerStatus status)
    {
        var partner = new VirtualPartner(session, 6, 1000);
        session.StartWorkout();
        RunStraight(seconds, userMetres);

        Assert.That(partner.DistanceMetres, Is.EqualTo(partnerMetres).Within(0.01));
        Assert.That(partner.DifferenceMetres, Is.EqualTo(difference).Within(0.01));
        Assert.That(partner.UserStatus, Is.EqualTo(status));
    }

    [Test]
    public void NewWorkoutResetsPartner()
    {
        var partner = new VirtualPartner(session, 6, 1000);
        session.StartWorkout();
        RunStraight(60, 0);
        Assert.That(partner.DistanceMetres, Is.GreaterThan(0));

        session.StartWorkout();
        Assert.That(partner.DistanceMetres, Is.Zero);
        Assert.That(partner.DifferenceMetres, Is.Zero);
        Assert.That(partner.UserStatus, Is.EqualTo(PartnerStatus.OnTarget));
    }

    [TestCase(0, 1000)]
    [TestCase(-6, 1000)]
    [TestCase(double.NaN, 1000)]
    [TestCase(6, 0)]
    [TestCase(6, double.PositiveInfinity)]
    public void PartnerRejectsInvalidTarget(double pace, double metres)
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => new VirtualPartner(session, pace, metres));
    }

    private void AddFixAt(double metresNorth, double timestamp)
    {
        calculator.AddFix(Latitude + metresNorth * DegreesPerMetre, Longitude, timestamp);
    }

    // 200 m north, then 200 m east: 40 steps of 10 m, one every 3.6 s, 144 s in total.
    private void RunRoute(double clock)
    {
        for (int i = 0; i <= 40; i++)
        {
            Fix(Math.Min(i, 20) * 10, Math.Max(i - 20, 0) * 10, gpsTime + i * 3.6, clock + i * 3.6);
        }
    }

    // North at a constant speed, in 20 steps.
    private void RunStraight(double seconds, double metres)
    {
        for (int i = 0; i <= 20; i++)
        {
            Fix(metres * i / 20, 0, gpsTime + seconds * i / 20, 1000 + seconds * i / 20);
        }
    }

    private void Fix(double metresNorth, double metresEast, double timestamp, double clock)
    {
        SetProperty("latitude", Latitude + metresNorth * DegreesPerMetre);
        SetProperty("longitude", Longitude + metresEast * DegreesPerMetre / Math.Cos(Latitude * Math.PI / 180));
        SetProperty("timestamp", timestamp);
        Tick(clock);
    }

    private void Tick(double clock)
    {
        Invoke(workoutDistance, "Update");
        Invoke(session, "UpdateTime", clock);
    }

    // GPS values are read-only to the app, so the tests set them through reflection.
    private void SetProperty(string name, object value) => typeof(GPS).GetProperty(name).SetValue(gps, value);

    private static void Invoke(object target, string method, params object[] arguments)
    {
        target.GetType().GetMethod(method, BindingFlags.Instance | BindingFlags.NonPublic).Invoke(target, arguments);
    }
}
