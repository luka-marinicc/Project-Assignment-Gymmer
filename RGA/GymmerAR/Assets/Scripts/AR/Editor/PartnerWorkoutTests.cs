using System;
using System.Reflection;
using NUnit.Framework;
using UnityEngine;

/// <summary>Edit Mode tests with simulated workout progress. They need no GPS hardware or Vuforia tracking.</summary>
public class PartnerWorkoutTests
{
    private const double DegreesPerMetre = 1 / 111194.93;

    private GameObject gpsObject;
    private GameObject workoutObject;
    private GameObject placementObject;
    private GPS gps;
    private WorkoutSession session;
    private PartnerPlacement placement;
    private PartnerWorkout workout;

    [SetUp]
    public void SetUp()
    {
        gpsObject = new GameObject("GPS");
        gps = gpsObject.AddComponent<GPS>();
        Set(gps, "Instance", gps);

        placementObject = new GameObject("Placement");
        placementObject.SetActive(false); // no Vuforia objects are assigned
        placement = placementObject.AddComponent<PartnerPlacement>();

        workoutObject = new GameObject("Workout");
        workout = workoutObject.AddComponent<PartnerWorkout>();
        session = workoutObject.GetComponent<WorkoutSession>();
        SetField(workout, "placement", placement);
        SetField(workout, "partnerRoot", placementObject.transform); // a placeholder without an Animator
        Invoke(session, "Awake"); // Unity does not call Awake or Update in Edit Mode.
        Invoke(workout, "Awake");
    }

    [TearDown]
    public void TearDown()
    {
        UnityEngine.Object.DestroyImmediate(workoutObject);
        UnityEngine.Object.DestroyImmediate(placementObject);
        UnityEngine.Object.DestroyImmediate(gpsObject);
        Set(gps, "Instance", null);
    }

    [Test]
    public void NothingStartsByItself()
    {
        Invoke(workout, "Update");

        Assert.That(session.IsActive, Is.False);
        Assert.That(gps.Status, Is.EqualTo(GPSStatus.Stopped));
        Assert.That(placement.FollowUser, Is.False);
        Assert.That(workout.Movement, Is.EqualTo(PartnerMovement.Idle));
    }

    [TestCase(60, 100, 66.667f, TestName = "Workout: user is far behind")]
    [TestCase(60, 165.5, 2, TestName = "Workout: gap is below the minimum")]
    [TestCase(60, 200, 2, TestName = "Workout: user is ahead")]
    public void PartnerKeepsTheGap(double seconds, double userMetres, float expected)
    {
        workout.StartWorkout(6, 1000);
        Progress(seconds, userMetres);

        Assert.That(placement.FollowUser, Is.True);
        Assert.That(placement.DistanceAhead, Is.EqualTo(expected).Within(0.01f));
    }

    [TestCase(6, PartnerMovement.Running)]
    [TestCase(12, PartnerMovement.Walking)]
    public void MovementFollowsWorkoutStateAndSpeed(double pace, PartnerMovement moving)
    {
        workout.StartWorkout(pace, 1000);
        Assert.That(workout.Movement, Is.EqualTo(PartnerMovement.Idle), "before the first GPS fix");

        Progress(60, 50);
        Assert.That(workout.Movement, Is.EqualTo(moving));

        Progress(pace * 60, 900);
        Assert.That(workout.Movement, Is.EqualTo(PartnerMovement.Idle), "partner has finished");

        workout.StartWorkout(pace, 1000);
        Progress(60, 50);
        workout.StopWorkout();
        Invoke(workout, "Update");
        Assert.That(workout.Movement, Is.EqualTo(PartnerMovement.Idle), "after a stop");
        Assert.That(placement.FollowUser, Is.False);
    }

    [Test]
    public void MotionIsSmoothAndReachesTheTarget()
    {
        var motion = new PartnerMotion();
        Vector3 user = Vector3.zero;
        motion.Reset(user, new Pose(new Vector3(0, -1.4f, 2), Quaternion.identity));
        var target = new Pose(new Vector3(0, -1.2f, 0), Quaternion.Euler(0, 90, 0));

        float distance = 2;
        Pose pose = default;
        for (int i = 0; i < 300; i++)
        {
            user += Vector3.right * 0.1f; // a user who runs at 3 m/s with 30 frames per second
            pose = motion.Step(user, target, 10, 1 / 30f);
            Vector3 offset = pose.position - user;
            offset.y = 0;
            Assert.That(offset.magnitude, Is.GreaterThanOrEqualTo(distance - 0.01f));
            Assert.That(offset.magnitude - distance, Is.LessThan(0.25f), "jump in one frame");
            distance = offset.magnitude;
        }

        Assert.That(Vector3.Distance(pose.position, user + new Vector3(10, -1.2f, 0)), Is.LessThan(0.05f));
    }

    // Straight north from the workout's start, in 20 steps.
    private void Progress(double seconds, double metres)
    {
        var distance = workoutObject.GetComponent<WorkoutDistance>();
        double time = DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 60;
        distance.StartWorkout();
        for (int i = 0; i <= 20; i++)
        {
            Set(gps, "latitude", 46 + metres * i / 20 * DegreesPerMetre);
            Set(gps, "longitude", 15.0);
            Set(gps, "timestamp", time + seconds * i / 20);
            Invoke(distance, "Update");
        }

        Set(session, "ElapsedSeconds", seconds);
        Invoke(workout, "Update");
    }

    private static void Set(object target, string property, object value) =>
        target.GetType().GetProperty(property).SetValue(target, value);

    private static void SetField(object target, string field, object value) =>
        target.GetType().GetField(field, BindingFlags.Instance | BindingFlags.NonPublic).SetValue(target, value);

    private static void Invoke(object target, string method) =>
        target.GetType().GetMethod(method, BindingFlags.Instance | BindingFlags.NonPublic).Invoke(target, null);
}
