'use client';

import { Check, Share2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Hint, Input, Label } from '@/components/ui/field';

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

/**
 * Web Share API (WhatsApp etc. on phones), then copy-to-clipboard, then the
 * link in a field to copy by hand. Both APIs exist only in secure contexts
 * (HTTPS or localhost), so on a plain-http LAN demo the last step is what
 * people see; before it the button silently did nothing there.
 */
export function ShareButton({ title, path }: { title: string; path: string }) {
  const [copied, setCopied] = useState(false);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const fieldId = useId();

  const onClick = async () => {
    const url = new URL(path, window.location.origin).toString();
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: `Join our travel group: ${title}`, url });
        return;
      } catch (error) {
        if (isAbort(error)) return; // the person closed the share sheet
      }
    }
    if (typeof navigator.clipboard?.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(url);
        setManualUrl(null);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
        return;
      } catch {
        /* blocked: show the link instead */
      }
    }
    setManualUrl(url);
  };

  return (
    <div className="space-y-3">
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
      {manualUrl ? (
        <div className="space-y-1.5">
          <Label htmlFor={fieldId}>Copy this link</Label>
          <Input
            id={fieldId}
            readOnly
            value={manualUrl}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            aria-describedby={`${fieldId}-hint`}
            className="text-sm"
          />
          <Hint id={`${fieldId}-hint`}>
            Send it on WhatsApp or SMS to the people you travel with.
          </Hint>
        </div>
      ) : null}
    </div>
  );
}
