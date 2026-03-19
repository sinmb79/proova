import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import ReviewQueuePage from './components/ReviewQueue/ReviewQueuePage';
import ReviewDetailPage from './components/ReviewForm/ReviewDetailPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/reviews" replace />} />
        <Route path="/reviews" element={<ReviewQueuePage />} />
        <Route path="/reviews/:id" element={<ReviewDetailPage />} />
      </Route>
    </Routes>
  );
}
