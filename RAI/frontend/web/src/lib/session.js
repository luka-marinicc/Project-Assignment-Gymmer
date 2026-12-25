import { useSyncExternalStore } from "react";

const TOKEN_KEY = "access_token";
const listeners = new Set();

export const getToken = () => localStorage.getItem(TOKEN_KEY);

export function saveToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
  listeners.forEach((listener) => listener());
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  // The storage event only fires for changes made in other tabs.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useToken = () => useSyncExternalStore(subscribe, getToken);
