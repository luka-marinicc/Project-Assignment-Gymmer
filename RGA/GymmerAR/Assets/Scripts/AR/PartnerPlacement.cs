using UnityEngine;
using Vuforia;

public enum PartnerPlacementMode
{
    Searching,
    GroundPlane,
    CameraRelative
}

/// <summary>
/// Places the partner in front of the AR camera, on a detected ground plane when there is one.
/// Without one, the partner follows the camera at an assumed height and is not tracked to the ground.
/// </summary>
public class PartnerPlacement : MonoBehaviour
{
    private const float ViewingDistance = 2f; // metres
    private const float AssumedCameraHeight = 1.4f; // metres, the default height in Vuforia's plane finder
    private const float FallbackDelay = 10f; // seconds without ground tracking

    [SerializeField] private Transform arCamera;
    [SerializeField] private PlaneFinderBehaviour planeFinder;
    [SerializeField] private AnchorBehaviour groundAnchor;
    [Tooltip("Origin at the feet, Z forward. Replace its child to change the model.")]
    [SerializeField] private Transform partner;

    private bool anchored;
    private float secondsWithoutGround;

    public PartnerPlacementMode Mode { get; private set; } = PartnerPlacementMode.Searching;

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
            anchored = false;
            groundAnchor.UnconfigureAnchor();
            planeFinder.enabled = true;
        }

        Pose pose = PoseInFrontOf(arCamera, arCamera.position.y - AssumedCameraHeight);
        partner.SetParent(null);
        partner.SetPositionAndRotation(pose.position, pose.rotation);
        SetMode(PartnerPlacementMode.CameraRelative);
    }

    private void PlaceOnGround(HitTestResult hit)
    {
        if (anchored)
        {
            return;
        }

        anchored = true;
        secondsWithoutGround = 0;
        planeFinder.enabled = false;
        groundAnchor.ConfigureAnchor("PartnerGround", hit);

        // The hit gives the ground height. The partner stands on that plane at the viewing distance.
        Pose pose = PoseInFrontOf(arCamera, hit.Position.y);
        Quaternion toAnchor = Quaternion.Inverse(hit.Rotation);
        partner.SetParent(groundAnchor.transform);
        partner.SetLocalPositionAndRotation(toAnchor * (pose.position - hit.Position), toAnchor * pose.rotation);
        SetMode(PartnerPlacementMode.GroundPlane);
    }

    /// <summary>Upright pose at the viewing distance, facing the same way as the camera.</summary>
    public static Pose PoseInFrontOf(Transform camera, float groundHeight)
    {
        // When the phone points straight down or up, the top of the screen gives the direction.
        Vector3 view = Mathf.Abs(camera.forward.y) < 0.99f ? camera.forward : camera.up;
        Vector3 forward = Vector3.ProjectOnPlane(view, Vector3.up).normalized;
        Vector3 position = camera.position + forward * ViewingDistance;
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
        partner.gameObject.SetActive(true);
        Debug.Log($"Partner placement: {mode}");
    }
}
