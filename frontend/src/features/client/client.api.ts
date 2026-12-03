import { api } from "../../lib/api";

export interface ClientGallery {
  id: string;
  title: string;
  description: string | null;
  allowDownloads: boolean;
  coverImagePath: string | null;
  expiresAt: string | null;
}

export interface ClientSession {
  token: string;
  expiresAt: string;
}

export interface ClientGalleryFeatures {
  favourites: boolean;
  comments: boolean;
}

export interface ClientGalleryAccess {
  gallery: ClientGallery;
  clientSession: ClientSession;
  features: ClientGalleryFeatures;
}

export interface ClientMedia {
  id: string;
  filename: string;
  mimeType: string;
  mediaType: "image" | "video";
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  createdAt: string;
  previewUrl: string;
  downloadUrl: string | null;
}

export interface ClientMediaList {
  media: ClientMedia[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
  urlExpiresIn: number;
}

export interface ClientFavourite {
  media_id: string;
  created_at: string;
}

export interface ClientFavouritesResponse {
  favourites: ClientFavourite[];
}

export interface ClientComment {
  id: string;
  media_id: string;
  content: string;
  created_at: string;
}

export interface ClientCommentsResponse {
  comments: ClientComment[];
}

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

function clientAuthHeaders(sessionToken: string) {
  return {
    Authorization: `Bearer ${sessionToken}`,
  };
}

export async function accessClientGallery(
  shareToken: string,
  pin?: string,
): Promise<ClientGalleryAccess> {
  const response = await api.post<ApiResponse<ClientGalleryAccess>>(
    "/api/client/galleries/access",
    {
      shareToken,
      ...(pin ? { pin } : {}),
    },
  );

  return response.data.data;
}

export async function getClientGalleryMedia(
  galleryId: string,
  sessionToken: string,
  limit = 20,
  offset = 0,
): Promise<ClientMediaList> {
  const response = await api.get<ApiResponse<ClientMediaList>>(
    `/api/client/galleries/${galleryId}/media`,
    {
      params: { limit, offset },
      headers: clientAuthHeaders(sessionToken),
    },
  );

  return response.data.data;
}

export async function downloadClientMedia(
  downloadUrl: string,
  filename: string,
): Promise<void> {
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = filename;
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function downloadClientGalleryZip(
  galleryId: string,
  sessionToken: string,
  mediaIds: string[],
): Promise<void> {
  const response = await api.post<Blob>(
    `/api/client/galleries/${galleryId}/download-zip`,
    { mediaIds },
    {
      headers: clientAuthHeaders(sessionToken),
      responseType: "blob",
    },
  );

  const blobUrl = URL.createObjectURL(response.data);
  const link = document.createElement("a");

  link.href = blobUrl;
  link.download = "snapgallery-download.zip";

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

// Favourites

export async function getClientFavourites(
  sessionToken: string,
): Promise<ClientFavouritesResponse> {
  const response = await api.get<ApiResponse<ClientFavouritesResponse>>(
    "/api/client/favourites",
    {
      headers: clientAuthHeaders(sessionToken),
    },
  );

  return response.data.data;
}

export async function addClientFavourite(
  mediaId: string,
  sessionToken: string,
): Promise<{ mediaId: string }> {
  const response = await api.post<ApiResponse<{ mediaId: string }>>(
    "/api/client/favourites",
    { mediaId },
    {
      headers: clientAuthHeaders(sessionToken),
    },
  );

  return response.data.data;
}

export async function removeClientFavourite(
  mediaId: string,
  sessionToken: string,
): Promise<{ mediaId: string }> {
  const response = await api.delete<ApiResponse<{ mediaId: string }>>(
    `/api/client/favourites/${mediaId}`,
    {
      headers: clientAuthHeaders(sessionToken),
    },
  );

  return response.data.data;
}

// Comments

export async function getClientMediaComments(
  mediaId: string,
  sessionToken: string,
): Promise<ClientCommentsResponse> {
  const response = await api.get<ApiResponse<ClientCommentsResponse>>(
    `/api/client/comments/${mediaId}`,
    {
      headers: clientAuthHeaders(sessionToken),
    },
  );

  return response.data.data;
}

export async function addClientMediaComment(
  mediaId: string,
  content: string,
  sessionToken: string,
): Promise<ClientComment> {
  const response = await api.post<ApiResponse<ClientComment>>(
    "/api/client/comments",
    { mediaId, content },
    {
      headers: clientAuthHeaders(sessionToken),
    },
  );

  return response.data.data;
}

export async function deleteClientMediaComment(
  commentId: string,
  sessionToken: string,
): Promise<{ commentId: string }> {
  const response = await api.delete<ApiResponse<{ commentId: string }>>(
    `/api/client/comments/${commentId}`,
    {
      headers: clientAuthHeaders(sessionToken),
    },
  );

  return response.data.data;
}
