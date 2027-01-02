import * as React from "react";

interface QuoteProps {
  /** The quoted text content */
  children: React.ReactNode;
  /** Attribution — person name */
  author?: string;
  /** Attribution — role, treatment, clinic, or other metadata */
  authorMeta?: string;
  /** Optional citation URL */
  cite?: string;
  /** Visual variant */
  variant?: "default" | "card" | "pull" | "inline";
  /** Additional className */
  className?: string;
}

/**
 * Quote component with proper typographic curly quotes, hanging punctuation,
 * and clear attribution hierarchy. Uses <blockquote> + <figcaption> semantics.
 *
 * Variants:
 * - default: Blockquote with left border, generous measure
 * - card: Elevated card with subtle background
 * - pull: Pull-quote style for editorial callouts
 * - inline: Inline q element for short quotes
 */
export function Quote({
  children,
  author,
  authorMeta,
  cite,
  variant = "default",
  className = "",
}: QuoteProps) {
  const isInline = variant === "inline";

  if (isInline) {
    return (
      <q className={`typographic-quotes hanging-punctuation not-italic ${className}`}>
        {children}
      </q>
    );
  }

  const baseClasses = "typographic-quotes hanging-punctuation";
  const variantClasses = {
    default: "relative pl-6 border-l-2 border-coax-primary/30",
    card: "coax-glass-panel rounded-2xl border p-6 sm:p-8",
    pull: "text-center my-8 max-w-2xl mx-auto",
  }[variant];

  return (
    <figure className={`${variantClasses} ${className}`}>
      <blockquote cite={cite} className={baseClasses}>
        <p
          className={`measure-normal text-body leading-relaxed text-coax-text sm:text-lg ${
            variant === "pull" ? "mx-auto" : ""
          }`}
        >
          {children}
        </p>
      </blockquote>
      {(author || authorMeta) && (
        <figcaption className="mt-4 not-italic">
          {author && (
            <cite className="font-medium not-italic text-coax-text">
              {author}
            </cite>
          )}
          {authorMeta && (
            <p className="mt-0.5 text-caption text-coax-muted">
              {authorMeta}
            </p>
          )}
        </figcaption>
      )}
    </figure>
  );
}

/**
 * Testimonial card variant — designed for patient/clinician testimonials
 * in a grid or carousel layout.
 */
interface TestimonialProps {
  /** The testimonial text */
  text: string;
  /** Patient or clinician name */
  author: string;
  /** Role, treatment, or clinic context */
  role?: string;
  /** Optional avatar initials or image */
  avatar?: string;
  /** Optional star rating (1-5) */
  rating?: number;
  /** Additional className */
  className?: string;
}

export function Testimonial({
  text,
  author,
  role,
  avatar,
  rating,
  className = "",
}: TestimonialProps) {
  return (
    <article className={`coax-glass-card coax-card-interactive rounded-2xl border p-6 sm:p-7 ${className}`}>
      {rating && (
        <div className="mb-3 flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
          {[...Array(5)].map((_, i) => (
            <svg
              key={i}
              aria-hidden="true"
              className={`h-4 w-4 shrink-0 ${
                i < rating ? "text-coax-warning" : "text-coax-border"
              }`}
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
            </svg>
          ))}
        </div>
      )}
      <figure>
        <blockquote className="typographic-quotes hanging-punctuation">
          <p className="measure-normal text-body leading-relaxed text-coax-text">
            {text}
          </p>
        </blockquote>
        <figcaption className="mt-4 flex items-start gap-3 not-italic">
          {avatar && (
            <div
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
              style={{ backgroundColor: "var(--clinic-primary)" }}
            >
              {avatar}
            </div>
          )}
          <div className="min-w-0">
            <cite className="font-medium not-italic text-coax-text">{author}</cite>
            {role && (
              <p className="mt-0.5 text-caption text-coax-muted">{role}</p>
            )}
          </div>
        </figcaption>
      </figure>
    </article>
  );
}