using System;
using System.Reflection;
using NUnit.Framework;
using UnityEngine;
using Vuforia;
using Object = UnityEngine.Object;

/// <summary>Edit Mode tests of geographical placement with simulated AR poses. They need no Vuforia tracking.</summary>
public class RouteAlignmentTests
{
    private const double MetresPerDegree = 111194.93;
    private const float Frame = 1 / 30f;
    private static readonly (double Latitude, double Longitude) Start = (46.42, 15.87);

    private GameObject root;
    private Transform camera;
    private Transform anchor;
    private Transform partner;
    private PartnerPlacement placement;

    [SetUp]
    public void SetUp()
    {
        root = new GameObject("Root");
        root.SetActive(false);
        camera = AddChild("Camera");
        anchor = AddChild("Anchor");
        partner = AddChild("Partner");
        placement = root.AddComponent<PartnerPlacement>();
        SetField("arCamera", camera);
        SetField("partner", partner);
        SetField("groundAnchor", anchor.gameObject.AddComponent<AnchorBehaviour>());
        SetField("planeFinder", AddChild("PlaneFinder").gameObject.AddComponent<PlaneFinderBehaviour>());
        Invoke("Awake"); // Unity does not call it in Edit Mode
    }

    [TearDown]
    public void TearDown() => Object.DestroyImmediate(root);

    [TestCase(0, 100)]
    [TestCase(100, 0)]
    [TestCase(-300, 400)]
    [TestCase(-3000, -4000)]
    public void ConvertsDegreesToMetres(double east, double north)
    {
        var local = RouteGeometry.ToLocal(Start, At(east, north));
        double tolerance = Math.Max(0.01, Math.Sqrt(east * east + north * north) * 0.001);
        Assert.That(local.East, Is.EqualTo(east).Within(tolerance));
        Assert.That(local.North, Is.EqualTo(north).Within(tolerance));
    }

    [Test]
    public void ConvertsAcrossTheDateLine()
    {
        var local = RouteGeometry.ToLocal((0, 179.9995), (0, -179.9995));
        Assert.That(local.East, Is.EqualTo(0.001 * MetresPerDegree).Within(0.01));
        Assert.That(local.North, Is.Zero.Within(0.01));
        Assert.That(RouteGeometry.ToLocal(Start, Start), Is.EqualTo((0.0, 0.0)));
    }

    [Test]
    public void StartBearingIgnoresNoiseInTheFirstPoints()
    {
        // The recording starts with 1 m to the west, then the route goes north.
        var route = new RouteGeometry(new[] { At(0, 0), At(-1, 0), At(0, 1), At(0, 200) });
        double fromNorth = Math.IEEERemainder(route.StartBearing, 360);
        Assert.That(fromNorth, Is.Zero.Within(1));
    }

    // The scene direction of the phone and of the anchor is arbitrary. Only the calibration connects it with north.
    [TestCase(0, 0, 0)]
    [TestCase(90, 0, 0)]
    [TestCase(0, 90, 0)]
    [TestCase(217, 130, 75)]
    [TestCase(-35, 300, 200)]
    public void RotatedCalibration(float cameraYaw, double facing, float anchorYaw)
    {
        var user = new Vector3(3, 1.5f, -2);
        Calibrate(user, cameraYaw, facing, new Pose(new Vector3(4, 0.1f, 0), Quaternion.Euler(0, anchorYaw, 0)));

        foreach (var (east, north) in new[] { (0.0, 0.0), (0, 50), (80, 0), (-30, -40) })
        {
            Step(At(east, north), facing);

            // Facing the bearing: ahead is cos/sin of the bearing, right is 90 degrees clockwise from it.
            double radians = facing * Math.PI / 180;
            float ahead = (float)(east * Math.Sin(radians) + north * Math.Cos(radians));
            float right = (float)(east * Math.Cos(radians) - north * Math.Sin(radians));
            Quaternion view = Quaternion.Euler(0, cameraYaw, 0);
            Vector3 expected = new Vector3(user.x, 0.1f, user.z) + view * new Vector3(right, 0, ahead);
            Assert.That(Vector3.Distance(partner.position, expected), Is.LessThan(0.1f), $"{east}, {north}");
            AssertFacing(view * Vector3.forward);
        }
    }

