using System;
using System.Collections;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;

[RequireComponent(typeof(UIDocument))]
public class LoginController : MonoBehaviour
{
    private const int TimeoutSeconds = 10;

    [SerializeField] private ApiConfig apiConfig;

    private TextField emailField;
    private TextField passwordField;
    private Button loginButton;
    private Button trainerButton;
    private Button partnerButton;
    private VisualElement form;
    private VisualElement menu;
    private Label statusLabel;

    private void OnEnable()
    {
        var root = GetComponent<UIDocument>().rootVisualElement;
        emailField = root.Q<TextField>("email");
        passwordField = root.Q<TextField>("password");
        loginButton = root.Q<Button>("login");
        statusLabel = root.Q<Label>("status");
        trainerButton = root.Q<Button>("trainer");
        partnerButton = root.Q<Button>("partner");
        form = root.Q<VisualElement>("form");
        menu = root.Q<VisualElement>("menu");
        loginButton.clicked += OnLoginClicked;
        trainerButton.clicked += OpenTrainer;
        partnerButton.clicked += OpenPartner;
    }

    private void OnDisable()
    {
        loginButton.clicked -= OnLoginClicked;
        trainerButton.clicked -= OpenTrainer;
        partnerButton.clicked -= OpenPartner;
    }

    private static void OpenTrainer() => SceneManager.LoadScene("Trainer");

    private static void OpenPartner() => SceneManager.LoadScene("Partner");

    private void OnLoginClicked()
    {
        var email = emailField.value.Trim();
        var password = passwordField.value;

        if (email.Length == 0 || password.Length == 0)
        {
            ShowError("Enter your email and password.");
            return;
        }

        StartCoroutine(Login(email, password));
    }

    private IEnumerator Login(string email, string password)
    {
        AuthSession.Clear();
        loginButton.SetEnabled(false);
        ShowStatus("Logging in...", false);

        var json = JsonUtility.ToJson(new LoginRequest { email = email, password = password });
        using (var request = UnityWebRequest.Post(apiConfig.BaseUrl + "/auth/login", json, "application/json"))
        {
            yield return Send(request);
            HandleLoginResponse(request);
        }

        if (AuthSession.IsAuthenticated)
        {
            yield return LoadProfile();
        }

        loginButton.SetEnabled(true);
    }

    private IEnumerator LoadProfile()
    {
        ShowStatus("Loading profile...", false);

        using (var request = UnityWebRequest.Get(apiConfig.BaseUrl + "/users/me/profile"))
        {
            request.SetRequestHeader("Authorization", "Bearer " + AuthSession.AccessToken);
            yield return Send(request);
            HandleProfileResponse(request);
        }
    }

    private static IEnumerator Send(UnityWebRequest request)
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

    private void HandleLoginResponse(UnityWebRequest request)
    {
        if (request.result == UnityWebRequest.Result.Success)
        {
            var token = Parse<TokenResponse>(request.downloadHandler.text)?.access_token;
            if (string.IsNullOrEmpty(token))
            {
                ShowError("Unexpected response from the server.");
                return;
            }

            AuthSession.Start(token);
        }
        // 401: wrong credentials. 422: malformed email or password outside 8-128 characters.
        else if (request.responseCode is 401 or 422)
        {
            ShowError("Invalid email or password.");
        }
        else
        {
            ShowRequestError(request);
        }
    }

    private void HandleProfileResponse(UnityWebRequest request)
    {
        if (request.result == UnityWebRequest.Result.Success)
        {
            var profile = Parse<UserProfile>(request.downloadHandler.text);
            if (string.IsNullOrEmpty(profile?.activity_level))
            {
                ShowError("Unexpected response from the server.");
                return;
            }

            AuthSession.SetProfile(profile);
            passwordField.value = string.Empty;
            form.AddToClassList("hidden");
            menu.RemoveFromClassList("hidden");
            ShowStatus("Login successful.", false);
        }
        else if (request.responseCode == 401)
        {
            AuthSession.Clear();
            ShowError("Your session has expired. Log in again.");
        }
        else if (request.responseCode == 404)
        {
            ShowError("No fitness profile found. Create one in the Gymmer mobile app, then log in again.");
        }
        else
        {
            ShowRequestError(request);
        }
    }

    private void ShowRequestError(UnityWebRequest request)
    {
        ShowError(request.result switch
        {
            UnityWebRequest.Result.InProgress => "The backend URL must use HTTPS in release builds.",
            UnityWebRequest.Result.ProtocolError => $"Server error ({request.responseCode}). Try again later.",
            _ => "Cannot connect to the server. Check your connection."
        });
    }

    private static T Parse<T>(string json) where T : class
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

    private void ShowError(string message) => ShowStatus(message, true);

    private void ShowStatus(string message, bool isError)
    {
        statusLabel.text = message;
        statusLabel.EnableInClassList("error", isError);
    }

    // Field names match the FastAPI LoginSchema and TokenSchema.
    [Serializable]
    private class LoginRequest
    {
        public string email;
        public string password;
    }

    [Serializable]
    private class TokenResponse
    {
        public string access_token;
    }
}
