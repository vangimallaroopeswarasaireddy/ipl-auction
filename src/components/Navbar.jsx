import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Sun, Moon, LogOut, Users, BookOpen, Info, Home, LifeBuoy, Download } from 'lucide-react';
import { Glass, Button } from 'glisse';
import GithubStarButton from './GithubStarButton';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Hub', icon: Home },
  { to: '/players', label: 'Players', icon: Users },
  { to: '/guide', label: 'Rulebook', icon: BookOpen },
  { to: '/about', label: 'About', icon: Info },
  { to: '/support', label: 'Support', icon: LifeBuoy },
];

const Navbar = () => {
  const { isDark, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const location = useLocation();

  return (
    <header className="relative z-50 w-full glisse-header">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
        {/* Brand Wordmark */}
        <Link
          to="/"
          className="flex items-center gap-2 sm:gap-2.5 font-display font-extrabold text-xl sm:text-2xl tracking-tight text-white select-none group shrink-0"
          aria-label="IPL Auction Home"
        >
          <img
            src="/favicon.svg"
            alt="IPL Auction Emblem"
            width="28"
            height="28"
            className="w-6 h-6 sm:w-7 sm:h-7 object-contain drop-shadow-[0_2px_10px_rgba(0,212,255,0.45)] group-hover:rotate-12 transition-transform duration-300 shrink-0"
          />
          <span>
            IPL <span className="text-sky-600 dark:text-[#00D4FF]">Auction</span>
          </span>
        </Link>

        {/* Primary Desktop Navigation (Glisse Liquid Glass Pill) */}
        <Glass
          variant="regular"
          style={{ borderRadius: 9999, padding: '4px 6px' }}
          className="hidden lg:flex items-center"
        >
          <nav aria-label="Primary navigation" className="flex items-center gap-1">
            {NAV_ITEMS.map(({ to, label, icon }) => {
              const Icon = icon;
              const active =
                to === '/' ? location.pathname === '/' : location.pathname.startsWith(to);
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                    active ? 'glisse-nav-active' : 'glisse-nav-link'
                  }`}
                >
                  <Icon size={13} />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </Glass>

        {/* Right Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Mobile Quick Links */}
          <Link
            to="/players"
            className="lg:hidden glisse-step-chip inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-slate-200 hover:text-white transition-colors"
            title="Browse Players Pool"
          >
            <Users size={13} />
            <span>Players</span>
          </Link>

          {/* Dark / Light Theme Toggle (Glisse circular icon button) */}
          <Button
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            icon={
              isDark ? (
                <Sun size={15} className="text-[#00D4FF]" />
              ) : (
                <Moon size={15} className="text-sky-700" />
              )
            }
            size="md"
            style={{ width: 36, height: 36 }}
          />

          {user && (
            <Button
              onClick={logout}
              size="md"
              aria-label={`Sign out ${user.displayName || user.email || 'IPL Fan'}`}
              title={`Signed in as ${user.displayName || user.email || 'IPL Fan'} — Sign out`}
              className="hidden sm:inline-flex"
            >
              <span className="max-w-[90px] truncate text-xs font-semibold">
                {user.displayName || 'IPL Fan'}
              </span>
              <LogOut size={12} style={{ marginLeft: 4 }} />
            </Button>
          )}

          {/* Download Android APK */}
          <a
            href="https://expo.dev/artifacts/eas/9v27NXTuHws3xbu9h7_wTHBV90YAR7AvZg7cqqGu_9Q.apk"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white dark:bg-[#00D4FF] dark:hover:bg-cyan-300 dark:text-[#080B14] transition-colors shadow-[0_2px_12px_rgba(0,212,255,0.22)] shrink-0"
            title="Download Android APK"
          >
            <Download size={13} />
            <span>APK</span>
          </a>

          <GithubStarButton />
        </div>
      </div>
    </header>
  );
};

export default Navbar;
