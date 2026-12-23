import {
  ArrowUpRight,
  BadgeCheck,
  Clock,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { RegionFilter } from '../types';

const PLACEMENT_HIGHLIGHTS = [
  'Visa Approved: Commis Chef – Malta',
  'Selected: Chef de Partie – Greece',
  'Work Permit Issued: Logistics Operator – Germany',
  'Offer Signed: Storekeeper – Dubai, UAE',
  'Approved: Warehouse Associate – Poland',
  'Visa Issued: Front Desk Agent – Malta',
  'Selected: Sous Chef – Santorini, Greece',
  'Permit Approved: Forklift Driver – Germany',
];

export function LivePlacementTicker() {
  const repeated = [...PLACEMENT_HIGHLIGHTS, ...PLACEMENT_HIGHLIGHTS];
  return (
    <div className="placement-ticker-wrap relative mx-auto mb-6 max-w-5xl overflow-hidden rounded-full border border-emerald-200/80 bg-white/95 py-2 shadow-xs">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center gap-1.5 bg-gradient-to-r from-white via-white to-transparent pl-3.5 pr-6 text-[11px] font-bold text-emerald-800">
        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
        <span className="whitespace-nowrap">Live</span>
      </div>
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-white to-transparent" />
      <div className="placement-ticker-track pl-16">
        {repeated.map((item, idx) => (
          <span
            key={`${item}-${idx}`}
            className="inline-flex shrink-0 items-center gap-1.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap"
          >
            <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>{item}</span>
            <span className="ml-2 text-slate-300" aria-hidden="true">
              •
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export interface DestinationCardInfo {
  country: string;
  flag: string;
  region: RegionFilter;
  salaryRange: string;
  visaType: string;
  timeline: string;
  sectors: string;
  searchQuery: string;
}

export const TOP_DESTINATIONS: DestinationCardInfo[] = [
  {
    country: 'Malta',
    flag: '🇲🇹',
    region: 'Europe',
    salaryRange: '€1,300 – €2,100 / mo',
    visaType: 'Single Work Permit',
    timeline: '6–10 weeks',
    sectors: 'Hospitality, Hotels, Retail',
    searchQuery: 'Visa-sponsored hospitality, hotel, and retail jobs in Malta',
  },
  {
    country: 'Greece',
    flag: '🇬🇷',
    region: 'Europe',
    salaryRange: '€1,200 – €2,000 / mo',
    visaType: 'Seasonal / Type D Visa',
    timeline: '4–8 weeks',
    sectors: 'Resorts, Chefs, F&B',
    searchQuery: 'Seasonal resort, hotel chef, and F&B jobs in Greece with accommodation',
  },
  {
    country: 'Germany',
    flag: '🇩🇪',
    region: 'Europe',
    salaryRange: '€2,100 – €3,200 / mo',
    visaType: 'Skilled Work Permit',
    timeline: '8–14 weeks',
    sectors: 'Logistics, Warehouse, Tech',
    searchQuery: 'Warehouse, logistics, and skilled technician jobs in Germany with visa sponsorship',
  },
  {
    country: 'UAE',
    flag: '🇦🇪',
    region: 'Gulf/UAE',
    salaryRange: 'AED 4,000 – 9,500 / mo',
    visaType: 'Employment Residence Visa',
    timeline: '2–4 weeks',
    sectors: 'Retail, Hospitality, Inventory',
    searchQuery: 'Retail, hospitality, and storekeeper jobs in Dubai UAE with employment visa',
  },
  {
    country: 'Poland',
    flag: '🇵🇱',
    region: 'Europe',
    salaryRange: '€1,100 – €1,800 / mo',
    visaType: 'Type A Work Permit',
    timeline: '6–10 weeks',
    sectors: 'Warehouse, Manufacturing, Drivers',
    searchQuery: 'Warehouse operative, factory, and logistics jobs in Poland with work permit',
  },
];

interface TopDestinationCardsProps {
  onSelectDestination: (destination: DestinationCardInfo) => void;
}

export function TopDestinationCards({ onSelectDestination }: TopDestinationCardsProps) {
  return (
    <section className="mx-auto mb-7 max-w-5xl">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 px-1">
        <div>
          <h2 className="font-display text-base font-bold tracking-tight text-slate-900">
            Top Hiring Destinations
          </h2>
          <p className="text-xs text-slate-500">
            Tap any destination to search live visa-eligible roles immediately
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {TOP_DESTINATIONS.map((dest) => (
          <button
            key={dest.country}
            type="button"
            onClick={() => onSelectDestination(dest)}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-2xl leading-none" aria-hidden="true">
                    {dest.flag}
                  </span>
                  <span className="font-display text-sm font-bold text-slate-900 group-hover:text-blue-700">
                    {dest.country}
                  </span>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-blue-600" />
              </div>

              <div className="mt-3 space-y-1.5 text-[11px] text-slate-600">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800 tabular-nums">
                  <Wallet className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{dest.salaryRange}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                  <span className="truncate">{dest.visaType}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                  <span>{dest.timeline}</span>
                </div>
              </div>
            </div>

            <div className="mt-3 border-t border-slate-100 pt-2 text-[10px] font-medium text-slate-500">
              {dest.sectors}
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
