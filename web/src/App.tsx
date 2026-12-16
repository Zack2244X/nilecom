import { lazy, Suspense } from "react";
import type { ReactNode } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { OfflineBanner } from "./components/ui";
import { Spinner } from "./components/ui";
import Login from "./pages/auth/Login";
import PortalLayout from "./layouts/PortalLayout";
import AdminLayout from "./layouts/AdminLayout";

// Route-level code splitting: the admin bundle (charts included) loads on demand.
const Home = lazy(() => import("./pages/portal/Home"));
const Plans = lazy(() => import("./pages/portal/Plans"));
const Checkout = lazy(() => import("./pages/portal/Checkout"));
const Recharge = lazy(() => import("./pages/portal/Recharge"));
const Usage = lazy(() => import("./pages/portal/Usage"));
const Transactions = lazy(() => import("./pages/portal/Transactions"));
const Tickets = lazy(() => import("./pages/portal/Tickets"));
const Profile = lazy(() => import("./pages/portal/Profile"));
const AdminDashboard = lazy(() => import("./pages/admin/Dashboard"));
const AdminCustomers = lazy(() => import("./pages/admin/Customers"));
const AdminLines = lazy(() => import("./pages/admin/Lines"));
const AdminPlans = lazy(() => import("./pages/admin/Plans"));
const AdminTransactions = lazy(() => import("./pages/admin/Transactions"));
const AdminTickets = lazy(() => import("./pages/admin/Tickets"));

function LazyFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <span className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
    </div>
  );
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LazyFallback />}>{children}</Suspense>;
}

function RequireAuth() {
  const { ready, profile } = useAuth();
  const location = useLocation();
  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <Spinner />
      </div>
    );
  }
  if (!profile) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  return <Outlet />;
}

function RequireAdmin() {
  const { profile } = useAuth();
  if (profile?.role !== "ADMIN") return <Navigate to="/" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <div className="min-h-screen">
      <OfflineBanner />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<RequireAuth />}>
          <Route element={<PortalLayout />}>
            <Route path="/" element={<Lazy><Home /></Lazy>} />
            <Route path="/plans" element={<Lazy><Plans /></Lazy>} />
            <Route path="/checkout" element={<Lazy><Checkout /></Lazy>} />
            <Route path="/recharge" element={<Lazy><Recharge /></Lazy>} />
            <Route path="/usage" element={<Lazy><Usage /></Lazy>} />
            <Route path="/transactions" element={<Lazy><Transactions /></Lazy>} />
            <Route path="/tickets" element={<Lazy><Tickets /></Lazy>} />
            <Route path="/profile" element={<Lazy><Profile /></Lazy>} />
          </Route>
          <Route element={<RequireAdmin />}>
            <Route element={<AdminLayout />}>
              <Route path="/admin" element={<Lazy><AdminDashboard /></Lazy>} />
              <Route path="/admin/customers" element={<Lazy><AdminCustomers /></Lazy>} />
              <Route path="/admin/lines" element={<Lazy><AdminLines /></Lazy>} />
              <Route path="/admin/plans" element={<Lazy><AdminPlans /></Lazy>} />
              <Route path="/admin/transactions" element={<Lazy><AdminTransactions /></Lazy>} />
              <Route path="/admin/tickets" element={<Lazy><AdminTickets /></Lazy>} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
