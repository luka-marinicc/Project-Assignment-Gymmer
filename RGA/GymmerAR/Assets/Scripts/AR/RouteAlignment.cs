using UnityEngine;

/// <summary>
/// Connects geographical coordinates with the AR scene. The calibration gives one position that is known in both,
/// and the direction of north in the scene. Both are kept relative to the ground anchor, so Vuforia's corrections
/// of the anchor also move the route.
/// </summary>
public class RouteAlignment
{
    private const float SmoothTime = 0.3f; // seconds

    private readonly (double Latitude, double Longitude) reference; // GPS fix of the user at calibration
    private readonly Vector3 referenceOffset; // from the anchor to the user at calibration, horizontal
    private readonly float northYaw; // degrees from the anchor's direction

    // Smoothed values. The position on the route is not smoothed, so the partner does not lag behind it.
    private Vector3 anchorPosition;
    private float anchorYaw;
    private float bearing;
    private Vector3 anchorVelocity;
    private float anchorYawVelocity;
    private float bearingVelocity;

    /// <param name="reference">GPS position of the user in degrees.</param>
    /// <param name="facing">Bearing that the user faces, in degrees clockwise from north.</param>
    /// <param name="user">Position of the user in the scene. Its forward is where the user faces.</param>
    /// <param name="anchor">Ground anchor in the scene.</param>
    public RouteAlignment((double Latitude, double Longitude) reference, double facing, Pose user, Pose anchor)
    {
        this.reference = reference;
        float yaw = Yaw(anchor.rotation);
        Vector3 offset = Quaternion.Euler(0, -yaw, 0) * (user.position - anchor.position);
        referenceOffset = new Vector3(offset.x, 0, offset.z);
        northYaw = Yaw(user.rotation) - (float)facing - yaw;
        Reset(anchor, facing);
    }

    /// <summary>Skips smoothing, for a partner that was not visible.</summary>
    public void Reset(Pose anchor, double targetBearing)
    {
        anchorPosition = anchor.position;
        anchorYaw = Yaw(anchor.rotation);
        bearing = (float)targetBearing;
        anchorVelocity = Vector3.zero;
        anchorYawVelocity = bearingVelocity = 0;
    }

    /// <summary>Upright pose in the scene, at the height of the anchor.</summary>
    /// <param name="position">Geographical position in degrees.</param>
    /// <param name="targetBearing">Direction of travel in degrees clockwise from north.</param>
    public Pose Step(Pose anchor, (double Latitude, double Longitude) position, double targetBearing, float deltaTime)
    {
        if (deltaTime > 0)
        {
            anchorPosition = Vector3.SmoothDamp(
                anchorPosition, anchor.position, ref anchorVelocity, SmoothTime, Mathf.Infinity, deltaTime);
            anchorYaw = Mathf.SmoothDampAngle(
                anchorYaw, Yaw(anchor.rotation), ref anchorYawVelocity, SmoothTime, Mathf.Infinity, deltaTime);
            bearing = Mathf.SmoothDampAngle(
                bearing, (float)targetBearing, ref bearingVelocity, SmoothTime, Mathf.Infinity, deltaTime);
        }

        // Unity's yaw is clockwise from +Z, as a bearing is from north. So north is +Z and east is +X before the turn.
        var (east, north) = RouteGeometry.ToLocal(reference, position);
        Vector3 fromReference = Quaternion.Euler(0, northYaw, 0) * new Vector3((float)east, 0, (float)north);
        return new Pose(
            anchorPosition + Quaternion.Euler(0, anchorYaw, 0) * (referenceOffset + fromReference),
            Quaternion.Euler(0, anchorYaw + northYaw + bearing, 0));
    }

    // Ignores a small tilt of the anchor, which would lift or sink a distant partner.
    private static float Yaw(Quaternion rotation)
    {
        Vector3 forward = rotation * Vector3.forward;
        return Mathf.Atan2(forward.x, forward.z) * Mathf.Rad2Deg;
    }
}
