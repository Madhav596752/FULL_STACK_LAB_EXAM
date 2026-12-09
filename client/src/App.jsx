import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import LoginPage from './apps/auth/LoginPage.jsx';
import RegisterPage from './apps/auth/RegisterPage.jsx';
import RiderHomePage from './apps/rider/RiderHomePage.jsx';
import EstimatePage from './apps/rider/EstimatePage.jsx';
import RideTrackingPage from './apps/rider/RideTrackingPage.jsx';
import CaptainHomePage from './apps/captain/CaptainHomePage.jsx';
import AdminPage from './apps/admin/AdminPage.jsx';
import SupportPage from './apps/support/SupportPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute roles={['RIDER']}>
            <RiderHomePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/ride/estimate"
        element={
          <ProtectedRoute roles={['RIDER']}>
            <EstimatePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/ride/:rideId"
        element={
          <ProtectedRoute roles={['RIDER']}>
            <RideTrackingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/captain"
        element={
          <ProtectedRoute roles={['CAPTAIN']}>
            <CaptainHomePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/support"
        element={
          <ProtectedRoute roles={['RIDER', 'CAPTAIN']}>
            <SupportPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute roles={['ADMIN']}>
            <AdminPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
