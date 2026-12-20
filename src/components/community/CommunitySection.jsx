import React from 'react';
import { Glass } from 'glisse';
import DevNote from './DevNote';

export default function CommunitySection() {
  return (
    <section
      id="community-section"
      aria-label="Developer Note and Feedback"
      className="relative w-full max-w-6xl mx-auto px-2.5 sm:px-4 mt-6 sm:mt-12 mb-8 sm:mb-12 z-10"
    >
      <Glass
        variant="regular"
        style={{ borderRadius: 36 }}
        className="w-full p-4 sm:p-8 md:p-10 flex flex-col gap-6 sm:gap-10"
      >
        <div className="relative z-10 w-full">
          <DevNote />
        </div>
      </Glass>
    </section>
  );
}
