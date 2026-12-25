using System;
using System.IO;
using UnityEngine;

/// <summary>Values of the MovementState parameter in the partner's Animator.</summary>
public enum PartnerMovement
{
    Idle = 0,
    Walking = 1,
    Running = 2
}

/// <summary>
/// Runs a workout against the virtual partner and shows its progress in AR.
/// Nothing starts by itself: call StartWorkout and StopWorkout.
/// </summary>
[RequireComponent(typeof(WorkoutSession))]
public class PartnerWorkout : MonoBehaviour
{
    private const double RunningSpeed = 2; // metres per second, about 8:20 min/km
    private static readonly int MovementState = Animator.StringToHash("MovementState");

    [SerializeField] private PartnerPlacement placement;
    [Tooltip("The Animator is optional and is found among the children.")]
    [SerializeField] private Transform partnerRoot;

    private WorkoutSession session;
    private Animator animator;

    /// <summary>Progress of the current or last workout. Null before the first one.</summary>
    public VirtualPartner Partner { get; private set; }

    /// <summary>The current or last route workout. Null in a free workout.</summary>
    public RouteWorkout Route { get; private set; }

    /// <summary>Saves the current or last workout to Gymmer. Null before the first one.</summary>
    public WorkoutSave Save { get; private set; }

    /// <summary>Idle until the first GPS fix, after a stop and when the partner has finished.</summary>
    public PartnerMovement Movement
    {
        get
        {
            if (!IsClockRunning || Partner.HasFinished)
            {
                return PartnerMovement.Idle;
            }

            return Partner.SpeedMetresPerSecond >= RunningSpeed ? PartnerMovement.Running : PartnerMovement.Walking;
        }
    }

    /// <summary>True when a route workout only waits for <see cref="Calibrate"/>.</summary>
    public bool CanCalibrate => Route != null && session.IsActive && Route.IsAtStart && placement.CanAlign
        && GPS.Instance.Status == GPSStatus.Running && GPS.Instance.timestamp > 0;

    // The session starts its clock at the first fresh GPS fix, in a route workout after the calibration.
    private bool IsClockRunning => Partner != null && session.IsActive && session.ElapsedSeconds > 0;

    private void Awake()
    {
        session = GetComponent<WorkoutSession>();
        animator = partnerRoot.GetComponentInChildren<Animator>(true);
    }

    /// <summary>Starts GPS and a new workout. Also restarts a workout that is already running.</summary>
    /// <param name="targetPace">Decimal minutes per kilometre: 5.5 means 5:30 min/km.</param>
    /// <param name="targetDistance">Workout distance in metres.</param>
    public void StartWorkout(double targetPace, double targetDistance)
    {
        placement.StopRoute();
        Route = null;
        Partner = new VirtualPartner(session, targetPace, targetDistance);
        Save = new WorkoutSave(session);
        session.StartWorkout();
    }

    /// <summary>
    /// Starts GPS for a workout along <see cref="SelectedRoute"/>. The time starts with <see cref="Calibrate"/>, and
    /// the workout stops by itself at the route end.
    /// </summary>
    /// <param name="targetPace">Decimal minutes per kilometre: 5.5 means 5:30 min/km.</param>
    public void StartRouteWorkout(double targetPace)
    {
        using (var gpx = new MemoryStream(SelectedRoute.Gpx))
        {
            Route = new RouteWorkout(gpx, targetPace);
        }

        Partner = Route.Partner;
        Save = new WorkoutSave(session);
        placement.StartRoute();
        session.StartWorkout(Route);
    }

    /// <summary>
    /// Aligns the route with the AR scene and starts the time. The user stands at the last GPS fix and points the
    /// phone in the direction in which the route starts. Does nothing unless CanCalibrate.
    /// </summary>
    public void Calibrate()
    {
        var gps = GPS.Instance;
        if (CanCalibrate && Route.Start(gps.latitude, gps.longitude, Time.realtimeSinceStartupAsDouble))
        {
            placement.AlignToRoute((gps.latitude, gps.longitude), Route.StartBearing);
        }
    }

    /// <summary>Discards the results of the last workout.</summary>
    public void ResetWorkout()
    {
        StopWorkout();
        placement.StopRoute();
        Route = null;
        Partner = null;
        Save = null;
    }

    /// <summary>Stops GPS. The partner stands still and the results stay available.</summary>
    public void StopWorkout() => session.StopWorkout();

    private void Update()
    {
        placement.FollowUser = Route == null && IsClockRunning;
        if (Route != null)
        {
            placement.SetRoutePosition(Route.PartnerPosition, Route.PartnerBearing);
        }
        else if (IsClockRunning)
        {
            placement.DistanceAhead = (float)Partner.DifferenceMetres;
        }

        // Every frame, because an Animator loses its parameters while the partner is hidden.
        if (animator != null && animator.isActiveAndEnabled && animator.runtimeAnimatorController != null)
        {
            animator.SetInteger(MovementState, (int)Movement);
        }
    }
}
