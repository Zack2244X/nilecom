import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { OfflineBanner } from "./components/ui";
import { Spinner } from "./components/ui";
import Login from "./pages/auth/Login";
import PortalLayout from "./layouts/PortalLayout";
import AdminLayout from "./layouts/AdminLayout";
import Home from "./pages/portal/Home";
import Plans from "./pages/portal/Plans";
import Checkout from "./pages/portal/Checkout";
import Recharge from "./pages/portal/Recharge";
import Usage from "./pages/portal/Usage";
import Transactions from "./pages/portal/Transactions";
import Tickets from "./pages/portal/Tickets";
import Profile from "./pages/portal/Profile";
import AdminDashboard from "./pages/admin/Dashboard";
import AdminCustomers from "./pages/admin/Customers";
import AdminLines from "./pages/admin/Lines";
import AdminPlans from "./pages/admin/Plans";
import AdminTransactions from "./pages/admin/Transactions";
import AdminTickets from "./pages/admin/Tickets";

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
            <Route path="/" element={<Home />} />
            <Route path="/plans" element={<Plans />} />
            <Route path="/checkout" element={<Checkout />} />
            <Route path="/recharge" element={<Recharge />} />
            <Route path="/usage" element={<Usage />} />
            <Route path="/transactions" element={<Transactions />} />
            <Route path="/tickets" element={<Tickets />} />
            <Route path="/profile" element={<Profile />} />
          </Route>
          <Route element={<RequireAdmin />}>
            <Route element={<AdminLayout />}>
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/customers" element={<AdminCustomers />} />
              <Route path="/admin/lines" element={<AdminLines />} />
              <Route path="/admin/plans" element={<AdminPlans />} />
              <Route path="/admin/transactions" element={<AdminTransactions />} />
              <Route path="/admin/tickets" element={<AdminTickets />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
