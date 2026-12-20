import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Home, ChevronRight } from 'lucide-react';
import Footer from '../components/Footer';
import PageBackground from '../components/PageBackground';
import useDocumentTitle from '../hooks/useDocumentTitle';

const PrivacyPolicy = () => {
  useDocumentTitle('Privacy Policy | IPL Auction', 'Privacy Policy for IPL Auction.');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const [activeSection, setActiveSection] = useState('info-collect');

  const sections = useMemo(() => [
    { id: 'info-collect', label: '1. Information we collect' },
    { id: 'how-use', label: '2. How we use information' },
    { id: 'auth', label: '3. Authentication' },
    { id: 'auction-data', label: '4. Auction and room data' },
    { id: 'analytics', label: '5. Analytics and diagnostics' },
    { id: 'storage', label: '6. Data storage and retention' },
    { id: 'third-party', label: '7. Third-party services' },
    { id: 'choices', label: '8. Your choices' },
    { id: 'children', label: '9. Children\'s privacy' },
    { id: 'changes', label: '10. Changes to this policy' },
    { id: 'contact', label: '11. Contact' },
  ], []);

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
      if ((window.innerHeight + window.scrollY) >= document.body.offsetHeight - 10) {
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

  return (
    <div className="relative min-h-screen bg-transparent text-[#E5E5E5] font-sans selection:bg-white/20 selection:text-white flex flex-col">
      <PageBackground showArt={false} />
      {/* Header */}
      <header className="sticky top-0 z-50 bg-black/70 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-medium tracking-wide">
          <Link to="/" className="text-gray-400 hover:text-white transition-colors flex items-center gap-1.5">
            <Home size={14} />
            <span>Home</span>
          </Link>
          <ChevronRight size={14} className="text-gray-400" aria-hidden="true" />
          <span className="text-gray-400">Legal</span>
          <ChevronRight size={14} className="text-gray-400" aria-hidden="true" />
          <span className="text-white">Privacy Policy</span>
        </div>
      </header>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 flex flex-col lg:flex-row gap-8 lg:gap-24 items-start w-full flex-1">
        {/* Left TOC - sticky on desktop, hidden on mobile */}
        <aside className="hidden lg:block w-64 shrink-0 sticky top-28">
          <h3 className="text-white font-semibold text-sm mb-4">On this page</h3>
          <nav className="flex flex-col gap-2.5 border-l border-white/10">
            {sections.map((s) => (
              <button
                key={s.id}
                onClick={() => scrollTo(s.id)}
                className={`text-sm text-left pl-4 -ml-[1px] border-l ${activeSection === s.id ? 'border-slate-400/70 text-white' : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-white/30'} transition-colors`}
              >
                {s.label}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Content */}
        <main id="main-content" className="flex-1 max-w-3xl w-full pb-16 sm:pb-20">
          <details className="lg:hidden mb-6 border border-white/10 rounded-md p-4 bg-white/[0.01]">
            <summary className="cursor-pointer text-sm font-medium text-white">On this page</summary>
            <nav className="flex flex-col gap-2 mt-3 border-l border-white/10">
              {sections.map((s) => (
                <button
                  key={s.id}
                  onClick={() => scrollTo(s.id)}
                  className={`text-sm text-left pl-3 -ml-[1px] border-l ${activeSection === s.id ? 'border-slate-400/70 text-white' : 'border-transparent text-gray-400'} transition-colors`}
                >
                  {s.label}
                </button>
              ))}
            </nav>
          </details>

          <div className="mb-8 sm:mb-12 border-b border-white/10 pb-6 sm:pb-8">
            <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-4">Privacy Policy</h1>
            <p className="text-sm text-gray-400 mb-4">Last updated: December 19, 2026</p>
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-lg px-3.5 py-2.5 mb-6 leading-relaxed">
              Status: Working draft prepared for transparency and operator review. This document is not final legal advice; verify jurisdiction-specific obligations before public launch.
            </p>
            <p className="text-base text-[#E5E5E5] leading-relaxed">
              This policy explains what information IPL Auction collects, how it is used, and which third-party services are involved across Web, Android, and iOS. We aim to collect only the minimal data necessary to provide a real-time multiplayer auction experience.
            </p>
          </div>

          <div className="space-y-8 sm:space-y-12">
            <section id="info-collect" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">1. Information we collect</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>When you use IPL Auction, we collect the following information:</p>
                <ul className="list-disc pl-5 space-y-2 text-gray-400">
                  <li><strong className="text-gray-200">Account information:</strong> If you sign in with Google or email/password, we collect your display name, email address, and profile picture URL (when available).</li>
                  <li><strong className="text-gray-200">Auction data:</strong> We store the state of the auction rooms you create or join, including team configurations, bids, and chat messages.</li>
                  <li><strong className="text-gray-200">Device & network information:</strong> We collect non-personally identifiable device specifications (browser type, screen resolution, operating system) and IP addresses for edge security, rate limiting, and ad fraud prevention.</li>
                </ul>
              </div>
            </section>

            <section id="how-use" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">2. How we use information</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>We use the information we collect to:</p>
                <ul className="list-disc pl-5 space-y-2 text-gray-400">
                  <li>Synchronize state across connected clients in real-time.</li>
                  <li>Maintain user sessions and authentication.</li>
                  <li>Identify and troubleshoot bugs or performance issues.</li>
                  <li>Improve the overall user experience and stability of the platform.</li>
                </ul>
              </div>
            </section>

            <section id="auth" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">3. Authentication</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>
                  We authenticate accounts through our independent backend authentication service using Google Sign-In (server-side verified ID tokens via <code>google-auth-library</code>), Email/Password where enabled on the API (salted <code>scrypt</code> password hashing), and temporary Guest sessions backed by signed short-lived JWT access tokens and rotating refresh tokens. We never store plaintext passwords.
                </p>
              </div>
            </section>

            <section id="auction-data" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">4. Auction and room data</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>
                  Auction rooms, bids, purses, finalized squads, and chat logs are stored inside our dedicated PostgreSQL database so managers across Web, Android, and iOS share authoritative auction history and can resume live sessions reliably.
                </p>
              </div>
            </section>

            <section id="analytics" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">5. Analytics and diagnostics</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>
                  We maintain server audit logs and request health telemetry on our own backend solely for operational security, rate-limit protection, and reliability debugging. We never sell user data.
                </p>
              </div>
            </section>

            <section id="storage" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">6. Data storage and retention</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>
                  Account profiles, submitted feedback, and auction records are stored in PostgreSQL under the platform owner&apos;s administrative control until deleted. There is currently no fixed automatic purge window beyond token expiration (short-lived access tokens, refresh tokens expiring after configured days, and 15-minute password-reset codes) and manual/admin maintenance.
                </p>
                <p>
                  When you delete your account from <strong>/profile</strong> or Mobile <strong>Profile &amp; Settings</strong>, your <code>users</code>, profile, role, refresh-token, password-reset-token, notification, and push-token rows are deleted immediately inside a transaction, and links/names on <code>feedbacks</code>, <code>auction_participants</code>, <code>bids</code>, <code>auction_messages</code>, and <code>audit_logs</code> are anonymized. Hosted auction rooms are preserved with <code>host_user_id</code> and <code>created_by_user_id</code> set to <code>NULL</code> and <code>host_name</code> anonymized to <code>Deleted User</code> so other participants&apos; squads and results remain intact (and active/paused rooms immediately allow an online participant to claim acting host).
                </p>
                <p>
                  Session preferences, theme selection, and device-local Solo vs AI Bot auctions are stored locally in your browser&apos;s <code>localStorage</code> or mobile app storage, which you can clear at any time. See our <Link to="/cookie-policy" className="text-blue-400 hover:text-blue-300 transition-colors underline">Cookie Policy</Link> for exact storage keys and consent controls.
                </p>
              </div>
            </section>

            <section id="third-party" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">7. Third-party services &amp; external APIs</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>IPL Auction operates on self-managed Node.js and PostgreSQL infrastructure, with the following external integrations (optional items load only when configured):</p>
                <ul className="list-disc pl-5 space-y-2 text-gray-300">
                  <li><strong>PostgreSQL &amp; Node.js Backend:</strong> Self-controlled REST API, WebSocket real-time hub, and relational database persistence.</li>
                  <li><strong>Google Sign-In (<code>accounts.google.com</code>):</strong> Loaded on login views to verify Google ID tokens on the backend via <code>google-auth-library</code>.</li>
                  <li><strong>Google Fonts (<code>fonts.googleapis.com</code>):</strong> Loads open-source interface fonts (<code>Inter</code>, <code>Geist Pixel</code>).</li>
                  <li><strong>Wikimedia Commons (<code>commons.wikimedia.org</code>):</strong> Serves Creative Commons cricketer portraits (with local initials SVG fallback if unreachable).</li>
                  <li><strong>GitHub API (<code>api.github.com</code>):</strong> Fetches public repository star count for the navbar link.</li>
                  <li><strong>Giphy API (<code>api.giphy.com</code>, optional):</strong> Used for room chat GIF search only when <code>VITE_GIPHY_API_KEY</code> is configured.</li>
                  <li><strong>Cloudflare Web Analytics &amp; Google AdSense (optional, consent-gated):</strong> Loaded only when operator env vars are configured <em>and</em> you select <strong>Accept</strong> in the Cookie &amp; Privacy banner.</li>
                  <li><strong>Expo / APNs / FCM Push Relay (mobile, opt-in):</strong> Delivers live room start and outbid alerts when mobile push notifications are enabled.</li>
                </ul>
              </div>
            </section>

            <section id="choices" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">8. Your choices</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>
                  You can permanently delete your IPL Auction account and associated personal profile data directly from the Danger Zone inside your <Link to="/profile" className="text-blue-400 hover:text-blue-300 transition-colors underline">Manager Profile</Link>, or by submitting a deletion request via our <Link to="/support" className="text-blue-400 hover:text-blue-300 transition-colors underline">Support page</Link>. You can also revoke IPL Auction&apos;s access to your Google account via your Google Account permissions dashboard.
                </p>
                <p>
                  To manage personalized advertising preferences or opt out of interest-based ads served by Google and its advertising partners, visit <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 transition-colors underline">Google Ads Settings</a>.
                </p>
              </div>
            </section>

            <section id="children" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">9. Children's privacy</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>
                  IPL Auction is not directed at children under the age of 13. We do not knowingly collect personal information from children. If we become aware that we have collected personal data from a child under 13, we will take steps to delete that information.
                </p>
              </div>
            </section>

            <section id="changes" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">10. Changes to this policy</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>
                  We may update this Privacy Policy from time to time. We will notify you of any significant changes by posting the new policy on this page and updating the "Last updated" date at the top.
                </p>
              </div>
            </section>

            <section id="contact" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-4">11. Contact</h2>
              <div className="space-y-4 text-[#E5E5E5] text-base leading-relaxed">
                <p>
                  If you have questions about this Privacy Policy or how we handle your data, please contact the engineering team at:
                </p>
                <p>
                  <a href={`mailto:${import.meta.env.VITE_CONTACT_EMAIL || 'contact@iplauctionlive.com'}`} className="text-blue-400 hover:text-blue-300 transition-colors">{import.meta.env.VITE_CONTACT_EMAIL || 'contact@iplauctionlive.com'}</a>
                </p>
              </div>
            </section>
          </div>
        </main>
      </div>

      <Footer />
    </div>
  );
};

export default PrivacyPolicy;
