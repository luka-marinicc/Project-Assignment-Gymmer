using System;
using System.Reflection;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using UnityEngine.UIElements;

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

    [Test]
    public void HudShowsProgressAndKeepsTheSummary()
    {
        VisualElement root = CreateHud(out PartnerHud hud);
        string Text(string name) => root.Q<Label>(name).text;
        bool IsHidden(string name) => root.Q(name).ClassListContains("hidden");

        Invoke(hud, "Refresh");
        Assert.That(IsHidden("stats"), Is.True);
        Assert.That(IsHidden("form"), Is.False);

        root.Q<TextField>("target-pace").value = "abc";
        Invoke(hud, "OnStartClicked");
        Assert.That(session.IsActive, Is.False);
        Assert.That(IsHidden("form-error"), Is.False);

        root.Q<TextField>("target-pace").value = "6:00";
        root.Q<TextField>("target-distance").value = "1";
        Invoke(hud, "OnStartClicked");
        Assert.That(session.IsActive, Is.True);
        Assert.That(IsHidden("form"), Is.True);
        Assert.That(Text("comparison"), Is.EqualTo("Waiting for GPS"));

        Progress(90, 200.5);
        Invoke(hud, "Refresh");
        Assert.That(Text("time"), Is.EqualTo("1:30"));
        Assert.That(Text("distance"), Is.EqualTo("0.20 km"));
        Assert.That(Text("pace"), Is.EqualTo("7:28"));
        Assert.That(Text("progress"), Is.EqualTo("20%"));
        Assert.That(Text("comparison"), Is.EqualTo("You are 50 m behind"));

        Invoke(hud, "OnFinishClicked");
        Assert.That(Text("title"), Is.EqualTo("Workout summary"));
        Assert.That(Text("time"), Is.EqualTo("1:30"));
        Assert.That(Text("comparison"), Is.EqualTo("You are 50 m behind"));
        Assert.That(IsHidden("form"), Is.False);
    }

    [TestCase(GPSStatus.Initializing, false)]
    [TestCase(GPSStatus.Running, false)]
    [TestCase(GPSStatus.PermissionDenied, true)]
    [TestCase(GPSStatus.Disabled, true)]
    [TestCase(GPSStatus.Failed, true)]
    public void HudOffersRetryOnlyAfterGpsFailure(GPSStatus status, bool canRetry)
    {
        VisualElement root = CreateHud(out PartnerHud hud);
        workout.StartWorkout(6, 1000);
        Set(gps, "Status", status);
        Invoke(hud, "Refresh");

        Assert.That(root.Q("retry").ClassListContains("hidden"), Is.EqualTo(!canRetry));
        Assert.That(root.Q<Label>("gps").text, Is.Not.Empty);
    }

    [TestCase("5:30", 5.5)]
    [TestCase("5.5", 5.5)]
    [TestCase("5,5", 5.5)]
    [TestCase("5:3", null)]
    [TestCase("5:60", null)]
    [TestCase("0:00", null)]
    [TestCase("-5", null)]
    [TestCase("", null)]
    public void PaceInput(string text, double? expected)
    {
        Assert.That(PartnerHud.TryParsePace(text, out double pace), Is.EqualTo(expected.HasValue));
        if (expected.HasValue)
        {
            Assert.That(pace, Is.EqualTo(expected.Value).Within(0.0001));
        }
    }

    private VisualElement CreateHud(out PartnerHud hud)
    {
        // The placement object is inactive, so the HUD does not need a UI panel.
        hud = placementObject.AddComponent<PartnerHud>();
        SetField(hud, "workout", workout);
        SetField(hud, "placement", placement);
        VisualElement root = AssetDatabase.LoadAssetAtPath<VisualTreeAsset>("Assets/UI/Partner.uxml").CloneTree();
        Invoke(hud, "Bind", root);
        return root;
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

    private static void Invoke(object target, string method, params object[] arguments) =>
        target.GetType().GetMethod(method, BindingFlags.Instance | BindingFlags.NonPublic).Invoke(target, arguments);
}
