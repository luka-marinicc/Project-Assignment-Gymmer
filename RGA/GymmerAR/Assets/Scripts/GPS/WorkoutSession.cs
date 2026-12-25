using UnityEngine;

/// <summary>Runs one workout: controls GPS and measures time, distance and average pace.</summary>
[RequireComponent(typeof(WorkoutDistance))]
public class WorkoutSession : MonoBehaviour, IWorkoutProgress
{
    private WorkoutDistance workoutDistance;
    private RouteWorkout route; // null in a free workout
    private double? startTime; // null until the first GPS fix

    public bool IsActive { get; private set; }
    public double ElapsedSeconds { get; private set; }
    public double DistanceMetres => workoutDistance.TotalDistance;

    /// <summary>Average pace in minutes per kilometre. Null when no distance has been travelled.</summary>
    public double? AveragePace => CalculatePace(ElapsedSeconds, DistanceMetres);

    private void Awake()
    {
        workoutDistance = GetComponent<WorkoutDistance>();
    }

    private void OnDisable()
    {
        StopWorkout();
    }

    /// <summary>Resets all values and starts GPS. Time starts at the first fresh GPS fix.</summary>
    /// <param name="route">
    /// Optional. Time and distance then start with RouteWorkout.Start, and the workout stops at the route end.
    /// </param>
    public void StartWorkout(RouteWorkout route = null)
    {
        var gps = GPS.Instance;
        if (gps == null)
        {
            Debug.LogError("Cannot start the workout: there is no GPS component in the scene.");
            return;
        }

        // A stationary phone sends no new fix, so restart GPS in case it is already running.
        gps.StopTracking();
        this.route = route;
        startTime = null;
        ElapsedSeconds = 0;
        workoutDistance.StartWorkout(route);
        gps.StartTracking();
        IsActive = true;
    }

    /// <summary>Stops GPS. Time, distance and pace stay available until the next StartWorkout.</summary>
    public void StopWorkout()
    {
        if (!IsActive)
        {
            return;
        }

        IsActive = false;
        workoutDistance.StopWorkout();
        if (GPS.Instance != null)
        {
            GPS.Instance.StopTracking();
        }
    }

    public static double? CalculatePace(double seconds, double metres)
    {
        return metres > 0 ? seconds / 60 / (metres / 1000) : null;
    }

    private void Update()
    {
        // Unlike DateTime, this clock does not change when the phone time is corrected.
        UpdateTime(Time.realtimeSinceStartupAsDouble);
    }

    private void UpdateTime(double now)
    {
        if (!IsActive || !workoutDistance.HasFix)
        {
            return;
        }

        if (route != null)
        {
            route.UpdateTime(now);
            ElapsedSeconds = route.ElapsedSeconds;
            if (route.IsCompleted)
            {
                StopWorkout();
            }

            return;
        }

        startTime ??= now;
        ElapsedSeconds = now - startTime.Value;
    }
}
