using UnityEngine;
using Vuforia;

public enum PartnerPlacementMode
{
    Searching,
    GroundPlane,
    CameraRelative,
    RouteAligned,
    RouteLost
}

/// <summary>
/// Places the partner in front of the AR camera, on a detected ground plane when there is one.
/// Without one, the partner follows the camera at an assumed height and is not tracked to the ground.
/// In a route workout, the partner is hidden until AlignToRoute and then stands at its geographical position.
/// </summary>
public class PartnerPlacement : MonoBehaviour
{
    public const float MinDistance = 2f; // metres
    private const float AssumedCameraHeight = 1.4f; // metres, the default height in Vuforia's plane finder
    private const float FallbackDelay = 10f; // seconds without ground tracking
    private const float MaxCalibrationDistance = 5f; // metres between the user and the ground anchor

    [SerializeField] private Transform arCamera;
    [SerializeField] private PlaneFinderBehaviour planeFinder;
    [SerializeField] private AnchorBehaviour groundAnchor;
    [Tooltip("Origin at the feet, Z forward. Replace its child to change the model.")]
    [SerializeField] private Transform partner;

    private readonly PartnerMotion motion = new PartnerMotion();
    private float distanceAhead = MinDistance;
    private bool anchored;
    private bool isMoving;
    private float secondsWithoutGround;
    private bool isRoute;
    private RouteAlignment alignment; // null before the calibration
    private (double Latitude, double Longitude) routePosition;
    private double routeBearing;

    public PartnerPlacementMode Mode { get; private set; } = PartnerPlacementMode.Searching;

    /// <summary>True during a workout: the partner on the ground then keeps DistanceAhead from the user.</summary>
    public bool FollowUser { get; set; }

    /// <summary>Metres between the user and the partner, never less than MinDistance.</summary>
    public float DistanceAhead
    {
        get => distanceAhead;
        set => distanceAhead = Mathf.Max(MinDistance, value);
    }

    /// <summary>True in a route workout when the ground near the user is tracked and AlignToRoute can be called.</summary>
    public bool CanAlign => isRoute && alignment == null && anchored && IsNearCamera(groundAnchor.transform.position)
        && groundAnchor.TargetStatus.Status is Status.TRACKED or Status.EXTENDED_TRACKED;

    // In a route workout a relocalizing anchor counts as lost, because its position can be wrong.
    private bool IsRouteTracked => groundAnchor.TargetStatus.Status != Status.NO_POSE
        && groundAnchor.TargetStatus.StatusInfo != StatusInfo.RELOCALIZING;

    private Pose AnchorPose => new Pose(groundAnchor.transform.position, groundAnchor.transform.rotation);

    /// <summary>Hides the partner and looks for the ground again, for a new calibration.</summary>
    public void StartRoute() => Restart(true);

    /// <summary>Returns to the placement of a free workout. Does nothing without a route.</summary>
    public void StopRoute()
    {
        if (isRoute)
        {
            Restart(false);
        }
    }

    /// <summary>Calibrates the route. The camera must point along the given bearing. Call only when CanAlign.</summary>
    /// <param name="user">GPS position of the user in degrees.</param>
    /// <param name="bearing">Degrees clockwise from north.</param>
    public void AlignToRoute((double Latitude, double Longitude) user, double bearing)
    {
        Pose anchor = AnchorPose;
        alignment = new RouteAlignment(user, bearing, PoseInFrontOf(arCamera, anchor.position.y, 0), anchor);
    }

    /// <summary>Sets where the partner is on the route: position and direction in degrees.</summary>
    public void SetRoutePosition((double Latitude, double Longitude) position, double bearing)
    {
        routePosition = position;
        routeBearing = bearing;
    }

    private void Awake()
    {
        partner.gameObject.SetActive(false);
    }

    private void OnEnable()
    {
        planeFinder.OnAutomaticHitTest.AddListener(PlaceOnGround);
    }

    private void OnDisable()
    {
        planeFinder.OnAutomaticHitTest.RemoveListener(PlaceOnGround);
    }

    // LateUpdate, so that Vuforia has already moved the camera in this frame.
    private void LateUpdate()
    {
        if (isRoute)
        {
            UpdateRoute(Time.deltaTime);
            return;
        }

        UpdateTracking();

        // Without a workout, a partner on the ground stays where it was placed.
        bool moves = Mode == PartnerPlacementMode.CameraRelative || (Mode == PartnerPlacementMode.GroundPlane && FollowUser);
        if (moves)
        {
            if (!isMoving)
            {
                motion.Reset(arCamera.position, new Pose(partner.position, partner.rotation));
            }

            float groundHeight = anchored ? groundAnchor.transform.position.y : arCamera.position.y - AssumedCameraHeight;
            Pose target = PoseInFrontOf(arCamera, groundHeight, DistanceAhead);
            Pose pose = motion.Step(arCamera.position, target, DistanceAhead, Time.deltaTime);
            partner.SetPositionAndRotation(pose.position, pose.rotation);
        }

        isMoving = moves;
    }

