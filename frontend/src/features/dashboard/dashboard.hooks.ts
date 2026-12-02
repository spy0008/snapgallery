import { useQuery } from '@tanstack/react-query';
import { getDashboard } from './dashboard.api';

export const useDashboard = () => {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: getDashboard,
    retry: 1,
    refetchOnWindowFocus: false,
  });
};