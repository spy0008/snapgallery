import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import {
  useGallery,
  useUpdateGallery,
  useDeleteGallery,
  useSetGalleryPin,
  useRemoveGalleryPin,
} from "../features/galleries/galleries.hooks";

import type {
  GalleryStatus,
  UpdateGalleryInput,
} from "../features/galleries/galleries.api";

function toDateTimeLocal(value: string | null) {
  if (!value) return "";

  const date = new Date(value);
  const timezoneOffset = date.getTimezoneOffset() * 60000;

  return new Date(date.getTime() - timezoneOffset).toISOString().slice(0, 16);
}

export default function GalleryDetails() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: gallery, isLoading, isError, error } = useGallery(id);
  const updateMutation = useUpdateGallery(id);
  const deleteMutation = useDeleteGallery();

  const setPinMutation = useSetGalleryPin(id);
  const removePinMutation = useRemoveGalleryPin(id);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<GalleryStatus>("draft");
  const [allowDownloads, setAllowDownloads] = useState(true);
  const [expiresAt, setExpiresAt] = useState("");

  const [pin, setPin] = useState("");
  const [pinMessage, setPinMessage] = useState("");

  useEffect(() => {
    if (!gallery) return;

    setTitle(gallery.title);
    setDescription(gallery.description ?? "");
    setStatus(gallery.status);
    setAllowDownloads(gallery.allow_downloads);
    setExpiresAt(toDateTimeLocal(gallery.expires_at));
  }, [gallery]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const input: UpdateGalleryInput = {
      title: title.trim(),
      description: description.trim() || null,
      status,
      allowDownloads,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
    };

    try {
      await updateMutation.mutateAsync(input);
    } catch {
      // Error is displayed below the form.
    }
  }

  async function handleSetPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!/^\d{4,8}$/.test(pin)) return;

    setPinMessage("");

    try {
      await setPinMutation.mutateAsync(pin);
      setPin("");
      setPinMessage("Gallery PIN saved successfully.");
    } catch {
      // Error is displayed below the PIN form.
    }
  }

  async function handleRemovePin() {
    const confirmed = window.confirm(
      "Remove the PIN protection from this gallery? Anyone with the gallery link will be able to access it.",
    );

    if (!confirmed) return;

    setPinMessage("");

    try {
      await removePinMutation.mutateAsync();
      setPin("");
      setPinMessage("Gallery PIN removed successfully.");
    } catch {
      // Error is displayed below the PIN controls.
    }
  }

  async function handleDelete() {
    if (!gallery) return;

    const confirmed = window.confirm(
      `Permanently delete "${gallery.title}" and all its uploaded media? This cannot be undone.`,
    );

    if (!confirmed) return;

    try {
      await deleteMutation.mutateAsync(gallery.id);
      navigate("/galleries", { replace: true });
    } catch {
      // Error is displayed below.
    }
  }

  if (isLoading) {
    return <div className="p-6 text-gray-500">Loading gallery...</div>;
  }

  if (isError || !gallery) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <Link
          to="/galleries"
          className="text-sm text-gray-600 hover:text-black"
        >
          ← Back to galleries
        </Link>

        <p className="mt-6 text-red-600">
          {error instanceof Error ? error.message : "Gallery not found."}
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <div>
        <Link
          to="/galleries"
          className="text-sm text-gray-500 hover:text-black"
        >
          ← Back to galleries
        </Link>

        <h1 className="mt-4 text-2xl font-bold text-gray-900">
          Gallery settings
        </h1>

        <p className="mt-1 text-sm text-gray-500">
          Manage your gallery details and sharing settings.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          to={`/galleries/${id}/media`}
          className="inline-flex rounded-lg bg-black px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
        >
          Manage photos &amp; videos
        </Link>

        <Link
          to={`/galleries/${id}/feedback`}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <span>♥</span>
          Client Feedback
        </Link>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-xl border border-gray-200 bg-white p-5"
      >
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
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-black"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Description
          </label>

          <textarea
            rows={4}
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-black"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Gallery status
          </label>

          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as GalleryStatus)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-black"
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>

          <p className="mt-1 text-xs text-gray-500">
            Activating a gallery uses one of your active gallery slots.
          </p>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Expiry date (optional)
          </label>

          <input
            type="datetime-local"
            value={expiresAt}
            min={new Date().toISOString().slice(0, 16)}
            onChange={(event) => setExpiresAt(event.target.value)}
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

        <div className="border-t border-gray-100 pt-4">
          <p className="text-xs text-gray-500">
            Created: {new Date(gallery.created_at).toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Last updated: {new Date(gallery.updated_at).toLocaleString()}
          </p>
        </div>

        {updateMutation.isError && (
          <p className="text-sm text-red-600">
            {updateMutation.error instanceof Error
              ? updateMutation.error.message
              : "Failed to update gallery."}
          </p>
        )}

        {updateMutation.isSuccess && (
          <p className="text-sm text-green-700">
            Gallery settings saved successfully.
          </p>
        )}

        <button
          type="submit"
          disabled={updateMutation.isPending || !title.trim()}
          className="rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
        >
          {updateMutation.isPending ? "Saving..." : "Save changes"}
        </button>
      </form>

      {/* Gallery PIN */}
      <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-5">
        <div>
          <h2 className="font-semibold text-gray-900">Client access PIN</h2>

          <p className="mt-1 text-sm text-gray-500">
            Protect your gallery with a 4–8 digit PIN. Clients will need this
            PIN along with their private gallery link to access the photos.
          </p>
        </div>

        <form onSubmit={handleSetPin} className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              New PIN
            </label>

            <input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              pattern="[0-9]{4,8}"
              minLength={4}
              maxLength={8}
              required
              value={pin}
              onChange={(event) => {
                setPin(event.target.value);
                setPinMessage("");
              }}
              placeholder="Enter 4–8 digit PIN"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-black"
            />

            <p className="mt-1 text-xs text-gray-500">
              Entering a new PIN will replace the previous PIN, if one exists.
            </p>
          </div>

          <button
            type="submit"
            disabled={setPinMutation.isPending || !/^\d{4,8}$/.test(pin)}
            className="rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {setPinMutation.isPending ? "Saving PIN..." : "Save PIN"}
          </button>
        </form>

        {setPinMutation.isError && (
          <p className="text-sm text-red-600">
            {setPinMutation.error instanceof Error
              ? setPinMutation.error.message
              : "Failed to save PIN."}
          </p>
        )}

        {removePinMutation.isError && (
          <p className="text-sm text-red-600">
            {removePinMutation.error instanceof Error
              ? removePinMutation.error.message
              : "Failed to remove PIN."}
          </p>
        )}

        {pinMessage && <p className="text-sm text-green-700">{pinMessage}</p>}

        <div className="border-t border-gray-100 pt-4">
          <p className="mb-3 text-xs text-gray-500">
            Removing the PIN allows anyone with the gallery link to access it.
          </p>

          <button
            type="button"
            onClick={handleRemovePin}
            disabled={removePinMutation.isPending}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            {removePinMutation.isPending ? "Removing..." : "Remove PIN"}
          </button>
        </div>
      </section>

      {/* Delete gallery */}
      <section className="rounded-xl border border-red-200 bg-white p-5">
        <h2 className="font-semibold text-red-700">Delete gallery</h2>

        <p className="mt-1 text-sm text-gray-500">
          This permanently deletes the gallery and its uploaded media. This
          action cannot be undone.
        </p>

        {deleteMutation.isError && (
          <p className="mt-3 text-sm text-red-600">
            {deleteMutation.error instanceof Error
              ? deleteMutation.error.message
              : "Failed to delete gallery."}
          </p>
        )}

        <button
          type="button"
          onClick={handleDelete}
          disabled={deleteMutation.isPending}
          className="mt-4 rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          {deleteMutation.isPending ? "Deleting..." : "Delete gallery"}
        </button>
      </section>
    </main>
  );
}
