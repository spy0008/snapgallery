import { Navigate, Route, Routes } from "react-router-dom";

import { useAuth } from "./contexts/AuthContext";
import ProtectedRoute from "./components/auth/ProtectedRoute";

import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import ForgotPassword from "./pages/auth/ForgotPassword";
import ResetPassword from "./pages/auth/ResetPassword";
import Dashboard from "./pages/Dashboard";
import Galleries from "./pages/Galleries";
import GalleryDetails from "./pages/GalleryDetails";
import GalleryMedia from "./pages/GalleryMedia";
import ClientGallery from "./pages/ClientGallery";
import GalleryFeedback from "./pages/GalleryFeedback";

function HomeRedirect() {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="p-6">Loading...</div>;
  }

  return <Navigate to={user ? "/dashboard" : "/login"} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />

      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/galleries" element={<Galleries />} />
        <Route path="/galleries/:id" element={<GalleryDetails />} />
        <Route path="/galleries/:id/media" element={<GalleryMedia />} />
        <Route path="/galleries/:id/feedback" element={<GalleryFeedback />} />
      </Route>

      <Route path="/g/:shareToken" element={<ClientGallery />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
