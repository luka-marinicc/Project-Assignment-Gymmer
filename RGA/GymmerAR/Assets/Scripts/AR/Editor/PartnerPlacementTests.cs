using NUnit.Framework;
using UnityEngine;

/// <summary>Edit Mode tests for the placement pose. They need no camera or Vuforia tracking.</summary>
public class PartnerPlacementTests
{
    [TestCase(0, 0, TestName = "Placement: level phone")]
    [TestCase(40, 90, TestName = "Placement: phone tilted down, turned right")]
    [TestCase(90, 30, TestName = "Placement: phone points straight down")]
    public void PartnerStandsTwoMetresAhead(float pitch, float yaw)
    {
        var camera = new GameObject("Camera").transform;
        try
        {
            camera.SetPositionAndRotation(new Vector3(1, 1.5f, 3), Quaternion.Euler(pitch, yaw, 0));
            Pose pose = PartnerPlacement.PoseInFrontOf(camera, 0.1f, PartnerPlacement.MinDistance);

            Vector3 ahead = Quaternion.Euler(0, yaw, 0) * Vector3.forward;
            Vector3 expected = new Vector3(1, 0.1f, 3) + ahead * 2;
            Assert.That(Vector3.Distance(pose.position, expected), Is.LessThan(0.001f));
            Assert.That(Vector3.Angle(pose.rotation * Vector3.forward, ahead), Is.LessThan(0.1f));
            Assert.That(Vector3.Angle(pose.rotation * Vector3.up, Vector3.up), Is.LessThan(0.1f));
        }
        finally
        {
            Object.DestroyImmediate(camera.gameObject);
        }
    }
}
