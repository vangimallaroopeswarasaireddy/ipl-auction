import React, { useState, useEffect } from 'react';
import { Star, Loader2 } from 'lucide-react';
import { Glass } from 'glisse';
import { DEVELOPER } from '../../shared/branding.js';

const GITHUB_REPO = import.meta.env.VITE_GITHUB_REPO || 'vangimallaroopeswarasaireddy/ipl-auction';
const GITHUB_URL =
  GITHUB_REPO.startsWith('http') ? GITHUB_REPO : `https://github.com/${GITHUB_REPO}`;
const API_URL = `https://api.github.com/repos/${GITHUB_REPO.replace(/^https?:\/\/github\.com\//, '')}`;

const GithubStarButton = ({ className = '' }) => {
  const [stars, setStars] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const fetchStars = async () => {
      try {
        const response = await fetch(API_URL);
        if (!response.ok) {
          if (!cancelled) setStars('Star');
          return;
        }
        const data = await response.json();
        if (!cancelled && data.stargazers_count !== undefined) {
          const count = data.stargazers_count;
          setStars(count >= 1000 ? `${(count / 1000).toFixed(1)}K` : count.toString());
        } else if (!cancelled) {
          setStars('Star');
        }
      } catch {
        if (!cancelled) setStars('Star');
      }
    };

    fetchStars();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <a
      href={GITHUB_URL || DEVELOPER.githubUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`View ${DEVELOPER.projectName} on GitHub`}
      className={`inline-flex rounded-full group ${className}`}
    >
      <Glass
        variant="regular"
        interactive
        style={{ borderRadius: 9999, padding: '6px 12px', height: 36 }}
        className="inline-flex items-center gap-2"
      >
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="currentColor"
          className="text-slate-200 group-hover:text-white transition-colors duration-300 shrink-0"
          aria-hidden="true"
        >
          <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.22-1.552 3.32-1.23 3.32-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
        </svg>
        <span className="hidden sm:inline text-[11px] font-bold text-slate-200 group-hover:text-white transition-colors">
          GitHub
        </span>
        <div className="flex items-center gap-1.5 border-l border-white/15 pl-2">
          <Star
            size={12}
            className="text-amber-400 fill-amber-400 transition-all duration-300 shrink-0"
          />
          <span className="text-[10px] font-black text-slate-300 group-hover:text-white transition-colors duration-300 uppercase tracking-[0.15em]">
            {stars === null ? <Loader2 size={10} className="animate-spin" /> : stars}
          </span>
        </div>
      </Glass>
    </a>
  );
};

export default GithubStarButton;
