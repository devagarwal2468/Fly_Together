'use client';

import { Check, Share2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

/** Web Share API (WhatsApp etc. on phones) with a copy-link fallback. */
export function ShareButton({ title, path }: { title: string; path: string }) {
  const [copied, setCopied] = useState(false);
  const onClick = async () => {
    const url = new URL(path, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title, text: `Join our travel group: ${title}`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* dismissed */
    }
  };
  return (
    <Button
      variant="secondary"
      block
      onClick={onClick}
      icon={
        copied ? (
          <Check aria-hidden className="size-4" />
        ) : (
          <Share2 aria-hidden className="size-4" />
        )
      }
    >
      <span aria-live="polite">{copied ? 'Link copied' : 'Invite family'}</span>
    </Button>
  );
}
