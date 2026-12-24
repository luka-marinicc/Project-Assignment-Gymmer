using UnityEngine;

[CreateAssetMenu(menuName = "Gymmer/API Config")]
public class ApiConfig : ScriptableObject
{
    [SerializeField] private string editorBaseUrl = "http://127.0.0.1:8000";
    [SerializeField] private string androidBaseUrl = "http://127.0.0.1:8000";

    public string BaseUrl =>
        (Application.platform == RuntimePlatform.Android ? androidBaseUrl : editorBaseUrl).Trim().TrimEnd('/');
}
