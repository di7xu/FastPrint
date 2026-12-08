import { useState } from 'react';
import { Plus, Printer, QrCode, Trash2 } from 'lucide-react';
import type { ShopConfig, ShopPaymentMode } from '../types';
import { updateShop } from '../services/api';
import { slugifyShopName } from '../utils/formatters';
import { PaymentSetupFields } from './PaymentSetupFields';

interface ShopSetupWizardProps {
  onCompleted: (shop: ShopConfig) => void;
}

interface DraftOption {
  name: string;
  description: string;
  singlePrice: string;
  doublePrice: string;
}

interface DraftAddon {
  name: string;
  price: string;
}

export function ShopSetupWizard({ onCompleted }: ShopSetupWizardProps) {
  const [shopName, setShopName] = useState('');
  const [location, setLocation] = useState('');
  const [paymentMode, setPaymentMode] = useState<ShopPaymentMode>('pay_at_counter');
  const [upiId, setUpiId] = useState('');
  const [linkedAccountId, setLinkedAccountId] = useState('');
  const [merchantKeyId, setMerchantKeyId] = useState('');
  const [merchantSecret, setMerchantSecret] = useState('');
  const [options, setOptions] = useState<DraftOption[]>([
    { name: '', description: '', singlePrice: '', doublePrice: '' },
  ]);
  const [addons, setAddons] = useState<DraftAddon[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!shopName.trim()) {
      setError('Please enter your shop name.');
      return;
    }

    const cleanOptions = options
      .filter((o) => o.name.trim().length > 0)
      .map((o) => ({
        name: o.name.trim(),
        description: o.description.trim(),
        singlePrice: Math.max(0, Number(o.singlePrice) || 0),
        doublePrice: Math.max(0, Number(o.doublePrice) || 0),
      }));

    if (cleanOptions.length === 0) {
      setError('Please add at least one print option and price.');
      return;
    }

    const cleanAddons = addons
      .filter((a) => a.name.trim().length > 0)
      .map((a) => ({
        name: a.name.trim(),
        price: Math.max(0, Number(a.price) || 0),
      }));

    setSaving(true);
    try {
      const slug = slugifyShopName(shopName);
      const created = await updateShop(slug, {
        name: shopName.trim(),
        location: location.trim() || 'Main Counter',
        isOnline: true,
        paymentMode,
        upiId: upiId.trim(),
        razorpayAccountId: linkedAccountId.trim(),
        razorpayKeyId: merchantKeyId.trim(),
        razorpayKeySecret: merchantSecret.trim() || undefined,
        printOptions: cleanOptions,
        addons: cleanAddons,
      });
      onCompleted(created);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save shop setup. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-dvh bg-gray-50 px-4 py-8 flex items-start justify-center">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-2xl rounded-2xl border border-gray-200 bg-white p-6 sm:p-8 space-y-6"
      >
        <div className="flex items-center gap-3 border-b border-gray-200 pb-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
            <Printer className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-gray-900">
              Set Up Your Print Shop
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Enter your shop details and print rates to generate your counter QR code.
            </p>
          </div>
        </div>

        {/* Shop Identity */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              Shop Name
            </label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="Enter your shop name"
              className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-900 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              Shop Location / Counter
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Enter address or floor"
              className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-900 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* One-Time Payment Setup */}
        <div className="border-t border-gray-200 pt-5">
          <PaymentSetupFields
            paymentMode={paymentMode}
            onPaymentModeChange={setPaymentMode}
            upiId={upiId}
            onUpiIdChange={setUpiId}
            merchantKeyId={merchantKeyId}
            onMerchantKeyIdChange={setMerchantKeyId}
            merchantSecret={merchantSecret}
            onMerchantSecretChange={setMerchantSecret}
            linkedAccountId={linkedAccountId}
            onLinkedAccountIdChange={setLinkedAccountId}
          />
        </div>

        {/* Print Options & Rates */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">
                Print Options &amp; Rates (₹ per page)
              </h2>
              <p className="text-xs text-gray-500">
                Add each print type you offer and its Single / Double-Sided price
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setOptions((prev) => [
                  ...prev,
                  { name: '', description: '', singlePrice: '', doublePrice: '' },
                ])
              }
              className="glass-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-gray-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Option</span>
            </button>
          </div>

          <div className="space-y-3">
            {options.map((opt, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-gray-200 bg-gray-50 p-3.5 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-gray-600 mb-1">
                      Print Type Name
                    </label>
                    <input
                      type="text"
                      required
                      value={opt.name}
                      placeholder="e.g. Black & White"
                      onChange={(e) => {
                        const next = [...options];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setOptions(next);
                      }}
                      className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-gray-600 mb-1">
                      Paper Note (optional)
                    </label>
                    <input
                      type="text"
                      value={opt.description}
                      placeholder="e.g. Standard A4 paper"
                      onChange={(e) => {
                        const next = [...options];
                        next[idx] = { ...next[idx], description: e.target.value };
                        setOptions(next);
                      }}
                      className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-gray-600 mb-1">
                        Single-Sided (₹)
                      </label>
                      <input
                        type="number"
                        required
                        min="0"
                        step="0.5"
                        value={opt.singlePrice}
                        placeholder="0"
                        onChange={(e) => {
                          const next = [...options];
                          next[idx] = { ...next[idx], singlePrice: e.target.value };
                          setOptions(next);
                        }}
                        className="w-28 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 tabular-nums focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-gray-600 mb-1">
                        Double-Sided (₹)
                      </label>
                      <input
                        type="number"
                        required
                        min="0"
                        step="0.5"
                        value={opt.doublePrice}
                        placeholder="0"
                        onChange={(e) => {
                          const next = [...options];
                          next[idx] = { ...next[idx], doublePrice: e.target.value };
                          setOptions(next);
                        }}
                        className="w-28 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 tabular-nums focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={options.length <= 1}
                    onClick={() =>
                      setOptions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Optional Finishing Extras */}
        <div className="space-y-3 border-t border-gray-100 pt-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">
                Finishing &amp; Extras (Optional)
              </h2>
              <p className="text-xs text-gray-500">
                Binding, lamination, stapling, or folders
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setAddons((prev) => [...prev, { name: '', price: '' }])
              }
              className="glass-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-gray-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Extra</span>
            </button>
          </div>

          {addons.length > 0 && (
            <div className="space-y-2">
              {addons.map((addon, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3"
                >
                  <input
                    type="text"
                    value={addon.name}
                    placeholder="e.g. Spiral Binding"
                    onChange={(e) => {
                      const next = [...addons];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setAddons(next);
                    }}
                    className="flex-1 min-w-[10rem] rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-700 focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-gray-500">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={addon.price}
                      placeholder="0"
                      onChange={(e) => {
                        const next = [...addons];
                        next[idx] = { ...next[idx], price: e.target.value };
                        setAddons(next);
                      }}
                      className="w-24 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 tabular-nums focus:border-blue-700 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setAddons((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Remove extra"
                    className="inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white p-2 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="glass-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-semibold disabled:opacity-50"
        >
          <QrCode className="h-4 w-4" />
          <span>{saving ? 'Creating Shop...' : 'Save & Generate Counter QR'}</span>
        </button>
      </form>
    </div>
  );
}
