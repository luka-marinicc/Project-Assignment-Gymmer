using System;
using System.IO;
using System.Linq;
using System.Text;
using NUnit.Framework;

/// <summary>Edit Mode tests with fixed coordinates. They need no scene, GPS or files.</summary>
public class RouteGeometryTests
{
    private const double Degree = 111194.926645; // metres in one degree of a great circle
    private const double Metres = 0.001;
    private const double Degrees = 1e-8; // about 1 mm

    // 0.01 degrees north, then 0.01 degrees east along the equator.
    private static readonly (double, double)[] Turn = { (-0.01, 15), (0, 15), (0, 15.01) };

    // The same route with duplicates at the start, turn and finish.
    private static readonly (double, double)[] TurnWithDuplicates =
    {
        (-0.01, 15), (-0.01, 15), (0, 15), (0, 15), (0, 15), (0, 15.01), (0, 15.01)
    };

    [Test]
    public void CalculatesCumulativeDistances()
    {
        var route = new RouteGeometry(Turn);
        Assert.That(route.CumulativeDistances, Is.EqualTo(new[] { 0, 0.01 * Degree, 0.02 * Degree }).Within(Metres));
        Assert.That(route.TotalDistance, Is.EqualTo(0.02 * Degree).Within(Metres));
    }

    [Test]
    public void DuplicatesKeepTheirCumulativeDistance()
    {
        double leg = 0.01 * Degree;
        Assert.That(new RouteGeometry(TurnWithDuplicates).CumulativeDistances,
            Is.EqualTo(new[] { 0, 0, leg, leg, leg, 2 * leg, 2 * leg }).Within(Metres));
    }

    [TestCase(0, 1, 0, TestName = "Route: straight north")]
    [TestCase(1, 0, 90, TestName = "Route: straight east")]
    [TestCase(0, -1, 180, TestName = "Route: straight south")]
    [TestCase(-1, 0, 270, TestName = "Route: straight west")]
    public void StraightRoute(double east, double north, double bearing)
    {
        var route = new RouteGeometry(new[] { (0.0, 0.0), (north, east) });
        AssertPosition(route.GetPosition(0.25 * Degree), 0.25 * north, 0.25 * east);
        Assert.That(route.GetBearing(0.25 * Degree), Is.EqualTo(bearing).Within(Degrees));
    }

    [TestCase(0, -0.01, 15, 0)]
    [TestCase(0.005, -0.005, 15, 0)]
    [TestCase(0.0125, 0, 15.0025, 90)]
    [TestCase(0.02, 0, 15.01, 90)]
    [TestCase(-1, -0.01, 15, 0)]
    [TestCase(1, 0, 15.01, 90)]
    [TestCase(double.NegativeInfinity, -0.01, 15, 0)]
    [TestCase(double.PositiveInfinity, 0, 15.01, 90)]
    public void TurningRoute(double travelledDegrees, double latitude, double longitude, double bearing)
    {
        foreach (var points in new[] { Turn, TurnWithDuplicates })
        {
            var route = new RouteGeometry(points);
            AssertPosition(route.GetPosition(travelledDegrees * Degree), latitude, longitude);
            Assert.That(route.GetBearing(travelledDegrees * Degree), Is.EqualTo(bearing).Within(Degrees));
        }
    }

    [Test]
    public void TurnPointHasDirectionAfterTurn()
    {
        foreach (var points in new[] { Turn, TurnWithDuplicates })
        {
            var route = new RouteGeometry(points);
            double turn = route.CumulativeDistances[2 * points.Length / 5]; // a point at the turn in both routes
            AssertPosition(route.GetPosition(turn), 0, 15);
            Assert.That(route.GetBearing(turn), Is.EqualTo(90).Within(Degrees));
        }
    }

    [Test]
    public void EndpointsAreExact()
    {
        var route = new RouteGeometry(new[] { (46.123456789012, 15.1), (46.2, 15.987654321098) });
        Assert.That(route.GetPosition(0), Is.EqualTo((46.123456789012, 15.1)));
        Assert.That(route.GetPosition(route.TotalDistance), Is.EqualTo((46.2, 15.987654321098)));
    }

    [TestCase(46.55, 15.64, 46.56, 15.66, TestName = "Route: diagonal street segment")]
    [TestCase(36.12, -86.67, 33.94, -118.40, TestName = "Route: Nashville to Los Angeles airport")]
    public void InterpolationMatchesHaversine(double lat1, double lon1, double lat2, double lon2)
    {
        var route = new RouteGeometry(new[] { (lat1, lon1), (lat2, lon2) });
        foreach (double fraction in new[] { 0.1, 0.5, 0.9 })
        {
            double distance = fraction * route.TotalDistance;
            var (latitude, longitude) = route.GetPosition(distance);
            Assert.That(GPSDistanceCalculator.CalculateDistance(lat1, lon1, latitude, longitude),
                Is.EqualTo(distance).Within(Metres));
            Assert.That(GPSDistanceCalculator.CalculateDistance(latitude, longitude, lat2, lon2),
                Is.EqualTo(route.TotalDistance - distance).Within(Metres));
        }
    }

    [Test]
    public void CrossesThe180thMeridian()
    {
        var route = new RouteGeometry(new[] { (0.0, 179.9), (0.0, -179.9) });
        Assert.That(route.TotalDistance, Is.EqualTo(0.2 * Degree).Within(Metres));
        AssertPosition(route.GetPosition(0.15 * Degree), 0, -179.95);
        Assert.That(route.GetBearing(0), Is.EqualTo(90).Within(Degrees));
    }

    [Test]
    public void AcceptsParsedGpx()
    {
        const string xml = "<gpx><rte><rtept lat='0' lon='0'/><rtept lat='0' lon='1'/></rte></gpx>";
        using (var stream = new MemoryStream(Encoding.UTF8.GetBytes(xml)))
        {
            Assert.That(new RouteGeometry(GpxParser.Parse(stream)).TotalDistance, Is.EqualTo(Degree).Within(Metres));
        }
    }

    [TestCase(0)]
    [TestCase(1)]
    [TestCase(3)]
    public void RejectsZeroLength(int count)
    {
        Assert.Throws<ArgumentException>(() => new RouteGeometry(Enumerable.Repeat((46.5, 15.6), count)));
    }

    [Test]
    public void RejectsNaNDistance()
    {
        var route = new RouteGeometry(Turn);
        Assert.Throws<ArgumentOutOfRangeException>(() => route.GetPosition(double.NaN));
        Assert.Throws<ArgumentOutOfRangeException>(() => route.GetBearing(double.NaN));
    }

    private static void AssertPosition((double Latitude, double Longitude) actual, double latitude, double longitude)
    {
        Assert.That(actual.Latitude, Is.EqualTo(latitude).Within(Degrees));
        Assert.That(actual.Longitude, Is.EqualTo(longitude).Within(Degrees));
    }
}
