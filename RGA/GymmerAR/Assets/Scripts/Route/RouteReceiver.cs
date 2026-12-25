using System;
using System.Globalization;
using System.Linq;
using UnityEngine;

/// <summary>
/// Receives GPX routes from the Gymmer mobile app and keeps them in <see cref="SelectedRoute"/>. Creates itself
/// when the app starts. The handoff contract is in README.md.
/// </summary>
public class RouteReceiver : MonoBehaviour
{
    private const string FreeWorkoutLink = "gymmerar://workout";

    private static bool IsWorkoutActive =>
        FindObjectsByType<WorkoutSession>().Any(session => session.IsActive);

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    private static void Create()
    {
        DontDestroyOnLoad(new GameObject(nameof(RouteReceiver), typeof(RouteReceiver)));
    }

    /// <summary>Reads and selects a route, unless a workout is active. Never throws.</summary>
    /// <returns>Message for the user.</returns>
    public static string Receive(Func<byte[]> readFile)
    {
        if (IsWorkoutActive)
        {
            return "Finish the current workout, then start the route again.";
        }

        try
        {
            // shortcut: reads and parses on the main thread, move to a worker if large files freeze the phone
            SelectedRoute.Select(readFile());
            return string.Format(
                CultureInfo.InvariantCulture, "Route received: {0:0.00} km", SelectedRoute.LengthMetres / 1000);
        }
        catch (Exception exception)
        {
            // The file comes from another app, so any read error is possible.
            Debug.LogWarning($"Route not received: {exception}");
            return exception is FormatException
                ? $"Route not received. {exception.Message}"
                : "Route not received. The file cannot be used.";
        }
    }

    /// <summary>A free workout has no route.</summary>
    public static void OnDeepLink(string url)
    {
        if (url.StartsWith(FreeWorkoutLink, StringComparison.OrdinalIgnoreCase) && !IsWorkoutActive)
        {
            SelectedRoute.Clear();
        }
    }

    private void OnEnable() => Application.deepLinkActivated += OnDeepLink;

    private void OnDisable() => Application.deepLinkActivated -= OnDeepLink;

#if UNITY_ANDROID && !UNITY_EDITOR
    private void Start() => TakeIntent();

    // A running app is paused while another app sends the intent.
    private void OnApplicationPause(bool paused)
    {
        if (!paused)
        {
            TakeIntent();
        }
    }

    private static void TakeIntent()
    {
        using (var player = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
        using (var activity = player.GetStatic<AndroidJavaObject>("currentActivity"))
        using (var intent = new AndroidJavaClass("com.gymmer.gymmerar.RouteIntent"))
        {
            string uri = intent.CallStatic<string>("take", activity);
            if (uri == null)
            {
                return;
            }

            string message = Receive(() =>
                (byte[])(Array)intent.CallStatic<sbyte[]>("read", activity, uri, SelectedRoute.MaxFileSize));
            intent.CallStatic("showMessage", activity, message);
        }
    }
#endif
}
