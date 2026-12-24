using System;
using System.Collections;
using UnityEngine;
using UnityEngine.Networking;

/// <summary>Request handling shared by all calls to the Gymmer backend.</summary>
public static class ApiClient
{
    private const int TimeoutSeconds = 10;

    public static IEnumerator Send(UnityWebRequest request)
    {
        request.timeout = TimeoutSeconds;

        UnityWebRequestAsyncOperation operation;
        try
        {
            operation = request.SendWebRequest();
        }
        catch (InvalidOperationException)
        {
            // Unity refuses http:// URLs in non-development builds. The result stays InProgress.
            yield break;
        }

        yield return operation;
    }

    public static void Authorize(UnityWebRequest request) =>
        request.SetRequestHeader("Authorization", "Bearer " + AuthSession.AccessToken);

    public static string DescribeError(UnityWebRequest request) => request.result switch
    {
        UnityWebRequest.Result.InProgress => "The backend URL must use HTTPS in release builds.",
        UnityWebRequest.Result.ProtocolError => $"Server error ({request.responseCode}). Try again later.",
        _ => "Cannot connect to the server. Check your connection."
    };

    public static T Parse<T>(string json) where T : class
    {
        try
        {
            return JsonUtility.FromJson<T>(json);
        }
        catch (ArgumentException)
        {
            return null;
        }
    }
}
