import { Navigate, Outlet, useLocation } from "react-router";
import { useUser } from "../session.ts";
import { ErrorMessage, Loading } from "./Status.tsx";

export function RequireUser() {
  const { data: user, isPending, error } = useUser();
  const { pathname, search } = useLocation();
  if (isPending) return <Loading />;
  if (error) return <ErrorMessage error={error} />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />;
  return <Outlet />;
}
