using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Xml;
using System.Xml.Linq;

/// <summary>Reads the coordinates of one continuous route from a GPX file. Does not depend on Unity.</summary>
public static class GpxParser
{
    private static readonly XNamespace[] Namespaces =
    {
        "http://www.topografix.com/GPX/1/1",
        "http://www.topografix.com/GPX/1/0",
        XNamespace.None // some tools omit the namespace
    };

    /// <summary>Returns the track or route points in file order, in degrees. The caller closes the stream.</summary>
    /// <exception cref="FormatException">The file is not a valid GPX file with one continuous route.</exception>
    public static IReadOnlyList<(double Latitude, double Longitude)> Parse(Stream stream)
    {
        XElement root = LoadRoot(stream);
        XNamespace ns = root.Name.Namespace;
        if (root.Name.LocalName != "gpx" || !Namespaces.Contains(ns))
        {
            throw new FormatException($"Not a GPX file: unexpected root element '{root.Name}'.");
        }

        // Every track segment and every route is a separate line. Empty ones do not break continuity.
        List<List<XElement>> lines = root.Elements(ns + "trk").Elements(ns + "trkseg")
            .Select(segment => segment.Elements(ns + "trkpt").ToList())
            .Concat(root.Elements(ns + "rte").Select(route => route.Elements(ns + "rtept").ToList()))
            .Where(points => points.Count > 0)
            .ToList();

        if (lines.Count == 0)
        {
            throw new FormatException("The GPX file has no track or route points.");
        }

        if (lines.Count > 1)
        {
            throw new FormatException(
                $"The GPX route is not continuous: found {lines.Count} separate track segments or routes, expected 1.");
        }

        if (lines[0].Count < 2)
        {
            throw new FormatException("The GPX route has only 1 point, at least 2 are required.");
        }

        return lines[0]
            .Select((point, index) => (
                ParseDegrees(point, "lat", 90, index + 1),
                ParseDegrees(point, "lon", 180, index + 1)))
            .ToList();
    }

    private static XElement LoadRoot(Stream stream)
    {
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null };
        try
        {
            using (XmlReader reader = XmlReader.Create(stream, settings))
            {
                return XDocument.Load(reader).Root;
            }
        }
        catch (XmlException exception)
        {
            throw new FormatException($"The GPX file is not valid XML: {exception.Message}", exception);
        }
    }

    private static double ParseDegrees(XElement point, string attribute, double limit, int number)
    {
        string text = point.Attribute(attribute)?.Value;
        if (text == null)
        {
            throw new FormatException($"GPX point {number} has no '{attribute}' attribute.");
        }

        // The range check also rejects NaN, which TryParse accepts.
        if (!double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out double degrees) ||
            !(Math.Abs(degrees) <= limit))
        {
            throw new FormatException(
                $"GPX point {number} has invalid '{attribute}' value '{text}', expected -{limit} to {limit}.");
        }

        return degrees;
    }
}
