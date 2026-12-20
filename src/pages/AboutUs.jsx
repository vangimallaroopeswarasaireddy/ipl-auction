import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Home,
  ChevronRight,
  ShieldCheck,
  Brain,
  Radio,
  Users,
  Award,
  ExternalLink,
  Code2,
  ArrowRight,
} from 'lucide-react';
import Footer from '../components/Footer';
import PageBackground from '../components/PageBackground';
import useDocumentTitle from '../hooks/useDocumentTitle';

const AboutUs = () => {
  useDocumentTitle(
    'About Us | IPL Auction — Multi-Platform Cricket Auction Simulator',
    'Learn about IPL Auction by Vangimalla Roopeswara Sai Reddy, our architecture across Web, Android, and iOS, and our simulation standards.'
  );

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const [activeSection, setActiveSection] = useState('mission');

  const sections = useMemo(() => [
    { id: 'mission', label: '1. Mission & Philosophy' },
    { id: 'architecture', label: '2. Simulation Architecture' },
    { id: 'roster-rules', label: '3. Purse & Roster Integrity' },
    { id: 'creator', label: '4. Creator & Standards' },
    { id: 'disclaimer', label: '5. Non-Affiliation Disclaimer' },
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
          <span className="text-gray-400">Resources</span>
          <ChevronRight size={14} className="text-gray-400" aria-hidden="true" />
          <span className="text-white">About Us</span>
        </div>
      </header>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 flex flex-col lg:flex-row gap-8 lg:gap-24 items-start w-full flex-1">
        {/* Left TOC */}
        <aside className="hidden lg:block w-64 shrink-0 sticky top-28">
          <h3 className="text-white font-semibold text-sm mb-4">On this page</h3>
          <nav className="flex flex-col gap-2.5 border-l border-white/10">
            {sections.map((s) => (
              <button
                key={s.id}
                onClick={() => scrollTo(s.id)}
                className={`text-sm text-left pl-4 -ml-[1px] border-l ${
                  activeSection === s.id
                    ? 'border-slate-400/70 text-white'
                    : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-white/30'
                } transition-colors`}
              >
                {s.label}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Content */}
        <main id="main-content" className="flex-1 max-w-3xl w-full pb-20">
          <div className="mb-8 sm:mb-12 border-b border-white/10 pb-6 sm:pb-8">
            <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-4">
              About IPL Auction
            </h1>
            <p className="text-sm text-gray-400 mb-6">Last updated: December 2026 • Platform Philosophy</p>
            <p className="text-base text-[#E5E5E5] leading-relaxed">
              IPL Auction is a multi-platform, real-time cricket auction simulation ecosystem built across Web, Android, and iOS to recreate the strategic tension, purse management, and live bidding dynamics of an IPL-style player auction.
            </p>
          </div>

          <details className="lg:hidden mb-8 border border-white/10 rounded-md p-4 bg-white/[0.01]">
            <summary className="cursor-pointer text-sm font-medium text-white">On this page</summary>
            <nav className="flex flex-col gap-2 mt-3 border-l border-white/10">
              {sections.map((s) => (
                <button
                  key={s.id}
                  onClick={() => scrollTo(s.id)}
                  className={`text-sm text-left pl-3 -ml-[1px] border-l ${
                    activeSection === s.id ? 'border-slate-400/70 text-white' : 'border-transparent text-gray-400'
                  } transition-colors`}
                >
                  {s.label}
                </button>
              ))}
            </nav>
          </details>

          <div className="space-y-12 sm:space-y-16">
            
            {/* 1. Mission & Philosophy */}
            <section id="mission" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-2">1. Mission & Philosophy</h2>
              <p className="text-sm text-gray-400 mb-6 leading-relaxed">
                Why IPL Auction was built and how it delivers an interactive cricket auction experience across devices.
              </p>

              <div className="border border-white/10 rounded-md p-5 sm:p-6 bg-white/[0.01] space-y-4">
                <p className="text-sm text-gray-300 leading-relaxed font-normal">
                  Every season, millions of cricket fans follow team owners and scouts at the IPL auction table. While match-day fantasy formats look only at match scores, championship teams are built in the auction room through purse discipline, role balance, overseas quota management, and calm bidding under time pressure.
                </p>
                <p className="text-sm text-gray-300 leading-relaxed font-normal">
                  IPL Auction lets users create teams, join shared live rooms from a browser, Android phone, or iPhone/iPad, or run solo offline simulations against tactical AI bot managers against one synchronized player database and rule engine.
                </p>
              </div>
            </section>

            {/* 2. Simulation Architecture */}
            <section id="architecture" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-2">2. Simulation Architecture</h2>
              <p className="text-sm text-gray-400 mb-6 leading-relaxed">
                Under the hood: multi-server realtime state distribution, sub-second bid resolution, and AI valuation mechanics.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-white/10 rounded-md p-5 bg-white/[0.01]">
                  <div className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/10 text-slate-300 flex items-center justify-center mb-3">
                    <Brain size={16} />
                  </div>
                  <h3 className="text-sm font-semibold text-white mb-1.5">Autonomous AI Valuation</h3>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    Bots evaluate base prices, role multipliers, squad balance, and available purse capacity. AI franchises emulate human tension with dynamic hesitation and clutch bidding.
                  </p>
                </div>

                <div className="border border-white/10 rounded-md p-5 bg-white/[0.01]">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center mb-3">
                    <Radio size={16} />
                  </div>
                  <h3 className="text-sm font-semibold text-white mb-1.5">Independent Backend Architecture</h3>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    State synchronization runs on an owned Node.js REST &amp; WebSocket server backed by PostgreSQL transactions so Web, Android, and iOS share one authoritative source of truth.
                  </p>
                </div>

                <div className="border border-white/10 rounded-md p-5 bg-white/[0.01]">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mb-3">
                    <ShieldCheck size={16} />
                  </div>
                  <h3 className="text-sm font-semibold text-white mb-1.5">Deterministic Clock Offsets</h3>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    Time drift calibration guarantees that all 10 participants observe identical countdown tick intervals, preventing ping advantages on paddle raises.
                  </p>
                </div>

                <div className="border border-white/10 rounded-md p-5 bg-white/[0.01]">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mb-3">
                    <Users size={16} />
                  </div>
                  <h3 className="text-sm font-semibold text-white mb-1.5">Optimistic UI Reconciliation</h3>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    Immediate visual feedback on local paddle clicks with background authoritative confirmation ensures smooth gameplay even over variable mobile connections.
                  </p>
                </div>
              </div>
            </section>

            {/* 3. Roster & Purse Accuracy */}
            <section id="roster-rules" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-2">3. Purse & Roster Integrity</h2>
              <p className="text-sm text-gray-400 mb-6 leading-relaxed">
                Modeled closely on real-world T20 franchise auction rules.
              </p>

              <div className="border border-white/10 rounded-md p-5 bg-white/[0.01]">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="p-3 rounded bg-white/[0.02] border border-white/5">
                    <span className="font-mono text-[10px] text-gray-400 uppercase block mb-1">Salary Cap</span>
                    <span className="text-sm font-bold text-white block">₹120–130 Cr</span>
                    <span className="text-gray-400 text-[11px] mt-1 block">₹130 Cr Mini • ₹100 Cr Legends • ₹90 Cr / ₹60 Cr Sprints</span>
                  </div>

                  <div className="p-3 rounded bg-white/[0.02] border border-white/5">
                    <span className="font-mono text-[10px] text-gray-400 uppercase block mb-1">Squad Range</span>
                    <span className="text-sm font-bold text-white block">15 – 25 Players</span>
                    <span className="text-gray-400 text-[11px] mt-1 block">Hard ceiling of 8 overseas acquisitions in full formats</span>
                  </div>

                  <div className="p-3 rounded bg-white/[0.02] border border-white/5">
                    <span className="font-mono text-[10px] text-gray-400 uppercase block mb-1">Paddle Increments</span>
                    <span className="text-sm font-bold text-white block">+₹20L / +₹25L</span>
                    <span className="text-gray-400 text-[11px] mt-1 block">Dynamic tier upgrade once past ₹5.00 Cr</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 4. Creator & Standards */}
            <section id="creator" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-2">4. Creator & Standards</h2>
              <p className="text-sm text-gray-400 mb-6 leading-relaxed">
                The developer and engineering philosophy behind the project.
              </p>

              <div className="border border-white/10 rounded-md p-5 sm:p-6 bg-white/[0.01] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-amber-300 uppercase tracking-wider mb-2">
                    <Code2 size={14} />
                    <span>Creator &amp; Developer • Project Owner</span>
                  </div>
                  <h3 className="text-xl font-bold text-white mb-1">
                    Vangimalla Roopeswara Sai Reddy
                  </h3>
                  <p className="text-xs font-medium text-blue-300 mb-1">
                    B.Tech Computer Science and Engineering (Graduation Year: 2028) • Amrita Vishwa Vidyapeetham, Chennai
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
                    Full-Stack Web and Mobile Application
                  </p>
                  <div className="text-xs sm:text-sm text-gray-300 leading-relaxed font-normal max-w-xl space-y-2">
                    <p>
                      Welcome to my IPL Auction platform! I&apos;m a Computer Science and Engineering student passionate about cricket, software development, and building interactive applications.
                    </p>
                    <p>
                      This platform is designed to deliver an engaging cricket auction experience—allowing users to create teams, participate in bidding, manage budgets, and experience an IPL-style auction across Web, Android, and iOS.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto shrink-0">
                  <Link
                    to="/players"
                    className="px-3.5 py-2 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white transition-all flex items-center justify-center gap-2"
                  >
                    <span>Explore Players</span>
                    <ArrowRight size={12} />
                  </Link>
                  <a
                    href={import.meta.env.VITE_GITHUB_REPO ? (import.meta.env.VITE_GITHUB_REPO.startsWith('http') ? import.meta.env.VITE_GITHUB_REPO : `https://github.com/${import.meta.env.VITE_GITHUB_REPO}`) : 'https://github.com/vangimallaroopeswarasaireddy/ipl-auction'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-md bg-slate-500/25 hover:bg-slate-500/35 border border-slate-400/30 text-xs font-semibold text-white transition-all flex items-center justify-center gap-2 shadow-[0_4px_12px_rgba(0,0,0,0.35)]"
                  >
                    <span>GitHub</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            </section>

            {/* 5. Non-Affiliation Disclaimer */}
            <section id="disclaimer" className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-white mb-2">5. Non-Affiliation Disclaimer &amp; Attribution</h2>
              <div className="border border-white/10 rounded-md p-5 bg-white/[0.01] text-xs text-gray-400 leading-relaxed space-y-2">
                <p>
                  IPL Auction is an independent fan-created simulation project developed strictly for educational and entertainment purposes. It is not affiliated with, endorsed by, or sponsored by the Board of Control for Cricket in India (BCCI), the Indian Premier League (IPL), or any participating franchise.
                </p>
                <p>
                  All franchise trademarks, team names, logos, player names, and associated likenesses remain the sole intellectual property of their respective rights holders.
                </p>
                <p className="text-gray-400 pt-1">
                  Open-source Apache 2.0 Attribution: Based on the original CrickAuction codebase by Shaurya Upadhyay, customized, rebranded, and expanded for multi-platform Web, Android, and iOS play by Vangimalla Roopeswara Sai Reddy.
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

export default AboutUs;
