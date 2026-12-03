
import { api } from "../../lib/api";

export interface FeedbackMedia {
  id: string;
  original_filename: string;
  mime_type: string;
  media_type: "image" | "video";
  size_bytes: number;
}

export interface GalleryFavourite {
  id: string;
  media_id: string;
  created_at: string;
  media: FeedbackMedia;
}

export interface GalleryComment {
  id: string;
  media_id: string;
  content: string;
  created_at: string;
  media: FeedbackMedia;
}

export interface GalleryFeedback {
  gallery: {
    id: string;
    title: string;
    photographer_id: string;
  };
  summary: {
    totalFavourites: number;
    totalComments: number;
  };
  favourites: GalleryFavourite[];
  comments: GalleryComment[];
}

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export async function getGalleryFeedback(
  galleryId: string,
): Promise<GalleryFeedback> {
  const response = await api.get<ApiResponse<GalleryFeedback>>(
    `/api/photographer-feedback/galleries/${galleryId}`,
  );

  return response.data.data;
}
