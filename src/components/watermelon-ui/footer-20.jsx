import React from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Download, Globe } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { isUserAdmin } from '../../lib/adminAuth';
import { openCookiePreferences } from '../../lib/cookieConsent';

const staggerContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.04,
    },
  },
};

const riseItem = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', duration: 0.5, bounce: 0 },
  },
};

const giantTextVariant = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', duration: 0.7, bounce: 0 },
  },
};

export default function Footer20() {
  const currentYear = new Date().getFullYear();
  const { user } = useAuth();
  const isAdmin = Boolean(
    user?.roles?.includes('admin') ||
      user?.roles?.includes('moderator') ||
      isUserAdmin(user, import.meta.env.VITE_ADMIN_EMAIL)
  );
  const shouldReduceMotion = useReducedMotion();

  const containerProps = shouldReduceMotion
    ? {}
    : {
        variants: staggerContainer,
        initial: 'hidden',
        whileInView: 'visible',
        viewport: { once: true, amount: 0.12 },
      };

  const itemProps = shouldReduceMotion ? {} : { variants: riseItem };
  const textProps = shouldReduceMotion ? {} : { variants: giantTextVariant };

  return (
    <motion.footer
      {...containerProps}
      className="relative w-full bg-white/70 dark:bg-[#080B14]/72 backdrop-blur-xl text-slate-600 dark:text-slate-400 font-sans overflow-hidden flex flex-col justify-between border-t border-slate-900/10 dark:border-white/10 shadow-[0_-12px_40px_rgba(15,23,42,0.08)] dark:shadow-[0_-12px_40px_rgba(0,0,0,0.45)] mt-20 sm:mt-32 z-10"
    >
      {/* Main content wrapper with dashed borders */}
      <div className="relative z-10 max-w-7xl w-full mx-auto px-6 md:px-12 lg:px-16 pt-16 md:pt-24 flex flex-col">
        {/* Top Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 mb-12 md:mb-16">
          {/* Left Column (Brand info) */}
          <motion.div
            {...itemProps}
            className="lg:col-span-5 xl:col-span-4 flex flex-col gap-5 md:gap-6"
          >
            <Link
              to="/"
              className="inline-flex items-center gap-2 font-pixel text-xl sm:text-2xl text-white select-none tracking-tight w-fit"
            >
              IPL Auction
            </Link>

            {/* Description */}
            <p className="text-[14px] leading-relaxed text-gray-400 max-w-sm">
              Real-time multi-platform cricket auction simulator across Web, Android, and iOS. Host live IPL auctions with friends, manage squad budgets, and build championship rosters.
            </p>

            {/* Creator / Craft Attribution */}
            <div className="pt-2 space-y-1">
              <p className="text-xs font-semibold text-gray-300">
                Created &amp; developed by{' '}
                <Link to="/about" className="text-white underline underline-offset-2 hover:text-amber-300 transition-colors">
                  Vangimalla Roopeswara Sai Reddy
                </Link>
              </p>
              <p className="text-[11px] text-gray-400">
                Amrita Vishwa Vidyapeetham, Chennai • B.Tech CSE (Graduation Year: 2028)
              </p>
              <p className="text-[11px] text-gray-400">
                Full-Stack Web and Mobile Application
              </p>
              <p className="text-[11px] text-gray-400 uppercase tracking-wider pt-1">
                © {currentYear} IPL Auction • Apache-2.0 License
              </p>
            </div>
          </motion.div>

          {/* Right Columns (Links Grid) */}
          <div className="lg:col-span-7 xl:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-8 md:gap-10">
            {/* Navigation Column */}
            <motion.div {...itemProps} className="flex flex-col gap-4">
              <span className="text-xs font-black uppercase tracking-[0.2em] text-white">
                Platform
              </span>
              <ul className="flex flex-col gap-2.5">
                <li>
                  <Link
                    to="/"
                    className="text-[14px] text-gray-400 hover:text-white transition-colors"
                  >
                    Home
                  </Link>
                </li>
                <li>
                  <Link
                    to="/players"
                    className="text-[14px] text-gray-400 hover:text-white transition-colors"
                  >
                    Players Pool
                  </Link>
                </li>
                <li>
                  <Link
                    to="/guide"
                    className="text-[14px] text-gray-400 hover:text-white transition-colors"
                  >
                    Game Guide
                  </Link>
                </li>
                <li>
                  <Link
                    to="/about"
                    className="text-[14px] text-gray-400 hover:text-white transition-colors"
                  >
                    About Us
                  </Link>
                </li>
                <li>
                  <Link
                    to="/profile"
                    className="text-[14px] text-gray-400 hover:text-white transition-colors"
                  >
                    Manager Profile
                  </Link>
                </li>
                <li>
                  <Link
                    to="/support"
                    className="text-[14px] text-gray-400 hover:text-white transition-colors"
                  >
                    Contact &amp; Support
                  </Link>
                </li>
                {isAdmin && (
                  <li>
                    <Link
                      to="/admin"
                      className="text-[14px]  text-gray-400 hover:text-white font-semibold transition-colors"
                    >
                      Admin Dashboard
                    </Link>
                  </li>
                )}
              </ul>
            </motion.div>

            {/* Legal Column */}
            <motion.div {...itemProps} className="flex flex-col gap-4">
              <span className="text-xs font-black uppercase tracking-[0.2em] text-white">
                Legal
              </span>
              <ul className="flex flex-col gap-2.5">
                <li>
                  <Link
                    to="/terms"
                    className="text-[14px] text-gray-400 hover:text-white transition-colors"
                  >
                    Terms & Conditions
                  </Link>
                </li>
                <li>
                  <Link
                    to="/privacy"
                    className="text-[14px] text-gray-400 hover:text-white transition-colors"
                  >
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link
                    to="/cookie-policy"
                    className="text-[14px] text-gray-400 hover:text-white transition-colors"
                  >
                    Cookie Policy
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={openCookiePreferences}
                    className="text-[14px] text-gray-400 hover:text-white transition-colors text-left cursor-pointer"
                  >
                    Cookie Preferences
                  </button>
                </li>
                <li>
                  <Link
                    to="/credits"
                    className="text-[14px] text-gray-400 hover:text-white transition-colors"
                  >
                    Photo Credits
                  </Link>
                </li>
              </ul>
            </motion.div>

            {/* Connect Column */}
            <motion.div {...itemProps} className="flex flex-col gap-4 col-span-2 sm:col-span-1">
              <span className="text-xs font-black uppercase tracking-[0.2em] text-white">
                Connect
              </span>
              <ul className="flex flex-col gap-2.5">
                <li>
                  <a
                    href={import.meta.env.VITE_GITHUB_REPO ? (import.meta.env.VITE_GITHUB_REPO.startsWith('http') ? import.meta.env.VITE_GITHUB_REPO : `https://github.com/${import.meta.env.VITE_GITHUB_REPO}`) : 'https://github.com/vangimallaroopeswarasaireddy/ipl-auction'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[14px] text-gray-400 hover:text-white transition-colors group/git"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      className="fill-current shrink-0"
                    >
                      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.22-1.552 3.32-1.23 3.32-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                    </svg>
                    <span>GitHub Repository</span>
                    <ArrowUpRight
                      size={12}
                      className="group-hover/git:translate-x-0.5 group-hover/git:-translate-y-0.5 transition-transform"
                    />
                  </a>
                </li>
                <li>
                  <Link
                    to="/about"
                    className="inline-flex items-center gap-1.5 text-[14px] text-gray-400 hover:text-white transition-colors group/dev"
                  >
                    <Globe size={15} className="shrink-0" />
                    <span>Developer Profile</span>
                    <ArrowUpRight
                      size={12}
                      className="group-hover/dev:translate-x-0.5 group-hover/dev:-translate-y-0.5 transition-transform"
                    />
                  </Link>
                </li>
                <li>
                  <a
                    href="https://expo.dev/artifacts/eas/9v27NXTuHws3xbu9h7_wTHBV90YAR7AvZg7cqqGu_9Q.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[14px] text-sky-600 dark:text-[#00D4FF] hover:underline font-medium transition-colors group/apk"
                  >
                    <Download size={15} className="shrink-0" />
                    <span>Download Android APK</span>
                    <ArrowUpRight
                      size={12}
                      className="group-hover/apk:translate-x-0.5 group-hover/apk:-translate-y-0.5 transition-transform"
                    />
                  </a>
                </li>
              </ul>
            </motion.div>
          </div>
        </div>

        {/* Non-Affiliation Legal Disclaimer */}
        <motion.div
          {...itemProps}
          className="pt-6 pb-8 border-t border-white/[0.06] text-xs text-gray-400 leading-relaxed max-w-4xl space-y-2"
        >
          <p>
            <strong className="text-gray-200 font-medium">Disclaimer:</strong> IPL Auction is an independent, fan-made tactical cricket simulation game developed strictly for educational and portfolio purposes. It is not affiliated with, endorsed by, sponsored by, or associated with the Board of Control for Cricket in India (BCCI), the Indian Premier League (IPL), or any participating franchise. All team names, logos, player names, and associated trademarks remain the sole intellectual property of their respective rights holders.
          </p>
          <p className="text-[11px] text-gray-400">
            Licensed under the Apache License 2.0. Originally based on CrickAuction by Shaurya Upadhyay; customized, rebranded, and expanded by Vangimalla Roopeswara Sai Reddy.
          </p>
        </motion.div>

        {/* Giant Watermark Text SVG */}
        <motion.div
          {...textProps}
          className="w-full flex justify-center md:mt-auto pb-0 select-none overflow-hidden"
        >
          <svg
            className="w-full h-auto select-none transition-colors duration-300"
            viewBox="0 32 1100 80"
            preserveAspectRatio="xMidYMid meet"
            aria-label="IPL AUCTION"
          >
            <defs>
              <linearGradient
                id="ipl-auction-watermark-gradient"
                x1="0%"
                y1="0%"
                x2="0%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#454b59" stopOpacity="0.4" />
                <stop offset="30%" stopColor="#2e333e" stopOpacity="0.25" />
                <stop offset="65%" stopColor="#1a1d24" stopOpacity="0.15" />
                <stop offset="100%" stopColor="#0c0e13" stopOpacity="0.04" />
              </linearGradient>
            </defs>
            <text
              x="0"
              y="130"
              dominantBaseline="alphabetic"
              textAnchor="start"
              textLength="100%"
              lengthAdjust="spacing"
              fill="url(#ipl-auction-watermark-gradient)"
              className="font-pixel font-black tracking-tighter"
              fontSize="135"
            >
              IPL AUCTION
            </text>
          </svg>
        </motion.div>
      </div>
    </motion.footer>
  );
}

