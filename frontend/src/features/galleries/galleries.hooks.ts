import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getGalleries,
  getGallery,
  createGallery,
  updateGallery,
  deleteGallery,
  setGalleryPin,
  removeGalleryPin,
  type CreateGalleryInput,
  type UpdateGalleryInput,
} from "./galleries.api";

export const galleryKeys = {
  all: ["galleries"] as const,
  lists: () => [...galleryKeys.all, "list"] as const,
  list: (limit: number, offset: number) =>
    [...galleryKeys.lists(), { limit, offset }] as const,
  details: () => [...galleryKeys.all, "detail"] as const,
  detail: (id: string) => [...galleryKeys.details(), id] as const,
};

export function useGalleries(limit = 20, offset = 0) {
  return useQuery({
    queryKey: galleryKeys.list(limit, offset),
    queryFn: () => getGalleries(limit, offset),
  });
}

export function useGallery(id: string) {
  return useQuery({
    queryKey: galleryKeys.detail(id),
    queryFn: () => getGallery(id),
    enabled: Boolean(id),
  });
}

export function useCreateGallery() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateGalleryInput) => createGallery(input),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: galleryKeys.lists(),
      });
      queryClient.invalidateQueries({
        queryKey: ["dashboard"],
      });
    },
  });
}

export function useUpdateGallery(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateGalleryInput) => updateGallery(id, input),
    onSuccess: (gallery) => {
      queryClient.setQueryData(galleryKeys.detail(id), gallery);

      queryClient.invalidateQueries({
        queryKey: galleryKeys.lists(),
      });

      queryClient.invalidateQueries({
        queryKey: ["dashboard"],
      });
    },
  });
}

export function useDeleteGallery() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteGallery(id),
    onSuccess: (_, id) => {
      queryClient.removeQueries({
        queryKey: galleryKeys.detail(id),
      });

      queryClient.invalidateQueries({
        queryKey: galleryKeys.lists(),
      });

      queryClient.invalidateQueries({
        queryKey: ["dashboard"],
      });
    },
  });
}

export function useSetGalleryPin(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (pin: string) => setGalleryPin(id, pin),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: galleryKeys.detail(id),
      });

      queryClient.invalidateQueries({
        queryKey: galleryKeys.lists(),
      });
    },
  });
}

export function useRemoveGalleryPin(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => removeGalleryPin(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: galleryKeys.detail(id),
      });

      queryClient.invalidateQueries({
        queryKey: galleryKeys.lists(),
      });
    },
  });
}
