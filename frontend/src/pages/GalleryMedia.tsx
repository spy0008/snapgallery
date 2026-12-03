
import { useRef, useState, type ChangeEvent } from "react";
import { Link, useParams } from "react-router-dom";

import { useGallery } from "../features/galleries/galleries.hooks";
import {
  useGalleryMedia,
  useBulkUploadMedia,
  useDeleteMedia,
  useRenameMedia,
  useMediaPreview,
} from "../features/media/media.hooks";

import {
  getMediaDownloadUrl,
  type Media,
  type BulkUploadResult,
} from "../features/media/media.api";

const PAGE_SIZE = 20;
const MAX_FILE_SIZE = 50 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
];

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function GalleryMedia() {
  const { id = "" } = useParams<{ id: string }>();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [offset, setOffset] = useState(0);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploadResults, setUploadResults] = useState<BulkUploadResult[]>([]);
  const [previewMedia, setPreviewMedia] = useState<Media | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");

  const {
    data: gallery,
    isLoading: galleryLoading,
    isError: galleryError,
  } = useGallery(id);

  const {
    data,
    isLoading: mediaLoading,
    isError: mediaError,
    error,
  } = useGalleryMedia(id, PAGE_SIZE, offset);

  const bulkUploadMutation = useBulkUploadMedia();
  const deleteMutation = useDeleteMedia();
  const renameMutation = useRenameMedia();
  const mediaPreviewMutation = useMediaPreview();

  const media = data?.media ?? [];
  const total = data?.pagination.total ?? 0;

  function handleFileSelection(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);

    const validFiles = files.filter((file) => {
      return (
        file.size > 0 &&
        file.size <= MAX_FILE_SIZE &&
        ALLOWED_TYPES.includes(file.type.toLowerCase())
      );
    });

    const invalidCount = files.length - validFiles.length;

    setSelectedFiles(validFiles);
    setUploadResults([]);
    setUploadMessage(
      invalidCount > 0
        ? `${invalidCount} file(s) were skipped because of unsupported format or size.`
        : "",
    );

    event.target.value = "";
  }

  function closePreview() {
    setPreviewMedia(null);
    setPreviewUrl("");
  }

  async function handlePreview(item: Media) {
    setPreviewMedia(item);
    setPreviewUrl("");

    try {
      const response = await mediaPreviewMutation.mutateAsync(item.id);

      setPreviewUrl(response.previewUrl);
    } catch (previewError) {
      closePreview();

      alert(
        previewError instanceof Error
          ? previewError.message
          : "Unable to preview this file.",
      );
    }
  }

  async function handleUpload() {
    if (!selectedFiles.length || uploading) return;

    setUploading(true);
    setUploadProgress(0);
    setUploadResults([]);

    const results: BulkUploadResult[] = [];
    let successful = 0;
    let failed = 0;

    const batches: File[][] = [];

    for (let i = 0; i < selectedFiles.length; i += 10) {
      batches.push(selectedFiles.slice(i, i + 10));
    }

    try {
      for (let i = 0; i < batches.length; i++) {
        setUploadMessage(`Uploading batch ${i + 1} of ${batches.length}...`);

        const response = await bulkUploadMutation.mutateAsync({
          galleryId: id,
          files: batches[i],
        });

        results.push(...response.results);
        successful += response.successful;
        failed += response.failed;

        setUploadResults([...results]);

        setUploadProgress(
          Math.round(((successful + failed) / selectedFiles.length) * 100),
        );
      }

      setUploadMessage(
        `${successful} uploaded successfully, ${failed} failed.`,
      );

      setSelectedFiles([]);
      setOffset(0);
    } catch (uploadError) {
      setUploadMessage(
        uploadError instanceof Error
          ? uploadError.message
          : "Upload failed. Please try again.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(item: Media) {
    try {
      const response = await getMediaDownloadUrl(item.id);

      const link = document.createElement("a");
      link.href = response.downloadUrl;
      link.download = item.original_filename;
      link.rel = "noopener noreferrer";

      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (downloadError) {
      alert(
        downloadError instanceof Error
          ? downloadError.message
          : "Unable to download this file.",
      );
    }
  }

  async function handleRename(item: Media) {
    const filename = window.prompt(
      "Enter a new filename:",
      item.original_filename,
    );

    if (!filename || !filename.trim()) return;

    try {
      await renameMutation.mutateAsync({
        id: item.id,
        originalFilename: filename.trim(),
      });
    } catch (renameError) {
      alert(
        renameError instanceof Error
          ? renameError.message
          : "Unable to rename media.",
      );
    }
  }

  async function handleDelete(item: Media) {
    const confirmed = window.confirm(
      `Delete "${item.original_filename}" permanently?`,
    );

    if (!confirmed) return;

    try {
      await deleteMutation.mutateAsync(item.id);

      if (previewMedia?.id === item.id) {
        closePreview();
      }

      if (media.length === 1 && offset > 0) {
        setOffset(Math.max(0, offset - PAGE_SIZE));
      }
    } catch (deleteError) {
      alert(
        deleteError instanceof Error
          ? deleteError.message
          : "Unable to delete media.",
      );
    }
  }

  if (galleryLoading || mediaLoading) {
    return <div className="p-6 text-gray-500">Loading gallery media...</div>;
  }

  if (galleryError || !gallery) {
    return (
      <div className="p-6">
        <Link to="/galleries" className="text-sm text-gray-500">
          ← Back to galleries
        </Link>
        <p className="mt-4 text-red-600">Unable to load this gallery.</p>
      </div>
    );
  }

  if (mediaError) {
    return (
      <div className="p-6">
        <Link to="/galleries" className="text-sm text-gray-500">
          ← Back to galleries
        </Link>
        <p className="mt-4 text-red-600">
          {error instanceof Error ? error.message : "Unable to load media."}
        </p>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div>
        <Link
          to={`/galleries/${id}`}
          className="text-sm text-gray-500 hover:text-black"
        >
          ← Gallery settings
        </Link>

        <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              {gallery.title}
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              Manage photos and videos in this gallery.
            </p>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
          >
            Select photos &amp; videos
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ALLOWED_TYPES.join(",")}
        onChange={handleFileSelection}
        className="hidden"
      />

      {selectedFiles.length > 0 && (
        <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-gray-900">
              Selected files ({selectedFiles.length})
            </h2>

            <button
              type="button"
              disabled={uploading}
              onClick={() => setSelectedFiles([])}
              className="text-sm text-red-600 disabled:opacity-50"
            >
              Clear selection
            </button>
          </div>

          <div className="max-h-48 space-y-2 overflow-y-auto">
            {selectedFiles.map((file, index) => (
              <div
                key={`${file.name}-${file.size}-${index}`}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="truncate text-gray-700">{file.name}</span>
                <span className="shrink-0 text-gray-400">
                  {formatBytes(file.size)}
                </span>
              </div>
            ))}
          </div>

          {uploading && (
            <div>
              <div className="mb-2 flex justify-between text-xs text-gray-500">
                <span>{uploadMessage}</span>
                <span>{uploadProgress}%</span>
              </div>

              <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full bg-black transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={uploading}
            onClick={handleUpload}
            className="rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {uploading ? "Uploading..." : "Upload selected files"}
          </button>
        </section>
      )}

      {uploadMessage && !uploading && (
        <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
          {uploadMessage}
        </p>
      )}

      {uploadResults.some((result) => !result.success) && (
        <section className="rounded-xl border border-red-200 bg-red-50 p-4">
          <h3 className="font-medium text-red-800">
            Some files could not be uploaded
          </h3>

          <ul className="mt-2 space-y-1 text-sm text-red-700">
            {uploadResults
              .filter((result) => !result.success)
              .map((result, index) => (
                <li key={`${result.filename}-${index}`}>
                  {result.filename}: {result.error}
                </li>
              ))}
          </ul>
        </section>
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">Gallery media</h2>
        <span className="text-sm text-gray-500">{total} files</span>
      </div>

      {media.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-16 text-center">
          <h2 className="text-lg font-semibold text-gray-900">
            No media uploaded
          </h2>
          <p className="mt-2 text-sm text-gray-500">
            Select photos or videos to start filling this gallery.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 rounded-lg bg-black px-5 py-2.5 text-sm text-white"
          >
            Select files
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {media.map((item) => (
            <article
              key={item.id}
              className="overflow-hidden rounded-xl border border-gray-200 bg-white"
            >
              <button
                type="button"
                onClick={() => handlePreview(item)}
                disabled={mediaPreviewMutation.isPending}
                className="flex aspect-square w-full items-center justify-center bg-gray-100 p-4 text-center disabled:opacity-60"
              >
                <div>
                  <span className="text-3xl">
                    {item.media_type === "video" ? "▶" : "▧"}
                  </span>
                  <p className="mt-2 line-clamp-2 text-xs text-gray-500">
                    {item.original_filename}
                  </p>
                  <p className="mt-2 text-xs text-gray-400">Click to preview</p>
                </div>
              </button>

              <div className="space-y-3 p-3">
                <p className="truncate text-sm font-medium text-gray-800">
                  {item.original_filename}
                </p>

                <p className="text-xs text-gray-500">
                  {formatBytes(item.size_bytes)}
                </p>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    className="text-xs font-medium text-gray-700 hover:text-black"
                  >
                    Download
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRename(item)}
                    disabled={renameMutation.isPending}
                    className="text-xs font-medium text-gray-700 hover:text-black disabled:opacity-50"
                  >
                    Rename
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    disabled={deleteMutation.isPending}
                    className="text-xs font-medium text-red-600 hover:text-red-800 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between border-t border-gray-200 pt-4">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm disabled:opacity-40"
          >
            Previous
          </button>

          <span className="text-sm text-gray-500">
            Page {Math.floor(offset / PAGE_SIZE) + 1} of{" "}
            {Math.ceil(total / PAGE_SIZE)}
          </span>

          <button
            type="button"
            disabled={offset + PAGE_SIZE >= total}
            onClick={() => setOffset(offset + PAGE_SIZE)}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}

      {previewMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={closePreview}
        >
          <div
            className="w-full max-w-5xl rounded-xl bg-white p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="truncate text-sm font-medium text-gray-900">
                {previewMedia.original_filename}
              </p>

              <button
                type="button"
                onClick={closePreview}
                className="rounded-lg px-3 py-1 text-gray-600 hover:bg-gray-100"
              >
                Close
              </button>
            </div>

            <div className="flex max-h-[75vh] min-h-64 items-center justify-center overflow-hidden rounded-lg bg-gray-100">
              {mediaPreviewMutation.isPending ? (
                <p className="text-sm text-gray-500">Loading preview...</p>
              ) : previewUrl ? (
                previewMedia.media_type === "video" ? (
                  <video
                    key={previewUrl}
                    src={previewUrl}
                    controls
                    playsInline
                    className="max-h-[75vh] max-w-full"
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt={previewMedia.original_filename}
                    className="max-h-[75vh] max-w-full object-contain"
                  />
                )
              ) : (
                <p className="text-sm text-gray-500">
                  Preview unavailable.
                </p>
              )}
            </div>

            <div className="mt-4 text-right">
              <button
                type="button"
                onClick={() => handleDownload(previewMedia)}
                className="rounded-lg bg-black px-4 py-2 text-sm text-white hover:bg-gray-800"
              >
                Download original
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
