import { api } from '../../lib/api';

export interface DashboardData {
  account: {
    plan: string;
    planName: string;
    subscriptionStatus: string;
    trialEndsAt: string | null;
  };
  storage: {
    usedBytes: number;
    limitBytes: number;
    remainingBytes: number;
    usagePercentage: number;
  };
  galleries: {
    active: number;
    limit: number;
    remaining: number;
  };
}

interface DashboardResponse {
  success: boolean;
  message: string;
  data: DashboardData;
}

export async function getDashboard(): Promise<DashboardData> {
  const response = await api.get<DashboardResponse>(
    '/api/profile/dashboard',
  );

  return response.data.data;
}