using System;
using System.Globalization;
using UnityEngine;
using UnityEngine.UIElements;

/// <summary>
/// Workout controls and live workout information for the Partner scene.
/// Adapted from UpdateGPSLocation, which showed the raw GPS coordinates.
/// </summary>
[RequireComponent(typeof(UIDocument))]
public class PartnerHud : MonoBehaviour
{
    private const int RefreshInterval = 200; // milliseconds

    [SerializeField] private PartnerWorkout workout;
    [SerializeField] private PartnerPlacement placement;
    [SerializeField] private ApiConfig apiConfig;

    private WorkoutSession session;
    private VisualElement hud;
    private VisualElement stats;
    private VisualElement gpsRow;
    private VisualElement form;
    private Label titleLabel;
    private Label timeLabel;
    private Label distanceLabel;
    private Label paceLabel;
    private Label progressLabel;
    private Label targetLabel;
    private Label comparisonLabel;
    private Label gpsLabel;
    private Label placementLabel;
    private Label saveStatus;
    private Label formError;
    private TextField paceField;
    private TextField distanceField;
    private Button startButton;
    private Button finishButton;
    private Button retryButton;
    private Button saveButton;

    private void OnEnable()
    {
        Bind(GetComponent<UIDocument>().rootVisualElement);
        hud.RegisterCallback<GeometryChangedEvent>(_ => ApplySafeArea());
        hud.schedule.Execute(Refresh).Every(RefreshInterval);
    }

    private void Bind(VisualElement root)
    {
        session = workout.GetComponent<WorkoutSession>();
        hud = root.Q<VisualElement>("hud");
        stats = root.Q<VisualElement>("stats");
        gpsRow = root.Q<VisualElement>("gps-row");
        form = root.Q<VisualElement>("form");
        titleLabel = root.Q<Label>("title");
        timeLabel = root.Q<Label>("time");
        distanceLabel = root.Q<Label>("distance");
        paceLabel = root.Q<Label>("pace");
        progressLabel = root.Q<Label>("progress");
        targetLabel = root.Q<Label>("target");
        comparisonLabel = root.Q<Label>("comparison");
        gpsLabel = root.Q<Label>("gps");
        placementLabel = root.Q<Label>("placement");
        saveStatus = root.Q<Label>("save-status");
        formError = root.Q<Label>("form-error");
        paceField = root.Q<TextField>("target-pace");
        distanceField = root.Q<TextField>("target-distance");
        startButton = root.Q<Button>("start");
        finishButton = root.Q<Button>("finish");
        retryButton = root.Q<Button>("retry");
        saveButton = root.Q<Button>("save");
        startButton.clicked += OnStartClicked;
        finishButton.clicked += OnFinishClicked;
        retryButton.clicked += OnRetryClicked;
        saveButton.clicked += OnSaveClicked;
    }

    private void OnDisable()
    {
        startButton.clicked -= OnStartClicked;
        finishButton.clicked -= OnFinishClicked;
        retryButton.clicked -= OnRetryClicked;
        saveButton.clicked -= OnSaveClicked;
    }

    private void OnStartClicked()
    {
        if (!TryParsePace(paceField.value, out double pace))
        {
            ShowFormError("Enter the pace as 5:30 or 5.5.");
            return;
        }

        if (!TryParsePositive(distanceField.value, out double kilometres))
        {
            ShowFormError("Enter a distance greater than 0.");
            return;
        }

        ShowFormError(string.Empty);
        workout.StartWorkout(pace, kilometres * 1000);
        Refresh();
    }

    private void OnFinishClicked()
    {
        workout.StopWorkout();
        Refresh();
    }

    // Restarts only GPS, so the workout keeps its time and distance.
    private static void OnRetryClicked() => GPS.Instance.StartTracking();

    private void OnSaveClicked()
    {
        StartCoroutine(workout.Save.Save(apiConfig.BaseUrl));
        Refresh();
    }

    private void Refresh()
    {
        bool active = session.IsActive;
        SetVisible(form, !active);
        SetVisible(finishButton, active);
        SetVisible(gpsRow, active);
        SetVisible(stats, workout.Partner != null);
        placementLabel.text = Describe(placement.Mode);

        if (workout.Partner != null)
        {
            ShowProgress(workout.Partner, active);
            ShowSave(workout.Save);
        }

        if (active)
        {
            ShowGps(GPS.Instance);
        }
    }

