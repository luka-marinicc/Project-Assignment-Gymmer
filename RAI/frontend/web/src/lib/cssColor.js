// Chart.js draws on canvas, which cannot resolve var(); read the token from index.css instead.
export const cssColor = (token) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--color-${token}`).trim();
