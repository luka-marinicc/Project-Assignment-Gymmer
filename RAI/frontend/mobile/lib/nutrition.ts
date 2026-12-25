import { api } from './api';
import { getAuthToken } from './auth';

export async function fetchNutritionTargets() {
  const token = await getAuthToken();
  const response = await api.get('/users/me/nutrition-target', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
}

export async function updateNutritionTargets(data: any) {
  const token = await getAuthToken();
  const response = await api.patch('/users/me/nutrition-target', data, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
}
