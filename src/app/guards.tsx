import { ShieldAlert } from "lucide-react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { LoadingState } from "../components/LoadingState";
import { useAuth, type UserRole } from "./auth";

export function RequireAuth() {
  const { user, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingState fullScreen label="Checking session..." />;
  }

  if (!user || !profile || !profile.active) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}

export function RequireRole({ allowedRoles }: { allowedRoles: UserRole[] }) {
  const { profile } = useAuth();

  if (!profile || !allowedRoles.includes(profile.role)) {
    return (
      <div className="mx-auto max-w-md rounded-lg border border-amber-200 bg-amber-50 p-6 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-700" />
        <h2 className="mt-3 text-base font-semibold text-stone-900">
          Access Restricted
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Your role ({profile?.role ?? "unknown"}) does not have permission to
          view this section.
        </p>
      </div>
    );
  }

  return <Outlet />;
}
