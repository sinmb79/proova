import { Outlet, Link, useLocation } from 'react-router-dom';

export default function Layout() {
  const location = useLocation();

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="bg-proova-900 text-white">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <Link to="/" className="text-xl font-bold tracking-tight">
            Proova <span className="text-proova-100 font-normal text-sm ml-2">Reviewer Portal</span>
          </Link>
          <nav className="flex gap-6 text-sm">
            <Link
              to="/reviews"
              className={`hover:text-proova-100 transition ${
                location.pathname.startsWith('/reviews') ? 'text-white underline underline-offset-4' : 'text-gray-300'
              }`}
            >
              Review Queue
            </Link>
          </nav>
        </div>
      </header>

      {/* Main */}
      <main className="max-w-7xl mx-auto px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
