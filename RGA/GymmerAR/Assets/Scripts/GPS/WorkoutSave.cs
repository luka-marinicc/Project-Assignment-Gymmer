using System;
using System.Collections;
using UnityEngine;
using UnityEngine.Networking;

public enum WorkoutSaveState
{
    Unsaved,
    Saving,
    Saved,
    Failed
}

/// <summary>Adds one completed workout to today's Gymmer activity, at most once.</summary>
public class WorkoutSave
{
    private readonly WorkoutSession session;
    private DailyActivity sent; // totals of the last attempt, null before the first one

    public WorkoutSave(WorkoutSession session)
    {
        this.session = session;
    }

    public WorkoutSaveState State { get; private set; }
    public string Message { get; private set; } = string.Empty;

    /// <summary>True when the workout has finished and has distance or at least one full minute.</summary>
    public bool HasData => !session.IsActive && (session.DistanceMetres > 0 || ActiveMinutes > 0);

    private int ActiveMinutes => (int)(session.ElapsedSeconds / 60);

    /// <summary>Coroutine. Does nothing while a save is running or after a successful one.</summary>
    public IEnumerator Save(string baseUrl)
    {
        if (!HasData || State is WorkoutSaveState.Saving or WorkoutSaveState.Saved)
        {
            yield break;
        }

        if (!AuthSession.IsAuthenticated)
        {
            SetState(WorkoutSaveState.Failed, "You are not logged in.");
            yield break;
        }

        SetState(WorkoutSaveState.Saving, "Saving workout...");
        double metres = session.DistanceMetres;
        int minutes = ActiveMinutes;
        string url = baseUrl + "/users/me/activity/"; // without the last slash the backend redirects

        DailyActivity activity;
        using (var request = UnityWebRequest.Get(url))
        {
            ApiClient.Authorize(request);
            yield return ApiClient.Send(request);
            if (request.result != UnityWebRequest.Result.Success)
            {
                Fail(request);
                yield break;
            }

            activity = ApiClient.Parse<DailyActivity>(request.downloadHandler.text);
        }

        // The POST replaces all totals, so never continue from an unreadable response.
        if (string.IsNullOrEmpty(activity?.user_id))
        {
            SetState(WorkoutSaveState.Failed, "Unexpected response from the server.");
            yield break;
        }

        // The previous attempt was stored, but its response was lost.
        if (sent != null && sent.active_minutes == activity.active_minutes
            && Math.Abs(sent.distance_meters - activity.distance_meters) < 0.001)
        {
            SetState(WorkoutSaveState.Saved, "Workout saved.");
            yield break;
        }

        activity.distance_meters += metres;
        activity.active_minutes += minutes;
        sent = activity;

        using (var request = UnityWebRequest.Post(url, JsonUtility.ToJson(activity), "application/json"))
        {
            ApiClient.Authorize(request);
            yield return ApiClient.Send(request);
            if (request.result != UnityWebRequest.Result.Success)
            {
                Fail(request);
                yield break;
            }
        }

        SetState(WorkoutSaveState.Saved, "Workout saved.");
    }

    private void Fail(UnityWebRequest request)
    {
        if (request.responseCode == 401)
        {
            AuthSession.Clear();
            SetState(WorkoutSaveState.Failed, "Your session has expired. Log in again.");
            return;
        }

        SetState(WorkoutSaveState.Failed, ApiClient.DescribeError(request));
    }

    private void SetState(WorkoutSaveState state, string message)
    {
        State = state;
        Message = message;
    }

    // Field names match the FastAPI ActivityResponse and ActivityCreate schemas.
    // The date goes back unchanged, so a save around midnight cannot mix two days.
    // An empty date (no activity yet) means today to the backend.
    [Serializable]
    private class DailyActivity
    {
        public string user_id;
        public string date;
        public int steps;
        public double distance_meters;
        public int active_minutes;
    }
}
