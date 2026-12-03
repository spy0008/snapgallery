import { api } from "../../lib/api";

export type MediaType = "image" | "video";
export type MediaStatus = "pending" | "ready" | "failed";

export interface Media {
  id: string;
  gallery_id: string;
  original_filename: string;
  mime_type: string;
  media_type: MediaType;
  size_bytes: number;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  status: MediaStatus;
  created_at: string;
  updated_at?: string;
}

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface MediaListResponse {
  media: Media[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
  };
}

export interface UploadMediaResponse {
  id: string;
  gallery_id: string;
  original_filename: string;
  mime_type: string;
  media_type: MediaType;
  size_bytes: number;
  status: MediaStatus;
  created_at: string;
}

export interface MediaPreviewResponse {
  previewUrl: string;
  mimeType: string;
  mediaType: MediaType;
  expiresIn: number;
}

export interface DownloadMediaResponse {
  downloadUrl: string;
  expiresIn: number;
}

export interface BulkUploadResult {
  filename: string;
  success: boolean;
  error?: string;
  media?: {
    id: string;
    original_filename: string;
    media_type: MediaType;
    size_bytes: number;
    status: MediaStatus;
  };
}

export interface BulkUploadResponse {
  total: number;
  successful: number;
  failed: number;
  results: BulkUploadResult[];
}

export async function getGalleryMedia(
  galleryId: string,
  limit = 20,
  offset = 0,
): Promise<MediaListResponse> {
  const response = await api.get<ApiResponse<MediaListResponse>>(
    `/api/media/gallery/${galleryId}`,
    {
      params: { limit, offset },
    },
  );

  return response.data.data;
}

export async function getMedia(id: string): Promise<Media> {
  const response = await api.get<ApiResponse<Media>>(`/api/media/${id}`);

  return response.data.data;
}

export async function uploadMedia(
  galleryId: string,
  file: File,
  onProgress?: (percentage: number) => void,
): Promise<UploadMediaResponse> {
  const formData = new FormData();

  formData.append("galleryId", galleryId);
  formData.append("file", file);

  const response = await api.post<ApiResponse<UploadMediaResponse>>(
    "/api/media/upload",
    formData,
    {
      onUploadProgress: (event) => {
        if (!event.total || !onProgress) return;

        const percentage = Math.round((event.loaded * 100) / event.total);

        onProgress(Math.min(percentage, 100));
      },
    },
  );

  return response.data.data;
}

export async function bulkUploadMedia(
  galleryId: string,
  files: File[],
): Promise<BulkUploadResponse> {
  const formData = new FormData();

  formData.append("galleryId", galleryId);

  files.forEach((file) => {
    formData.append("files", file);
  });

  const response = await api.post<ApiResponse<BulkUploadResponse>>(
    "/api/media/bulk-upload",
    formData,
  );

  return response.data.data;
}

export async function renameMedia(
  id: string,
  originalFilename: string,
): Promise<{ id: string; original_filename: string; updated_at: string }> {
  const response = await api.patch<
    ApiResponse<{
      id: string;
      original_filename: string;
      updated_at: string;
    }>
  >(`/api/media/${id}`, {
    originalFilename,
  });

  return response.data.data;
}

export async function deleteMedia(id: string): Promise<void> {
  await api.delete(`/api/media/${id}`);
}

export async function getMediaDownloadUrl(
  id: string,
): Promise<DownloadMediaResponse> {
  const response = await api.get<ApiResponse<DownloadMediaResponse>>(
    `/api/media/${id}/download`,
  );

  return response.data.data;
}

export async function getMediaPreviewUrl(
  id: string,
): Promise<MediaPreviewResponse> {
  const response = await api.get<ApiResponse<MediaPreviewResponse>>(
    `/api/media/${id}/preview`,
  );

  return response.data.data;
}