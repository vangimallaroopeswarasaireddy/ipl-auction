import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Mail,
  LifeBuoy,
  Bug,
  ShieldAlert,
  Trash2,
  CheckCircle2,
  Send,
  ExternalLink,
  Loader2,
  BookOpen,
  Scale,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import PageBackground from '../components/PageBackground';
import { apiFetch } from '../lib/backendClient';
import { useAuth } from '../contexts/AuthContext';
import useDocumentTitle from '../hooks/useDocumentTitle';
import { DEVELOPER } from '../../shared/branding';

const SUPPORT_CATEGORIES = [
  { id: 'general', label: 'General Question / Account Help' },
  { id: 'bug', label: 'Bug Report / Auction Issue' },
  { id: 'feature', label: 'Feature Request' },
  { id: 'ui', label: 'UI / Accessibility / Image Takedown' },
];

export default function SupportPage() {
  useDocumentTitle(
    'Contact & Support | IPL Auction',
    'Get help with IPL Auction, report bugs, submit feature ideas, request content/photo review, or manage account deletion.'
  );

  const { user } = useAuth();
  const contactEmail = import.meta.env.VITE_CONTACT_EMAIL || DEVELOPER.contactEmail;

  const [category, setCategory] = useState('general');
  const [rating, setRating] = useState(5);
  const [email, setEmail] = useState(user?.email || '');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmittedId('');
    const cleanMsg = message.trim();
    if (cleanMsg.length < 5) {
      setError('Please describe your issue or message (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          category,
          rating: Number(rating) || 5,
          message: cleanMsg,
          ...(email.trim() ? { email: email.trim() } : {}),
          userName: user?.displayName || 'Support Visitor',
        }),
      });
      setSubmittedId(res?.id || 'recorded');
      setMessage('');
    } catch (err) {
      setError(err?.message || 'Unable to submit support message right now. Please email us directly.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-transparent text-[#E5E5E5] font-sans flex flex-col">
      <PageBackground showArt={false} />
      <Navbar />

      <main id="main-content" className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {/* Hero */}
        <section className="rounded-3xl bg-[#0c0d10]/90 border border-white/10 p-6 sm:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-300 text-[10px] font-black uppercase tracking-widest">
              <LifeBuoy size={12} />
              <span>Help Desk &amp; Platform Support</span>
            </div>
            <h1 className="font-pixel text-2xl sm:text-3xl text-white uppercase tracking-tight">
              Contact &amp; Support
            </h1>
            <p className="text-sm text-gray-300 leading-relaxed">
              Need help with live auction rooms, bug reports, security disclosures, copyright/photo attribution takedowns, or data &amp; account deletion? Reach the project maintainer directly or submit a ticket below.
            </p>
          </div>
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2 min-w-[250px]">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
              Maintainer Contact
            </p>
            <p className="text-sm font-bold text-white">{DEVELOPER.name}</p>
            <a
              href={`mailto:${contactEmail}`}
              className="inline-flex items-center gap-1.5 text-xs text-amber-300 hover:text-amber-200 underline"
            >
              <Mail size={13} />
              <span>{contactEmail}</span>
            </a>
            <div>
              <a
                href={`${DEVELOPER.githubUrl}/issues`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-blue-300 hover:text-blue-200 underline"
              >
                <ExternalLink size={12} />
                <span>GitHub Issues Tracker</span>
              </a>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Support Ticket Form */}
          <section className="lg:col-span-7 rounded-3xl bg-[#0c0d10]/90 border border-white/10 p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-2.5">
              <Bug size={18} className="text-amber-300" />
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                Submit Support Ticket / Feedback
              </h2>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="support-category"
                    className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5"
                  >
                    Topic / Category
                  </label>
                  <select
                    id="support-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-300/60"
                  >
                    {SUPPORT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="support-email"
                    className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5"
                  >
                    Reply Email (Optional)
                  </label>
                  <input
                    id="support-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-300/60"
                  />
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
                  Experience Rating
                </span>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        rating >= star
                          ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                          : 'bg-white/5 border-white/10 text-gray-400'
                      }`}
                    >
                      {star} ★
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="support-message"
                  className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1.5"
                >
                  Details (Include Room Code, Device / Browser, or Reproduction Steps)
                </label>
                <textarea
                  id="support-message"
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your question, bug report, security concern, or deletion/takedown request..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-300/60 resize-y"
                />
              </div>

              {error && <p className="text-xs text-red-400 font-semibold">{error}</p>}
              {submittedId && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
                  <CheckCircle2 size={15} />
                  <span>
                    Ticket recorded (ref: <span className="font-mono">{submittedId}</span>). Thank you for helping improve IPL Auction!
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-black hover:bg-amber-300 font-black text-xs uppercase tracking-widest cursor-pointer transition-colors disabled:opacity-60"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                <span>{submitting ? 'Submitting...' : 'Send Support Message'}</span>
              </button>
            </form>
          </section>

          {/* Self-Service & Policy Quick Actions */}
          <aside className="lg:col-span-5 space-y-5">
            <div className="rounded-3xl bg-[#0c0d10]/90 border border-white/10 p-6 space-y-3">
              <div className="flex items-center gap-2">
                <Trash2 size={17} className="text-rose-400" />
                <h2 className="text-sm font-black uppercase tracking-wider text-white">
                  Account &amp; Data Deletion
                </h2>
              </div>
              <p className="text-xs text-gray-300 leading-relaxed">
                Signed-in users can permanently delete their account immediately from the Danger Zone card on the Profile page. Deletion revokes active tokens, removes notification tokens, and scrubs personal profile fields.
              </p>
              <Link
                to="/profile"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-300 hover:text-rose-200 underline"
              >
                Go to Manager Profile →
              </Link>
            </div>

            <div className="rounded-3xl bg-[#0c0d10]/90 border border-white/10 p-6 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldAlert size={17} className="text-amber-300" />
                <h2 className="text-sm font-black uppercase tracking-wider text-white">
                  Security &amp; Takedown Notice
                </h2>
              </div>
              <p className="text-xs text-gray-300 leading-relaxed">
                Please report suspected security vulnerabilities privately via{' '}
                <a href={`mailto:${contactEmail}`} className="text-amber-300 underline">
                  {contactEmail}
                </a>{' '}
                before opening a public issue. Notice any incorrect player image credit? Review attribution or send a takedown note above.
              </p>
            </div>

            <div className="rounded-3xl bg-[#0c0d10]/90 border border-white/10 p-6 space-y-3">
              <div className="flex items-center gap-2">
                <BookOpen size={17} className="text-blue-300" />
                <h2 className="text-sm font-black uppercase tracking-wider text-white">
                  Helpful Resources
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <Link to="/guide" className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200">
                  Auction Rulebook
                </Link>
                <Link to="/players" className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200">
                  Player Pool
                </Link>
                <Link to="/privacy" className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 inline-flex items-center gap-1">
                  <Scale size={12} /> Privacy Policy
                </Link>
                <Link to="/terms" className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200">
                  Terms of Service
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </main>

      <Footer />
    </div>
  );
}
