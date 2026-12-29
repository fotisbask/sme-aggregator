import { createBrowserRouter } from "react-router";
import { Layout } from "./components/Layout.tsx";
import { RequireUser } from "./components/RequireUser.tsx";
import { AccountPage } from "./pages/AccountPage.tsx";
import { AdminPage } from "./pages/AdminPage.tsx";
import { AnalyticsPage } from "./pages/AnalyticsPage.tsx";
import { AuthPage } from "./pages/AuthPage.tsx";
import { ErrorPage, NotFoundPage } from "./pages/ErrorPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { MyProfilesPage } from "./pages/MyProfilesPage.tsx";
import { ProfileFormPage } from "./pages/ProfileFormPage.tsx";
import { ProfilePage } from "./pages/ProfilePage.tsx";
import { SavedPage } from "./pages/SavedPage.tsx";
import { SearchBenchmarkPage } from "./pages/SearchBenchmarkPage.tsx";
import { SearchPage } from "./pages/SearchPage.tsx";

export const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <ErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "search", element: <SearchPage /> },
      { path: "profiles/:id", element: <ProfilePage /> },
      { path: "analytics", element: <AnalyticsPage /> },
      { path: "analytics/search-speed", element: <SearchBenchmarkPage /> },
      { path: "login", element: <AuthPage key="login" mode="login" /> },
      { path: "register", element: <AuthPage key="register" mode="register" /> },
      {
        element: <RequireUser />,
        children: [
          { path: "saved", element: <SavedPage /> },
          { path: "my-profiles", element: <MyProfilesPage /> },
          { path: "my-profiles/new", element: <ProfileFormPage key="new" /> },
          { path: "my-profiles/:id/edit", element: <ProfileFormPage key="edit" /> },
          { path: "account", element: <AccountPage /> },
          { path: "admin", element: <AdminPage /> },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
