using UnityEngine;

/// <summary>
/// Smooths the partner's distance, direction and ground height relative to the user.
/// The user's own movement is not smoothed, so the partner does not lag behind a running user.
/// </summary>
public class PartnerMotion
{
    private const float DistanceSmoothTime = 1f; // seconds, GPS distance arrives in steps
    private const float TurnSmoothTime = 0.3f; // seconds
    private const float HeightSmoothTime = 0.3f; // seconds

    private float distance;
    private float heading; // degrees
    private float height;
    private float distanceVelocity;
    private float headingVelocity;
    private float heightVelocity;

    /// <summary>Starts from the partner's current position, so the first step does not jump.</summary>
    public void Reset(Vector3 user, Pose partner)
    {
        Vector3 offset = partner.position - user;
        offset.y = 0;
        distance = offset.magnitude;
        heading = distance > 0.01f ? Quaternion.LookRotation(offset).eulerAngles.y : partner.rotation.eulerAngles.y;
        height = partner.position.y;
        distanceVelocity = headingVelocity = heightVelocity = 0;
    }

    /// <summary>Moves towards the target pose at the target distance from the user.</summary>
    public Pose Step(Vector3 user, Pose target, float targetDistance, float deltaTime)
    {
        if (deltaTime > 0)
        {
            distance = Mathf.SmoothDamp(distance, targetDistance, ref distanceVelocity, DistanceSmoothTime, Mathf.Infinity, deltaTime);
            heading = Mathf.SmoothDampAngle(heading, target.rotation.eulerAngles.y, ref headingVelocity, TurnSmoothTime, Mathf.Infinity, deltaTime);
            height = Mathf.SmoothDamp(height, target.position.y, ref heightVelocity, HeightSmoothTime, Mathf.Infinity, deltaTime);
        }

        Quaternion rotation = Quaternion.Euler(0, heading, 0);
        Vector3 position = user + rotation * Vector3.forward * distance;
        position.y = height;
        return new Pose(position, rotation);
    }
}
