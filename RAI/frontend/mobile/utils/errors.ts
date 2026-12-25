import { isAxiosError } from 'axios';

export const PROFILE_ERRORS = {
  422: 'Check your values. Height can be up to 300 cm, weight up to 1000 kg, and age must be a whole number from 13 to 120.',
};

export function getErrorStatus(error: unknown) {
  return isAxiosError(error) ? error.response?.status : undefined;
}

/** Explains a failed request. `messages` has the texts for statuses with a special meaning. */
export function getErrorMessage(error: unknown, messages: Record<number, string> = {}) {
  const status = getErrorStatus(error);

  if (status === undefined) {
    return isAxiosError(error)
      ? 'Could not reach Gymmer. Check your internet connection and try again.'
      : 'Something went wrong. Try again.';
  }
  if (messages[status]) return messages[status];
  if (status === 401) return 'Your session has expired. Log in again.';
  if (status >= 500) return 'Gymmer is not available right now. Try again later.';

  return 'Something went wrong. Try again.';
}
