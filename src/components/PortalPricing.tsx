import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Globe2,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  Rocket,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { AgencyBranding, PortalInquiry, PortalPlanId } from '../types';

export const B2B_INQUIRIES_FALLBACK_KEY = 'atlashire_portal_inquiries_fallback';

export type PricingCurrency = 'USD' | 'INR' | 'EUR' | 'AED';

export const CURRENCY_CONFIG: Record<
  PricingCurrency,
  { code: PricingCurrency; label: string; symbol: string; rate: number }
> = {
  USD: { code: 'USD', label: 'USD $', symbol: '$', rate: 1 },
  INR: { code: 'INR', label: 'INR ₹', symbol: '₹', rate: 84 },
  EUR: { code: 'EUR', label: 'EUR €', symbol: '€', rate: 0.92 },
  AED: { code: 'AED', label: 'AED', symbol: 'AED ', rate: 3.67 },
};

export function formatTierPrice(priceUsd: number, currency: PricingCurrency): string {
  const cfg = CURRENCY_CONFIG[currency];
  const raw = Math.round(priceUsd * cfg.rate);
  if (currency === 'INR') {
    return `${cfg.symbol}${raw.toLocaleString('en-IN')}`;
  }
  return `${cfg.symbol}${raw.toLocaleString('en-US')}`;
}