    // After the workout these values no longer change, so they are also the summary.
    private void ShowProgress(VirtualPartner partner, bool active)
    {
        double metres = session.DistanceMetres;
        titleLabel.text = active ? "Workout" : "Workout summary";
        timeLabel.text = FormatTime(session.ElapsedSeconds);
        distanceLabel.text = FormatKilometres(metres);
        paceLabel.text = session.AveragePace is double pace && pace < 60 ? FormatTime(pace * 60) : "--";
        progressLabel.text = Math.Floor(Math.Min(metres / partner.TargetDistanceMetres, 1) * 100) + "%";
        targetLabel.text = "of " + FormatKilometres(partner.TargetDistanceMetres);

        bool started = session.ElapsedSeconds > 0;
        comparisonLabel.text = started ? Describe(partner) : active ? "Waiting for GPS" : "No GPS data was recorded";
        comparisonLabel.EnableInClassList("error", started ? partner.UserStatus == PartnerStatus.Behind : !active);
    }

    private void ShowSave(WorkoutSave save)
    {
        bool saving = save.State == WorkoutSaveState.Saving;
        SetVisible(saveButton, save.HasData && save.State != WorkoutSaveState.Saved);
        saveButton.SetEnabled(!saving);
        startButton.SetEnabled(!saving); // a new workout would hide the result of the save

        saveStatus.text = save.Message;
        saveStatus.EnableInClassList("error", save.State == WorkoutSaveState.Failed);
        SetVisible(saveStatus, save.Message.Length > 0);
    }

    private void ShowGps(GPS gps)
    {
        SetVisible(retryButton, gps.Status is GPSStatus.PermissionDenied or GPSStatus.Disabled or GPSStatus.Failed);
        gpsLabel.text = gps.Status switch
        {
            GPSStatus.PermissionDenied => gps.StatusMessage + " Allow it in the phone settings, then retry.",
            GPSStatus.Disabled => gps.StatusMessage + " Turn on location, then retry.",
            GPSStatus.Running when gps.timestamp > 0 => $"GPS accuracy: {Math.Ceiling(gps.accuracy)} m",
            GPSStatus.Running => "Waiting for an accurate GPS position. Stay outdoors.",
            _ => gps.StatusMessage
        };
    }

    private void ShowFormError(string message)
    {
        formError.text = message;
        SetVisible(formError, message.Length > 0);
    }

    private static string Describe(VirtualPartner partner)
    {
        string metres = Math.Abs(partner.DifferenceMetres).ToString("0", CultureInfo.InvariantCulture);
        return partner.UserStatus switch
        {
            PartnerStatus.Ahead => $"You are {metres} m ahead",
            PartnerStatus.Behind => $"You are {metres} m behind",
            _ => "You are on target"
        };
    }

    private static string Describe(PartnerPlacementMode mode) => mode switch
    {
        PartnerPlacementMode.GroundPlane => "AR: partner is on the ground",
        PartnerPlacementMode.CameraRelative => "AR: no ground found, partner follows the camera",
        _ => "AR: looking for the ground, point the phone at the floor"
    };

    /// <summary>Reads a pace such as 5:30 or 5.5 as decimal minutes per kilometre.</summary>
    public static bool TryParsePace(string text, out double pace)
    {
        string[] parts = text.Trim().Split(':');
        if (parts.Length == 1)
        {
            return TryParsePositive(text, out pace);
        }

        pace = 0;
        if (parts.Length != 2 || parts[1].Length != 2
            || !int.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out int minutes)
            || !int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out int seconds)
            || seconds > 59)
        {
            return false;
        }

        pace = minutes + seconds / 60.0;
        return pace > 0;
    }

    /// <summary>Accepts a decimal point or a decimal comma.</summary>
    public static bool TryParsePositive(string text, out double value)
    {
        return double.TryParse(text.Trim().Replace(',', '.'), NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out value)
            && value > 0 && !double.IsInfinity(value);
    }

    public static string FormatTime(double seconds)
    {
        var time = TimeSpan.FromSeconds(Math.Floor(seconds));
        return time.TotalHours >= 1
            ? $"{(int)time.TotalHours}:{time.Minutes:00}:{time.Seconds:00}"
            : $"{time.Minutes}:{time.Seconds:00}";
    }

    private static string FormatKilometres(double metres) =>
        (metres / 1000).ToString("0.00", CultureInfo.InvariantCulture) + " km";

    private static void SetVisible(VisualElement element, bool visible) => element.EnableInClassList("hidden", !visible);

    // The app draws behind the camera cutout and the system bars.
    private void ApplySafeArea()
    {
        Rect safe = Screen.safeArea;
        float scale = hud.layout.width / Screen.width;
        hud.style.paddingTop = (Screen.height - safe.yMax) * scale;
        hud.style.paddingBottom = safe.yMin * scale;
        hud.style.paddingLeft = safe.xMin * scale;
        hud.style.paddingRight = (Screen.width - safe.xMax) * scale;
    }
}
