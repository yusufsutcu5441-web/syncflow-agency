import type { CSSProperties } from 'react';
import { PHOTOS, type PhotoEntry, type PhotoName } from '@/lib/photos';

/**
 * One photograph of the site (prototype D3, docs/adr/0040 §4.4): a plain <picture> with the AVIF and WebP files scripts/build-photos.mjs
 * wrote, explicit width and height (the box exists before the bytes arrive: CLS 0), the dominant colour painted behind it, and an explicit
 * `sizes` so the browser fetches one file. Only the hero is `priority` (eager, fetchpriority high: it is the largest contentful paint); every
 * other picture is lazy. Decoding is asynchronous on every picture, the hero included (docs/adr/0043 §5): a synchronous decode of a 4K
 * scene would block the first paint it is meant to carry. A slot whose files were never produced renders a placeholder of the surface colour that
 * says so in the markup (data-placeholder) and never pretends to be a picture: no fake photograph, no drawing.
 * `phone` names a second crop (the hero's 4:5) served under 48rem through a media source.
 */
export function Photo({
  name,
  phone,
  alt,
  sizes,
  priority = false,
  className,
  style,
}: {
  name: PhotoName;
  phone?: PhotoName;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  // The generated manifest is `as const`; widen it so an empty slot (no files) is a real case for the type checker too.
  const entry = PHOTOS[name] as PhotoEntry | undefined;
  if (!entry || entry.avif.length === 0) {
    return (
      <div
        role="img"
        aria-label={alt}
        data-placeholder={name}
        className={className}
        style={{ aspectRatio: entry?.ratio.replace('/', ' / ') ?? '16 / 9', background: 'var(--color-surface)', ...style }}
      />
    );
  }
  const srcset = (files: readonly { w: number; file: string }[]) => files.map((f) => `${f.file} ${f.w}w`).join(', ');
  const largest = entry.avif[entry.avif.length - 1];
  const fallback = entry.webp[entry.webp.length - 1];
  const small = phone ? (PHOTOS[phone] as PhotoEntry | undefined) : undefined;
  return (
    <picture data-photo={name}>
      {small && small.avif.length > 0 ? <source media="(max-width: 47.99rem)" type="image/avif" srcSet={srcset(small.avif)} sizes="100vw" width={small.width} height={small.height} /> : null}
      {small && small.webp.length > 0 ? <source media="(max-width: 47.99rem)" type="image/webp" srcSet={srcset(small.webp)} sizes="100vw" width={small.width} height={small.height} /> : null}
      <source type="image/avif" srcSet={srcset(entry.avif)} sizes={sizes} />
      <img
        src={fallback?.file ?? largest?.file}
        srcSet={srcset(entry.webp)}
        sizes={sizes}
        width={entry.width}
        height={entry.height}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        className={className}
        style={{ backgroundColor: entry.dominant, ...style }}
      />
    </picture>
  );
}
