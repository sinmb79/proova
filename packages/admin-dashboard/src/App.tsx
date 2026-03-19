import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import DashboardPage from './components/Stats/DashboardPage';
import VerificationListPage from './components/VerificationList/VerificationListPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/verifications" element={<VerificationListPage />} />
      </Route>
    </Routes>
  );
}
