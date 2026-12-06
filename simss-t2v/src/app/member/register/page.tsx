'use client';

import { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  getRegionsAsync,
  getProvincesByRegionAsync,
  getCitiesByProvinceAsync,
  getCitiesByRegionAsync,
  getBarangaysByCityAsync,
} from '@/lib/locationService';
import type { Region, Province, CityMunicipality, Barangay } from '@/lib/locationService';
import type { RegistrationFormData, RegisteredMember } from '@/lib/types/member';
import { calculateAge } from '@/lib/utils/date';
import {
  MAX_PICTURE_BYTES,
  ALLOWED_CIVIL_STATUS,
  PHONE_PATTERN,
  EMAIL_PATTERN,
} from '@/lib/validation/memberRules';

import { createEmptyRegistrationForm } from '@/lib/types/member';

const NCR_CODE = '130000000';
const NCR_PROVINCE_CODE = 'NCR';

// Expanded inclusive gender choices
const ALLOWED_GENDER = new Set([
  'Male',
  'Female',
  'Non-binary',
  'Transgender',
  'Intersex',
  'Prefer not to say',
  'Other',
]);

type SelectChange = React.ChangeEvent<HTMLSelectElement>;

export default function RegisterMemberPage() {
  // Initialize form with defaults from environment variables
  const [formData, setFormData] = useState<RegistrationFormData>(() => ({
    ...createEmptyRegistrationForm(),
    region: process.env.NEXT_PUBLIC_DEFAULT_REGION_NAME || '',
    regionCode: process.env.NEXT_PUBLIC_DEFAULT_REGION_CODE || '',
    province: process.env.NEXT_PUBLIC_DEFAULT_PROVINCE_NAME || '',
    provinceCode: process.env.NEXT_PUBLIC_DEFAULT_PROVINCE_CODE || '',
    city: process.env.NEXT_PUBLIC_DEFAULT_CITY_NAME || '',
    cityCode: process.env.NEXT_PUBLIC_DEFAULT_CITY_CODE || '',
    barangay: process.env.NEXT_PUBLIC_DEFAULT_BARANGAY_NAME || '',
    barangayCode: process.env.NEXT_PUBLIC_DEFAULT_BARANGAY_CODE || '',
  }));

  const [regions, setRegions] = useState<Region[]>([]);
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [cities, setCities] = useState<CityMunicipality[]>([]);
  const [barangays, setBarangays] = useState<Barangay[]>([]);
  const [currentDate, setCurrentDate] = useState('');
  const [hasDataPrivacyConsent, setHasDataPrivacyConsent] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registeredMember, setRegisteredMember] = useState<RegisteredMember | null>(null);

  useEffect(() => {
    const now = new Date();
    setCurrentDate(
      [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-'),
    );
  }, []);

  const age = useMemo(
    () => calculateAge(formData.dateOfBirth, currentDate),
    [formData.dateOfBirth, currentDate],
  );
  const isMinor = age !== null && age < 18;

  useEffect(() => {
    if (isMinor) return;
    setFormData((prev) =>
      prev.guardianName === '' &&
      prev.guardianContact === '' &&
      prev.guardianRelationship === '' &&
      !prev.hasGuardianConsent
        ? prev
        : { ...prev, guardianName: '', guardianContact: '', guardianRelationship: '', hasGuardianConsent: false },
    );
  }, [isMinor]);

  const fail = (locationError: unknown) => {
    console.error('Location lookup failed:', locationError);
    setError('Location options could not be loaded. Please try again.');
  };

  // Load regions and pre-fetch cascading dropdown lists for the default configuration on mount
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const loadedRegions = await getRegionsAsync();
        if (!active) return;
        setRegions(loadedRegions);

        const defaultRegionCode = process.env.NEXT_PUBLIC_DEFAULT_REGION_CODE;
        const defaultProvinceCode = process.env.NEXT_PUBLIC_DEFAULT_PROVINCE_CODE;
        const defaultCityCode = process.env.NEXT_PUBLIC_DEFAULT_CITY_CODE;

        if (defaultRegionCode) {
          const loadedProvinces = await getProvincesByRegionAsync(defaultRegionCode);
          if (!active) return;
          setProvinces(loadedProvinces);

          if (defaultProvinceCode) {
            const loadedCities =
              defaultProvinceCode === NCR_PROVINCE_CODE
                ? await getCitiesByRegionAsync(NCR_CODE)
                : await getCitiesByProvinceAsync(defaultProvinceCode);
            if (!active) return;
            setCities(loadedCities);

            if (defaultCityCode) {
              const loadedBarangays = await getBarangaysByCityAsync(defaultCityCode);
              if (!active) return;
              setBarangays(loadedBarangays);
            }
          }
        }
      } catch (locationError) {
        if (active) fail(locationError);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const patch = (changes: Partial<RegistrationFormData>) =>
    setFormData((prev) => ({ ...prev, ...changes }));

  const handleRegionChange = async (event: SelectChange) => {
    const regionCode = event.target.value;
    const region = regions.find((item) => item.code === regionCode);
    patch({
      region: region?.name ?? '',
      regionCode,
      province: '', provinceCode: '',
      city: '', cityCode: '',
      barangay: '', barangayCode: '',
    });
    setProvinces([]);
    setCities([]);
    setBarangays([]);
    if (!regionCode) return;
    try {
      setProvinces(await getProvincesByRegionAsync(regionCode));
    } catch (locationError) {
      fail(locationError);
    }
  };

  const handleProvinceChange = async (event: SelectChange) => {
    const provinceCode = event.target.value;
    const province = provinces.find((item) => item.code === provinceCode);
    patch({
      province: province?.name ?? '',
      provinceCode,
      city: '', cityCode: '',
      barangay: '', barangayCode: '',
    });
    setCities([]);
    setBarangays([]);
    if (!provinceCode) return;
    try {
      setCities(
        provinceCode === NCR_PROVINCE_CODE
          ? await getCitiesByRegionAsync(NCR_CODE)
          : await getCitiesByProvinceAsync(provinceCode),
      );
    } catch (locationError) {
      fail(locationError);
    }
  };

  const handleCityChange = async (event: SelectChange) => {
    const cityCode = event.target.value;
    const city = cities.find((item) => item.code === cityCode);
    patch({ city: city?.name ?? '', cityCode, barangay: '', barangayCode: '' });
    setBarangays([]);
    if (!cityCode) return;
    try {
      setBarangays(await getBarangaysByCityAsync(cityCode));
    } catch (locationError) {
      fail(locationError);
    }
  };

  const handleBarangayChange = (event: SelectChange) => {
    const barangayCode = event.target.value;
    const barangay = barangays.find((item) => item.code === barangayCode);
    patch({ barangay: barangay?.name ?? '', barangayCode });
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = event.target;

    if (type === 'checkbox') {
      patch({ [name]: (event.target as HTMLInputElement).checked });
      return;
    }
    if (name === 'pin') {
      patch({ pin: value.replace(/\D/g, '').slice(0, 4) });
      return;
    }
    if (name === 'phoneNumber' || name === 'guardianContact') {
      patch({ [name]: value.replace(/\D/g, '').slice(0, 11) });
      return;
    }
    patch({ [name]: value });
  };

  const handlePictureChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_PICTURE_BYTES) {
      setError('Photo file size exceeds the 3MB limit.');
      event.target.value = '';
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => patch({ picture: String(reader.result ?? '') });
    reader.onerror = () => setError('The selected photo could not be read.');
    reader.readAsDataURL(file);
  };

  const validate = (): string | null => {
    if (!formData.firstName.trim() || !formData.lastName.trim()) return 'First and last name are required.';
    if (age === null) return 'Please enter a valid birth date that is not in the future.';
    if (!ALLOWED_GENDER.has(formData.sex)) return 'Please select a valid gender/sex option.';
    if (!ALLOWED_CIVIL_STATUS.has(formData.civilStatus)) return 'Please select a civil status.';
    if (!PHONE_PATTERN.test(formData.phoneNumber)) return 'Enter a valid Philippine mobile number.';
    if (formData.email && !EMAIL_PATTERN.test(formData.email)) return 'Enter a valid email address.';
    if (!formData.regionCode || !formData.cityCode || !formData.barangayCode) return 'Select a complete location.';
    if (isMinor && (!formData.guardianName.trim() || !formData.guardianContact.trim() || !formData.guardianRelationship.trim() || !formData.hasGuardianConsent)) {
      return 'Complete the guardian information and consent for a minor applicant.';
    }
    if (!/^\d{4}$/.test(formData.pin)) return 'Please enter a valid 4-digit PIN.';
    if (!hasDataPrivacyConsent) return 'You must agree to the Data Privacy Act terms to complete registration.';
    if (!isConfirmed) return 'Please confirm that your entered details are accurate before submitting.';
    return null;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const registerRes = await fetch('/api/member/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, hasDataPrivacyConsent }),
      });
      const registerResult = await registerRes.json();

      if (!registerRes.ok || !registerResult.success || !registerResult.member) {
        setError(registerResult.message || 'Registration failed. Please check your inputs.');
        setLoading(false);
        return;
      }

      setRegisteredMember(registerResult.member);
    } catch (submitError) {
      console.error('Registration error:', submitError);
      setError('An unexpected network error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (registeredMember) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <section className="bg-white rounded-2xl shadow-lg border border-emerald-100 max-w-md w-full p-8 text-center space-y-4">
          <h1 className="text-2xl font-extrabold text-emerald-800">Registration Complete</h1>
          <p className="text-slate-600 text-sm">
            Welcome, {registeredMember.FullName}. Present this code at the Material Recovery Facility.
          </p>
          <div className="flex justify-center py-2">
            <QRCodeSVG value={registeredMember.QRCodeIdentifier} size={168} level="M" />
          </div>
          <dl className="text-left text-sm space-y-2 border-t border-slate-100 pt-4">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Member Code</dt>
              <dd className="font-semibold text-slate-800">{registeredMember.MemberCode}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">PWD Status</dt>
              <dd className="font-semibold text-slate-800">{registeredMember.IsPWD ? 'Yes' : 'No'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Status</dt>
              <dd className="font-semibold text-amber-700">{registeredMember.KYCStatus}</dd>
            </div>
          </dl>
          <p className="text-xs text-slate-500">
            Your personal information is securely stored and processed in compliance with the Data Privacy Act of 2012 (Republic Act No. 10173). Your KYC verification is pending.
          </p>
        </section>
      </main>
    );
  }

  const field =
    'w-full rounded-xl border border-slate-300 px-3 py-2.5 text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200';
  const label = 'block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5';

  return (
    <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-white rounded-2xl shadow-lg border border-emerald-100 max-w-2xl w-full p-6 space-y-6"
      >
        <header className="text-center">
          <h1 className="text-3xl font-extrabold text-emerald-800">Koop-Siklo</h1>
          <p className="text-slate-500 text-sm mt-1">Cooperative Member Full Registration Form</p>
        </header>

        {error && (
          <p role="alert" aria-live="assertive" className="bg-red-100 border border-red-300 text-red-700 px-4 py-3 rounded-xl text-sm font-medium">
            {error}
          </p>
        )}

        <div>
          <label className={label} htmlFor="picture">2x2 Photo (JPG / JPEG, max 3MB)</label>
          <input
            id="picture"
            name="picture"
            type="file"
            accept="image/jpeg"
            onChange={handlePictureChange}
            className="w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-700 file:px-4 file:py-2 file:text-white hover:file:bg-emerald-800"
          />
          {formData.picture && (
            <img src={formData.picture} alt="Selected photo preview" className="mt-3 h-24 w-24 rounded-lg object-cover border border-slate-200" />
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="firstName">First Name *</label>
            <input id="firstName" name="firstName" value={formData.firstName} onChange={handleChange} maxLength={100} className={field} />
          </div>
          <div>
            <label className={label} htmlFor="lastName">Last Name *</label>
            <input id="lastName" name="lastName" value={formData.lastName} onChange={handleChange} maxLength={100} className={field} />
          </div>
          <div>
            <label className={label} htmlFor="middleName">Middle Name</label>
            <input id="middleName" name="middleName" value={formData.middleName} onChange={handleChange} maxLength={100} className={field} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="dateOfBirth">Date of Birth *</label>
            <input id="dateOfBirth" name="dateOfBirth" type="date" max={currentDate || undefined} value={formData.dateOfBirth} onChange={handleChange} className={field} />
          </div>
          <div>
            <label className={label} htmlFor="sex">Gender / Sex *</label>
            <select id="sex" name="sex" value={formData.sex} onChange={handleChange} className={field}>
              <option value="">-- Select Gender --</option>
              {[...ALLOWED_GENDER].map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="civilStatus">Civil Status *</label>
            <select id="civilStatus" name="civilStatus" value={formData.civilStatus} onChange={handleChange} className={field}>
              <option value="">-- Select --</option>
              {[...ALLOWED_CIVIL_STATUS].map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="phoneNumber">Phone Number *</label>
            <input id="phoneNumber" name="phoneNumber" inputMode="numeric" placeholder="09171234567" value={formData.phoneNumber} onChange={handleChange} className={field} />
          </div>
          <div>
            <label className={label} htmlFor="email">Email Address</label>
            <input id="email" name="email" type="email" placeholder="juan@example.com" value={formData.email} onChange={handleChange} className={field} />
          </div>
        </div>

        <fieldset className="border-t border-slate-200 pt-4 space-y-4">
          <legend className="text-xs font-bold uppercase tracking-wide text-slate-600">Location Details</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="region">Region *</label>
              <select id="region" value={formData.regionCode} onChange={handleRegionChange} className={field}>
                <option value="">-- Select Region --</option>
                {regions.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="province">Province *</label>
              <select id="province" value={formData.provinceCode} onChange={handleProvinceChange} disabled={!provinces.length} className={field}>
                <option value="">-- Select Province --</option>
                {provinces.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="city">City / Municipality *</label>
              <select id="city" value={formData.cityCode} onChange={handleCityChange} disabled={!cities.length} className={field}>
                <option value="">-- Select City / Municipality --</option>
                {cities.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="barangay">Barangay *</label>
              <select id="barangay" value={formData.barangayCode} onChange={handleBarangayChange} disabled={!barangays.length} className={field}>
                <option value="">-- Select Barangay --</option>
                {barangays.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
              </select>
            </div>
          </div>
        </fieldset>

        {isMinor && (
          <fieldset className="border-t border-slate-200 pt-4 space-y-4">
            <legend className="text-xs font-bold uppercase tracking-wide text-amber-700">
              Guardian Details (required — applicant is under 18)
            </legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className={label} htmlFor="guardianName">Guardian Name *</label>
                <input id="guardianName" name="guardianName" value={formData.guardianName} onChange={handleChange} className={field} />
              </div>
              <div>
                <label className={label} htmlFor="guardianContact">Guardian Contact *</label>
                <input id="guardianContact" name="guardianContact" inputMode="numeric" value={formData.guardianContact} onChange={handleChange} className={field} />
              </div>
              <div>
                <label className={label} htmlFor="guardianRelationship">Relationship *</label>
                <input id="guardianRelationship" name="guardianRelationship" value={formData.guardianRelationship} onChange={handleChange} className={field} />
              </div>
            </div>
            <label className="flex items-start gap-3 text-sm text-slate-600">
              <input type="checkbox" name="hasGuardianConsent" checked={formData.hasGuardianConsent} onChange={handleChange} className="mt-0.5 h-4 w-4 accent-emerald-700" />
              My guardian consents to my participation in the Koop-Siklo program.
            </label>
          </fieldset>
        )}

        <fieldset className="border-t border-slate-200 pt-4 space-y-4">
          <legend className="text-xs font-bold uppercase tracking-wide text-slate-600">Membership & Special Status</legend>
          <label className="flex items-start gap-3 text-sm text-slate-600">
            <input type="checkbox" name="isMemberOfCoop" checked={formData.isMemberOfCoop} onChange={handleChange} className="mt-0.5 h-4 w-4 accent-emerald-700" />
            I am a member of the cooperative.
          </label>
          <label className="flex items-start gap-3 text-sm text-slate-600">
            <input type="checkbox" name="isUndergoTraining" checked={formData.isUndergoTraining} onChange={handleChange} className="mt-0.5 h-4 w-4 accent-emerald-700" />
            I have completed the segregation orientation.
          </label>
          <label className="flex items-start gap-3 text-sm text-slate-600">
            <input type="checkbox" name="isPWD" id="isPWD" checked={formData.isPWD} onChange={handleChange} className="mt-0.5 h-4 w-4 accent-emerald-700" />
            I am a Person With Disability (PWD).
          </label>
        </fieldset>

        {/* Data Privacy & Consent Section (RA 10173) */}
        <fieldset className="border-t border-slate-200 pt-4 space-y-4">
          <legend className="text-xs font-bold uppercase tracking-wide text-slate-600">Data Privacy & Consent</legend>
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-600 space-y-2">
            <p className="font-semibold text-slate-700">Data Privacy Notice (Republic Act No. 10173)</p>
            <p>
              By registering, you authorize Koop-Siklo and the cooperative to collect, process, and store your personal information for account creation, KYC verification, waste recovery tracking, and reward redemptions in compliance with the Data Privacy Act of 2012.
            </p>
          </div>
          <label className="flex items-start gap-3 text-sm text-slate-600 cursor-pointer">
            <input 
              type="checkbox" 
              checked={hasDataPrivacyConsent} 
              onChange={(event) => setHasDataPrivacyConsent(event.target.checked)} 
              className="mt-0.5 h-4 w-4 accent-emerald-700 rounded" 
            />
            <span className="font-medium text-slate-700">
              I have read, understood, and agree to the Data Privacy Notice and consent to the processing of my personal data. <span className="text-rose-500">*</span>
            </span>
          </label>
        </fieldset>

        <div className="border-t border-slate-200 pt-4">
          <label className={label} htmlFor="pin">4-Digit PIN *</label>
          <input id="pin" name="pin" type="password" inputMode="numeric" maxLength={4} value={formData.pin} onChange={handleChange} className={`${field} max-w-[10rem] tracking-[0.5em]`} />
          <p className="text-xs text-slate-500 mt-1.5">Used to sign in and to confirm your redemptions.</p>
        </div>

        <label className="flex items-start gap-3 text-sm text-slate-600">
          <input type="checkbox" checked={isConfirmed} onChange={(event) => setIsConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-700" />
          I confirm that all details entered are accurate and complete.
        </label>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-emerald-700 py-3 font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {loading ? 'Processing...' : 'Submit Member Registration'}
        </button>
      </form>
    </main>
  );
}