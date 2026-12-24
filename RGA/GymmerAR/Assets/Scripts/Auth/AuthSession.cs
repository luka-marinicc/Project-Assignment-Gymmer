using UnityEngine;

/// <summary>Holds the JWT and fitness profile in memory only. They are lost when the app closes.</summary>
public static class AuthSession
{
    public static string AccessToken { get; private set; }

    /// <summary>Null until the profile has been retrieved.</summary>
    public static UserProfile Profile { get; private set; }

    public static bool IsAuthenticated => !string.IsNullOrEmpty(AccessToken);

    public static void Start(string accessToken)
    {
        AccessToken = accessToken;
        Profile = null;
    }

    public static void SetProfile(UserProfile profile) => Profile = profile;

    // Domain reload is disabled in this project, so statics survive between Play sessions.
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
    public static void Clear()
    {
        AccessToken = null;
        Profile = null;
    }
}
