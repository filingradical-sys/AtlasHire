import { useRef, useState } from 'react';
import mammoth from 'mammoth';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileText,
  FileUp,
  Loader2,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { formatBytes } from '../utils/exportUtils';

interface PublicApplyViewProps {
  onGoToTailor: () => void;
  onGoToJobs: () => void;
}

const ROLE_OPTIONS = [
  'Commis Chef',
  'Chef de Partie',
  'Sous Chef',
  'Head Chef',
  'Cook / Line Cook',
  'Kitchen Helper / Steward',
  'Bakery / Pastry Chef',
  'Waiter / Waitress',
  'Hotel Receptionist',
  'Housekeeping Attendant',
  'Warehouse Operative',
  'Storekeeper / Inventory',
  'Forklift Driver',
  'Electrician',
  'Plumber / HVAC Technician',
  'Welder / Fabricator',
  'Registered Nurse',
  'Caregiver / Healthcare Assistant',
  'Delivery / Truck Driver',
  'Other',
];

const COUNTRY_OPTIONS = [
  'Malta',
  'Greece',
  'Germany',
  'UAE (Dubai / Abu Dhabi)',
  'Poland',
  'Portugal',
  'Croatia',
  'Cyprus',
  'United Kingdom',
  'Canada',
  'Australia',
  'Qatar',
  'Saudi Arabia',
  'Netherlands',
  'Other',
];

interface SelectedUpload {
  file: File;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
  textContent?: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function inferMimeType(file: File): string {
  if (file.type) return file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'docx')
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'md') return 'text/markdown';
  if (ext === 'csv') return 'text/csv';
  return 'text/plain';
}

