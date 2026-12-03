import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getGalleryMedia,
  getMedia,
  uploadMedia,
  bulkUploadMedia,
  renameMedia,
  deleteMedia,
  getMediaPreviewUrl
} from "./media.api";

export const mediaKeys = {
  all: ["media"] as const,
  gallery: (galleryId: string, limit: number, offset: number) =>
    [...mediaKeys.all, galleryId, limit, offset] as const,
  detail: (id: string) => [...mediaKeys.all, "detail", id] as const,
};

export function useGalleryMedia(galleryId: string, limit = 20, offset = 0) {
  return useQuery({
    queryKey: mediaKeys.gallery(galleryId, limit, offset),
    queryFn: () => getGalleryMedia(galleryId, limit, offset),
    enabled: Boolean(galleryId),
  });
}

export function useMedia(id: string) {
  return useQuery({
    queryKey: mediaKeys.detail(id),
    queryFn: () => getMedia(id),
    enabled: Boolean(id),
  });
}

export function useUploadMedia() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      galleryId,
      file,
      onProgress,
    }: {
      galleryId: string;
      file: File;
      onProgress?: (percentage: number) => void;
    }) => uploadMedia(galleryId, file, onProgress),

    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: [...mediaKeys.all, variables.galleryId],
      });

      queryClient.invalidateQueries({
        queryKey: ["dashboard"],
      });
    },
  });
}

export function useBulkUploadMedia() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ galleryId, files }: { galleryId: string; files: File[] }) =>
      bulkUploadMedia(galleryId, files),

    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: [...mediaKeys.all, variables.galleryId],
      });

      queryClient.invalidateQueries({
        queryKey: ["dashboard"],
      });
    },
  });
}

export function useRenameMedia() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      originalFilename,
    }: {
      id: string;
      originalFilename: string;
    }) => renameMedia(id, originalFilename),

    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: mediaKeys.all,
      });

      queryClient.invalidateQueries({
        queryKey: mediaKeys.detail(variables.id),
      });
    },
  });
}

export function useDeleteMedia() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteMedia(id),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: mediaKeys.all,
      });

      queryClient.invalidateQueries({
        queryKey: ["dashboard"],
      });
    },
  });
}

export function useMediaPreview() {
  return useMutation({
    mutationFn: (id: string) => getMediaPreviewUrl(id),
  });
}