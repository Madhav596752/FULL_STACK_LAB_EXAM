import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import LoginPage from './apps/auth/LoginPage.jsx';
import RegisterPage from './apps/auth/RegisterPage.jsx';
import RiderHomePage from './apps/rider/RiderHomePage.jsx';
import EstimatePage from './apps/rider/EstimatePage.jsx';
import RideTrackingPage from './apps/rider/RideTrackingPage.jsx';
import TrackRidePage from './apps/rider/TrackRidePage.jsx';
import CaptainHomePage from './apps/captain/CaptainHomePage.jsx';
import CaptainRidePage from './apps/captain/CaptainRidePage.jsx';
import CaptainEarningsPage from './apps/captain/CaptainEarningsPage.jsx';
import RideHistoryPage from './apps/history/RideHistoryPage.jsx';
import WalletPage from './apps/wallet/WalletPage.jsx';
import AdminPage from './apps/admin/AdminPage.jsx';
import SupportPage from './apps/support/SupportPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/track/:token" element={<TrackRidePage />} />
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
        path="/captain/ride/:id"
        element={
          <ProtectedRoute roles={['CAPTAIN']}>
            <CaptainRidePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/captain/earnings"
        element={
          <ProtectedRoute roles={['CAPTAIN']}>
            <CaptainEarningsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/history"
        element={
          <ProtectedRoute roles={['RIDER', 'CAPTAIN']}>
            <RideHistoryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/wallet"
        element={
          <ProtectedRoute roles={['RIDER', 'CAPTAIN']}>
            <WalletPage />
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
