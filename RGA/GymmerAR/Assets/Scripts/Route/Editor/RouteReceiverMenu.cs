using System.IO;
using UnityEditor;
using UnityEngine;

/// <summary>Simulates a route from the mobile app: picks a GPX file and receives it as on Android.</summary>
public static class RouteReceiverMenu
{
    private const string Item = "Gymmer/Simulate Received GPX Route...";

    [MenuItem(Item)]
    private static void Simulate()
    {
        string path = EditorUtility.OpenFilePanel("GPX route", "", "gpx");
        if (path.Length > 0)
        {
            Debug.Log(RouteReceiver.Receive(() => File.ReadAllBytes(path)));
        }
    }

    // Entering Play Mode clears the selected route.
    [MenuItem(Item, true)]
    private static bool CanSimulate() => Application.isPlaying;
}
