using UnityEngine;

/// <summary>Holds the JWT in memory only. It is lost when the app closes.</summary>
public static class AuthSession
{
    public static string AccessToken { get; private set; }

    public static bool IsAuthenticated => !string.IsNullOrEmpty(AccessToken);

    public static void Start(string accessToken) => AccessToken = accessToken;

    // Domain reload is disabled in this project, so statics survive between Play sessions.
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
    public static void Clear() => AccessToken = null;
}