export function PublicApplyView({
  onGoToTailor,
  onGoToJobs,
}: PublicApplyViewProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [roleChoice, setRoleChoice] = useState('Commis Chef');
  const [customRole, setCustomRole] = useState('');
  const [countryChoice, setCountryChoice] = useState('Malta');
  const [customCountry, setCustomCountry] = useState('');
  const [yearsExperience, setYearsExperience] = useState('3');
  const [currentLocation, setCurrentLocation] = useState('');
  const [summary, setSummary] = useState('');

  const [cvFile, setCvFile] = useState<SelectedUpload | null>(null);
  const [photoFile, setPhotoFile] = useState<SelectedUpload | null>(null);
  const [passportFile, setPassportFile] = useState<SelectedUpload | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [receipt, setReceipt] = useState<{
    candidateCode: string;
    fullName: string;
    documentsSaved: number;
  } | null>(null);

  const cvInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const passportInputRef = useRef<HTMLInputElement>(null);

  const readFile = async (
    file: File,
    kind: 'cv' | 'photo' | 'passport'
  ): Promise<SelectedUpload | null> => {
    setErrorMsg('');
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg(`${kind.toUpperCase()} file must be under 6 MB.`);
      return null;
    }

    const mimeType = inferMimeType(file);
    if (
      kind === 'photo' &&
      !['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(mimeType)
    ) {
      setErrorMsg('Profile photo must be PNG, JPG, or WebP.');
      return null;
    }

    const dataBase64 = await fileToBase64(file);
    let textContent: string | undefined;

    if (kind === 'cv') {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (ext === 'docx') {
        try {
          const arrayBuffer = await file.arrayBuffer();
          const result = await mammoth.extractRawText({ arrayBuffer });
          textContent = result.value.trim();
        } catch {
          // Keep original file attached even if text extraction fails
        }
      } else if (mimeType.startsWith('text/')) {
        textContent = await file.text();
      }
    }

    return {
      file,
      fileName: file.name,
      mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
      sizeBytes: file.size,
      dataBase64,
      textContent,
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const resolvedRole =
      roleChoice === 'Other' ? customRole.trim() : roleChoice;
    const resolvedCountry =
      countryChoice === 'Other' ? customCountry.trim() : countryChoice;

    if (!fullName.trim() || !phone.trim() || !email.trim()) {
      setErrorMsg('Please fill in your full name, phone/WhatsApp, and email.');
      return;
    }
    if (!resolvedRole) {
      setErrorMsg('Please specify your preferred job role.');
      return;
    }
    if (!resolvedCountry) {
      setErrorMsg('Please specify your preferred target country.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          jobTitle: resolvedRole,
          targetCountry: resolvedCountry,
          yearsExperience: `${yearsExperience || 0} years`,
          currentLocation: currentLocation.trim(),
          summary: summary.trim(),
          cvTextContent: cvFile?.textContent || '',
          cvFile: cvFile
            ? {
                fileName: cvFile.fileName,
                mimeType: cvFile.mimeType,
                dataBase64: cvFile.dataBase64,
              }
            : null,
          photoFile: photoFile
            ? {
                fileName: photoFile.fileName,
                mimeType: photoFile.mimeType,
                dataBase64: photoFile.dataBase64,
              }
            : null,
          passportFile: passportFile
            ? {
                fileName: passportFile.fileName,
                mimeType: passportFile.mimeType,
                dataBase64: passportFile.dataBase64,
              }
            : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit your registration.');
      }

      setReceipt({
        candidateCode: data.candidateCode,
        fullName: data.fullName,
        documentsSaved: data.documentsSaved || 0,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Submission failed. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setFullName('');
    setPhone('');
    setEmail('');
    setCustomRole('');
    setCustomCountry('');
    setYearsExperience('3');
    setCurrentLocation('');
    setSummary('');
    setCvFile(null);
    setPhotoFile(null);
    setPassportFile(null);
    setReceipt(null);
    setErrorMsg('');
  };

  if (receipt) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-8">
        <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-slate-900">
            Application Received
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Thank you, <span className="font-semibold text-slate-900">{receipt.fullName}</span>. Your profile and{' '}
            <span className="font-mono font-semibold tabular-nums">
              {receipt.documentsSaved}
            </span>{' '}
            uploaded {receipt.documentsSaved === 1 ? 'document have' : 'documents have'} been securely registered for our recruitment team.
          </p>

          <div className="mx-auto mt-6 inline-block rounded-xl border border-slate-200 bg-slate-50 px-6 py-3">
            <div className="text-[11px] font-medium text-slate-500">
              Candidate Reference ID
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold tracking-wide text-slate-900 tabular-nums">
              {receipt.candidateCode}
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToJobs}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-blue-700 px-5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              Browse Live Jobs
            </button>
            <button
              type="button"
              onClick={onGoToTailor}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              Format My CV
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-10 items-center justify-center rounded-lg px-4 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
            >
              Submit Another
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8">
      <div className="border-b border-slate-200 pb-5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
          <UserPlus className="h-3.5 w-3.5" />
          <span>Public Candidate Portal</span>
        </div>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Apply / Register as Candidate
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
          Submit your profile once to be considered by overseas employers and licensed hotels across Europe, the Gulf, UK, Canada, and Australia.
        </p>
      </div>

      {errorMsg && (
        <div className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        {/* Personal Details */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="font-display text-sm font-bold text-slate-900">
            1. Contact & Personal Details
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Full Name (as on Passport) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Arjun Patel"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Phone / WhatsApp <span className="text-red-600">*</span>
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g., +91 98765 43210"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Email Address <span className="text-red-600">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g., arjun.patel@email.com"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Current City / Country
              </label>
              <input
                type="text"
                value={currentLocation}
                onChange={(e) => setCurrentLocation(e.target.value)}
                placeholder="e.g., Mumbai, India"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Years of Experience <span className="text-red-600">*</span>
              </label>
              <input
                type="number"
                min={0}
                max={50}
                required
                value={yearsExperience}
                onChange={(e) => setYearsExperience(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>
        </section>

        {/* Role & Destination */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="font-display text-sm font-bold text-slate-900">
            2. Preferred Role & Destination
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Preferred Job Role <span className="text-red-600">*</span>
              </label>
              <select
                value={roleChoice}
                onChange={(e) => setRoleChoice(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              {roleChoice === 'Other' && (
                <input
                  type="text"
                  required
                  value={customRole}
                  onChange={(e) => setCustomRole(e.target.value)}
                  placeholder="Enter your job role"
                  className="mt-2 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Preferred Target Country <span className="text-red-600">*</span>
              </label>
              <select
                value={countryChoice}
                onChange={(e) => setCountryChoice(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              >
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {countryChoice === 'Other' && (
                <input
                  type="text"
                  required
                  value={customCountry}
                  onChange={(e) => setCustomCountry(e.target.value)}
                  placeholder="Enter target country"
                  className="mt-2 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Brief Experience Summary / Key Skills (Optional)
              </label>
              <textarea
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="e.g., 4 years in 5-star hotel kitchens (cold kitchen & grill), HACCP certified, ready to relocate immediately."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>
        </section>

        {/* Document Uploads */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-slate-900">
              3. Documents Upload
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Accessible only to verified recruiters
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {/* CV */}
            <div className="flex flex-col justify-between rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <FileText className="h-3.5 w-3.5 text-blue-700" />
                  <span>CV / Resume</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  PDF, DOCX, Image, or TXT (max 6 MB)
                </p>
                {cvFile && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">
                        {cvFile.fileName}
                      </div>
                      <div className="font-mono text-slate-400 tabular-nums">
                        {formatBytes(cvFile.sizeBytes)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCvFile(null)}
                      className="text-slate-400 hover:text-red-700"
                      aria-label="Remove CV"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <input
                ref={cvInputRef}
                type="file"
                accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt,.md,.csv"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) {
                    const parsed = await readFile(file, 'cv');
                    if (parsed) setCvFile(parsed);
                  }
                }}
              />
              <button
                type="button"
                onClick={() => cvInputRef.current?.click()}
                className="mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-800"
              >
                <FileUp className="h-3.5 w-3.5" />
                {cvFile ? 'Replace CV' : 'Upload CV'}
              </button>
            </div>

            {/* Profile Photo */}
            <div className="flex flex-col justify-between rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Camera className="h-3.5 w-3.5 text-blue-700" />
                  <span>Profile Photo</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  PNG, JPG, or WebP (optional, max 6 MB)
                </p>
                {photoFile && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">
                        {photoFile.fileName}
                      </div>
                      <div className="font-mono text-slate-400 tabular-nums">
                        {formatBytes(photoFile.sizeBytes)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPhotoFile(null)}
                      className="text-slate-400 hover:text-red-700"
                      aria-label="Remove photo"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) {
                    const parsed = await readFile(file, 'photo');
                    if (parsed) setPhotoFile(parsed);
                  }
                }}
              />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-800"
              >
                <Camera className="h-3.5 w-3.5" />
                {photoFile ? 'Replace Photo' : 'Upload Photo'}
              </button>
            </div>

            {/* Passport Scan */}
            <div className="flex flex-col justify-between rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <ShieldCheck className="h-3.5 w-3.5 text-blue-700" />
                  <span>Passport Scan</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  PDF or Image (optional, max 6 MB)
                </p>
                {passportFile && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">
                        {passportFile.fileName}
                      </div>
                      <div className="font-mono text-slate-400 tabular-nums">
                        {formatBytes(passportFile.sizeBytes)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPassportFile(null)}
                      className="text-slate-400 hover:text-red-700"
                      aria-label="Remove passport"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <input
                ref={passportInputRef}
                type="file"
                accept=".pdf,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) {
                    const parsed = await readFile(file, 'passport');
                    if (parsed) setPassportFile(parsed);
                  }
                }}
              />
              <button
                type="button"
                onClick={() => passportInputRef.current?.click()}
                className="mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-800"
              >
                <FileUp className="h-3.5 w-3.5" />
                {passportFile ? 'Replace Passport' : 'Upload Passport'}
              </button>
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-500">
            By submitting, you consent to our recruitment team reviewing your CV and contacting you about matching job opportunities.
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-blue-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Submitting Application...
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                Submit Registration
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
