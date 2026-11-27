import { useQuery } from '@tanstack/react-query';
import { getHealth } from './health.api';

export const useHealth = () => {
  return useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
    retry: 1,
    refetchOnWindowFocus: false,
  });
};