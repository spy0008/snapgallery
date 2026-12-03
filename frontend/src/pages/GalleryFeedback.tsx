import { Link, useParams } from "react-router-dom";
import { useGalleryFeedback } from "../features/feedback/feedback.hooks";

function formatDate(date: string) {
  return new Date(date).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function GalleryFeedback() {
  const { id } = useParams<{ id: string }>();

  const {
    data: feedback,
    isLoading,
    isError,
    error,
    refetch,
  } = useGalleryFeedback(id ?? "");

  if (!id) {
    return <div className="p-6">Invalid gallery ID.</div>;
  }

  if (isLoading) {
    return <div className="p-6">Loading client feedback...</div>;
  }

  if (isError) {
    const apiError = error as Error & {
      response?: {
        data?: {
          error?: {
            code?: string;
            message?: string;
          };
        };
      };
    };

    const errorCode = apiError.response?.data?.error?.code;

    if (errorCode === "FEATURE_NOT_AVAILABLE") {
      return (
        <main className="mx-auto max-w-3xl p-6">
          <Link
            to={`/galleries/${id}`}
            className="text-sm text-gray-500 hover:text-gray-900"
          >
            ← Back to gallery
          </Link>

          <section className="mt-8 rounded-2xl border border-gray-200 bg-white p-8 text-center">
            <div className="text-4xl">♥</div>

            <h1 className="mt-4 text-2xl font-bold text-gray-900">
              Unlock Client Feedback
            </h1>

            <p className="mx-auto mt-3 max-w-md text-gray-600">
              Client favourites and comments are available exclusively on Pro
              and Studio plans. Upgrade your subscription to see which photos
              your clients love and read their feedback.
            </p>

            <p className="mt-5 text-sm font-medium text-gray-700">
              Available with Pro and Studio
            </p>

            <Link
              to="/dashboard"
              className="mt-6 inline-flex rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
            >
              View my plan
            </Link>
          </section>
        </main>
      );
    }

    return (
      <div className="mx-auto max-w-5xl p-6">
        <p className="text-red-600">
          {apiError.response?.data?.error?.message ??
            "Unable to load client feedback."}
        </p>

        <button
          onClick={() => refetch()}
          className="mt-4 rounded-lg bg-gray-900 px-4 py-2 text-white"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!feedback) {
    return <div className="p-6">No feedback data found.</div>;
  }

  return (
    <main className="mx-auto max-w-5xl space-y-8 p-4 sm:p-6">
      <div>
        <Link
          to={`/galleries/${id}`}
          className="text-sm text-gray-500 hover:text-gray-900"
        >
          ← Back to gallery
        </Link>

        <div className="mt-4">
          <h1 className="text-2xl font-bold text-gray-900">Client Feedback</h1>
          <p className="mt-1 text-gray-500">{feedback.gallery.title}</p>
        </div>
      </div>

      {/* Summary */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Total favourites</p>
          <p className="mt-2 text-3xl font-bold text-gray-900">
            {feedback.summary.totalFavourites}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Total comments</p>
          <p className="mt-2 text-3xl font-bold text-gray-900">
            {feedback.summary.totalComments}
          </p>
        </div>
      </section>

      {/* Favourites */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">
            Favourited media
          </h2>
          <p className="text-sm text-gray-500">
            Media your clients have added to their favourites.
          </p>
        </div>

        {feedback.favourites.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-500">
            No favourites yet.
          </div>
        ) : (
          <div className="space-y-3">
            {feedback.favourites.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white p-4"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900">
                    {item.media.original_filename}
                  </p>
                  <p className="mt-1 text-sm text-gray-500">
                    {item.media.media_type === "video" ? "Video" : "Photo"} ·
                    Favourited {formatDate(item.created_at)}
                  </p>
                </div>

                <span className="shrink-0 text-xl" aria-label="Favourite">
                  ♥
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Comments */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">
            Client comments
          </h2>
          <p className="text-sm text-gray-500">
            Comments left by clients on your gallery media.
          </p>
        </div>

        {feedback.comments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-500">
            No comments yet.
          </div>
        ) : (
          <div className="space-y-3">
            {feedback.comments.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-gray-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-gray-900">
                    {item.media.original_filename}
                  </p>
                  <span className="text-xs text-gray-500">
                    {formatDate(item.created_at)}
                  </span>
                </div>

                <p className="mt-3 whitespace-pre-wrap break-words text-gray-700">
                  {item.content}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
