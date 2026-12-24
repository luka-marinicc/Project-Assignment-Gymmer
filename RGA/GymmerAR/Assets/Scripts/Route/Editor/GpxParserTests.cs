using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;
using NUnit.Framework;

/// <summary>Edit Mode tests with GPX text. They need no scene, GPS or files.</summary>
public class GpxParserTests
{
    private const string Gpx11 = "xmlns='http://www.topografix.com/GPX/1/1'";
    private const string Gpx10 = "xmlns='http://www.topografix.com/GPX/1/0'";
    private const string Points = "<trkpt lat='46.1' lon='15.1'/><trkpt lat='46.2' lon='15.2'/>";
    private const string Segment = "<trkseg>" + Points + "</trkseg>";
    private const string Route = "<rte><rtept lat='46.1' lon='15.1'/><rtept lat='46.2' lon='15.2'/></rte>";

    [TestCase(Gpx11, "<trk>" + Segment + "</trk>", TestName = "GPX 1.1 track")]
    [TestCase(Gpx10, "<trk>" + Segment + "</trk>", TestName = "GPX 1.0 track")]
    [TestCase("", "<trk>" + Segment + "</trk>", TestName = "GPX track without namespace")]
    [TestCase(Gpx11, Route, TestName = "GPX 1.1 route")]
    [TestCase(Gpx10, Route, TestName = "GPX 1.0 route")]
    [TestCase(Gpx11, "<wpt lat='1' lon='1'/><trk><trkseg/>" + Segment + "</trk>", TestName = "GPX waypoints and empty segments are ignored")]
    public void ParsesRoute(string xmlns, string body)
    {
        Assert.That(Parse(Gpx(xmlns, body)), Is.EqualTo(new[] { (46.1, 15.1), (46.2, 15.2) }));
    }

    [Test]
    public void ParsesPrefixedNamespace()
    {
        const string xml = "<g:gpx xmlns:g='http://www.topografix.com/GPX/1/1'><g:rte>" +
            "<g:rtept lat='1' lon='2'/><g:rtept lat='3' lon='4'/></g:rte></g:gpx>";
        Assert.That(Parse(xml), Is.EqualTo(new[] { (1.0, 2.0), (3.0, 4.0) }));
    }

    [Test]
    public void KeepsOrderRepeatsAndDoublePrecision()
    {
        string body = "<trk><trkseg><trkpt lat='46.123456789012' lon='-15.987654321098'/>" +
            "<trkpt lat='-90' lon='180'/><trkpt lat='46.123456789012' lon='-15.987654321098'/></trkseg></trk>";
        Assert.That(Parse(Gpx(Gpx11, body)), Is.EqualTo(new[]
        {
            (46.123456789012, -15.987654321098), (-90.0, 180.0), (46.123456789012, -15.987654321098)
        }));
    }

    [Test]
    public void IgnoresElevationAndTime()
    {
        string body = "<trk><trkseg><trkpt lat='1' lon='2'><ele>high</ele><time>later</time></trkpt>" +
            "<trkpt lat='3' lon='4'/></trkseg></trk>";
        Assert.That(Parse(Gpx(Gpx11, body)), Is.EqualTo(new[] { (1.0, 2.0), (3.0, 4.0) }));
    }

    [Test]
    public void DoesNotDependOnDeviceLanguage()
    {
        CultureInfo culture = Thread.CurrentThread.CurrentCulture;
        try
        {
            Thread.CurrentThread.CurrentCulture = new CultureInfo("sl-SI"); // decimal comma
            Assert.That(Parse(Gpx(Gpx11, Route))[0], Is.EqualTo((46.1, 15.1)));
        }
        finally
        {
            Thread.CurrentThread.CurrentCulture = culture;
        }
    }

    [TestCase("", "not valid XML", TestName = "GPX rejects an empty file")]
    [TestCase("<gpx><trk>", "not valid XML", TestName = "GPX rejects truncated XML")]
    [TestCase("<kml/>", "Not a GPX file", TestName = "GPX rejects another root element")]
    [TestCase("<gpx xmlns='http://example.com'/>", "Not a GPX file", TestName = "GPX rejects an unknown namespace")]
    [TestCase("<!DOCTYPE gpx [<!ENTITY e SYSTEM 'file:///c:/windows/win.ini'>]><gpx>&e;</gpx>", "not valid XML", TestName = "GPX rejects a DTD with an external entity")]
    public void RejectsMalformedFile(string xml, string message)
    {
        AssertRejected(xml, message);
    }

    [TestCase("", "no track or route points", TestName = "GPX rejects a file without a route")]
    [TestCase("<trk><trkseg/></trk><rte/>", "no track or route points", TestName = "GPX rejects empty routes")]
    [TestCase("<wpt lat='1' lon='1'/>", "no track or route points", TestName = "GPX rejects waypoints only")]
    [TestCase("<rte><rtept lat='1' lon='1'/></rte>", "only 1 point", TestName = "GPX rejects a single point")]
    [TestCase("<trk>" + Segment + Segment + "</trk>", "not continuous", TestName = "GPX rejects two segments")]
    [TestCase("<trk>" + Segment + "</trk><trk>" + Segment + "</trk>", "not continuous", TestName = "GPX rejects two tracks")]
    [TestCase(Route + Route, "not continuous", TestName = "GPX rejects two routes")]
    [TestCase(Route + "<trk>" + Segment + "</trk>", "not continuous", TestName = "GPX rejects a track and a route")]
    public void RejectsEmptyOrDiscontinuousRoute(string body, string message)
    {
        AssertRejected(Gpx(Gpx11, body), message);
    }

    [TestCase("lon='1'", "point 2 has no 'lat'")]
    [TestCase("lat='1'", "point 2 has no 'lon'")]
    [TestCase("lat='' lon='1'", "point 2 has invalid 'lat'")]
    [TestCase("lat='north' lon='1'", "point 2 has invalid 'lat'")]
    [TestCase("lat='46,5' lon='1'", "point 2 has invalid 'lat'")]
    [TestCase("lat='NaN' lon='1'", "point 2 has invalid 'lat'")]
    [TestCase("lat='90.0001' lon='1'", "point 2 has invalid 'lat'")]
    [TestCase("lat='1' lon='-180.0001'", "point 2 has invalid 'lon'")]
    [TestCase("lat='1' lon='Infinity'", "point 2 has invalid 'lon'")]
    public void RejectsInvalidCoordinate(string attributes, string message)
    {
        AssertRejected(Gpx(Gpx11, $"<rte><rtept lat='1' lon='1'/><rtept {attributes}/></rte>"), message);
    }

    private static void AssertRejected(string xml, string message)
    {
        Assert.That(() => Parse(xml), Throws.TypeOf<FormatException>().With.Message.Contains(message));
    }

    private static string Gpx(string xmlns, string body) =>
        $"<?xml version='1.0' encoding='UTF-8'?><gpx version='1.1' creator='test' {xmlns}>{body}</gpx>";

    private static IReadOnlyList<(double Latitude, double Longitude)> Parse(string xml)
    {
        using (var stream = new MemoryStream(Encoding.UTF8.GetBytes(xml)))
        {
            return GpxParser.Parse(stream);
        }
    }
}
