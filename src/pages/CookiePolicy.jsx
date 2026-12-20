import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Home, ChevronRight, Cookie } from 'lucide-react';
import Footer from '../components/Footer';
import PageBackground from '../components/PageBackground';
import useDocumentTitle from '../hooks/useDocumentTitle';
import { openCookiePreferences } from '../lib/cookieConsent';
import { useCookieConsent } from '../hooks/useCookieConsent';

const CookiePolicy = () => {
  useDocumentTitle(
    'Cookie Policy | IPL Auction',
    'How IPL Auction uses essential local storage, optional analytics, and consent preferences across Web, Android, and iOS.'
  );

  const consent = useCookieConsent();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const [activeSection, setActiveSection] = useState('overview');

  const sections = useMemo(
    () => [
      { id: 'overview', label: '1. Overview' },
      { id: 'storage-keys', label: '2. Storage & cookie categories' },
      { id: 'optional-services', label: '3. Optional analytics & ads' },
      { id: 'manage-preferences', label: '4. Managing your preferences' },
      { id: 'contact', label: '5. Contact' },
    ],
    []
  );

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        });
      },
      { rootMargin: '-20% 0px -70% 0px' }
    );

    sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });

    const handleScroll = () => {
      if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 10) {
        setActiveSection(sections[sections.length - 1].id);
      }
    };
    window.addEventListener('scroll', handleScroll);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', handleScroll);
    };
  }, [sections]);

  const scrollTo = (id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
      setActiveSection(id);
    }
  };

  const contactEmail = import.meta.env.VITE_CONTACT_EMAIL || 'contact@iplauctionlive.com';
  const consentLabel =
    consent === 'accepted'
      ? 'Optional cookies accepted'
      : consent === 'declined'
      ? 'Optional cookies declined'
      : 'No preference saved yet';

  return (
    <div className="relative min-h-screen bg-transparent text-[#E5E5E5] font-sans selection:bg-white/20 selection:text-white flex flex-col">
      <PageBackground showArt={false} />

      <header className="sticky top-0 z-50 bg-black/70 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-medium tracking-wide">
          <Link to="/" className="text-gray-400 hover:text-white transition-colors flex items-center gap-1.5">
            <Home size={14} />
            <span>Home</span>
          </Link>
          <ChevronRight size={14} className="text-gray-400" aria-hidden="true" />
          <span className="text-gray-400">Legal</span>
          <ChevronRight size={14} className="text-gray-400" aria-hidden="true" />
          <span className="text-white">Cookie Policy</span>
        </div>
      </header>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 flex flex-col lg:flex-row gap-8 lg:gap-24 items-start w-full flex-1">
        <aside className="hidden lg:block w-64 shrink-0 sticky top-28">
          <h3 className="text-white font-semibold text-sm mb-4">On this page</h3>
          <nav aria-label="Cookie policy sections" className="flex flex-col gap-2.5 border-l border-white/10">
            {sections.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => scrollTo(s.id)}
                className={`text-sm text-left pl-4 -ml-[1px] border-l ${
                  activeSection === s.id
                    ? 'border-slate-400/70 text-white'
                    : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-white/30'
                } transition-colors cursor-pointer`}
              >
                {s.label}
              </button>
            ))}
          </nav>
        </aside>

        <main id="main-content" className="flex-1 max-w-3xl w-full pb-16 sm:pb-20">
          <details className="lg:hidden mb-6 border border-white/10 rounded-md p-4 bg-white/[0.01]">
            <summary className="cursor-pointer text-sm font-medium text-white">On this page</summary>
            <nav aria-label="Cookie policy sections" className="flex flex-col gap-2 mt-3 border-l border-white/10">
              {sections.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => scrollTo(s.id)}
                  className={`text-sm text-left pl-3 -ml-[1px] border-l ${
                    activeSection === s.id
                      ? 'border-slate-400/70 text-white'
                      : 'border-transparent text-gray-400'
                  } transition-colors cursor-pointer`}
                >
                  {s.label}
                </button>
              ))}
            </nav>
          </details>

          <div className="mb-8 sm:mb-12 border-b border-white/10 pb-6 sm:pb-8">
            <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-4">Cookie Policy</h1>
            <p className="text-sm text-gray-400 mb-4">Last updated: December 19, 2026</p>
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-lg px-3.5 py-2.5 mb-6 leading-relaxed">
              Status: Working draft prepared for transparency and operator review. This document is not final legal advice.
            </p>
            <p className="text-base text-[#E5E5E5] leading-relaxed">
              IPL Auction prioritizes minimal local browser and device storage over cross-site tracking. This policy explains which storage keys are required to run auctions and how optional analytics and advertising are gated by your consent choice.
            </p>
          </div>

          <div className="space-y-8 sm:space-y-12">
            <section id="overview" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">1. Overview</h2>
              <p className="text-base text-[#E5E5E5] leading-relaxed">
                Essential local storage stays active so authentication sessions, theme settings, and offline Solo vs AI Bot saves work reliably. Optional third-party analytics and advertising scripts are loaded only after you choose <strong>Accept</strong> in the Cookie &amp; Privacy banner.
              </p>
            </section>

            <section id="storage-keys" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">2. Storage &amp; cookie categories</h2>
              <p className="sm:hidden text-[11px] text-gray-400 mb-2">
                Swipe table horizontally to view all columns →
              </p>
              <div className="overflow-x-auto custom-scrollbar border border-white/10 rounded-xl">
                <table className="w-full text-left text-xs sm:text-sm text-gray-300">
                  <thead className="bg-white/5 border-b border-white/10 text-white uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="py-3 px-4">Key / Mechanism</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Purpose</th>
                      <th className="py-3 px-4">Platform</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    <tr>
                      <td className="py-3 px-4 font-mono text-xs text-white">
                        ipl_auction_access_token, ipl_auction_refresh_token, ipl_auction_auth_user
                      </td>
                      <td className="py-3 px-4 text-emerald-300 font-medium">Strictly Necessary</td>
                      <td className="py-3 px-4 text-gray-300">
                        Maintains your signed-in session and rotates short-lived JWT tokens.
                      </td>
                      <td className="py-3 px-4 text-gray-400">Web (localStorage)</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-mono text-xs text-white">
                        ipl_auction_mobile_* (SecureStore)
                      </td>
                      <td className="py-3 px-4 text-emerald-300 font-medium">Strictly Necessary</td>
                      <td className="py-3 px-4 text-gray-300">
                        Encrypted Keychain/Keystore storage for mobile auth tokens.
                      </td>
                      <td className="py-3 px-4 text-gray-400">Android &amp; iOS</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-mono text-xs text-white">
                        cookie_consent_status
                      </td>
                      <td className="py-3 px-4 text-emerald-300 font-medium">Strictly Necessary</td>
                      <td className="py-3 px-4 text-gray-300">
                        Remembers whether you accepted or declined optional analytics and ads.
                      </td>
                      <td className="py-3 px-4 text-gray-400">Web (localStorage)</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-mono text-xs text-white">
                        Theme, onboarding, &amp; offline Solo saves
                      </td>
                      <td className="py-3 px-4 text-sky-300 font-medium">Functional</td>
                      <td className="py-3 px-4 text-gray-300">
                        Saves Dark/Light mode, dismissed quick-guide state, and local Solo auctions.
                      </td>
                      <td className="py-3 px-4 text-gray-400">Web &amp; Mobile</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section id="optional-services" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">3. Optional analytics &amp; ads</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>
                  Both services below are optional, disabled unless configured by the site operator via environment variables, and gated behind explicit consent (<code className="text-amber-200">cookie_consent_status === &quot;accepted&quot;</code>):
                </p>
                <ul className="list-disc pl-5 space-y-2 text-gray-300">
                  <li>
                    <strong className="text-white">Cloudflare Web Analytics:</strong> Loaded on production hosts only when configured with <code className="text-gray-200">VITE_CF_ANALYTICS_TOKEN</code> and accepted.
                  </li>
                  <li>
                    <strong className="text-white">Google AdSense:</strong> Loaded only when configured with <code className="text-gray-200">VITE_ADSENSE_CLIENT_ID</code> and ad slot IDs, and accepted. You can also manage personalized ads at{' '}
                    <a
                      href="https://adssettings.google.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-400 hover:text-blue-300 underline"
                    >
                      Google Ads Settings
                    </a>
                    .
                  </li>
                </ul>
              </div>
            </section>

            <section id="manage-preferences" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">4. Managing your preferences</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>
                  Current browser choice: <strong className="text-white">{consentLabel}</strong>.
                </p>
                <button
                  type="button"
                  onClick={openCookiePreferences}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-200 text-black text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
                >
                  <Cookie size={15} />
                  <span>Manage Cookie Preferences</span>
                </button>
                <p className="text-sm text-gray-300">
                  If you previously accepted and switch to <strong>Decline</strong>, optional ad slots stop rendering immediately and no further analytics beacons are loaded. Reload the page to unload any third-party scripts that were already active in the current tab. You can also clear site storage anytime in your browser settings or review our{' '}
                  <Link to="/privacy" className="text-blue-400 hover:text-blue-300 underline">
                    Privacy Policy
                  </Link>
                  .
                </p>
              </div>
            </section>

            <section id="contact" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">5. Contact</h2>
              <p className="text-base text-[#E5E5E5] leading-relaxed">
                Questions about cookies or local storage can be sent to{' '}
                <a href={`mailto:${contactEmail}`} className="text-blue-400 hover:text-blue-300 underline">
                  {contactEmail}
                </a>
                .
              </p>
            </section>
          </div>
        </main>
      </div>

      <Footer />
    </div>
  );
};

export default CookiePolicy;
