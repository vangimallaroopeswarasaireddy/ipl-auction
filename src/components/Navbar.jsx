import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Sun, Moon, LogOut, Users, BookOpen, Info, Home, LifeBuoy } from 'lucide-react';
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
    <header className="relative z-50 w-full bg-transparent border-b border-white/[0.06]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
        {/* Brand Wordmark */}
        <Link
          to="/"
          className="flex items-center gap-2 sm:gap-2.5 font-pixel text-base sm:text-xl md:text-2xl tracking-tight text-white select-none group shrink-0"
          aria-label="IPL Auction Home"
        >
          <img
            src="/favicon.svg"
            alt="IPL Auction Emblem"
            width="28"
            height="28"
            className="w-6 h-6 sm:w-7 sm:h-7 object-contain drop-shadow-[0_2px_8px_rgba(212,175,55,0.45)] group-hover:rotate-12 transition-transform duration-300 shrink-0"
          />
          <span>IPL Auction</span>
        </Link>

        {/* Primary Desktop Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-1 rounded-full bg-white/[0.03] border border-white/10 px-1.5 py-1 backdrop-blur-md"
        >
          {NAV_ITEMS.map(({ to, label, icon }) => {
            const Icon = icon;
            const active =
              to === '/' ? location.pathname === '/' : location.pathname.startsWith(to);
            return (
              <Link
                key={to}
                to={to}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                  active
                    ? 'bg-white text-black shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Icon size={13} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Mobile Quick Links */}
          <Link
            to="/players"
            className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-semibold text-slate-200 hover:text-white transition-colors"
            title="Browse Players Pool"
          >
            <Users size={13} />
            <span>Players</span>
          </Link>

          {/* Dark / Light Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-amber-300 transition-all cursor-pointer active:scale-95"
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} className="text-slate-700" />}
          </button>

          {user && (
            <button
              type="button"
              onClick={logout}
              title={`Signed in as ${user.displayName || user.email || 'Manager'} — Sign out`}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.05] hover:bg-red-500/15 border border-white/10 hover:border-red-500/30 text-[11px] font-semibold text-slate-300 hover:text-red-300 transition-all cursor-pointer"
            >
              <span className="max-w-[90px] truncate">{user.displayName || 'Manager'}</span>
              <LogOut size={12} />
            </button>
          )}

          <GithubStarButton />
        </div>
      </div>
    </header>
  );
};

export default Navbar;
