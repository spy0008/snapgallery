
import { api } from '../../lib/api';
import type { HealthResponse } from '../../types/api';

export const getHealth = async (): Promise<HealthResponse> => {
  const response = await api.get<HealthResponse>('/api/health');

  return response.data;
};
