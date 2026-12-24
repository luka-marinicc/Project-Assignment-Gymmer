using System;
using System.Collections;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Threading;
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
        AuthSession.Clear();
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

    [Test]
    public void SaveAddsTheWorkoutOnceAndKeepsTheSteps()
    {
        using var server = new ActivityServer { Json = ActivityJson(4321, 1000.5, 12) };
        VisualElement root = CreateHud(out PartnerHud hud);
        bool IsHidden(string name) => root.Q(name).ClassListContains("hidden");
        AuthSession.Start("test-token");

        workout.StartWorkout(6, 1000);
        Progress(150, 200);
        Invoke(hud, "Refresh");
        Assert.That(IsHidden("save"), Is.True, "the workout is still running");

        workout.StopWorkout();
        Invoke(hud, "Refresh");
        Assert.That(IsHidden("save"), Is.False);

        IEnumerator save = workout.Save.Save(server.Url);
        save.MoveNext();
        Invoke(hud, "Refresh");
        Assert.That(root.Q<Label>("save-status").text, Is.EqualTo("Saving workout..."));
        Assert.That(root.Q("save").enabledSelf, Is.False);
        Assert.That(root.Q("start").enabledSelf, Is.False);
        Run(workout.Save.Save(server.Url)); // a second tap
        Finish(save);

        Invoke(hud, "Refresh");
        Assert.That(root.Q<Label>("save-status").text, Is.EqualTo("Workout saved."));
        Assert.That(IsHidden("save"), Is.True);
        Assert.That(root.Q("start").enabledSelf, Is.True);

        Run(workout.Save.Save(server.Url));
        Assert.That(server.Posts, Is.EqualTo(1));
        Assert.That(server.Authorization, Is.EqualTo("Bearer test-token"));
        Assert.That(server.Saved.steps, Is.EqualTo(4321));
        Assert.That(server.Saved.distance_meters, Is.EqualTo(1000.5 + session.DistanceMetres).Within(0.001));
        Assert.That(server.Saved.active_minutes, Is.EqualTo(14)); // 2:30 is two completed minutes
        Assert.That(server.Saved.date, Is.EqualTo("2026-12-24"));

        workout.StartWorkout(6, 1000);
        Assert.That(workout.Save.State, Is.EqualTo(WorkoutSaveState.Unsaved));
    }

    [TestCase(false, 2, TestName = "Save: retry after a rejected save")]
    [TestCase(true, 1, TestName = "Save: retry after a stored save whose response was lost")]
    public void RetryAddsTheWorkoutOnce(bool stored, int posts)
    {
        using var server = new ActivityServer { Json = ActivityJson(10, 500, 5), FailPost = true, StoreFailedPost = stored };
        CompleteWorkout();

        Run(workout.Save.Save(server.Url));
        Assert.That(workout.Save.State, Is.EqualTo(WorkoutSaveState.Failed));

        server.FailPost = false;
        Run(workout.Save.Save(server.Url));
        Assert.That(workout.Save.State, Is.EqualTo(WorkoutSaveState.Saved));
        Assert.That(server.Posts, Is.EqualTo(posts));
        Assert.That(server.Saved.active_minutes, Is.EqualTo(7));
    }

    [Test]
    public void SaveNeverOverwritesFromAnUnreadableResponse()
    {
        using var server = new ActivityServer { Json = "{}" };
        CompleteWorkout();

        Run(workout.Save.Save(server.Url));
        Assert.That(workout.Save.State, Is.EqualTo(WorkoutSaveState.Failed));
        Assert.That(server.Posts, Is.Zero);
    }

    private void CompleteWorkout()
    {
        AuthSession.Start("test-token");
        workout.StartWorkout(6, 1000);
        Progress(150, 200);
        workout.StopWorkout();
    }

    private static string ActivityJson(int steps, double metres, int minutes) => JsonUtility.ToJson(new Activity
    {
        id = "1", user_id = "u", date = "2026-12-24", steps = steps, distance_meters = metres, active_minutes = minutes
    });

    // Edit Mode does not run coroutines that wait for a web request.
    private static void Run(IEnumerator coroutine)
    {
        while (coroutine.MoveNext())
        {
            Wait(coroutine.Current);
        }
    }

    private static void Finish(IEnumerator startedCoroutine)
    {
        Wait(startedCoroutine.Current);
        Run(startedCoroutine);
    }

    private static void Wait(object step)
    {
        if (step is IEnumerator nested)
        {
            Run(nested);
        }
        else if (step is AsyncOperation operation)
        {
            Assert.That(SpinWait.SpinUntil(() => operation.isDone, 15000), Is.True, "the request did not finish");
        }
    }

    [Serializable]
    private class Activity
    {
        public string id;
        public string user_id;
        public string date;
        public int steps;
        public double distance_meters;
        public int active_minutes;
    }

    /// <summary>Stands in for GET and POST /users/me/activity/. A POST replaces the totals, as in the backend.</summary>
    private sealed class ActivityServer : IDisposable
    {
        private readonly HttpListener listener = new();

        public ActivityServer()
        {
            var probe = new TcpListener(IPAddress.Loopback, 0);
            probe.Start();
            Url = "http://127.0.0.1:" + ((IPEndPoint)probe.LocalEndpoint).Port;
            probe.Stop();
            listener.Prefixes.Add(Url + "/users/me/activity/");
            listener.Start();
            new Thread(Serve) { IsBackground = true }.Start();
        }

        public string Url { get; }
        public string Json { get; set; }
        public bool FailPost { get; set; }
        public bool StoreFailedPost { get; set; }
        public int Posts { get; private set; }
        public string Authorization { get; private set; }
        public Activity Saved => JsonUtility.FromJson<Activity>(Json);

        public void Dispose() => listener.Close();

        private void Serve()
        {
            try
            {
                while (true)
                {
                    HttpListenerContext context = listener.GetContext();
                    Authorization = context.Request.Headers["Authorization"];
                    if (context.Request.HttpMethod == "POST")
                    {
                        Posts++;
                        string body = new StreamReader(context.Request.InputStream).ReadToEnd();
                        if (!FailPost || StoreFailedPost)
                        {
                            Json = body;
                        }

                        context.Response.StatusCode = FailPost ? 500 : 200;
                    }

                    using var writer = new StreamWriter(context.Response.OutputStream);
                    writer.Write(Json);
                }
            }
            catch (Exception exception) when (exception is HttpListenerException or ObjectDisposedException or InvalidOperationException)
            {
                // The test has closed the server.
            }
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