export function CurrencySwitcherPill({
  currency,
  onChange,
  dark = false,
}: {
  currency: PricingCurrency;
  onChange: (next: PricingCurrency) => void;
  dark?: boolean;
}) {
  const codes: PricingCurrency[] = ['USD', 'INR', 'EUR', 'AED'];
  return (
    <div
      className={`inline-flex items-center gap-0.5 rounded-full p-1 text-[11px] font-semibold ${
        dark
          ? 'border border-white/15 bg-white/10 text-slate-200 backdrop-blur-sm'
          : 'border border-slate-200 bg-slate-100 text-slate-600'
      }`}
      role="group"
      aria-label="Select display currency"
    >
      {codes.map((code) => {
        const active = currency === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => onChange(code)}
            className={`rounded-full px-3 py-1 transition-all whitespace-nowrap ${
              active
                ? dark
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'bg-[#0F172A] text-white shadow-sm'
                : dark
                  ? 'text-slate-200 hover:bg-white/10'
                  : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {CURRENCY_CONFIG[code].label}
          </button>
        );
      })}
    </div>
  );
}

export interface PortalPricingTier {
  id: PortalPlanId;
  name: string;
  priceLabel: string;
  priceUsd: number;
  billingNote: string;
  subtitle: string;
  featured?: boolean;
  dark?: boolean;
  badge?: string;
  ctaLabel: string;
  features: string[];
}

export const PORTAL_PRICING_TIERS: PortalPricingTier[] = [
  {
    id: 'starter',
    name: 'Starter Agency Pack',
    priceLabel: '$999',
    priceUsd: 999,
    billingNote: 'One-Time Setup',
    subtitle: 'Best for Independent Visa Agents & Solo Consultants',
    ctaLabel: 'Get Starter Pack ($999)',
    features: [
      'White-Label Branded Portal (Your Logo, Name & Domain)',
      'Live AI Global Job & Visa Search Engine',
      'AI Executive CV Tailor & Word/PDF Generator',
      'Client Registration & Strict Data Isolation',
      'Admin Dashboard with 1-Click Client Email Apply',
      'Basic Email & Setup Support (48-Hour Delivery)',
    ],
  },
  {
    id: 'growth',
    name: 'Growth Business Pro',
    priceLabel: '$1,990',
    priceUsd: 1990,
    billingNote: 'One-Time Setup',
    subtitle: 'Best for Growing Immigration & Overseas Placement Firms',
    featured: true,
    dark: true,
    badge: 'MOST POPULAR',
    ctaLabel: 'Launch Growth Pro ($1,990)',
    features: [
      'Everything in Starter Pack ($999)',
      'Full Cloud Database Sync (Multi-Recruiter Team Access)',
      'Bulk Candidate Roster & Blind-CV White-Labeling',
      'Country Visa & Document Checklist Generator',
      'Automated B2B Employer Pitch & Gmail Integration',
      'Priority WhatsApp Support + 1 Month Free Maintenance',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise White-Label Suite',
    priceLabel: '$4,999',
    priceUsd: 4999,
    billingNote: 'One-Time License',
    subtitle: 'Best for Multi-Branch Immigration Corporations & Enterprises',
    ctaLabel: 'Book Enterprise Suite ($4,999)',
    features: [
      'Everything in Growth Business Pro ($1,990)',
      'Full Source Code Ownership + Custom Server Deployment',
      'Unlimited Multi-Branch Staff & Sub-Admin Roles',
      'Custom API & CRM / WhatsApp Business Automation',
      'Custom Country Visa Workflows & Multi-Language UI',
      'Dedicated Account Manager + 6 Months VIP Tech Support',
    ],
  },
];

export function loadFallbackPortalInquiries(): PortalInquiry[] {
  try {
    const raw = localStorage.getItem(B2B_INQUIRIES_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFallbackPortalInquiry(inquiry: PortalInquiry) {
  try {
    const current = loadFallbackPortalInquiries();
    const next = [inquiry, ...current.filter((i) => i.id !== inquiry.id)].slice(0, 100);
    localStorage.setItem(B2B_INQUIRIES_FALLBACK_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
}

interface PricingCardGridProps {
  onSelectTier: (tier: PortalPricingTier) => void;
  currency?: PricingCurrency;
  compact?: boolean;
}

export function PricingCardGrid({
  onSelectTier,
  currency = 'USD',
  compact = false,
}: PricingCardGridProps) {
  return (
    <div
      className={`grid grid-cols-1 items-stretch gap-5 lg:grid-cols-3 ${
        compact ? '' : 'gap-6'
      }`}
    >
      {PORTAL_PRICING_TIERS.map((tier) => {
        const isDark = Boolean(tier.dark);
        const displayPrice = formatTierPrice(tier.priceUsd, currency);
        const ctaText =
          tier.id === 'starter'
            ? `Get Starter Pack (${displayPrice})`
            : tier.id === 'growth'
              ? `Launch Growth Pro (${displayPrice})`
              : `Book Enterprise Suite (${displayPrice})`;
        return (
          <article
            key={tier.id}
            className={`relative flex flex-col justify-between rounded-2xl p-6 transition-all duration-200 sm:p-7 ${
              isDark
                ? 'bg-[#0F172A] text-white shadow-[0_24px_60px_-15px_rgba(37,99,235,0.45)] ring-2 ring-blue-500/80 lg:-translate-y-1.5'
                : 'border border-slate-200/80 bg-white text-slate-900 shadow-sm hover:border-blue-200 hover:shadow-md'
            }`}
          >
            {tier.badge && (
              <div className="mb-4 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 px-3 py-1 text-[11px] font-bold tracking-wide text-white shadow-[0_0_20px_rgba(59,130,246,0.55)]">
                  <Sparkles className="h-3 w-3" />
                  {tier.badge}
                </span>
              </div>
            )}

            <div className="flex-1">
              <h3
                className={`font-display text-lg font-bold tracking-tight ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                {tier.name}
              </h3>
              <p
                className={`mt-1.5 text-xs leading-relaxed ${
                  isDark ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {tier.subtitle}
              </p>

              <div className="mt-5 flex items-baseline gap-2 border-b pb-5 border-slate-200/20">
                <span
                  className={`font-display text-4xl font-extrabold tracking-tight tabular-nums ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {displayPrice}
                </span>
                <span
                  className={`text-xs font-medium ${
                    isDark ? 'text-blue-200' : 'text-slate-500'
                  }`}
                >
                  {tier.billingNote}
                </span>
              </div>

              <ul className="mt-5 space-y-3">
                {tier.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5 text-xs leading-relaxed">
                    <span
                      className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full ${
                        isDark
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200'
                      }`}
                    >
                      <Check className="h-3 w-3" />
                    </span>
                    <span className={isDark ? 'text-slate-200' : 'text-slate-700'}>
                      {feat}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onSelectTier(tier)}
              className={`mt-7 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition-all whitespace-nowrap ${
                isDark
                  ? 'bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-white shadow-md hover:from-blue-500 hover:to-blue-700 hover:shadow-lg'
                  : 'bg-[#0F172A] text-white shadow-sm hover:bg-slate-800 hover:shadow-md'
              }`}
            >
              <Rocket className="h-3.5 w-3.5" />
              {ctaText}
            </button>
          </article>
        );
      })}
    </div>
  );
}

interface PortalPricingShowcaseProps {
  onSelectTier: (tier: PortalPricingTier) => void;
}

export function PortalPricingShowcase({ onSelectTier }: PortalPricingShowcaseProps) {
  const [currency, setCurrency] = useState<PricingCurrency>('USD');
  return (
    <section
      id="portal-licensing"
      className="mx-auto w-full max-w-[1320px] px-4 py-10 sm:px-6 lg:px-8"
    >
      <div className="rounded-3xl border border-slate-200/80 bg-white/95 px-5 py-10 shadow-sm sm:px-10 sm:py-12">
        <div className="mx-auto max-w-2xl text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            <Rocket className="h-3.5 w-3.5" />
            <span>White-Label SaaS Licensing</span>
          </div>
          <h2 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
            Launch Your Own Immigration &amp; Recruitment Portal
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
            Deploy this exact AI job search, CV tailoring, visa checklist, and client isolation platform under your own agency brand, domain, and team.
          </p>
          <div className="mt-5 flex flex-col items-center gap-2">
            <CurrencySwitcherPill currency={currency} onChange={setCurrency} />
            {currency !== 'USD' && (
              <span className="text-[11px] text-slate-400">
                Approx. conversion from USD (settled in USD or agreed currency)
              </span>
            )}
          </div>
        </div>

        <div className="mt-9">
          <PricingCardGrid currency={currency} onSelectTier={onSelectTier} />
        </div>
      </div>
    </section>
  );
}

interface PortalPricingModalProps {
  isOpen: boolean;
  initialTier?: PortalPricingTier | null;
  agencyBranding?: AgencyBranding;
  onClose: () => void;
}

export function PortalPricingModal({
  isOpen,
  initialTier = null,
  agencyBranding,
  onClose,
}: PortalPricingModalProps) {
  const [selectedTier, setSelectedTier] = useState<PortalPricingTier | null>(initialTier);
  const [currency, setCurrency] = useState<PricingCurrency>('USD');
  const [businessName, setBusinessName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [targetCountry, setTargetCountry] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedInquiry, setSubmittedInquiry] = useState<PortalInquiry | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedTier(initialTier);
      setErrorMsg('');
      setSubmittedInquiry(null);
    }
  }, [isOpen, initialTier]);

  if (!isOpen) return null;

  const salesEmail = agencyBranding?.agencyEmail?.trim() || 'filing.radical@gmail.com';
  const salesPhoneDigits = (agencyBranding?.agencyPhone || '').replace(/[^\d]/g, '');

  const buildWhatsAppLink = (inq: PortalInquiry) => {
    const message = `Hi AtlasHire team, I just requested the ${inq.packageName} (${inq.priceUsd ? `$${inq.priceUsd.toLocaleString()}` : ''}) portal setup for ${inq.businessName} (Target: ${inq.targetCountry}). Contact: ${inq.contactPerson} (${inq.whatsapp}).`;
    return salesPhoneDigits
      ? `https://wa.me/${salesPhoneDigits}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
  };

  const buildEmailLink = (inq: PortalInquiry) => {
    const subject = `Portal Setup Inquiry: ${inq.packageName} — ${inq.businessName}`;
    const body = `Hello Team,\n\nI would like to schedule a live demo / portal setup for:\n\nPackage: ${inq.packageName} ($${inq.priceUsd.toLocaleString()})\nBusiness / Agency: ${inq.businessName}\nContact Person: ${inq.contactPerson}\nWhatsApp: ${inq.whatsapp}\nEmail: ${inq.email}\nTarget Country: ${inq.targetCountry}${inq.notes ? `\nNotes: ${inq.notes}` : ''}\n\nPlease share the next steps and demo availability.\n`;
    return `mailto:${encodeURIComponent(salesEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTier) return;
    setErrorMsg('');
    setSubmitting(true);

    const payload = {
      packageId: selectedTier.id,
      packageName: selectedTier.name,
      priceUsd: selectedTier.priceUsd,
      businessName: businessName.trim(),
      contactPerson: contactPerson.trim(),
      whatsapp: whatsapp.trim(),
      email: email.trim(),
      targetCountry: targetCountry.trim(),
      notes: notes.trim(),
    };

    try {
      const res = await fetch('/api/portal-inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save your inquiry.');
      }
      setSubmittedInquiry(data.inquiry as PortalInquiry);
      setBusinessName('');
      setContactPerson('');
      setWhatsapp('');
      setEmail('');
      setTargetCountry('');
      setNotes('');
    } catch (err) {
      // Save locally as backup if backend/network is temporarily unavailable
      const fallback: PortalInquiry = {
        id: `local-${Date.now()}`,
        packageId: selectedTier.id,
        packageName: selectedTier.name,
        priceUsd: selectedTier.priceUsd,
        businessName: payload.businessName,
        contactPerson: payload.contactPerson,
        whatsapp: payload.whatsapp,
        email: payload.email,
        targetCountry: payload.targetCountry,
        notes: payload.notes,
        status: 'New Lead',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      if (payload.businessName && payload.email && payload.whatsapp && payload.contactPerson) {
        saveFallbackPortalInquiry(fallback);
        setSubmittedInquiry(fallback);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Please complete all required fields.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Launch Your Own Immigration & Recruitment Portal"
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-[#F8FAFC] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Executive Dark Header */}
        <div className="hero-navy-surface relative flex shrink-0 items-start justify-between gap-4 px-6 py-5 text-white sm:px-8 sm:py-6">
          <div className="subtle-dot-grid pointer-events-none absolute inset-0 opacity-35" />
          <div className="relative z-10">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-0.5 text-[11px] font-semibold text-blue-200 ring-1 ring-white/20">
              <Sparkles className="h-3 w-3 text-emerald-300" />
              <span>White-Label Licensing &amp; Turnkey Setup</span>
            </div>
            <h2 className="mt-2 font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              Launch Your Own Immigration &amp; Recruitment Portal
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-slate-300 sm:text-sm">
              Choose a one-time setup tier to launch this complete AI recruitment &amp; visa platform under your own agency brand.
            </p>
            <div className="mt-3">
              <CurrencySwitcherPill currency={currency} onChange={setCurrency} dark />
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-slate-200 transition-colors hover:bg-white/20 hover:text-white"
            aria-label="Close pricing modal"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
          {submittedInquiry ? (
            <div className="mx-auto max-w-xl rounded-2xl border border-emerald-200 bg-white p-7 text-center shadow-sm sm:p-9">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
                <CheckCircle2 className="h-7 w-7" />
              </span>
              <h3 className="mt-4 font-display text-2xl font-bold text-slate-900">
                Demo &amp; Setup Request Received
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Thank you, <span className="font-semibold text-slate-900">{submittedInquiry.contactPerson}</span>. Our deployment team has received your inquiry for{' '}
                <span className="font-semibold text-blue-700">
                  {submittedInquiry.packageName} (${submittedInquiry.priceUsd.toLocaleString()})
                </span>{' '}
                for <span className="font-semibold text-slate-900">{submittedInquiry.businessName}</span>.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <a
                  href={buildWhatsAppLink(submittedInquiry)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" />
                  Chat on WhatsApp
                </a>
                <a
                  href={buildEmailLink(submittedInquiry)}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0F172A] px-5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-slate-800"
                >
                  <Mail className="h-4 w-4" />
                  Email Sales Team
                </a>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="mt-5 text-xs font-semibold text-slate-500 hover:text-slate-900"
              >
                Back to AtlasHire
              </button>
            </div>
          ) : selectedTier ? (
            <div className="mx-auto max-w-2xl">
              <button
                type="button"
                onClick={() => {
                  setSelectedTier(null);
                  setErrorMsg('');
                }}
                className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Compare all 3 packages
              </button>

              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-6 py-4">
                  <div>
                    <div className="text-[11px] font-semibold text-blue-700">
                      Request Portal Setup / Live Demo
                    </div>
                    <h3 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                      {selectedTier.name}
                    </h3>
                  </div>
                  <div className="rounded-xl bg-[#0F172A] px-3.5 py-1.5 text-sm font-bold text-white tabular-nums">
                    {formatTierPrice(selectedTier.priceUsd, currency)}{' '}
                    <span className="text-[11px] font-normal text-slate-300">
                      {selectedTier.billingNote}
                    </span>
                  </div>
                </div>

                <form onSubmit={handleSubmitInquiry} className="space-y-4 p-6">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Business / Agency Name <span className="text-red-600">*</span>
                      </label>
                      <div className="relative">
                        <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={businessName}
                          onChange={(e) => setBusinessName(e.target.value)}
                          placeholder="e.g., Horizon Global Careers"
                          className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Contact Person <span className="text-red-600">*</span>
                      </label>
                      <div className="relative">
                        <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={contactPerson}
                          onChange={(e) => setContactPerson(e.target.value)}
                          placeholder="Your full name"
                          className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        WhatsApp Number <span className="text-red-600">*</span>
                      </label>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="tel"
                          required
                          value={whatsapp}
                          onChange={(e) => setWhatsapp(e.target.value)}
                          placeholder="+971 50 123 4567"
                          className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Business Email <span className="text-red-600">*</span>
                      </label>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@youragency.com"
                          className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Target Country / Market <span className="text-red-600">*</span>
                    </label>
                    <div className="relative">
                      <Globe2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={targetCountry}
                        onChange={(e) => setTargetCountry(e.target.value)}
                        placeholder="e.g., Malta, Germany, UAE, Poland, Canada"
                        className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Launch Notes / Custom Requirements (Optional)
                    </label>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Custom domain, multi-branch team size, WhatsApp CRM integration, or preferred demo time..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>

                  {errorMsg && (
                    <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedTier(null)}
                      className="h-10 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-5 text-xs font-semibold text-white shadow-sm transition-all hover:from-blue-600 hover:to-blue-800 hover:shadow-md disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Submitting Request...
                        </>
                      ) : (
                        <>
                          <Rocket className="h-4 w-4" />
                          Submit Setup &amp; Demo Request
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          ) : (
            <PricingCardGrid
              compact
              currency={currency}
              onSelectTier={(tier) => {
                setSelectedTier(tier);
                setErrorMsg('');
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
