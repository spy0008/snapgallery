
import { useQuery } from "@tanstack/react-query";
import { getGalleryFeedback } from "./feedback.api";

export const feedbackKeys = {
  all: ["feedback"] as const,
  gallery: (galleryId: string) =>
    [...feedbackKeys.all, "gallery", galleryId] as const,
};

export function useGalleryFeedback(galleryId: string) {
  return useQuery({
    queryKey: feedbackKeys.gallery(galleryId),
    queryFn: () => getGalleryFeedback(galleryId),
    enabled: Boolean(galleryId),
    staleTime: 30_000,
  });
}
