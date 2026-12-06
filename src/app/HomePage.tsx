import { INACTIVITY_TIMEOUT_MS, useAuth } from "./auth";
import { getNavItemsForRole } from "./navConfig";

interface HomePageProps {
  sectionTitle?: string;
}

export function HomePage({ sectionTitle }: HomePageProps) {
  const { profile } = useAuth();
  if (!profile) return null;

  const allowedSections = getNavItemsForRole(profile.role);
  const timeoutMinutes = Math.round(INACTIVITY_TIMEOUT_MS / 60_000);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
        <p className="text-xs font-semibold tracking-wide text-amber-800 uppercase">
          Authenticated Session
        </p>
        <h2 className="mt-1 text-xl font-bold text-stone-900">
          {sectionTitle ?? `Welcome, ${profile.employeeName}`}
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Signed in as{" "}
          <span className="font-medium text-stone-900">
            {profile.employeeName}
          </span>{" "}
          (<span className="capitalize">{profile.role}</span>). Auto-logout is
          active after {timeoutMinutes} minutes of inactivity.
        </p>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-stone-900">
          Permitted Workspace Sections ({allowedSections.length})
        </h3>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {allowedSections.map((item) => {
            const Icon = item.icon;
            return (
              <li
                key={item.to}
                className="flex items-center gap-2 rounded-md border border-stone-100 bg-stone-50 px-3 py-2 text-sm text-stone-700"
              >
                <Icon className="h-4 w-4 text-amber-700" aria-hidden="true" />
                <span>{item.label}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
