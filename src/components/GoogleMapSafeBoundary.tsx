import React from 'react';

let googleMapsFailedGlobally = false;
const mapFailureListeners = new Set<() => void>();
let gmAuthHookInstalled = false;

export function hasGoogleMapsFailedGlobally(): boolean {
  return googleMapsFailedGlobally;
}

export function markGoogleMapsFailedGlobally(reason: string): void {
  if (!googleMapsFailedGlobally) {
    googleMapsFailedGlobally = true;
    console.warn('[Google Maps Safe Fallback Activated]', {
      reason,
      origin: typeof window !== 'undefined' ? window.location.origin : 'ssr',
      guidance:
        'Add this origin (e.g. https://radhikabapure25.github.io/*) under HTTP referrers in Google Cloud Console -> Credentials -> Maps API Key. Using built-in zero-billing interactive map in the meantime.',
    });
  }
  mapFailureListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  });
}

export function subscribeGoogleMapsFailure(listener: () => void): () => void {
  mapFailureListeners.add(listener);
  return () => {
    mapFailureListeners.delete(listener);
  };
}

/**
 * Installs a chainable window.gm_authFailure hook and global script error listener
 * for maps.googleapis.com so RefererNotAllowedMapError / InvalidKeyMapError /
 * Google Maps internal TypeErrors (e.g. "Cannot read properties of undefined (reading 'keys')")
 * NEVER crash the checkout or Artisan Map UI.
 */
export function ensureGoogleMapsAuthHook(): void {
  if (typeof window === 'undefined' || gmAuthHookInstalled) return;
  gmAuthHookInstalled = true;

  const w = window as Window & { gm_authFailure?: () => void };
  const prev = w.gm_authFailure;
  w.gm_authFailure = () => {
    markGoogleMapsFailedGlobally(
      'Google Maps JavaScript API auth failure (RefererNotAllowedMapError / InvalidKeyMapError / Quota).'
    );
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    if (typeof prev === 'function') {
      try {
        prev();
      } catch {
        // Ignore chained handler errors
      }
    }
  };

  window.addEventListener('error', (event) => {
    const filename = event?.filename || '';
    const message = event?.message || '';
    if (
      filename.includes('maps.googleapis.com') ||
      filename.includes('maps.gstatic.com') ||
      message.includes('RefererNotAllowedMapError') ||
      message.includes('ApiNotActivatedMapError') ||
      message.includes('InvalidKeyMapError')
    ) {
      markGoogleMapsFailedGlobally(`Google Maps script error: ${message || filename}`);
    }
  });
}

interface GoogleMapSafeBoundaryProps {
  children: React.ReactNode;
  fallback: React.ReactNode;
  onMapError?: (error: Error) => void;
}

interface GoogleMapSafeBoundaryState {
  failed: boolean;
}

export class GoogleMapSafeBoundary extends React.Component<
  GoogleMapSafeBoundaryProps,
  GoogleMapSafeBoundaryState
> {
  constructor(props: GoogleMapSafeBoundaryProps) {
    super(props);
    this.state = { failed: hasGoogleMapsFailedGlobally() };
  }

  static getDerivedStateFromError(): GoogleMapSafeBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    markGoogleMapsFailedGlobally(error?.message || 'Google Maps component threw during render');
    this.props.onMapError?.(error);
  }

  render() {
    if (this.state.failed || hasGoogleMapsFailedGlobally()) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}
