import { CheckCircle2, CreditCard, ShieldCheck } from 'lucide-react';
import type { ShopPaymentMode } from '../types';

interface PaymentSetupFieldsProps {
  paymentMode: ShopPaymentMode;
  onPaymentModeChange: (mode: ShopPaymentMode) => void;
  upiId: string;
  onUpiIdChange: (val: string) => void;
  merchantKeyId: string;
  onMerchantKeyIdChange: (val: string) => void;
  merchantSecret: string;
  onMerchantSecretChange: (val: string) => void;
  hasSavedSecret?: boolean;
  linkedAccountId: string;
  onLinkedAccountIdChange: (val: string) => void;
  onlineReady?: boolean;
}

const MODE_OPTIONS: Array<{
  value: ShopPaymentMode;
  label: string;
  hint: string;
}> = [
  {
    value: 'pay_at_counter',
    label: 'Pay at Counter',
    hint: 'Students pay cash or scan your desk UPI at pickup',
  },
  {
    value: 'online_razorpay',
    label: 'Online Pay Required',
    hint: 'Verify online UPI / card payment before print starts',
  },
  {
    value: 'both',
    label: 'Both Options',
    hint: 'Let students choose Online Pay or Pay at Counter',
  },
];

export function PaymentSetupFields({
  paymentMode,
  onPaymentModeChange,
  upiId,
  onUpiIdChange,
  merchantKeyId,
  onMerchantKeyIdChange,
  merchantSecret,
  onMerchantSecretChange,
  hasSavedSecret = false,
  linkedAccountId,
  onLinkedAccountIdChange,
  onlineReady = false,
}: PaymentSetupFieldsProps) {
  const needsOnlineConfig = paymentMode !== 'pay_at_counter';
  const configuredLocally =
    onlineReady || (merchantKeyId.trim().length > 0 && (merchantSecret.trim().length > 0 || hasSavedSecret));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-teal-700" />
          <h3 className="text-sm font-semibold text-gray-900">
            Payment &amp; Payout Setup (One-Time)
          </h3>
        </div>
        {needsOnlineConfig && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              configuredLocally
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            {configuredLocally ? 'Online Checkout Ready' : 'Needs Merchant Keys'}
          </span>
        )}
      </div>

      <p className="text-xs text-gray-500">
        Save your payment settings once — your permanent counter QR automatically syncs
        these rules without reprinting the QR.
      </p>

      <div
        role="radiogroup"
        aria-label="Shop payment acceptance mode"
        className="grid grid-cols-1 sm:grid-cols-3 gap-2"
      >
        {MODE_OPTIONS.map((opt) => {
          const active = paymentMode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onPaymentModeChange(opt.value)}
              className={`rounded-xl p-3 text-left transition ${
                active
                  ? 'glass-btn ring-2 ring-teal-600/60 text-teal-950'
                  : 'glass-btn text-gray-700 opacity-85'
              }`}
            >
              <span className="block text-xs font-semibold">{opt.label}</span>
              <span className="mt-0.5 block text-[11px] leading-snug text-gray-500">
                {opt.hint}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Shop UPI ID (Optional)
          </label>
          <input
            type="text"
            value={upiId}
            onChange={(e) => onUpiIdChange(e.target.value)}
            placeholder="shopname@okaxis"
            className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2 text-sm text-gray-900 focus:border-teal-700 focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Linked Payout Account ID (Optional)
          </label>
          <input
            type="text"
            value={linkedAccountId}
            onChange={(e) => onLinkedAccountIdChange(e.target.value)}
            placeholder="Optional payout ID"
            className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2 text-sm text-gray-900 focus:border-teal-700 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {needsOnlineConfig && (
        <div className="rounded-xl border border-gray-200/80 bg-gray-50/75 p-3.5 space-y-3">
          <div className="flex items-start gap-2 text-xs text-gray-700">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
            <span>
              Enter your shop&apos;s Merchant Key ID and Secret so online payments settle
              straight into your own business account.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Merchant Key ID
              </label>
              <input
                type="text"
                value={merchantKeyId}
                onChange={(e) => onMerchantKeyIdChange(e.target.value)}
                placeholder="Enter Merchant Key ID"
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm text-gray-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Merchant Secret Key
              </label>
              <input
                type="password"
                autoComplete="new-password"
                value={merchantSecret}
                onChange={(e) => onMerchantSecretChange(e.target.value)}
                placeholder={hasSavedSecret ? 'Saved securely (leave blank to keep)' : 'Enter secret key'}
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm text-gray-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
