using System;
using System.Collections;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.UIElements;

[RequireComponent(typeof(UIDocument))]
public class LoginController : MonoBehaviour
{
    private const int TimeoutSeconds = 10;

    [SerializeField] private ApiConfig apiConfig;

    private TextField emailField;
    private TextField passwordField;
    private Button loginButton;
    private Label statusLabel;

    private void OnEnable()
    {
        var root = GetComponent<UIDocument>().rootVisualElement;
        emailField = root.Q<TextField>("email");
        passwordField = root.Q<TextField>("password");
        loginButton = root.Q<Button>("login");
        statusLabel = root.Q<Label>("status");
        loginButton.clicked += OnLoginClicked;
    }

    private void OnDisable()
    {
        loginButton.clicked -= OnLoginClicked;
    }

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
            request.timeout = TimeoutSeconds;

            UnityWebRequestAsyncOperation operation = null;
            try
            {
                operation = request.SendWebRequest();
            }
            catch (InvalidOperationException)
            {
                // Unity refuses http:// URLs in non-development builds.
                ShowError("The backend URL must use HTTPS in release builds.");
            }

            if (operation != null)
            {
                yield return operation;
                HandleResponse(request);
            }
        }

        loginButton.SetEnabled(true);
    }

    private void HandleResponse(UnityWebRequest request)
    {
        if (request.result == UnityWebRequest.Result.Success)
        {
            var token = ParseToken(request.downloadHandler.text);
            if (string.IsNullOrEmpty(token))
            {
                ShowError("Unexpected response from the server.");
                return;
            }

            AuthSession.Start(token);
            passwordField.value = string.Empty;
            ShowStatus("Login successful.", false);
        }
        else if (request.result == UnityWebRequest.Result.ProtocolError)
        {
            // 401: wrong credentials. 422: malformed email or password outside 8-128 characters.
            ShowError(request.responseCode is 401 or 422
                ? "Invalid email or password."
                : $"Server error ({request.responseCode}). Try again later.");
        }
        else
        {
            ShowError("Cannot connect to the server. Check your connection.");
        }
    }

    private static string ParseToken(string json)
    {
        try
        {
            return JsonUtility.FromJson<TokenResponse>(json)?.access_token;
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