    private void UpdateRoute(float deltaTime)
    {
        if (!anchored)
        {
            return;
        }

        if (!IsRouteTracked)
        {
            secondsWithoutGround += deltaTime;
            if (alignment != null)
            {
                // Keeps the anchor: when Vuforia finds it again, the calibration is still valid.
                SetMode(PartnerPlacementMode.RouteLost);
            }
            else if (secondsWithoutGround >= FallbackDelay)
            {
                ReleaseAnchor();
            }

            return;
        }

        secondsWithoutGround = 0;
        if (alignment == null)
        {
            // The user is still on the way to the route start.
            if (!IsNearCamera(groundAnchor.transform.position))
            {
                ReleaseAnchor();
            }

            return;
        }

        if (Mode != PartnerPlacementMode.RouteAligned)
        {
            alignment.Reset(AnchorPose, routeBearing);
        }

        Pose pose = alignment.Step(AnchorPose, routePosition, routeBearing, deltaTime);
        partner.SetPositionAndRotation(pose.position, pose.rotation);
        SetMode(PartnerPlacementMode.RouteAligned);
    }

    private void Restart(bool route)
    {
        isRoute = route;
        alignment = null;
        isMoving = false;
        secondsWithoutGround = 0;
        if (anchored)
        {
            ReleaseAnchor();
        }

        SetMode(PartnerPlacementMode.Searching);
    }

    private void ReleaseAnchor()
    {
        anchored = false;
        partner.SetParent(null);
        groundAnchor.UnconfigureAnchor();
        planeFinder.enabled = true;
    }

    private bool IsNearCamera(Vector3 position)
    {
        Vector3 offset = position - arCamera.position;
        offset.y = 0;
        return offset.magnitude <= MaxCalibrationDistance;
    }

    private void UpdateTracking()
    {
        if (anchored && groundAnchor.TargetStatus.Status != Status.NO_POSE)
        {
            secondsWithoutGround = 0;
            return;
        }

        secondsWithoutGround += Time.deltaTime;
        if (secondsWithoutGround < FallbackDelay)
        {
            return;
        }

        if (anchored)
        {
            ReleaseAnchor();
        }

        if (Mode == PartnerPlacementMode.Searching)
        {
            Pose pose = PoseInFrontOf(arCamera, arCamera.position.y - AssumedCameraHeight, DistanceAhead);
            partner.SetPositionAndRotation(pose.position, pose.rotation);
        }

        SetMode(PartnerPlacementMode.CameraRelative);
    }

    private void PlaceOnGround(HitTestResult hit)
    {
        if (anchored || (isRoute && !IsNearCamera(hit.Position)))
        {
            return;
        }

        anchored = true;
        secondsWithoutGround = 0;
        planeFinder.enabled = false;
        groundAnchor.ConfigureAnchor("PartnerGround", hit);

        if (isRoute)
        {
            return;
        }

        // When ground returns during a workout, the partner moves on smoothly from where it is.
        if (FollowUser && Mode != PartnerPlacementMode.Searching)
        {
            partner.SetParent(groundAnchor.transform);
            SetMode(PartnerPlacementMode.GroundPlane);
            return;
        }

        // The hit gives the ground height. The partner stands on that plane, ahead of the user.
        Pose pose = PoseInFrontOf(arCamera, hit.Position.y, DistanceAhead);
        Quaternion toAnchor = Quaternion.Inverse(hit.Rotation);
        partner.SetParent(groundAnchor.transform);
        partner.SetLocalPositionAndRotation(toAnchor * (pose.position - hit.Position), toAnchor * pose.rotation);
        SetMode(PartnerPlacementMode.GroundPlane);
    }

    /// <summary>Upright pose ahead of the camera, facing the same way as the camera.</summary>
    public static Pose PoseInFrontOf(Transform camera, float groundHeight, float distance)
    {
        // When the phone points straight down or up, the top of the screen gives the direction.
        Vector3 view = Mathf.Abs(camera.forward.y) < 0.99f ? camera.forward : camera.up;
        Vector3 forward = Vector3.ProjectOnPlane(view, Vector3.up).normalized;
        Vector3 position = camera.position + forward * distance;
        position.y = groundHeight;
        return new Pose(position, Quaternion.LookRotation(forward));
    }

    private void SetMode(PartnerPlacementMode mode)
    {
        if (Mode == mode)
        {
            return;
        }

        Mode = mode;
        partner.gameObject.SetActive(mode is not (PartnerPlacementMode.Searching or PartnerPlacementMode.RouteLost));
        Debug.Log($"Partner placement: {mode}");
    }
}