    [Test]
    public void PartnerStaysWhenTheCameraMoves()
    {
        Calibrate(new Vector3(0, 1.4f, 0), 40, 0, Pose.identity);
        Step(At(5, 30), 0);
        Vector3 position = partner.position;
        Quaternion rotation = partner.rotation;

        for (int yaw = 0; yaw < 360; yaw += 30)
        {
            camera.SetPositionAndRotation(new Vector3(yaw / 10f, 1.4f, 3), Quaternion.Euler(yaw / 5f, yaw, 10));
            Step(At(5, 30), 0);
            Assert.That(Vector3.Distance(partner.position, position), Is.LessThan(0.001f));
            Assert.That(Quaternion.Angle(partner.rotation, rotation), Is.LessThan(0.1f));
        }
    }

    [Test]
    public void FollowsRouteCornersSmoothly()
    {
        const float speed = 3; // metres per second
        var route = new RouteGeometry(new[] { At(0, 0), At(0, 30), At(30, 30), At(30, 0) });
        Calibrate(new Vector3(0, 1.4f, 0), 0, 0, Pose.identity);

        Step(At(0, 0), 0);
        for (float distance = 0; distance <= 90; distance += speed * Frame)
        {
            Vector3 lastPosition = partner.position;
            Quaternion lastRotation = partner.rotation;
            Step(route.GetPosition(distance), route.GetBearing(distance));

            Assert.That(Vector3.Distance(partner.position, OnCorners(distance)), Is.LessThan(0.05f), "on the route");
            Assert.That(Vector3.Distance(partner.position, lastPosition), Is.LessThan(speed * Frame + 0.01f), "no jump");
            Assert.That(Quaternion.Angle(partner.rotation, lastRotation), Is.LessThan(12), "no sudden turn");
            if (distance % 30 > 6) // 2 seconds after a corner
            {
                AssertFacing(distance < 30 ? Vector3.forward : distance < 60 ? Vector3.right : Vector3.back);
            }
        }
    }

    [Test]
    public void AnchorCorrectionMovesTheRouteSmoothly()
    {
        Calibrate(new Vector3(0, 1.4f, 0), 0, 0, Pose.identity);
        Step(At(0, 20), 0);

        // Vuforia moves the anchor by 1 m, turns it by 10 degrees and tilts it a little.
        anchor.SetPositionAndRotation(new Vector3(1, 0.2f, 0), Quaternion.Euler(1, 10, 0));
        Vector3 last = partner.position;
        for (int i = 0; i < 90; i++)
        {
            Step(At(0, 20), 0);
            Assert.That(Vector3.Distance(partner.position, last), Is.LessThan(0.5f));
            last = partner.position;
        }

        Vector3 direction = Quaternion.Euler(0, 10, 0) * Vector3.forward;
        Assert.That(Vector3.Distance(partner.position, new Vector3(1, 0.2f, 0) + direction * 20), Is.LessThan(0.05f));
        AssertFacing(direction);
        Assert.That(Vector3.Angle(partner.up, Vector3.up), Is.LessThan(0.1f));
    }

    [TestCase(Status.NO_POSE, StatusInfo.NOT_OBSERVED)]
    [TestCase(Status.LIMITED, StatusInfo.RELOCALIZING)]
    public void TrackingLossHidesThePartnerAndKeepsTheCalibration(Status status, StatusInfo info)
    {
        Calibrate(new Vector3(0, 1.4f, 0), 0, 0, Pose.identity);
        Step(At(0, 10), 0);
        Assert.That(partner.gameObject.activeSelf, Is.True);

        // Longer than the delay after which a free workout follows the camera.
        SetStatus(status, info);
        camera.SetPositionAndRotation(new Vector3(50, 1.4f, 0), Quaternion.Euler(0, 123, 0));
        for (int i = 0; i < 30; i++)
        {
            Step(At(0, 10 + i), 0, 1);
            Assert.That(placement.Mode, Is.EqualTo(PartnerPlacementMode.RouteLost));
            Assert.That(partner.gameObject.activeSelf, Is.False);
        }

        // Found again: the first visible frame is already at the new place.
        SetStatus(Status.EXTENDED_TRACKED);
        Step(At(20, 40), 90);
        Assert.That(placement.Mode, Is.EqualTo(PartnerPlacementMode.RouteAligned));
        Assert.That(partner.gameObject.activeSelf, Is.True);
        Assert.That(Vector3.Distance(partner.position, new Vector3(20, 0, 40)), Is.LessThan(0.05f));
        AssertFacing(Vector3.right);
    }

