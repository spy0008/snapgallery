
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  useGalleries,
  useCreateGallery,
  useDeleteGallery,
} from '../features/galleries/galleries.hooks';
import type {
  CreateGalleryInput,
  GalleryStatus,
} from '../features/galleries/galleries.api';

const PAGE_SIZE = 12;

const statusStyles: Record<GalleryStatus, string> = {
  draft: 'bg-gray-100 text-gray-700',
  active: 'bg-green-100 text-green-700',
  archived: 'bg-yellow-100 text-yellow-700',
};

export default function Galleries() {
  const [offset, setOffset] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [allowDownloads, setAllowDownloads] = useState(true);
  const [expiresAt, setExpiresAt] = useState('');
  const [createdShareLink, setCreatedShareLink] = useState('');
  const [copied, setCopied] = useState(false);

  const { data, isLoading, isError, error } = useGalleries(
    PAGE_SIZE,
    offset,
  );

  const createMutation = useCreateGallery();
  const deleteMutation = useDeleteGallery();

  const galleries = data?.galleries ?? [];
  const total = data?.pagination.total ?? 0;

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreatedShareLink('');
    setCopied(false);

    const input: CreateGalleryInput = {
      title: title.trim(),
      description: description.trim() || null,
      allowDownloads,
      expiresAt: expiresAt
        ? new Date(expiresAt).toISOString()
        : null,
    };

    try {
      const result = await createMutation.mutateAsync(input);

      const shareLink = `${window.location.origin}/g/${result.shareToken}`;

      setCreatedShareLink(shareLink);
      setTitle('');
      setDescription('');
      setAllowDownloads(true);
      setExpiresAt('');
      setShowForm(false);
      setOffset(0);
    } catch {
      // Mutation error is displayed below.
    }
  }

  async function handleCopyLink() {
    if (!createdShareLink) return;

    try {
      await navigator.clipboard.writeText(createdShareLink);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function handleDelete(id: string, galleryTitle: string) {
    const confirmed = window.confirm(
      `Delete "${galleryTitle}" and all its uploaded media? This cannot be undone.`,
    );

    if (!confirmed) return;

    try {
      await deleteMutation.mutateAsync(id);

      if (galleries.length === 1 && offset > 0) {
        setOffset(Math.max(0, offset - PAGE_SIZE));
      }
    } catch {
      // Error is displayed below.
    }
  }

  if (isLoading) {
    return <div className="p-6 text-gray-500">Loading galleries...</div>;
  }

  if (isError) {
    return (
      <div className="p-6">
        <p className="text-red-600">
          {error instanceof Error ? error.message : 'Failed to load galleries.'}
        </p>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Galleries</h1>
          <p className="mt-1 text-sm text-gray-500">
            Create and manage your client galleries.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
        >
          {showForm ? 'Close form' : 'Create gallery'}
        </button>
      </div>

      {/* Newly created gallery share link */}
      {createdShareLink && (
        <section className="space-y-3 rounded-xl border border-green-200 bg-green-50 p-5">
          <div>
            <h2 className="font-semibold text-green-900">
              Gallery created successfully!
            </h2>
            <p className="mt-1 text-sm text-green-800">
              Save this link. The original share token is only shown once.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              readOnly
              value={createdShareLink}
              className="min-w-0 flex-1 rounded-lg border border-green-200 bg-white px-3 py-2 text-sm text-gray-700"
              onFocus={(event) => event.target.select()}
            />

            <button
              type="button"
              onClick={handleCopyLink}
              className="rounded-lg bg-green-700 px-5 py-2 text-sm font-medium text-white hover:bg-green-800"
            >
              {copied ? 'Copied!' : 'Copy link'}
            </button>
          </div>

          <a
            href={createdShareLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-sm font-medium text-green-800 underline"
          >
            Open client gallery
          </a>
        </section>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-xl border border-gray-200 bg-white p-5"
        >
          <h2 className="text-lg font-semibold text-gray-900">
            Create a new gallery
          </h2>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Gallery title
            </label>
            <input
              required
              minLength={2}
              maxLength={150}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Wedding - Rahul & Priya"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Description
            </label>
            <textarea
              maxLength={2000}
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Add a short description (optional)"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Gallery expiry (optional)
            </label>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
              min={new Date().toISOString().slice(0, 16)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-black"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={allowDownloads}
              onChange={(event) => setAllowDownloads(event.target.checked)}
              className="size-4 rounded"
            />
            Allow clients to download media
          </label>

          {createMutation.isError && (
            <p className="text-sm text-red-600">
              {createMutation.error instanceof Error
                ? createMutation.error.message
                : 'Could not create gallery.'}
            </p>
          )}

          <button
            type="submit"
            disabled={createMutation.isPending || !title.trim()}
            className="rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {createMutation.isPending ? 'Creating...' : 'Create gallery'}
          </button>
        </form>
      )}

      {deleteMutation.isError && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {deleteMutation.error instanceof Error
            ? deleteMutation.error.message
            : 'Could not delete gallery.'}
        </p>
      )}

      <p className="text-sm text-gray-500">
        {total} {total === 1 ? 'gallery' : 'galleries'}
      </p>

      {galleries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-16 text-center">
          <h2 className="text-lg font-semibold text-gray-900">
            No galleries yet
          </h2>
          <p className="mt-2 text-sm text-gray-500">
            Create your first gallery to start sharing photos with clients.
          </p>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="mt-5 rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white"
          >
            Create your first gallery
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {galleries.map((gallery) => (
            <article
              key={gallery.id}
              className="flex flex-col rounded-xl border border-gray-200 bg-white p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-semibold text-gray-900">
                  {gallery.title}
                </h2>

                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusStyles[gallery.status]}`}
                >
                  {gallery.status}
                </span>
              </div>

              <p className="mt-2 line-clamp-2 min-h-10 text-sm text-gray-500">
                {gallery.description || 'No description'}
              </p>

              <div className="mt-4 space-y-2 text-xs text-gray-500">
                <p>
                  Downloads: {gallery.allow_downloads ? 'Allowed' : 'Disabled'}
                </p>
                <p>
                  Expires:{' '}
                  {gallery.expires_at
                    ? new Date(gallery.expires_at).toLocaleDateString()
                    : 'Never'}
                </p>
                <p>
                  Created: {new Date(gallery.created_at).toLocaleDateString()}
                </p>
              </div>

              <div className="mt-5 flex gap-2 border-t border-gray-100 pt-4">
                <Link
                  to={`/galleries/${gallery.id}`}
                  className="flex-1 rounded-lg bg-gray-100 px-3 py-2 text-center text-sm font-medium text-gray-800 hover:bg-gray-200"
                >
                  Manage
                </Link>

                <button
                  type="button"
                  disabled={deleteMutation.isPending}
                  onClick={() => handleDelete(gallery.id, gallery.title)}
                  className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  Delete
                </button>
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
            Page {Math.floor(offset / PAGE_SIZE) + 1} of{' '}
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
    </main>
  );
}
