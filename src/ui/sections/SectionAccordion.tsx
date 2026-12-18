import type { ReactNode } from 'react';

export function SectionAccordion({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className={`section-accordion${open ? '' : ' is-collapsed'}`}>
      <div className="section-accordion-head">
        <button
          type="button"
          className="section-accordion-toggle"
          aria-expanded={open}
          onClick={onToggle}
        >
          <svg
            className="section-accordion-chevron"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
          <span className="section-accordion-title">{title}</span>
        </button>
      </div>
      {open && <div className="section-accordion-body">{children}</div>}
    </section>
  );
}
