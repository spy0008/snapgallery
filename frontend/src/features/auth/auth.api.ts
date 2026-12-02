import { api } from '../../lib/api';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  emailVerified: boolean;
  createdAt: string;
}

export interface AuthMeResponse {
  success: boolean;
  message: string;
  data: AuthenticatedUser;
}

export async function getAuthenticatedUser(): Promise<AuthenticatedUser> {
  const response = await api.get<AuthMeResponse>('/api/auth/me');

  return response.data.data;
}