import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";

import {
  useAccessClientGallery,
  useClientGalleryMedia,
  useDownloadClientGalleryZip,
  useClientFavourites,
  useAddClientFavourite,
  useRemoveClientFavourite,
  useClientMediaComments,
  useAddClientMediaComment,
} from "../features/client/client.hooks";

import {
  downloadClientMedia,
  type ClientGalleryAccess,
  type ClientMedia,
} from "../features/client/client.api";

const PAGE_SIZE = 20;
const MAX_ZIP_FILES = 50;

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;

  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getApiError(error: unknown) {
  if (axios.isAxiosError(error)) {
    return {
      code: error.response?.data?.error?.code as string | undefined,
      message:
        error.response?.data?.error?.message ??
        "Something went wrong. Please try again.",
    };
  }

  return {
    code: undefined,
    message:
      error instanceof Error
        ? error.message
        : "Something went wrong. Please try again.",
  };
}

export default function ClientGallery() {
  const { shareToken = "" } = useParams<{ shareToken: string }>();

  const accessMutation = useAccessClientGallery();
  const zipMutation = useDownloadClientGalleryZip();

  const addFavouriteMutation = useAddClientFavourite();
  const removeFavouriteMutation = useRemoveClientFavourite();
  const addCommentMutation = useAddClientMediaComment();

  const [commentText, setCommentText] = useState("");
  const [interactionError, setInteractionError] = useState("");

  const attemptedAccess = useRef(false);

  const [access, setAccess] = useState<ClientGalleryAccess | null>(null);
  const [pin, setPin] = useState("");
  const [needsPin, setNeedsPin] = useState(false);
  const [accessError, setAccessError] = useState("");

  const [offset, setOffset] = useState(0);
  const [selectedMedia, setSelectedMedia] = useState<ClientMedia | null>(null);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);

  // Feature permissions are returned by the backend.
  // Missing permissions are treated as disabled.
  const canUseFavourites = access?.features?.favourites === true;
  const canUseComments = access?.features?.comments === true;

  const {
    data,
    isLoading: mediaLoading,
    isError: mediaError,
    error: mediaQueryError,
    refetch,
  } = useClientGalleryMedia(
    access?.gallery.id ?? "",
    access?.clientSession.token ?? "",
    PAGE_SIZE,
    offset,
  );

  // Do not fetch favourites when the photographer's plan doesn't support them.
  const favouritesQuery = useClientFavourites(
    access?.gallery.id ?? "",
    access?.clientSession.token ?? "",
    canUseFavourites,
  );

  // Do not fetch comments when the photographer's plan doesn't support them.
  const commentsQuery = useClientMediaComments(
    access?.gallery.id ?? "",
    selectedMedia?.id ?? "",
    access?.clientSession.token ?? "",
    canUseComments,
  );

  const favouriteIds = new Set(
    favouritesQuery.data?.favourites.map((item) => item.media_id) ?? [],
  );

  const media = data?.media ?? [];
  const total = data?.pagination.total ?? 0;

  async function requestAccess(submittedPin?: string) {
    setAccessError("");

    try {
      const result = await accessMutation.mutateAsync({
        shareToken,
        pin: submittedPin,
      });

      setAccess(result);
      setNeedsPin(false);
      setPin("");

      sessionStorage.setItem(
        `snapgallery-client-${shareToken}`,
        JSON.stringify(result),
      );
    } catch (error) {
      const apiError = getApiError(error);

      if (apiError.code === "PIN_REQUIRED") {
        setNeedsPin(true);
        setAccessError("");
        return;
      }

      setAccessError(apiError.message);
    }
  }

  useEffect(() => {
    if (!shareToken || attemptedAccess.current) return;

    attemptedAccess.current = true;

    const storageKey = `snapgallery-client-${shareToken}`;
    const storedSession = sessionStorage.getItem(storageKey);

    if (storedSession) {
      try {
        const parsed = JSON.parse(storedSession) as ClientGalleryAccess;

        const hasValidSession =
          Boolean(parsed.clientSession?.token) &&
          new Date(parsed.clientSession.expiresAt).getTime() > Date.now();

        // Old cached sessions may not contain feature permissions.
        // Reject them so the backend can return fresh permissions.
        const hasFeaturePermissions =
          typeof parsed.features?.favourites === "boolean" &&
          typeof parsed.features?.comments === "boolean";

        if (hasValidSession && hasFeaturePermissions) {
          setAccess(parsed);
          return;
        }

        sessionStorage.removeItem(storageKey);
      } catch {
        sessionStorage.removeItem(storageKey);
      }
    }

    void requestAccess();
  }, [shareToken]);

  useEffect(() => {
    setSelectedMediaIds([]);
    setOffset(0);
    setSelectedMedia(null);
  }, [shareToken]);

  async function handlePinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!/^\d{4,8}$/.test(pin)) {
      setAccessError("Please enter a valid 4–8 digit PIN.");
      return;
    }

    await requestAccess(pin);
  }

  function handleSessionExpired() {
    sessionStorage.removeItem(`snapgallery-client-${shareToken}`);

    setAccess(null);
    setNeedsPin(false);
    setPin("");
    setSelectedMediaIds([]);
    setSelectedMedia(null);

    setAccessError(
      "Your gallery session has expired. Please open the link again.",
    );
  }

  useEffect(() => {
    if (!mediaError) return;

    const apiError = getApiError(mediaQueryError);

    if (
      apiError.code === "CLIENT_SESSION_EXPIRED" ||
      apiError.code === "INVALID_CLIENT_SESSION"
    ) {
      handleSessionExpired();
    }
  }, [mediaError, mediaQueryError]);

  async function handleToggleFavourite(item: ClientMedia) {
    if (!access || !canUseFavourites) return;

    setInteractionError("");

    try {
      if (favouriteIds.has(item.id)) {
        await removeFavouriteMutation.mutateAsync({
          galleryId: access.gallery.id,
          mediaId: item.id,
          sessionToken: access.clientSession.token,
        });
      } else {
        await addFavouriteMutation.mutateAsync({
          galleryId: access.gallery.id,
          mediaId: item.id,
          sessionToken: access.clientSession.token,
        });
      }
    } catch (error) {
      setInteractionError(getApiError(error).message);
    }
  }

  async function handleAddComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!access || !selectedMedia || !canUseComments) return;

    const content = commentText.trim();

    if (!content) return;

    setInteractionError("");

    try {
      await addCommentMutation.mutateAsync({
        galleryId: access.gallery.id,
        mediaId: selectedMedia.id,
        content,
        sessionToken: access.clientSession.token,
      });

      setCommentText("");
    } catch (error) {
      setInteractionError(getApiError(error).message);
    }
  }

  async function handleDownload(item: ClientMedia) {
    if (!item.downloadUrl) return;

    try {
      await downloadClientMedia(item.downloadUrl, item.filename);
    } catch {
      alert("Unable to download this file.");
    }
  }

  function toggleMediaSelection(mediaId: string) {
    setSelectedMediaIds((previous) => {
      if (previous.includes(mediaId)) {
        return previous.filter((id) => id !== mediaId);
      }

      if (previous.length >= MAX_ZIP_FILES) {
        alert(`You can select a maximum of ${MAX_ZIP_FILES} files.`);
        return previous;
      }

      return [...previous, mediaId];
    });
  }

  function toggleSelectAll() {
    const currentPageIds = media.map((item) => item.id);

    const allCurrentPageSelected = currentPageIds.every((id) =>
      selectedMediaIds.includes(id),
    );

    if (allCurrentPageSelected) {
      setSelectedMediaIds((previous) =>
        previous.filter((id) => !currentPageIds.includes(id)),
      );
      return;
    }

    const newIds = currentPageIds.filter(
      (id) => !selectedMediaIds.includes(id),
    );

    const availableSlots = MAX_ZIP_FILES - selectedMediaIds.length;

    if (newIds.length > availableSlots) {
      alert(`You can select a maximum of ${MAX_ZIP_FILES} files.`);
    }

    setSelectedMediaIds((previous) => [
      ...previous,
      ...newIds.slice(0, availableSlots),
    ]);
  }

  async function handleDownloadZip() {
    if (!access || selectedMediaIds.length === 0) return;

    try {
      await zipMutation.mutateAsync({
        galleryId: access.gallery.id,
        sessionToken: access.clientSession.token,
        mediaIds: selectedMediaIds,
      });

      setSelectedMediaIds([]);
    } catch (error) {
      alert(getApiError(error).message);
    }
  }

  if (!shareToken) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <p className="text-gray-600">Invalid gallery link.</p>
      </main>
    );
  }

  if (!access) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
        <section className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-7 shadow-sm">
          <h1 className="text-2xl font-bold text-gray-900">Private gallery</h1>

          <p className="mt-2 text-sm text-gray-500">
            Enter the gallery PIN if requested to view your photos and videos.
          </p>

          {accessMutation.isPending && (
            <p className="mt-6 text-sm text-gray-500">
              Checking gallery access...
            </p>
          )}

          {needsPin && (
            <form onSubmit={handlePinSubmit} className="mt-6 space-y-4">
              <label
                htmlFor="gallery-pin"
                className="block text-sm font-medium text-gray-700"
              >
                Gallery PIN
              </label>

              <input
                id="gallery-pin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={pin}
                onChange={(event) =>
                  setPin(event.target.value.replace(/\D/g, ""))
                }
                placeholder="Enter 4–8 digit PIN"
                className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-black"
              />

              <button
                type="submit"
                disabled={accessMutation.isPending || pin.length < 4}
                className="w-full rounded-lg bg-black px-4 py-3 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {accessMutation.isPending ? "Verifying..." : "Unlock gallery"}
              </button>
            </form>
          )}

          {accessError && (
            <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {accessError}
            </p>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl space-y-6 bg-gray-50 p-4 sm:p-6">
      <header className="border-b border-gray-200 pb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
          SnapGallery
        </p>

        <h1 className="mt-2 text-2xl font-bold text-gray-900">
          {access.gallery.title}
        </h1>

        {access.gallery.description && (
          <p className="mt-2 whitespace-pre-line text-sm text-gray-600">
            {access.gallery.description}
          </p>
        )}

        <p className="mt-3 text-xs text-gray-500">{total} photos and videos</p>
      </header>

      {mediaLoading ? (
        <div className="py-16 text-center text-sm text-gray-500">
          Loading your gallery...
        </div>
      ) : mediaError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5">
          <p className="text-sm text-red-700">
            {getApiError(mediaQueryError).message}
          </p>

          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-3 text-sm font-medium text-red-800 underline"
          >
            Try again
          </button>
        </div>
      ) : media.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-16 text-center">
          <h2 className="font-semibold text-gray-900">
            No photos or videos yet
          </h2>

          <p className="mt-2 text-sm text-gray-500">
            The photographer has not uploaded any media to this gallery.
          </p>
        </div>
      ) : (
        <>
          {access.gallery.allowDownloads && (
            <section className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Select photos and videos
                </p>

                <p className="mt-1 text-xs text-gray-500">
                  {selectedMediaIds.length} of {MAX_ZIP_FILES} files selected
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  disabled={mediaLoading}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  {media.every((item) => selectedMediaIds.includes(item.id))
                    ? "Deselect page"
                    : "Select page"}
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedMediaIds([])}
                  disabled={selectedMediaIds.length === 0}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  Clear selection
                </button>

                <button
                  type="button"
                  onClick={() => void handleDownloadZip()}
                  disabled={
                    selectedMediaIds.length === 0 || zipMutation.isPending
                  }
                  className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {zipMutation.isPending
                    ? "Preparing ZIP..."
                    : `Download ZIP (${selectedMediaIds.length})`}
                </button>
              </div>
            </section>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {media.map((item) => {
              const isSelected = selectedMediaIds.includes(item.id);
              const isFavourite = favouriteIds.has(item.id);

              return (
                <article
                  key={item.id}
                  className={`overflow-hidden rounded-xl border bg-white ${
                    isSelected
                      ? "border-black ring-2 ring-black"
                      : "border-gray-200"
                  }`}
                >
                  {access.gallery.allowDownloads && (
                    <label className="flex cursor-pointer items-center gap-2 border-b border-gray-100 px-3 py-2 text-xs font-medium text-gray-700">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={
                          !isSelected &&
                          selectedMediaIds.length >= MAX_ZIP_FILES
                        }
                        onChange={() => toggleMediaSelection(item.id)}
                        className="size-4 rounded"
                      />
                      Select for ZIP
                    </label>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedMedia(item)}
                    className="block aspect-square w-full overflow-hidden bg-gray-100"
                  >
                    {item.mediaType === "video" ? (
                      <div className="flex h-full flex-col items-center justify-center gap-2 text-gray-500">
                        <span className="text-4xl">▶</span>

                        <span className="max-w-full truncate px-2 text-xs">
                          {item.filename}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={item.previewUrl}
                        alt={item.filename}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </button>

                  <div className="space-y-2 p-3">
                    <p className="truncate text-sm font-medium text-gray-800">
                      {item.filename}
                    </p>

                    <p className="text-xs text-gray-500">
                      {formatBytes(item.sizeBytes)}
                    </p>

                    {canUseFavourites && (
                      <button
                        type="button"
                        onClick={() => void handleToggleFavourite(item)}
                        disabled={
                          addFavouriteMutation.isPending ||
                          removeFavouriteMutation.isPending
                        }
                        className={`text-sm font-medium ${
                          isFavourite
                            ? "text-red-600"
                            : "text-gray-600 hover:text-red-600"
                        } disabled:opacity-50`}
                      >
                        {isFavourite ? "♥ Favourited" : "♡ Add to favourites"}
                      </button>
                    )}

                    {access.gallery.allowDownloads && item.downloadUrl && (
                      <button
                        type="button"
                        onClick={() => void handleDownload(item)}
                        className="text-xs font-medium text-gray-700 hover:text-black"
                      >
                        Download original
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {zipMutation.isError && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          ZIP download failed: {getApiError(zipMutation.error).message}
        </p>
      )}

      {data?.pagination.hasMore && (
        <div className="flex justify-center border-t border-gray-200 pt-5">
          <button
            type="button"
            onClick={() => setOffset((previous) => previous + PAGE_SIZE)}
            disabled={mediaLoading}
            className="rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
          >
            Load more
          </button>
        </div>
      )}

      {selectedMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setSelectedMedia(null)}
        >
          <div
            className="w-full max-w-5xl rounded-xl bg-white p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="truncate text-sm font-medium text-gray-900">
                {selectedMedia.filename}
              </p>

              <button
                type="button"
                onClick={() => setSelectedMedia(null)}
                className="rounded-lg px-3 py-1 text-gray-600 hover:bg-gray-100"
              >
                Close
              </button>
            </div>

            <div className="flex max-h-[75vh] min-h-64 items-center justify-center overflow-hidden rounded-lg bg-gray-100">
              {selectedMedia.mediaType === "video" ? (
                <video
                  key={selectedMedia.previewUrl}
                  src={selectedMedia.previewUrl}
                  controls
                  playsInline
                  className="max-h-[75vh] max-w-full"
                />
              ) : (
                <img
                  src={selectedMedia.previewUrl}
                  alt={selectedMedia.filename}
                  className="max-h-[75vh] max-w-full object-contain"
                />
              )}
            </div>

            <div className="mt-5 space-y-4">
              {(canUseFavourites || canUseComments) && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {canUseFavourites && (
                    <button
                      type="button"
                      onClick={() => void handleToggleFavourite(selectedMedia)}
                      disabled={
                        addFavouriteMutation.isPending ||
                        removeFavouriteMutation.isPending
                      }
                      className={`text-sm font-medium ${
                        favouriteIds.has(selectedMedia.id)
                          ? "text-red-600"
                          : "text-gray-700 hover:text-red-600"
                      } disabled:opacity-50`}
                    >
                      {favouriteIds.has(selectedMedia.id)
                        ? "♥ Favourited"
                        : "♡ Add to favourites"}
                    </button>
                  )}

                  {canUseComments && (
                    <span className="text-xs text-gray-500">
                      {commentsQuery.data?.comments.length ?? 0} comments
                    </span>
                  )}
                </div>
              )}

              {canUseComments && (
                <div className="border-t border-gray-200 pt-4">
                  <h3 className="mb-3 text-sm font-semibold text-gray-900">
                    Comments
                  </h3>

                  {commentsQuery.isLoading ? (
                    <p className="text-sm text-gray-500">Loading comments...</p>
                  ) : commentsQuery.isError ? (
                    <p className="text-sm text-red-600">
                      {getApiError(commentsQuery.error).message}
                    </p>
                  ) : commentsQuery.data?.comments.length ? (
                    <div className="max-h-48 space-y-3 overflow-y-auto">
                      {commentsQuery.data.comments.map((comment) => (
                        <div
                          key={comment.id}
                          className="rounded-lg bg-gray-50 p-3"
                        >
                          <p className="whitespace-pre-wrap text-sm text-gray-800">
                            {comment.content}
                          </p>

                          <p className="mt-2 text-xs text-gray-400">
                            {new Date(comment.created_at).toLocaleString()}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500">
                      No comments yet. Be the first to comment.
                    </p>
                  )}

                  <form onSubmit={handleAddComment} className="mt-4 space-y-2">
                    <textarea
                      value={commentText}
                      onChange={(event) => setCommentText(event.target.value)}
                      maxLength={1000}
                      rows={3}
                      placeholder="Write a comment..."
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-black"
                    />

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-gray-400">
                        {commentText.length}/1000
                      </span>

                      <button
                        type="submit"
                        disabled={
                          !commentText.trim() || addCommentMutation.isPending
                        }
                        className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
                      >
                        {addCommentMutation.isPending
                          ? "Posting..."
                          : "Post comment"}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {interactionError && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {interactionError}
                </p>
              )}
            </div>

            {access.gallery.allowDownloads && selectedMedia.downloadUrl && (
              <div className="mt-4 text-right">
                <button
                  type="button"
                  onClick={() => void handleDownload(selectedMedia)}
                  className="rounded-lg bg-black px-4 py-2 text-sm text-white hover:bg-gray-800"
                >
                  Download original
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
