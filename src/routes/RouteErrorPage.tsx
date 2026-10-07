import { Link, useRouteError } from 'react-router-dom';
import { reloadTorq } from '../utils/staleChunks';

export function RouteErrorPage() {
  const error = useRouteError();
  console.error(error);

  return (
    <div
      role="alert"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 24,
        background: '#0f1419',
        color: '#e7e9ea',
        fontFamily: 'Inter, system-ui, sans-serif',
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 18, fontWeight: 700 }}>Torq hit a problem</div>
      <div style={{ maxWidth: 380, opacity: 0.75 }}>
        This page couldn’t finish loading.
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Link
          to="/"
          style={{
            color: '#0f1419',
            background: '#e7e9ea',
            borderRadius: 999,
            padding: '8px 14px',
            textDecoration: 'none',
            fontWeight: 700,
          }}
        >
          Go home
        </Link>
        <button
          type="button"
          onClick={reloadTorq}
          style={{
            color: '#e7e9ea',
            background: 'transparent',
            border: '1px solid rgba(231, 233, 234, 0.35)',
            borderRadius: 999,
            padding: '8px 14px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Reload
        </button>
      </div>
    </div>
  );
}
