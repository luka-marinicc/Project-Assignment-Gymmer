using System.Collections;
using UnityEngine;
using UnityEngine.Android;

public enum GPSStatus
{
    Stopped,
    RequestingPermission,
    Initializing,
    Running,
    PermissionDenied,
    Disabled,
    Failed
}

/// <summary>Foreground GPS tracking. Call StartTracking and StopTracking; check Status for the result.</summary>
public class GPS : MonoBehaviour
{
    private const float DesiredAccuracy = 5f; // metres
    private const float UpdateDistance = 2f; // metres
    private const float MaxAccuracy = 20f; // metres
    private const int MaxWait = 20; // seconds
    private const float UpdateTime = 1f; // seconds

    public static GPS Instance { get; private set; }

    public GPSStatus Status { get; private set; } = GPSStatus.Stopped;
    public string StatusMessage { get; private set; } = "GPS stopped.";

    // Last accepted reading. Valid only when timestamp is greater than 0.
    public double latitude { get; private set; }
    public double longitude { get; private set; }
    public float accuracy { get; private set; } // metres
    public double timestamp { get; private set; } // seconds since 1970 (UTC)

    private void Awake()
    {
        if (Instance != null && Instance != this)
        {
            Destroy(gameObject);
            return;
        }

        Instance = this;
        DontDestroyOnLoad(gameObject);
    }

    private void OnDisable()
    {
        if (Instance == this)
        {
            StopTracking();
        }
    }

    public void StartTracking()
    {
        if (Status is GPSStatus.RequestingPermission or GPSStatus.Initializing or GPSStatus.Running)
        {
            return;
        }

        timestamp = 0;
        StartCoroutine(StartLocationService());
    }

    public void StopTracking()
    {
        StopAllCoroutines();
        Input.location.Stop();
        SetStatus(GPSStatus.Stopped, "GPS stopped.");
    }

    private IEnumerator StartLocationService()
    {
        if (!Permission.HasUserAuthorizedPermission(Permission.FineLocation))
        {
            SetStatus(GPSStatus.RequestingPermission, "Waiting for location permission.");
            yield return RequestPermission();

            if (!Permission.HasUserAuthorizedPermission(Permission.FineLocation))
            {
                SetStatus(GPSStatus.PermissionDenied, "Precise location permission denied.");
                yield break;
            }
        }

        if (!Input.location.isEnabledByUser)
        {
            SetStatus(GPSStatus.Disabled, "GPS not enabled.");
            yield break;
        }

        SetStatus(GPSStatus.Initializing, "Initializing GPS.");
        Input.location.Start(DesiredAccuracy, UpdateDistance);

        int maxWait = MaxWait;
        while (Input.location.status == LocationServiceStatus.Initializing && maxWait > 0)
        {
            yield return new WaitForSecondsRealtime(1);
            maxWait--;
        }

        if (Input.location.status != LocationServiceStatus.Running)
        {
            bool timedOut = Input.location.status == LocationServiceStatus.Initializing;
            Input.location.Stop();
            SetStatus(GPSStatus.Failed, timedOut ? "GPS initialization timed out." : "GPS initialization failed.");
            yield break;
        }

        SetStatus(GPSStatus.Running, "GPS running.");
        yield return UpdateGPS();
    }

    private static IEnumerator RequestPermission()
    {
        bool answered = false;
        var callbacks = new PermissionCallbacks();
        callbacks.PermissionGranted += _ => answered = true;
        callbacks.PermissionDenied += _ => answered = true;
        callbacks.PermissionRequestDismissed += _ => answered = true;

        // Android 12+ can ignore a request for fine location without coarse location.
        Permission.RequestUserPermissions(new[] { Permission.FineLocation, Permission.CoarseLocation }, callbacks);
        yield return new WaitUntil(() => answered);
    }

    private IEnumerator UpdateGPS()
    {
        var updateTime = new WaitForSecondsRealtime(UpdateTime);

        while (true)
        {
            // The user can turn GPS off while tracking is running.
            if (!Input.location.isEnabledByUser)
            {
                Input.location.Stop();
                SetStatus(GPSStatus.Disabled, "GPS was turned off.");
                yield break;
            }

            if (Input.location.status == LocationServiceStatus.Failed)
            {
                Input.location.Stop();
                SetStatus(GPSStatus.Failed, "GPS stopped working.");
                yield break;
            }

            ReadLocation(Input.location.lastData);
            yield return updateTime;
        }
    }

    private void ReadLocation(LocationInfo data)
    {
        // An accuracy of 0 means that the device did not report one.
        if (data.horizontalAccuracy <= 0f || data.horizontalAccuracy > MaxAccuracy)
        {
            return;
        }

        latitude = data.latitude;
        longitude = data.longitude;
        accuracy = data.horizontalAccuracy;
        timestamp = data.timestamp;
    }

    private void SetStatus(GPSStatus status, string message)
    {
        if (Status == status)
        {
            return;
        }

        Status = status;
        StatusMessage = message;
        Debug.Log(message);
    }
}
