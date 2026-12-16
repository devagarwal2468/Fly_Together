import Image from 'next/image';
import { cn } from '@/lib/cn';
import { cityPhoto, type Photo } from '@/lib/images';

/**
 * A photo that fills its (relative, sized) parent. Decorative: the text next to it names the
 * place, so alt is empty. Credits live on /credits and, where a photo is large, in a caption.
 */
export function FillPhoto({
  photo,
  sizes,
  priority = false,
  className,
}: {
  photo: Photo;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <Image
      src={photo.src}
      alt=""
      fill
      sizes={sizes}
      priority={priority}
      placeholder="blur"
      blurDataURL={photo.blurDataURL}
      className={cn('object-cover', className)}
      style={{ objectPosition: photo.focus }}
    />
  );
}

/** The destination's landmark photo, or a branded fallback when we have no licensed photo yet. */
export function DestinationPhoto({
  code,
  sizes,
  priority = false,
  tone = 'dark',
  className,
}: {
  code: string;
  sizes: string;
  priority?: boolean;
  /** `light` for small tiles on white cards; `dark` where text sits on top of the photo. */
  tone?: 'dark' | 'light';
  className?: string;
}) {
  const p = cityPhoto(code);
  if (p) return <FillPhoto photo={p} sizes={sizes} priority={priority} className={className} />;
  if (tone === 'light') {
    return (
      <div
        aria-hidden
        data-fallback-photo
        className={cn(
          'absolute inset-0 grid place-items-center overflow-hidden bg-gradient-to-br from-blue-50 to-gray-100',
          className,
        )}
      >
        <span className="font-display text-2xl font-extrabold tracking-tight text-blue-900/25 select-none">
          {code}
        </span>
      </div>
    );
  }
  return (
    <div
      aria-hidden
      data-fallback-photo
      className={cn(
        'absolute inset-0 overflow-hidden bg-gradient-to-br from-navy-700 via-navy-900 to-navy-950',
        className,
      )}
    >
      <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.12)_1px,transparent_1px)] [background-size:18px_18px]" />
      <div className="absolute -top-1/3 -right-1/4 size-[85%] rounded-full bg-blue-500/25 blur-3xl" />
      <span className="absolute top-8 right-3 font-display text-[4.5rem] leading-none font-extrabold tracking-tight text-white/10 select-none">
        {code}
      </span>
    </div>
  );
}
