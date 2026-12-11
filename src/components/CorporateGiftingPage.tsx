import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, Building2, CheckCircle2, Send } from 'lucide-react';
import { IMG_BIRTHDAY_HAMPER } from '../domain/catalog';
import { formatInr, isValidIndianPincode } from '../domain/commerce';
import { useAuth } from '../context/AuthContext';

export function CorporateGiftingPage() {
  const { user, saveCorporateQuote } = useAuth();
  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState(user?.displayName || '');
  const userEditedContactRef = useRef(false);
  const [occasion, setOccasion] = useState('Diwali Corporate Hampers');
  const [quantity, setQuantity] = useState(100);
  const [budgetPerBoxInr, setBudgetPerBoxInr] = useState(1450);
  const [deliveryPincode, setDeliveryPincode] = useState('560001');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (user?.displayName && !userEditedContactRef.current && !contactName) {
      setContactName(user.displayName);
    }
  }, [user?.displayName, contactName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (companyName.trim().length < 2 || contactName.trim().length < 2) {
      setError('Please provide both your company/event name and contact person.');
      return;
    }
    if (!isValidIndianPincode(deliveryPincode)) {
      setError('Please enter a valid 6-digit Indian delivery pin code.');
      return;
    }
    setSubmitting(true);
    try {
      await saveCorporateQuote({
        companyName,
        contactName,
        occasion,
        quantity,
        budgetPerBoxInr,
        deliveryPincode,
        notes,
      });
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save quote request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#FAF5F0] dark:bg-[#161110] transition-colors duration-300">
      {/* Hero & Brand Story */}
      <section className="max-w-7xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-8 lg:p-10 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B6D62] dark:text-[#D6B8AA] mb-2">
                Office Gifts &amp; Wedding Return Favors · Pan-India Delivery
              </p>
              <h1 className="font-display text-4xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] leading-tight text-balance mb-4">
                Handmade bulk gift boxes with GST bill and on-time delivery.
              </h1>
              <p className="text-sm text-[#786259] dark:text-[#C9B7AE] leading-relaxed mb-6">
                Whether you need 25 wedding welcome boxes or 1,000+ Diwali office hampers, our 5
                Maison de Petals studios pack your boxes with your name or logo and ship to one
                address or many homes across India.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
              <div>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">25–1,000+</p>
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">Boxes per studio batch</p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">99.4%</p>
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">Safe unbroken delivery</p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#4A3731] dark:text-[#F9F2EC]">7–12d</p>
                <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">Ready to ship time</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-[#E8DDD3] dark:border-[#3A2E29] bg-[#F4ECE4] dark:bg-[#211A17]">
            <img
              src={IMG_BIRTHDAY_HAMPER}
              alt="Custom pastel and warm cream Maison de Petals corporate gift hamper with brass frame and calligraphy note"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover min-h-[340px]"
            />
          </div>
        </div>
      </section>

      {/* Bulk Tiers */}
      <section className="max-w-7xl mx-auto px-6 py-8">
        <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-6">
          Simple Bulk Pricing
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              tier: 'Small Celebrations',
              range: '25 – 99 Boxes',
              price: 'From ₹899 / box',
              lead: 'Ready in 7 days',
              perks: 'Free custom thank-you card · Choice of blush, baby-blue, or warm cocoa ribbon · GST tax bill',
            },
            {
              tier: 'Office & Team Gifts',
              range: '100 – 499 Boxes',
              price: 'From ₹799 / box',
              lead: 'Ready in 10 days',
              perks: 'Gold logo printing on the box lid · Direct delivery to each team member’s home',
            },
            {
              tier: 'Big Weddings & Events',
              range: '500+ Boxes',
              price: 'Custom Price Quote',
              lead: 'Ready in 12–16 days',
              perks: 'Custom colors & fragrances · Dedicated helper · Free sample box before full order',
            },
          ].map((t) => (
            <div key={t.tier} className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between text-xs text-[#786259] dark:text-[#C9B7AE]">
                <span className="font-semibold text-[#8B6D62] dark:text-[#D6B8AA]">{t.tier}</span>
                <span className="font-mono tabular-nums">{t.range}</span>
              </div>
              <p className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">{t.price}</p>
              <p className="text-xs font-mono text-[#52829E] dark:text-[#9AC5DD]">{t.lead}</p>
              <p className="text-sm text-[#786259] dark:text-[#C9B7AE] leading-relaxed pt-2 border-t border-[#E8DDD3] dark:border-[#3A2E29]">
                {t.perks}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Quote Form */}
      <section id="bulk-quote-form" className="max-w-4xl mx-auto px-6 py-12 scroll-mt-20">
        <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E8DDD3] dark:border-[#3A2E29] mb-6">
            <div>
              <p className="text-xs font-semibold text-[#8B6D62] dark:text-[#D6B8AA] mb-1">Talk to Our Team</p>
              <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Ask for a Bulk or Wedding Price
              </h2>
            </div>
            <button
              type="button"
              onClick={() => document.getElementById('corp-company')?.focus()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#E6F2F8] dark:bg-[#1E2E39] text-[#4A3731] dark:text-[#E2F0F8] border border-[#C2DFEE] dark:border-[#345063] rounded-full hover:bg-[#D5E9F4] dark:hover:bg-[#263C4A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowDown className="w-4 h-4 text-[#52829E] dark:text-[#9AC5DD]" />
              Start Bulk Quote Below
            </button>
          </div>

          {submitted ? (
            <div className="bg-[#F4ECE4] dark:bg-[#2B221E] border border-[#DFCFC3] dark:border-[#493A34] rounded-xl p-6 space-y-2">
              <div className="flex items-center gap-2 text-[#8B6D62] dark:text-[#D6B8AA] font-semibold">
                <CheckCircle2 className="w-5 h-5" />
                <span>Request Sent!</span>
              </div>
              <p className="text-sm text-[#4A3731] dark:text-[#F9F2EC]">
                Thank you, {contactName}. We got your request for{' '}
                <strong className="font-mono">{quantity}</strong> boxes ({occasion}, est.{' '}
                <strong className="font-mono">{formatInr(quantity * budgetPerBoxInr)}</strong>). Our
                team will get back to you soon{user ? ' and your request is saved to your account' : ''}.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="mt-2 text-xs font-medium text-[#8B6D62] dark:text-[#D6B8AA] underline cursor-pointer"
              >
                Send another request
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="corp-company" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                  Company or Event Name
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-[#9B857B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="corp-company"
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Kaveri Fintech or Sharma Wedding"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] placeholder:text-[#9B857B] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="corp-contact" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                  Your Name
                </label>
                <input
                  id="corp-contact"
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => {
                    userEditedContactRef.current = true;
                    setContactName(e.target.value);
                  }}
                  placeholder="Your full name"
                  className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] placeholder:text-[#9B857B] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                />
              </div>

              <div>
                <label htmlFor="corp-occasion" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                  What Is the Occasion?
                </label>
                <select
                  id="corp-occasion"
                  value={occasion}
                  onChange={(e) => setOccasion(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                >
                  <option>Diwali Corporate Hampers</option>
                  <option>Wedding Return Gifts</option>
                  <option>Employee Onboarding Kits</option>
                  <option>Client Appreciation Boxes</option>
                </select>
              </div>

              <div>
                <label htmlFor="corp-pin" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                  Delivery PIN Code
                </label>
                <input
                  id="corp-pin"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={deliveryPincode}
                  onChange={(e) => setDeliveryPincode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                />
              </div>

              <div>
                <label htmlFor="corp-qty" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                  How Many Boxes? (min 10)
                </label>
                <input
                  id="corp-qty"
                  type="number"
                  min={10}
                  max={50000}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                />
              </div>

              <div>
                <label htmlFor="corp-budget" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                  Budget per Box (₹)
                </label>
                <input
                  id="corp-budget"
                  type="number"
                  min={250}
                  max={25000}
                  step={50}
                  value={budgetPerBoxInr}
                  onChange={(e) => setBudgetPerBoxInr(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="corp-notes" className="block text-xs font-medium text-[#4A3731] dark:text-[#E5D7CE] mb-1">
                  Extra Notes (Names, Logo, or Delivery Dates)
                </label>
                <textarea
                  id="corp-notes"
                  rows={3}
                  maxLength={600}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Tell us which gifts you like, if you need a logo printed, or when you need them…"
                  className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] placeholder:text-[#9B857B] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                />
              </div>

              {error && (
                <div className="sm:col-span-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                  {error}
                </div>
              )}

              <div className="sm:col-span-2 flex items-center justify-between pt-2">
                <span className="text-xs text-[#786259] dark:text-[#C9B7AE] font-mono tabular-nums">
                  Estimated Total: {formatInr(quantity * budgetPerBoxInr)}
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {submitting ? 'Sending…' : 'Send Price Request'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
