import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { formatInr } from '../domain/commerce';
import {
  computeDemoApprovalCode,
  DEMO_PAY_CHANNEL_NAME,
  DEMO_PAY_STORAGE_PREFIX,
  parseDemoPaymentHash,
  type DemoPaymentBroadcastEvent,
} from '../domain/demoQrPayment';

interface DemoQrApprovalPageProps {
  rawHash: string;
  onReturnToStore: () => void;
}

export function DemoQrApprovalPage({ rawHash, onReturnToStore }: DemoQrApprovalPageProps) {
  const payload = useMemo(() => parseDemoPaymentHash(rawHash), [rawHash]);
  const [decision, setDecision] = useState<'PENDING' | 'APPROVED' | 'DECLINED'>('PENDING');
  const [copiedCode, setCopiedCode] = useState(false);

  const approvalCode = useMemo(() => {
    if (!payload) return '';
    return computeDemoApprovalCode(payload.sid, payload.amountInr);
  }, [payload]);

  const broadcastDecision = (status: 'APPROVED' | 'DECLINED') => {
    if (!payload) return;
    const event: DemoPaymentBroadcastEvent = {
      type: 'DEMO_PAY_RESULT',
      sid: payload.sid,
      status,
      code: status === 'APPROVED' ? approvalCode : undefined,
      decidedAt: Date.now(),
    };

    try {
      window.localStorage.setItem(
        `${DEMO_PAY_STORAGE_PREFIX}${payload.sid}`,
        JSON.stringify(event)
      );
    } catch {
      // Ignore restricted storage contexts
    }

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(DEMO_PAY_CHANNEL_NAME);
        ch.postMessage(event);
        ch.close();
      }
    } catch {
      // Ignore browsers without BroadcastChannel
    }

    setDecision(status);
  };

  const handleCopyCode = async () => {
    if (!approvalCode) return;
    try {
      await navigator.clipboard.writeText(approvalCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
  };

  if (!payload) {
    return (
      <div className="min-h-screen bg-[#FAF5F0] dark:bg-[#161110] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-3xl p-7 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
            Demo Payment Link Expired
          </h1>
          <p className="text-sm text-[#786259] dark:text-[#C9B7AE]">
            This QR link is missing a valid demo session ID or amount. Please open checkout and
            scan a fresh Demo QR code.
          </p>
          <button
            type="button"
            onClick={onReturnToStore}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#4A3731] dark:bg-[#D6B8AA] text-white dark:text-[#1C1614] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to Maison de Petals
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF5F0] dark:bg-[#161110] text-[#4A3731] dark:text-[#F9F2EC] flex flex-col">
      {/* Slim Demo Notice Top Strip */}
      <div className="bg-amber-900 dark:bg-amber-950 text-amber-50 px-4 py-2.5 text-center text-[11px] font-semibold tracking-wide flex items-center justify-center gap-2">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>DEMO PAYMENT PREVIEW · NO REAL MONEY IS CHARGED</span>
      </div>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-3xl overflow-hidden shadow-lg">
          {/* Merchant Header */}
          <div className="bg-[#4A3731] dark:bg-[#2A201C] text-[#FAF5F0] px-6 py-5 flex items-center justify-between gap-3">
            <div>
              <p className="font-sans text-xs font-semibold tracking-[0.2em] uppercase">
                MAISON DE PETALS
              </p>
              <p className="text-[11px] text-[#E6D6CC] mt-0.5">
                Interactive Demo QR Authorization
              </p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-[#FAF5F0]" />
            </div>
          </div>

          <div className="p-6 space-y-6">
            {/* Order & Amount Breakdown */}
            <div className="bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-4 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs uppercase tracking-wider text-[#786259] dark:text-[#C9B7AE]">
                  Demo Amount
                </span>
                <span className="font-mono tabular-nums text-2xl font-bold text-[#4A3731] dark:text-[#F9F2EC]">
                  {formatInr(payload.amountInr)}
                </span>
              </div>
              <div className="pt-2.5 border-t border-[#E8DDD3] dark:border-[#3A2E29] space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#786259] dark:text-[#C9B7AE]">Customer</span>
                  <span className="font-medium text-right truncate">{payload.customerName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#786259] dark:text-[#C9B7AE]">Order Ref</span>
                  <span className="font-mono font-medium">{payload.orderRef}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#786259] dark:text-[#C9B7AE]">Session ID</span>
                  <span className="font-mono text-[#8B6D62] dark:text-[#D6B8AA]">{payload.sid}</span>
                </div>
              </div>
            </div>

            {decision === 'PENDING' && (
              <div className="space-y-4">
                <div className="text-center space-y-1">
                  <h1 className="font-serif text-xl sm:text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                    Approve this demo payment?
                  </h1>
                  <p className="text-xs text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                    Tap <strong>Yes</strong> to simulate an instant successful payment, or{' '}
                    <strong>No</strong> to test payment cancellation. No bank or UPI account is
                    charged.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <button
                    type="button"
                    onClick={() => broadcastDecision('APPROVED')}
                    className="w-full py-3.5 px-5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Yes, Approve Demo Payment ({formatInr(payload.amountInr)})
                  </button>
                  <button
                    type="button"
                    onClick={() => broadcastDecision('DECLINED')}
                    className="w-full py-3 px-5 rounded-full border border-[#D8C5B8] dark:border-[#4A3A33] bg-[#FFFDFB] dark:bg-[#261E1B] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    No, Decline / Cancel
                  </button>
                </div>
              </div>
            )}

            {decision === 'APPROVED' && (
              <div className="space-y-4 text-center">
                <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h1 className="font-serif text-2xl font-semibold text-emerald-800 dark:text-emerald-300">
                    Demo Payment Approved
                  </h1>
                  <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                    {formatInr(payload.amountInr)} marked as paid in Demo Mode (no real money
                    debited).
                  </p>
                </div>

                {/* Cross-Device 4-Digit Verification PIN */}
                <div className="bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl p-4 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                    4-Digit Checkout Confirmation Code
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    <span
                      data-testid="demo-approval-code"
                      className="font-mono tabular-nums text-3xl font-bold tracking-[0.28em] text-[#4A3731] dark:text-[#F9F2EC]"
                    >
                      {approvalCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      aria-label="Copy 4-digit confirmation code"
                      className="p-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-[#1C1614] text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/50 cursor-pointer"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                  {copiedCode && (
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Code copied!
                    </p>
                  )}
                  <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                    <strong>Scanned from a second phone?</strong> Enter <strong>{approvalCode}</strong>{' '}
                    on your checkout screen to finish your order.{' '}
                    <strong>On the same device?</strong> Your checkout tab has already confirmed
                    automatically.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onReturnToStore}
                  className="w-full py-3 rounded-full bg-[#4A3731] dark:bg-[#D6B8AA] text-white dark:text-[#1C1614] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Return to Maison de Petals
                </button>
              </div>
            )}

            {decision === 'DECLINED' && (
              <div className="space-y-4 text-center">
                <div className="w-14 h-14 mx-auto rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center justify-center">
                  <XCircle className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h1 className="font-serif text-2xl font-semibold text-rose-700 dark:text-rose-300">
                    Demo Payment Cancelled
                  </h1>
                  <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                    You chose No. Your checkout screen remains open so you can retry or switch
                    payment methods.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setDecision('PENDING')}
                    className="w-full py-3 rounded-full bg-[#8B6D62] text-white text-sm font-semibold hover:bg-[#73584E] transition-colors cursor-pointer"
                  >
                    Re-open Yes / No Prompt
                  </button>
                  <button
                    type="button"
                    onClick={onReturnToStore}
                    className="w-full py-2.5 rounded-full border border-[#E8DDD3] dark:border-[#3D312C] text-xs font-medium text-[#786259] dark:text-[#C9B7AE] hover:bg-[#FAF5F0] dark:hover:bg-[#2B221E] cursor-pointer"
                  >
                    Return to Storefront
                  </button>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[#E8DDD3] dark:border-[#3A2E29] flex items-center justify-center gap-1.5 text-[11px] text-[#786259] dark:text-[#C9B7AE]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>Test Simulation Only · Not connected to any real bank account</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
