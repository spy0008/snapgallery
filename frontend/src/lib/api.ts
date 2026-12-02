
import axios from 'axios';
import { supabase } from './supabase';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

if (!API_BASE_URL) {
  throw new Error('VITE_API_BASE_URL is not configured');
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

// Automatically attach Supabase access token to backend requests.
api.interceptors.request.use(async (config) => {
  // Preserve an explicitly supplied token, such as a client gallery session.
  if (config.headers.get('Authorization')) {
    return config;
  }

  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw error;
  }

  if (session?.access_token) {
    config.headers.set(
      'Authorization',
      `Bearer ${session.access_token}`,
    );
  }

  return config;
});
