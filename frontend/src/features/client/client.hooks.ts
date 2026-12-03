import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  accessClientGallery,
  getClientGalleryMedia,
  downloadClientGalleryZip,
  getClientFavourites,
  addClientFavourite,
  removeClientFavourite,
  getClientMediaComments,
  addClientMediaComment,
  deleteClientMediaComment,
} from "./client.api";

export const clientKeys = {
  all: ["client-gallery"] as const,

  media: (galleryId: string, limit: number, offset: number) =>
    [...clientKeys.all, galleryId, "media", limit, offset] as const,

  favourites: (galleryId: string) =>
    [...clientKeys.all, galleryId, "favourites"] as const,

  comments: (galleryId: string, mediaId: string) =>
    [...clientKeys.all, galleryId, "comments", mediaId] as const,
};

export function useAccessClientGallery() {
  return useMutation({
    mutationFn: ({ shareToken, pin }: { shareToken: string; pin?: string }) =>
      accessClientGallery(shareToken, pin),
  });
}

export function useClientGalleryMedia(
  galleryId: string,
  sessionToken: string,
  limit = 20,
  offset = 0,
) {
  return useQuery({
    queryKey: clientKeys.media(galleryId, limit, offset),
    queryFn: () =>
      getClientGalleryMedia(galleryId, sessionToken, limit, offset),
    enabled: Boolean(galleryId && sessionToken),
    retry: 1,
    refetchOnWindowFocus: false,
  });
}

export function useDownloadClientGalleryZip() {
  return useMutation({
    mutationFn: ({
      galleryId,
      sessionToken,
      mediaIds,
    }: {
      galleryId: string;
      sessionToken: string;
      mediaIds: string[];
    }) => downloadClientGalleryZip(galleryId, sessionToken, mediaIds),
  });
}

// Favourites

export function useClientFavourites(
  galleryId: string,
  sessionToken: string,
  enabled = true,
) {
  return useQuery({
    queryKey: clientKeys.favourites(galleryId),
    queryFn: () => getClientFavourites(sessionToken),
    enabled: Boolean(galleryId && sessionToken && enabled),
    retry: 1,
  });
}

export function useAddClientFavourite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      galleryId,
      mediaId,
      sessionToken,
    }: {
      galleryId: string;
      mediaId: string;
      sessionToken: string;
    }) => addClientFavourite(mediaId, sessionToken),

    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: clientKeys.favourites(variables.galleryId),
      });
    },
  });
}

export function useRemoveClientFavourite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      galleryId,
      mediaId,
      sessionToken,
    }: {
      galleryId: string;
      mediaId: string;
      sessionToken: string;
    }) => removeClientFavourite(mediaId, sessionToken),

    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: clientKeys.favourites(variables.galleryId),
      });
    },
  });
}

// Comments

export function useClientMediaComments(
  galleryId: string,
  mediaId: string,
  sessionToken: string,
  enabled = true,
) {
  return useQuery({
    queryKey: clientKeys.comments(galleryId, mediaId),
    queryFn: () => getClientMediaComments(mediaId, sessionToken),
    enabled: Boolean(galleryId && mediaId && sessionToken && enabled),
    retry: 1,
  });
}

export function useAddClientMediaComment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      galleryId,
      mediaId,
      content,
      sessionToken,
    }: {
      galleryId: string;
      mediaId: string;
      content: string;
      sessionToken: string;
    }) => addClientMediaComment(mediaId, content, sessionToken),

    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: clientKeys.comments(variables.galleryId, variables.mediaId),
      });
    },
  });
}

export function useDeleteClientMediaComment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      galleryId,
      mediaId,
      commentId,
      sessionToken,
    }: {
      galleryId: string;
      mediaId: string;
      commentId: string;
      sessionToken: string;
    }) => deleteClientMediaComment(commentId, sessionToken),

    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: clientKeys.comments(variables.galleryId, variables.mediaId),
      });
    },
  });
}
