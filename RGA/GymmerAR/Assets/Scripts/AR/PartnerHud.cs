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
    private static readonly string[] Directions =
        { "north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west" };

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
    private Label routeStatus;
    private Label routeLabel;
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
    private Button resetButton;
    private Button calibrateButton;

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
        routeStatus = root.Q<Label>("route-status");
        routeLabel = root.Q<Label>("route");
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
        resetButton = root.Q<Button>("reset");
        calibrateButton = root.Q<Button>("calibrate");
        startButton.clicked += OnStartClicked;
        finishButton.clicked += OnFinishClicked;
        retryButton.clicked += OnRetryClicked;
        saveButton.clicked += OnSaveClicked;
        resetButton.clicked += OnResetClicked;
        calibrateButton.clicked += OnCalibrateClicked;
    }

    private void OnDisable()
    {
        startButton.clicked -= OnStartClicked;
        finishButton.clicked -= OnFinishClicked;
        retryButton.clicked -= OnRetryClicked;
        saveButton.clicked -= OnSaveClicked;
        resetButton.clicked -= OnResetClicked;
        calibrateButton.clicked -= OnCalibrateClicked;
    }

    private void OnStartClicked()
    {
        if (!TryParsePace(paceField.value, out double pace))
        {
            ShowFormError("Enter the pace as 5:30 or 5.5.");
            return;
        }

        if (SelectedRoute.Gpx != null)
        {
            ShowFormError(string.Empty);
            workout.StartRouteWorkout(pace);
            Refresh();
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

    private void OnCalibrateClicked()
    {
        workout.Calibrate();
        Refresh();
    }

    private void OnResetClicked()
    {
        workout.ResetWorkout();
        Refresh();
    }

    private void Refresh()
    {
        bool active = session.IsActive;
        SetVisible(form, !active);
        SetVisible(finishButton, active);
        SetVisible(gpsRow, active);
        SetVisible(stats, workout.Partner != null);
        SetVisible(calibrateButton, workout.CanCalibrate);
        placementLabel.text = placement.CanAlign ? "AR: ground found" : Describe(placement.Mode);
        ShowSelectedRoute();

        if (workout.Partner != null)
        {
            ShowProgress(workout.Partner, active);
            ShowRoute(workout.Route, active);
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

    // A route can arrive from the mobile app at any time.
    private void ShowSelectedRoute()
    {
        bool hasRoute = SelectedRoute.Gpx != null;
        SetVisible(distanceField, !hasRoute);
        SetVisible(routeLabel, hasRoute);
        routeLabel.text = "Imported route: " + FormatKilometres(SelectedRoute.LengthMetres);
    }

    // Replaces the texts of a free workout. The distance above stays the travelled distance, which is also saved.
    private void ShowRoute(RouteWorkout route, bool active)
    {
        bool started = route != null && route.RouteStatus != RouteStatus.WaitingForStart;
        SetVisible(routeStatus, started);
        SetVisible(resetButton, route != null && !active);
        if (route == null)
        {
            return;
        }

        double progress = route.IsCompleted ? 1 : route.DistanceMetres / route.RouteLengthMetres;
        progressLabel.text = Math.Floor(progress * 100) + "%";
        if (!started)
        {
            if (route.DistanceFromRoute is double metres)
            {
                comparisonLabel.text = !active ? "The workout was not started"
                    : !route.IsAtStart ? $"Go to the route start, {FormatMetres(metres)} away"
                    : !placement.CanAlign ? "Point the phone at the ground in front of you"
                    : $"Stand still, point the phone {DescribeDirection(route.StartBearing)}, where the route starts, and confirm";
            }

            return;
        }

        comparisonLabel.text = DescribeGap(route.Partner);
        comparisonLabel.EnableInClassList("error", route.Partner.UserStatus == PartnerStatus.Behind);
        bool offRoute = active && route.RouteStatus == RouteStatus.OffRoute;
        routeStatus.text = route.IsCompleted ? "Route completed"
            : !active ? "Route not completed"
            : offRoute ? $"Off route, {FormatMetres(route.DistanceFromRoute.Value)} away"
            : "On route";
        routeStatus.EnableInClassList("error", offRoute);
    }

    private void ShowSave(WorkoutSave save)
    {
        bool saving = save.State == WorkoutSaveState.Saving;
        SetVisible(saveButton, save.HasData && save.State != WorkoutSaveState.Saved);
        saveButton.SetEnabled(!saving);
        startButton.SetEnabled(!saving); // a new workout would hide the result of the save
        resetButton.SetEnabled(!saving);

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

    // Positive when the user is behind, as in VirtualPartner.DifferenceMetres.
    private static string DescribeGap(VirtualPartner partner)
    {
        string metres = partner.DifferenceMetres.ToString("+0;-0;0", CultureInfo.InvariantCulture);
        return $"Partner gap: {metres} m, " + partner.UserStatus switch
        {
            PartnerStatus.Ahead => "you are ahead",
            PartnerStatus.Behind => "you are behind",
            _ => "on target"
        };
    }

    private static string DescribeDirection(double bearing) => Directions[(int)Math.Round(bearing / 45) % Directions.Length];

    private static string Describe(PartnerPlacementMode mode) => mode switch
    {
        PartnerPlacementMode.GroundPlane => "AR: partner is on the ground",
        PartnerPlacementMode.RouteAligned => "AR: partner is at its place on the route",
        PartnerPlacementMode.RouteLost => "AR: tracking lost, partner is hidden. Move the phone slowly",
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

    private static string FormatMetres(double metres) => metres.ToString("0", CultureInfo.InvariantCulture) + " m";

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
