import { FileText, MapPin, Search, UserCheck } from 'lucide-react';
import { CVProfile, RegionFilter } from '../types';

interface CvExtractedCardProps {
  profile: CVProfile;
  onSearchWithCountry: (role: string, target: string, region?: RegionFilter) => void;
  onOpenProfileView: () => void;
}

const QUICK_DESTINATIONS: Array<{ label: string; region: RegionFilter }> = [
  { label: 'Europe', region: 'Europe' },
  { label: 'Gulf/UAE', region: 'Gulf/UAE' },
  { label: 'UK', region: 'UK' },
  { label: 'Canada', region: 'Canada' },
  { label: 'Australia', region: 'Australia' },
];

export function CvExtractedCard({
  profile,
  onSearchWithCountry,
  onOpenProfileView,
}: CvExtractedCardProps) {
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <UserCheck className="h-3.5 w-3.5 shrink-0" />
            <span>CV Extracted Successfully</span>
          </div>
          <h3 className="mt-1 font-display text-base font-bold text-slate-900">
            {profile.fullName} — {profile.jobTitle}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
            <span className="tabular-nums">{profile.yearsExperience}</span>
            {profile.currentLocation && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>{profile.currentLocation}</span>
              </>
            )}
            {profile.email && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono text-[11px]">{profile.email}</span>
              </>
            )}
            {profile.phone && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono text-[11px]">{profile.phone}</span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenProfileView}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0"
        >
          <FileText className="h-3.5 w-3.5" />
          Edit Profile
        </button>
      </div>

      {profile.skills.length > 0 && (
        <div className="mt-3 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">Key Skills: </span>
          <span>{profile.skills.slice(0, 10).join(' · ')}</span>
        </div>
      )}

      {profile.targetCountries.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
          <MapPin className="h-3.5 w-3.5 text-slate-400" />
          <span className="font-semibold text-slate-800">Detected Destinations: </span>
          <span>{profile.targetCountries.join(', ')}</span>
        </div>
      )}

      <div className="mt-3 border-t border-slate-100 pt-3">
        <div className="mb-2 text-[11px] font-semibold text-slate-500">
          Quick-search this CV in another region:
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_DESTINATIONS.map((dest) => (
            <button
              key={dest.label}
              type="button"
              onClick={() =>
                onSearchWithCountry(
                  profile.jobTitle,
                  `${profile.jobTitle} jobs in ${dest.label} visa sponsorship`,
                  dest.region
                )
              }
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap shrink-0"
            >
              <Search className="h-3 w-3 text-slate-400" />
              {dest.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
