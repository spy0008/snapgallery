
import { api } from '../../lib/api';

export type GalleryStatus = 'draft' | 'active' | 'archived';

export interface Gallery {
  id: string;
  photographer_id: string;
  title: string;
  description: string | null;
  status: GalleryStatus;
  allow_downloads: boolean;
  expires_at: string | null;
  cover_image_path: string | null;
  created_at: string;
  updated_at: string;
}

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface GalleryListResponse {
  galleries: Gallery[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
  };
}

export interface CreateGalleryInput {
  title: string;
  description?: string | null;
  allowDownloads?: boolean;
  expiresAt?: string | null;
}

export interface UpdateGalleryInput {
  title?: string;
  description?: string | null;
  allowDownloads?: boolean;
  expiresAt?: string | null;
  status?: GalleryStatus;
}

export interface CreateGalleryResponse {
  gallery: Gallery;
  shareToken: string;
}

export async function getGalleries(
  limit = 20,
  offset = 0,
): Promise<GalleryListResponse> {
  const response = await api.get<ApiResponse<GalleryListResponse>>(
    '/api/galleries',
    {
      params: { limit, offset },
    },
  );

  return response.data.data;
}

export async function getGallery(id: string): Promise<Gallery> {
  const response = await api.get<ApiResponse<Gallery>>(
    `/api/galleries/${id}`,
  );

  return response.data.data;
}

export async function createGallery(
  input: CreateGalleryInput,
): Promise<CreateGalleryResponse> {
  const response = await api.post<ApiResponse<CreateGalleryResponse>>(
    '/api/galleries',
    input,
  );

  return response.data.data;
}

export async function updateGallery(
  id: string,
  input: UpdateGalleryInput,
): Promise<Gallery> {
  const response = await api.patch<ApiResponse<Gallery>>(
    `/api/galleries/${id}`,
    input,
  );

  return response.data.data;
}

export async function deleteGallery(id: string): Promise<void> {
  await api.delete(`/api/galleries/${id}`);
}

export async function setGalleryPin(
  id: string,
  pin: string,
): Promise<void> {
  await api.patch(`/api/galleries/${id}/pin`, { pin });
}

export async function removeGalleryPin(id: string): Promise<void> {
  await api.delete(`/api/galleries/${id}/pin`);
}
