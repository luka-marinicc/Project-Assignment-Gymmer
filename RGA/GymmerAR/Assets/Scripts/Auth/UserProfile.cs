using System;

/// <summary>
/// Fitness profile from GET /users/me/profile. Field names match the FastAPI UserProfileResponseSchema.
/// </summary>
[Serializable]
public class UserProfile
{
    public float height_cm;
    public float weight_kg;
    public float goal_weight_kg;

    // The backend may return null here. JsonUtility then leaves 0 for age and an empty sex.
    public int age;
    public string sex;

    public string activity_level;
    public string goal_type;
}
