import { useRef, useState } from 'react';
import {
  FileUp,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CVProfile, RegionFilter } from '../types';

interface CvProfileViewProps {
  profile: CVProfile | null;
  uploading: boolean;
  onUploadFile: (file: File, autoSearch: boolean) => void;
  onUpdateProfile: (profile: CVProfile) => void;
  onClearProfile: () => void;
  onRunMatchedSearch: (query: string, region: RegionFilter, visaOnly: boolean) => void;
}

const REGION_OPTIONS: RegionFilter[] = [
  'Global',
  'Europe',
  'Gulf/UAE',
  'UK',
  'Canada',
  'Australia',
];

export function CvProfileView({
  profile,
  uploading,
  onUploadFile,
  onUpdateProfile,
  onClearProfile,
  onRunMatchedSearch,
}: CvProfileViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [newSkill, setNewSkill] = useState('');
  const [newCountry, setNewCountry] = useState('');
  const [preferredRegion, setPreferredRegion] = useState<RegionFilter>('Global');
  const [visaOnly, setVisaOnly] = useState(true);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file, false);
    }
    e.target.value = '';
  };

  if (!profile) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center justify-center px-6 py-20 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700">
          <FileUp className="h-5 w-5" />
        </div>
        <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-slate-900">
          Upload your CV for automatic matching
        </h2>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
          Supports PDF, PNG, JPG, WebP images, or plain text resumes up to 10 MB. We extract your job title, skills, experience, and contact details so searches and cover letters match automatically.
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,application/pdf,image/png,image/jpeg,image/webp,text/plain"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
        >
          <FileUp className="h-4 w-4" />
          {uploading ? 'Extracting CV...' : 'Choose CV File'}
        </button>

        <p className="mt-4 text-xs text-slate-500">
          Your extracted profile is stored locally in this browser for instant reuse.
        </p>
      </div>
    );
  }

  const addSkill = () => {
    const val = newSkill.trim();
    if (!val) return;
    if (!profile.skills.some((s) => s.toLowerCase() === val.toLowerCase())) {
      onUpdateProfile({ ...profile, skills: [...profile.skills, val] });
    }
    setNewSkill('');
  };

  const addCountry = () => {
    const val = newCountry.trim();
    if (!val) return;
    if (!profile.targetCountries.some((c) => c.toLowerCase() === val.toLowerCase())) {
      onUpdateProfile({ ...profile, targetCountries: [...profile.targetCountries, val] });
    }
    setNewCountry('');
  };

  const handleLaunchMatch = () => {
    const destination =
      profile.targetCountries.length > 0
        ? profile.targetCountries.join(', ')
        : preferredRegion !== 'Global'
        ? preferredRegion
        : 'international locations';
    const query = `Latest ${profile.jobTitle} jobs in ${destination}${
      visaOnly ? ' with visa sponsorship' : ''
    }`;
    onRunMatchedSearch(query, preferredRegion, visaOnly);
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            CV Profile &amp; Job Matcher
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Source file: <span className="font-medium text-slate-700">{profile.fileName}</span>
            <span aria-hidden="true"> · </span>
            Edit any field below to sharpen live search matches and cover letter drafts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,application/pdf,image/png,image/jpeg,image/webp,text/plain"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <FileUp className="h-3.5 w-3.5" />
            {uploading ? 'Parsing...' : 'Replace CV'}
          </button>
          <button
            type="button"
            onClick={onClearProfile}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-red-700 transition-colors hover:border-red-200 hover:bg-red-50 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove
          </button>
        </div>
      </div>

      {/* Form fields */}
      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
          <input
            type="text"
            value={profile.fullName}
            onChange={(e) => onUpdateProfile({ ...profile, fullName: e.target.value })}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Primary Job Title
          </label>
          <input
            type="text"
            value={profile.jobTitle}
            onChange={(e) => onUpdateProfile({ ...profile, jobTitle: e.target.value })}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Years of Experience
          </label>
          <input
            type="text"
            value={profile.yearsExperience}
            onChange={(e) =>
              onUpdateProfile({ ...profile, yearsExperience: e.target.value })
            }
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Current Location
          </label>
          <input
            type="text"
            value={profile.currentLocation}
            onChange={(e) =>
              onUpdateProfile({ ...profile, currentLocation: e.target.value })
            }
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
          <input
            type="email"
            value={profile.email}
            onChange={(e) => onUpdateProfile({ ...profile, email: e.target.value })}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
          <input
            type="text"
            value={profile.phone}
            onChange={(e) => onUpdateProfile({ ...profile, phone: e.target.value })}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>
      </div>

      {/* Summary */}
      <div className="mt-5">
        <label className="mb-1 block text-xs font-semibold text-slate-700">
          Professional Summary
        </label>
        <textarea
          rows={3}
          value={profile.summary}
          onChange={(e) => onUpdateProfile({ ...profile, summary: e.target.value })}
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
        />
      </div>

      {/* Skills */}
      <div className="mt-6 border-t border-slate-200 pt-5">
        <label className="block text-xs font-semibold text-slate-700">
          Extracted Skills ({profile.skills.length})
        </label>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {profile.skills.map((skill) => (
            <button
              key={skill}
              type="button"
              onClick={() =>
                onUpdateProfile({
                  ...profile,
                  skills: profile.skills.filter((s) => s !== skill),
                })
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              title="Click to remove skill"
            >
              <span>{skill}</span>
              <X className="h-3 w-3 text-slate-400" />
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={newSkill}
            onChange={(e) => setNewSkill(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addSkill();
              }
            }}
            placeholder="Add a skill (e.g. HACCP, Forklift, AutoCAD)"
            className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          <button
            type="button"
            onClick={addSkill}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>
      </div>

      {/* Target Countries */}
      <div className="mt-6 border-t border-slate-200 pt-5">
        <label className="block text-xs font-semibold text-slate-700">
          Target Countries
        </label>
        <p className="mt-0.5 text-xs text-slate-500">
          Add specific countries you want to relocate to or work in (e.g. Greece, Poland, UAE, Germany, UK).
        </p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {profile.targetCountries.length === 0 ? (
            <span className="text-xs text-slate-400">
              No specific countries added yet — searches will use your selected region below.
            </span>
          ) : (
            profile.targetCountries.map((country) => (
              <button
                key={country}
                type="button"
                onClick={() =>
                  onUpdateProfile({
                    ...profile,
                    targetCountries: profile.targetCountries.filter((c) => c !== country),
                  })
                }
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                title="Click to remove country"
              >
                <span>{country}</span>
                <X className="h-3 w-3" />
              </button>
            ))
          )}
        </div>
        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={newCountry}
            onChange={(e) => setNewCountry(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCountry();
              }
            }}
            placeholder="Add target country (e.g. Greece, Poland, Canada)"
            className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          <button
            type="button"
            onClick={addCountry}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>
      </div>

      {/* Launch matched live search */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={preferredRegion}
            onChange={(e) => setPreferredRegion(e.target.value as RegionFilter)}
            className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
            aria-label="Target region"
          >
            {REGION_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {r === 'Global' ? 'Global (All Regions)' : r}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={visaOnly}
              onChange={(e) => setVisaOnly(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            Visa Sponsorship Only
          </label>
        </div>

        <button
          type="button"
          onClick={handleLaunchMatch}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <Search className="h-3.5 w-3.5" />
          Find Matching Live Jobs
        </button>
      </div>
    </div>
  );
}
