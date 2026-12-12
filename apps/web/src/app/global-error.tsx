'use client';

/**
 * Last-resort boundary for errors in the root layout. It replaces the whole document, so it
 * cannot rely on the app's CSS or fonts; styles are inline and minimal.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <html lang="en-IN">
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          color: '#0F2248',
          background: '#FFFFFF',
        }}
      >
        <title>Something went wrong · FlyTogether India</title>
        <main role="alert" style={{ maxWidth: '36rem', margin: '0 auto', padding: '64px 20px' }}>
          <p style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>FlyTogether India</p>
          <h1 style={{ fontSize: 30, lineHeight: 1.2, margin: '24px 0 12px' }}>
            Something went wrong.
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.6, color: '#525962', margin: 0 }}>
            The page could not be shown. Please try again in a moment.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              marginTop: 28,
              minHeight: 44,
              padding: '0 18px',
              border: 0,
              borderRadius: 12,
              background: '#0F2248',
              color: '#FFFFFF',
              fontSize: 16,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
          {digest ? (
            <p style={{ marginTop: 24, fontSize: 14, color: '#525962' }}>Reference: {digest}</p>
          ) : null}
        </main>
      </body>
    </html>
  );
}
