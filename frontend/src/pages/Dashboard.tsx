
import { useAuth } from '../contexts/AuthContext'

export default function Dashboard() {
  const { user, signOut } = useAuth()

  async function handleLogout() {
    try {
      await signOut()
    } catch (error) {
      console.error('Logout failed:', error)
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 p-6">
      <div className="mx-auto max-w-5xl rounded-2xl bg-white p-8 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">
              Welcome to SnapGallery
            </h1>
            <p className="mt-2 text-slate-600">
              You are successfully logged in.
            </p>
          </div>

          <button
            onClick={handleLogout}
            className="rounded-lg bg-red-600 px-5 py-2.5 font-semibold text-white hover:bg-red-700"
          >
            Logout
          </button>
        </div>

        <div className="mt-8 rounded-xl bg-slate-50 p-5">
          <p className="text-sm text-slate-500">Logged-in email</p>
          <p className="mt-1 font-semibold text-slate-900">
            {user?.email}
          </p>
        </div>
      </div>
    </div>
  )
}
