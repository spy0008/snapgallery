import { useAuth } from "../contexts/AuthContext";
import { useDashboard } from "../features/dashboard/dashboard.hooks";
import { Link } from "react-router-dom";

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 GB";

  const gb = bytes / 1024 ** 3;

  if (gb >= 1) return `${gb.toFixed(2)} GB`;

  const mb = bytes / 1024 ** 2;

  return `${mb.toFixed(2)} MB`;
}

function formatDate(date: string | null): string {
  if (!date) return "Not applicable";

  return new Date(date).toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function Dashboard() {
  const { backendUser, signOut } = useAuth();
  const { data, isLoading, isError, refetch } = useDashboard();

  async function handleLogout() {
    try {
      await signOut();
    } catch (error) {
      console.error("Logout failed:", error);
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-slate-600">Loading your dashboard...</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-6">
        <p className="text-red-600">Unable to load dashboard information.</p>

        <button
          onClick={() => refetch()}
          className="rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white hover:bg-blue-700"
        >
          Try again
        </button>
      </div>
    );
  }

  const storagePercentage = Math.min(
    100,
    Math.max(0, data.storage.usagePercentage),
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-5">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">SnapGallery</h1>
            <p className="mt-1 text-sm text-slate-500">
              Your photography workspace
            </p>
          </div>

          <button
            onClick={handleLogout}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Logout
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-10">
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-slate-900">
            Welcome back
            {backendUser?.email ? `, ${backendUser.email}` : ""}
          </h2>

          <p className="mt-2 text-slate-500">
            Here's an overview of your photography workspace.
          </p>

          <Link
            to="/galleries"
            className="inline-flex items-center rounded-lg bg-black px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
          >
            Manage galleries
          </Link>
        </div>

        {/* Account overview */}
        <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Current plan</p>

            <h3 className="mt-3 text-2xl font-bold text-slate-900">
              {data.account.planName}
            </h3>

            <p className="mt-2 text-sm capitalize text-slate-500">
              Status: {data.account.subscriptionStatus.replace("_", " ")}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Storage used</p>

            <h3 className="mt-3 text-2xl font-bold text-slate-900">
              {formatBytes(data.storage.usedBytes)}
            </h3>

            <p className="mt-2 text-sm text-slate-500">
              Of {formatBytes(data.storage.limitBytes)}
            </p>

            <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-blue-600 transition-all"
                style={{ width: `${storagePercentage}%` }}
              />
            </div>

            <p className="mt-2 text-xs text-slate-500">
              {storagePercentage.toFixed(1)}% used ·{" "}
              {formatBytes(data.storage.remainingBytes)} remaining
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Active galleries
            </p>

            <h3 className="mt-3 text-2xl font-bold text-slate-900">
              {data.galleries.active}
              <span className="text-lg font-medium text-slate-400">
                {" "}
                / {data.galleries.limit}
              </span>
            </h3>

            <p className="mt-2 text-sm text-slate-500">
              {data.galleries.remaining} active gallery slots remaining
            </p>
          </div>
        </section>

        {/* Account information */}
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-lg font-bold text-slate-900">
            Account information
          </h3>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <p className="text-sm text-slate-500">Email address</p>
              <p className="mt-1 font-medium text-slate-900">
                {backendUser?.email ?? "Not available"}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Email verification</p>
              <p className="mt-1 font-medium text-slate-900">
                {backendUser?.emailVerified ? "Verified" : "Not verified"}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Trial ends</p>
              <p className="mt-1 font-medium text-slate-900">
                {formatDate(data.account.trialEndsAt)}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Plan identifier</p>
              <p className="mt-1 font-medium capitalize text-slate-900">
                {data.account.plan}
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
