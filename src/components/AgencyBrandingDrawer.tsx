import { useEffect, useRef } from 'react';
import { Building2, EyeOff, Trash2, Upload, X } from 'lucide-react';
import { AgencyBranding } from '../types';

interface AgencyBrandingDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  branding: AgencyBranding;
  onChange: (next: AgencyBranding) => void;
}

export function AgencyBrandingDrawer({
  isOpen,
  onClose,
  branding,
  onChange,
}: AgencyBrandingDrawerProps) {
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleLogoPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type.toLowerCase())) {
      return;
    }
    if (file.size > 4 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({ ...branding, logoDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="agency-branding-title"
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-4 w-4 text-slate-700" />
            <h2
              id="agency-branding-title"
              className="font-display text-base font-bold text-slate-900"
            >
              Agency Branding
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close agency branding"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <p className="text-xs leading-relaxed text-slate-600">
            Configure your recruitment agency identity to stamp your logo and contact details onto tailored CVs, cover letters, PDFs, and Word exports.
          </p>

          {/* Logo upload */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-700">
              Agency Logo (PNG/JPG)
            </label>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              onChange={handleLogoPicked}
              className="hidden"
            />
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50 p-1.5">
                {branding.logoDataUrl ? (
                  <img
                    src={branding.logoDataUrl}
                    alt="Agency logo"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">No logo</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Logo
                </button>
                {branding.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...branding, logoDataUrl: null })}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                  >
                    <Trash2 className="h-3 w-3" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Agency Name
              </label>
              <input
                type="text"
                value={branding.agencyName}
                onChange={(e) => onChange({ ...branding, agencyName: e.target.value })}
                placeholder="e.g., Horizon Global Staffing"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Agency Email
              </label>
              <input
                type="email"
                value={branding.agencyEmail}
                onChange={(e) => onChange({ ...branding, agencyEmail: e.target.value })}
                placeholder="placements@agency.com"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Agency Phone
              </label>
              <input
                type="text"
                value={branding.agencyPhone}
                onChange={(e) => onChange({ ...branding, agencyPhone: e.target.value })}
                placeholder="+44 20 7946 0000"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Agency Website
              </label>
              <input
                type="text"
                value={branding.agencyWebsite}
                onChange={(e) => onChange({ ...branding, agencyWebsite: e.target.value })}
                placeholder="https://horizonglobalstaffing.com"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          {/* Blind CV Mode toggle */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label className="flex cursor-pointer items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <EyeOff className="h-3.5 w-3.5 text-slate-700" />
                  <span>Blind CV Mode</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  Hide candidate personal phone and email and replace them with your Agency Contact Details on previews, PDF/Word CVs, cover letters, and pitch emails.
                </p>
              </div>
              <input
                type="checkbox"
                checked={branding.blindCvMode}
                onChange={(e) =>
                  onChange({ ...branding, blindCvMode: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
