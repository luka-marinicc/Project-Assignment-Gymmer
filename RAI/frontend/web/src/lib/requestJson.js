import { API_BASE_URL } from "../config/api";
import { NETWORK_ERROR, getApiErrorMessage } from "./apiErrors";
import { getToken } from "./session";

// Resolves to { data } or { error, status } so each section can fail on its own.
export const requestJson = async (path) => {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!response.ok) {
      return { status: response.status, error: await getApiErrorMessage(response) };
    }
    return { data: await response.json() };
  } catch (err) {
    console.error("Request failed:", err);
    return { error: NETWORK_ERROR };
  }
};
