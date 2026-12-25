export const NETWORK_ERROR =
  "Could not reach Gymmer. Check your connection and try again.";

const SERVER_ERROR =
  "Gymmer is having a problem right now. Please try again in a moment.";

// Turns a failed FastAPI response into a message the user can act on.
export async function getApiErrorMessage(response, fieldLabels = {}) {
  if (response.status >= 500) return SERVER_ERROR;

  const data = await response.json().catch(() => null);
  const detail = data?.detail;

  if (typeof detail === "string") return detail;

  if (Array.isArray(detail) && detail.length > 0) {
    const { loc = [], type, ctx, msg } = detail[0];
    const field = loc[loc.length - 1];
    const label = fieldLabels[field] || field;

    if (type === "string_too_short") {
      return `${label} must be at least ${ctx.min_length} characters.`;
    }
    if (field === "email") return "Enter a valid email address.";
    return `${label}: ${msg}`;
  }

  return "The request could not be completed. Please try again.";
}
