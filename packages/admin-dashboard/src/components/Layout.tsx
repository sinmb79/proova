import { Outlet, Link, useLocation } from 'react-router-dom';

const NAV_ITEMS = [
  { path: '/dashboard', label: 'Dashboard' },
  { path: '/verifications', label: 'Verifications' },
];

export default function Layout() {
  const location = useLocation();

  return (
    <div className="min-h-screen flex">
      {/* Sidebar */}
      <aside className="w-56 bg-proova-900 text-white flex flex-col">
        <div className="px-4 py-6">
          <h1 className="text-lg font-bold">Proova</h1>
          <p className="text-proova-100 text-xs mt-1">Admin Dashboard</p>
        </div>
        <nav className="flex-1 px-2">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`block px-3 py-2 rounded-lg text-sm mb-1 transition ${
                location.pathname === item.path
                  ? 'bg-white/10 text-white'
                  : 'text-gray-300 hover:bg-white/5'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main */}
      <main className="flex-1 p-8 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
