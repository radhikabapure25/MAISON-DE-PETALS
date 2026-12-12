import React, { useEffect, useId, useState } from 'react';
import { MapPin, Truck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { addDaysAndFormat, isValidIndianPincode } from '../domain/commerce';
import { checkPincodeServiceability } from '../domain/apiClient';
import type { PinCodeServiceability } from '../domain/types';

interface PincodeCheckerProps {
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  craftingLeadDays?: number;
  weightGrams?: number;
  compact?: boolean;
}

export function PincodeChecker({
  pincode,
  pinInfo,
  onPincodeChecked,
  craftingLeadDays = 1,
  weightGrams = 500,
  compact = false,
}: PincodeCheckerProps) {
  const inputId = useId();
  const [input, setInput] = useState(pincode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInput(pincode);
  }, [pincode]);

  const handleCheck = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = input.trim();
    if (!isValidIndianPincode(cleaned)) {
      setError('Please enter a 6-digit Indian PIN code (like 560001).');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await checkPincodeServiceability(cleaned, weightGrams);
      if (!result.ok) {
        console.error('[PIN Serviceability API Error]', { pincode: cleaned, error: result.error });
        setError(result.error || 'Could not check this PIN code.');
        return;
      }
      onPincodeChecked(cleaned, result.data);
    } catch (err) {
      console.error('[PIN Serviceability API Exception]', {
        pincode: cleaned,
        message: err instanceof Error ? err.message : String(err),
      });
      setError('Could not check delivery right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const eta =
    pinInfo && pinInfo.serviceable
      ? addDaysAndFormat(craftingLeadDays + pinInfo.transitDays)
      : null;

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <div role="search" className="flex items-center gap-2">
        <label htmlFor={inputId} className="sr-only">
          Delivery Pin Code
        </label>
        <div className="relative flex-1">
          <MapPin className="w-4 h-4 text-[#8B6D62] dark:text-[#C4A295] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id={inputId}
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={input}
            onChange={(e) => setInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleCheck();
              }
            }}
            placeholder="6-digit PIN (e.g. 560001)"
            className="w-full pl-9 pr-3 py-2 text-sm font-mono tabular-nums bg-[#FAF5F0] dark:bg-[#191311] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full text-[#4A3731] dark:text-[#F9F2EC] placeholder:text-[#9A857C] dark:placeholder:text-[#96837A] focus:outline-none focus:border-[#8B6D62] dark:focus:border-[#C4A295]"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleCheck()}
          disabled={loading}
          className="px-4 py-2 text-xs sm:text-sm font-medium bg-[#4A3731] dark:bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] dark:hover:bg-[#73584E] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? 'Checking…' : 'Check Date'}
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {pinInfo && !error && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs border ${
            pinInfo.serviceable
              ? 'bg-[#F4ECE4] dark:bg-[#2B221E] border-[#E8DDD3] dark:border-[#3D312C] text-[#4A3731] dark:text-[#F9F2EC]'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          {pinInfo.serviceable ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#D6B8AA] shrink-0" />
                  <span>
                    {pinInfo.city}, {pinInfo.state} ({pinInfo.pincode})
                  </span>
                </span>
                <span className="font-mono tabular-nums text-[#8B6D62] dark:text-[#E5C9BC] font-semibold">
                  By {eta?.label}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#786259] dark:text-[#C9B7AE]">
                <span className="inline-flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5" />
                  {pinInfo.courierName}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {craftingLeadDays}d making + {pinInfo.transitDays}d travel
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Cash on Delivery: {pinInfo.codAvailable ? 'Yes' : 'Pay online'}
                </span>
              </div>
            </div>
          ) : (
            <span>{pinInfo.message || `Sorry, we cannot deliver to PIN ${pinInfo.pincode} yet.`}</span>
          )}
        </div>
      )}
    </div>
  );
}