    [Test]
    public void CalibrationNeedsTrackedGroundNearTheUser()
    {
        placement.StartRoute();
        Assert.That(placement.CanAlign, Is.False, "no ground");

        SetField("anchored", true);
        SetStatus(Status.LIMITED);
        Assert.That(placement.CanAlign, Is.False, "limited tracking");
        SetStatus(Status.TRACKED);
        Assert.That(placement.CanAlign, Is.True);
        Step(Start, 0);
        Assert.That(partner.gameObject.activeSelf, Is.False, "hidden before the calibration");

        // On the way to the route start, the old ground is released.
        camera.position = new Vector3(6, 1.4f, 0);
        Assert.That(placement.CanAlign, Is.False, "ground is too far away");
        Step(Start, 0);
        Assert.That(GetField("anchored"), Is.False);
        Assert.That(placement.Mode, Is.EqualTo(PartnerPlacementMode.Searching));
    }

    [Test]
    public void FreeWorkoutStillFollowsTheCameraWithoutGround()
    {
        placement.StartRoute();
        placement.StopRoute();
        camera.SetPositionAndRotation(new Vector3(0, 1.4f, 0), Quaternion.Euler(0, 90, 0));
        SetField("secondsWithoutGround", 10f);
        Invoke("LateUpdate");
        Assert.That(placement.Mode, Is.EqualTo(PartnerPlacementMode.CameraRelative));
        Assert.That(partner.gameObject.activeSelf, Is.True);
        Assert.That(Vector3.Distance(partner.position, new Vector3(2, 0, 0)), Is.LessThan(0.01f));
    }

    // At the calibration the user stands at Start and faces the given bearing.
    private void Calibrate(Vector3 user, float cameraYaw, double facing, Pose ground)
    {
        placement.StartRoute();
        camera.SetPositionAndRotation(user, Quaternion.Euler(25, cameraYaw, 0));
        anchor.SetPositionAndRotation(ground.position, ground.rotation);
        SetField("anchored", true);
        SetStatus(Status.TRACKED);
        Assert.That(placement.CanAlign, Is.True);
        placement.AlignToRoute(Start, facing);
    }

    private void Step((double, double) position, double bearing, float deltaTime = Frame)
    {
        placement.SetRoutePosition(position, bearing);
        Invoke("UpdateRoute", deltaTime);
    }

    // The same route as in FollowsRouteCornersSmoothly, in scene metres.
    private static Vector3 OnCorners(float distance) =>
        distance < 30 ? new Vector3(0, 0, distance)
        : distance < 60 ? new Vector3(distance - 30, 0, 30)
        : new Vector3(30, 0, 90 - distance);

    private static (double Latitude, double Longitude) At(double east, double north) =>
        (Start.Latitude + north / MetresPerDegree,
            Start.Longitude + east / (MetresPerDegree * Math.Cos(Start.Latitude * Math.PI / 180)));

    private void AssertFacing(Vector3 direction) =>
        Assert.That(Vector3.Angle(partner.forward, direction), Is.LessThan(0.5f));

    private Transform AddChild(string name)
    {
        Transform child = new GameObject(name).transform;
        child.SetParent(root.transform);
        return child;
    }

    private void SetStatus(Status status, StatusInfo info = StatusInfo.NORMAL) =>
        typeof(ObserverBehaviour).GetProperty("TargetStatus").GetSetMethod(true)
            .Invoke(anchor.GetComponent<AnchorBehaviour>(), new object[] { new TargetStatus(status, info) });

    private static FieldInfo Field(string name) =>
        typeof(PartnerPlacement).GetField(name, BindingFlags.Instance | BindingFlags.NonPublic);

    private void SetField(string name, object value) => Field(name).SetValue(placement, value);

    private object GetField(string name) => Field(name).GetValue(placement);

    private void Invoke(string method, params object[] arguments) =>
        typeof(PartnerPlacement).GetMethod(method, BindingFlags.Instance | BindingFlags.NonPublic)
            .Invoke(placement, arguments);
}
