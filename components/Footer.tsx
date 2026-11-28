'use client';

import { useState } from 'react';

export function Footer() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <footer className="fixed inset-x-0 bottom-0 z-20 w-full max-w-[100vw] box-border pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] sm:px-10 md:px-14 lg:px-20 xl:px-36 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-6">
      {/* Mobile & Portrait Tablet (<1024px): Flex row with Info Icon and Credits */}
      <div className="lg:hidden flex items-center justify-between gap-4 w-full min-w-0 relative">
        {/* Info Icon with Toggle */}
        <div className="relative shrink-0">
          <button
            onClick={() => setIsOpen(!isOpen)}
            className="text-white p-2 -ml-2 hover:bg-white/10 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cream"
            aria-label="Show data source"
            aria-expanded={isOpen}
            aria-controls="data-source-note"
          >
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="12" cy="12" r="11.5" stroke="white" />
              <text x="12" y="16" textAnchor="middle" fill="white" fontFamily="serif" fontSize="14" fontWeight="bold">i</text>
            </svg>
          </button>

          {/* Data attribution popup */}
          {isOpen && (
            <div id="data-source-note" className="absolute bottom-full left-0 mb-2 w-64 max-w-[calc(100vw-3rem)] p-3 bg-black/75 backdrop-blur-md rounded-xl border border-white/15 text-left shadow-2xl animate-rise">
              <p className="font-serif text-sm text-white leading-tight">
                Data here comes from the National Weather Service & Aviation Weather Center.
              </p>
            </div>
          )}
        </div>

        {/* Credits */}
        <div className="flex items-baseline gap-1 shrink-0 whitespace-nowrap">
          <span className="font-sans font-light text-sm sm:text-base text-white">Built by</span>
          <a
            href="https://x.com/rywigs"
            target="_blank"
            rel="noopener noreferrer"
            className="font-serif font-bold text-sm sm:text-base text-cream hover:text-white transition-colors"
          >
            @rywigs
          </a>
        </div>
      </div>

      {/* Landscape Tablet (1024-1279px): Inline attribution and right-aligned credits */}
      <div className="hidden lg:flex xl:hidden items-baseline justify-between gap-6 w-full">
        <p className="font-serif italic text-base text-white/85">
          Data here comes from the National Weather Service & Aviation Weather Center.
        </p>

        <div className="flex items-baseline gap-1 whitespace-nowrap">
          <span className="font-sans font-light text-base text-white">Built by</span>
          <a
            href="https://x.com/rywigs"
            target="_blank"
            rel="noopener noreferrer"
            className="font-serif font-bold text-base text-cream hover:text-white transition-colors"
          >
            @rywigs
          </a>
        </div>
      </div>

      {/* Large Desktop (XL+): Centered with right-aligned credits */}
      {/* Data attribution: Didot Regular 24pt, centered */}
      {/* Built by: Gotham Book 24pt, @rywigs: Didot Bold 24pt cream */}
      <div className="hidden xl:flex items-center justify-center relative">
        {/* Center - Data attribution */}
        <p className="font-serif italic text-xl text-white/85 text-center">
          Data here comes from the National Weather Service & Aviation Weather Center.
        </p>

        {/* Right - Credits on same line, aligned with content grid */}
        <div className="absolute right-0 flex items-baseline gap-1 whitespace-nowrap">
          <span className="font-sans font-light text-xl text-white">Built by</span>
          <a
            href="https://x.com/rywigs"
            target="_blank"
            rel="noopener noreferrer"
            className="font-serif font-bold text-xl text-cream hover:text-white transition-colors"
          >
            @rywigs
          </a>
        </div>
      </div>
    </footer>
  );
}
