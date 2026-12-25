using System;
using System.IO;
using System.Text;
using NUnit.Framework;
using UnityEngine;

/// <summary>Edit Mode tests of receiving a route. They simulate the file, so they need no Android.</summary>
public class RouteReceiverTests
{
    private const string Route = "<gpx><rte><rtept lat='46' lon='15'/><rtept lat='46.01' lon='15'/></rte></gpx>";
    private const string OtherRoute = "<gpx><rte><rtept lat='46' lon='15'/><rtept lat='46.02' lon='15'/></rte></gpx>";

    private GameObject sessionObject;

    [SetUp]
    public void SetUp() => SelectedRoute.Clear();

    [TearDown]
    public void TearDown()
    {
        SelectedRoute.Clear();
        UnityEngine.Object.DestroyImmediate(sessionObject);
    }

    [Test]
    public void RouteStaysAvailableThroughLogin()
    {
        Assert.That(Receive(Route), Is.EqualTo("Route received: 1.11 km"));

        AuthSession.Clear();
        AuthSession.Start("token");
        AuthSession.Clear();

        using (var stream = new MemoryStream(SelectedRoute.Gpx))
        {
            Assert.That(new RouteWorkout(stream, 5).RouteLengthMetres, Is.EqualTo(1111.95).Within(0.01));
        }
    }

    [Test]
    public void NewRouteReplacesTheOldOne()
    {
        Receive(Route);
        Receive(OtherRoute);
        AssertSelected(OtherRoute);
    }

    [TestCase("", "not valid XML", TestName = "Received file is empty")]
    [TestCase("<kml/>", "Not a GPX file", TestName = "Received file is not GPX")]
    [TestCase("<gpx><rte><rtept lat='1' lon='1'/><rtept lat='1' lon='1'/></rte></gpx>", "cannot be used",
        TestName = "Received route has no length")]
    public void InvalidFileKeepsTheCurrentRoute(string gpx, string message)
    {
        Receive(Route);
        Assert.That(Receive(gpx), Does.StartWith("Route not received.").And.Contain(message));
        AssertSelected(Route);
    }

    [Test]
    public void InaccessibleFileKeepsTheCurrentRoute()
    {
        Receive(Route);
        string message = RouteReceiver.Receive(() => throw new UnauthorizedAccessException("Permission denied"));
        Assert.That(message, Is.EqualTo("Route not received. The file cannot be used."));
        AssertSelected(Route);
    }

    [Test]
    public void EnforcesTheSizeLimit()
    {
        Assert.That(Receive(Route.PadRight(SelectedRoute.MaxFileSize)), Does.StartWith("Route received"));
        SelectedRoute.Clear();
        Assert.That(Receive(Route.PadRight(SelectedRoute.MaxFileSize + 1)), Does.Contain("larger than 5 MiB"));
        Assert.That(SelectedRoute.Gpx, Is.Null);
    }

    [Test]
    public void ActiveWorkoutIsNotInterrupted()
    {
        Receive(Route);
        sessionObject = new GameObject("Session");
        var session = sessionObject.AddComponent<WorkoutSession>();
        SetActive(session, true);

        string message = RouteReceiver.Receive(() => throw new AssertionException("The file was read."));
        RouteReceiver.OnDeepLink("gymmerar://workout");
        Assert.That(message, Does.StartWith("Finish the current workout"));
        Assert.That(session.IsActive, Is.True);
        AssertSelected(Route);

        SetActive(session, false);
        Receive(OtherRoute);
        AssertSelected(OtherRoute);
    }

    [Test]
    public void OnlyTheFreeWorkoutLinkClearsTheRoute()
    {
        Receive(Route);
        RouteReceiver.OnDeepLink("content://com.anonymous.mobile/route.gpx");
        AssertSelected(Route);
        RouteReceiver.OnDeepLink("gymmerar://workout");
        Assert.That(SelectedRoute.Gpx, Is.Null);
        Assert.That(SelectedRoute.LengthMetres, Is.Zero);
    }

    private static string Receive(string gpx) => RouteReceiver.Receive(() => Encoding.UTF8.GetBytes(gpx));

    private static void AssertSelected(string gpx) =>
        Assert.That(Encoding.UTF8.GetString(SelectedRoute.Gpx), Is.EqualTo(gpx));

    // Starting a real workout needs GPS, and TearDown would then stop it.
    private static void SetActive(WorkoutSession session, bool active) =>
        typeof(WorkoutSession).GetProperty(nameof(WorkoutSession.IsActive)).SetValue(session, active);
}
