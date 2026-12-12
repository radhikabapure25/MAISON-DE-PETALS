import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import {
  INDIAN_PAYMENT_RAILS,
  POPULAR_INDIAN_BANKS,
} from '../domain/paymentRails';
import { formatInr } from '../domain/commerce';
import { verifyPaymentOrder } from '../domain/apiClient';
import type { PaymentRail } from '../domain/types';

export interface GatewaySessionData {
  mode: 'live' | 'sandbox';
  razorpayOrderId: string;
  orderNumber: string;
  amountInr: number;
  codBalanceInr: number;
  upiUri?: string;
}

interface PaymentGatewayModalProps {
  session: GatewaySessionData | null;
  customerName: string;
  onClose: () => void;
  onVerifiedSuccess: (result: {
    paymentId: string;
    paymentRail: PaymentRail;
    orderNumber: string;
  }) => Promise<void>;
}

export function PaymentGatewayModal({
  session,
  customerName,
  onClose,
  onVerifiedSuccess,
}: PaymentGatewayModalProps) {
  const [selectedRail, setSelectedRail] = useState<PaymentRail>('GPAY');
  const [upiId, setUpiId] = useState('customer@okaxis');
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState('08/29');
  const [cardCvv, setCardCvv] = useState('123');
  const [bankName, setBankName] = useState(POPULAR_INDIAN_BANKS[0]);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setPaying(false);
  }, [session?.razorpayOrderId]);

  useEffect(() => {
    if (!session) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !paying) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session, paying, onClose]);

  if (!session) return null;

  const activeOption = INDIAN_PAYMENT_RAILS.find((r) => r.id === selectedRail) ?? INDIAN_PAYMENT_RAILS[0];

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPaying(true);

    try {
      const result = await verifyPaymentOrder({
        razorpayOrderId: session.razorpayOrderId,
        paymentRail: selectedRail === 'COD' ? 'GPAY' : selectedRail,
        upiId: selectedRail === 'UPI_ID' ? upiId : undefined,
        cardNumber: selectedRail === 'CARD' ? cardNumber : undefined,
        cardExpiry: selectedRail === 'CARD' ? cardExpiry : undefined,
        cardCvv: selectedRail === 'CARD' ? cardCvv : undefined,
        bankName: selectedRail === 'NETBANKING' ? bankName : undefined,
      });
      if (!result.ok) {
        console.error('[Payment Gateway Verify Error]', {
          orderNumber: session.orderNumber,
          paymentRail: selectedRail,
          error: result.error,
        });
        setError(result.error || 'Payment verification failed. Please check your details.');
        return;
      }

      await onVerifiedSuccess({
        paymentId: String(result.data.paymentId),
        paymentRail: (result.data.paymentRail as PaymentRail) || selectedRail,
        orderNumber: String(result.data.orderNumber || session.orderNumber),
      });
    } catch (err) {
      console.error('[Payment Gateway Verify Exception]', {
        orderNumber: session.orderNumber,
        paymentRail: selectedRail,
        message: err instanceof Error ? err.message : String(err),
      });
      setError(err instanceof Error ? err.message : 'Network error during payment verification.');
    } finally {
      setPaying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#1C1412]/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Razorpay Multi-Option Indian Payment Gateway"
      onClick={(e) => {
        if (e.target === e.currentTarget && !paying) onClose();
      }}
    >
      <div className="bg-[#FFFDFB] dark:bg-[#1E1715] border border-[#E8DDD3] dark:border-[#3D312C] rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden text-[#4A3731] dark:text-[#F9F2EC] max-h-[92vh] flex flex-col">
        {/* Top Gateway Bar */}
        <div className="bg-[#4A3731] dark:bg-[#140F0E] text-white px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-white/80">
              <Lock className="w-3.5 h-3.5 text-emerald-400" />
              <span>Razorpay Secure Checkout · {session.mode === 'sandbox' ? 'Test Mode' : 'Live'}</span>
            </div>
            <h2 className="font-display text-xl font-semibold mt-0.5 truncate">
              Maison de Petals · {formatInr(session.amountInr)}
            </h2>
            <p className="text-[11px] text-white/75 font-mono">
              Order {session.orderNumber} · {customerName}
              {session.codBalanceInr > 0 ? ` (+ ${formatInr(session.codBalanceInr)} COD)` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel payment"
            className="p-2 text-white/80 hover:text-white rounded-full hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12">
          {/* Left Rail Selector */}
          <div className="md:col-span-5 bg-[#FAF5F0] dark:bg-[#191311] border-b md:border-b-0 md:border-r border-[#E8DDD3] dark:border-[#3A2E29] p-4 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#786259] dark:text-[#C9B7AE] px-2 pb-1">
              Choose Payment Method
            </p>
            {INDIAN_PAYMENT_RAILS.map((rail) => {
              const isActive = selectedRail === rail.id;
              return (
                <button
                  key={rail.id}
                  type="button"
                  onClick={() => {
                    setSelectedRail(rail.id);
                    setError(null);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    isActive
                      ? 'bg-[#FFFDFB] dark:bg-[#2B221E] border-[#8B6D62] dark:border-[#D6B8AA] ring-1 ring-[#8B6D62]'
                      : 'bg-transparent border-transparent hover:bg-[#FFFDFB]/70 dark:hover:bg-[#241C19]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: rail.accentHex }}
                    />
                    <span className="text-xs font-semibold truncate">{rail.shortLabel}</span>
                  </div>
                  <span className="text-[10px] font-medium text-[#786259] dark:text-[#C9B7AE] shrink-0">
                    {rail.badgeText}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Payment Confirmation Panel */}
          <form onSubmit={handleConfirmPayment} className="md:col-span-7 p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#8B6D62] dark:text-[#D6B8AA]">
                  {activeOption.badgeText}
                </p>
                <h3 className="font-display text-xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  {activeOption.label}
                </h3>
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE] mt-0.5">
                  {activeOption.description}
                </p>
              </div>

              {(selectedRail === 'GPAY' ||
                selectedRail === 'PHONEPE' ||
                selectedRail === 'PAYTM' ||
                selectedRail === 'RAZORPAY_EXPRESS') && (
                <div className="bg-[#F4ECE4] dark:bg-[#2A211D] border border-[#E8DDD3] dark:border-[#42342E] rounded-2xl p-4 space-y-3 text-xs">
                  <div className="flex items-center gap-2.5 font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                    {selectedRail === 'RAZORPAY_EXPRESS' ? (
                      <Wallet className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                    ) : (
                      <Smartphone className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                    )}
                    <span>Instant Approval via {activeOption.shortLabel}</span>
                  </div>
                  <p className="text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                    On a live Razorpay account, tapping Pay opens the{' '}
                    <strong>{activeOption.shortLabel}</strong> app directly on mobile or displays a
                    scannable Bharat QR code on desktop.
                  </p>
                  {session.upiUri && (
                    <div className="flex items-center gap-2 bg-[#FFFDFB] dark:bg-[#1E1715] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl px-3 py-2 text-[11px] font-mono text-[#786259] dark:text-[#C9B7AE]">
                      <QrCode className="w-4 h-4 text-[#8B6D62] shrink-0" />
                      <span className="truncate">{session.upiUri}</span>
                    </div>
                  )}
                </div>
              )}

              {selectedRail === 'UPI_ID' && (
                <div className="space-y-2">
                  <label htmlFor="gateway-upi-id" className="block text-xs font-semibold">
                    Enter Your UPI ID (VPA)
                  </label>
                  <input
                    id="gateway-upi-id"
                    type="text"
                    required
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="e.g. ananya@okhdfcbank or rahul@ybl"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#42342E] rounded-xl focus:outline-none focus:border-[#8B6D62]"
                  />
                  <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                    Works with Google Pay (@okaxis, @okhdfcbank), PhonePe (@ybl), Paytm (@paytm),
                    BHIM (@upi).
                  </p>
                </div>
              )}

              {selectedRail === 'CARD' && (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="gateway-card-num" className="block text-xs font-semibold mb-1">
                      Card Number (Visa / Mastercard / RuPay)
                    </label>
                    <div className="relative">
                      <CreditCard className="w-4 h-4 text-[#786259] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="gateway-card-num"
                        type="text"
                        required
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        placeholder="4242 4242 4242 4242"
                        className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#42342E] rounded-xl"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="gateway-card-exp" className="block text-xs font-semibold mb-1">
                        Expiry (MM/YY)
                      </label>
                      <input
                        id="gateway-card-exp"
                        type="text"
                        required
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(e.target.value)}
                        placeholder="08/29"
                        className="w-full px-3 py-2 text-sm font-mono bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#42342E] rounded-xl"
                      />
                    </div>
                    <div>
                      <label htmlFor="gateway-card-cvv" className="block text-xs font-semibold mb-1">
                        CVV
                      </label>
                      <input
                        id="gateway-card-cvv"
                        type="password"
                        maxLength={4}
                        required
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="123"
                        className="w-full px-3 py-2 text-sm font-mono bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#42342E] rounded-xl"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                    Test mode pre-fills a Razorpay test card. Never enter a real card until live
                    Razorpay keys are connected.
                  </p>
                </div>
              )}

              {selectedRail === 'NETBANKING' && (
                <div className="space-y-2">
                  <label htmlFor="gateway-bank" className="block text-xs font-semibold">
                    Select Your Bank
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-[#786259] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="gateway-bank"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#42342E] rounded-xl"
                    >
                      {POPULAR_INDIAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {session.mode === 'sandbox' && (
                <div className="flex items-start gap-2 text-[11px] text-[#374B57] dark:text-[#D9E9F2] bg-[#E6F2F8] dark:bg-[#1C2A32] border border-[#C2DFEE] dark:border-[#2E4654] rounded-xl p-3">
                  <CheckCircle2 className="w-4 h-4 text-[#5A8AA6] dark:text-[#8EC0DB] shrink-0 mt-0.5" />
                  <span>
                    <strong>Test Checkout Mode:</strong> No real money will be charged. Pick any
                    payment option above to simulate instant verification and place a test order.
                  </span>
                </div>
              )}

              {error && (
                <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2.5">
                  {error}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-[#E8DDD3] dark:border-[#3A2E29] space-y-2">
              <button
                type="submit"
                disabled={paying}
                className="w-full py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {paying
                  ? 'Verifying Payment…'
                  : `Pay ${formatInr(session.amountInr)} with ${activeOption.shortLabel}`}
              </button>
              <p className="text-[11px] text-center text-[#786259] dark:text-[#C9B7AE]">
                256-bit SSL · Server-verified order amount &amp; signature
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
