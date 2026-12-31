import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Check, Eye, Printer, QrCode, RotateCcw } from 'lucide-react';
import {
  DEFAULT_EMAIL_NOTIFICATION_PREFERENCES,
  type EmailNotificationPreferences,
  type User,
} from '@shared/models/user.model.js';
import type { OAuthProvidersConfig } from '@shared/types/auth.types.js';
import { notificationService } from '@service/notification_service/index.js';
import { profileService } from '@service/profile_service/index.js';
import { LegalConsentModal } from '@ui/profile_management/LegalConsentModal.js';
import {
  QRIdentityCardModal,
  QRIdentityCardPrintPortal,
} from '@ui/profile_management/QRIdentityCard.js';
import { requestGoogleIdToken } from '@ui/profile_management/oauthClient.js';
import { ProfilePhotoCropModal } from './ProfilePhotoCropModal.js';
import { SearchableSelect } from './SearchableSelect.js';
import {
  formatAddressParts,
  formatDisplayDate,
  formatPhoneForDisplay,
  formatPhoneForStorage,
  GENDER_OPTIONS,
  NATIONALITY_OPTIONS,
  normalizeNationality,
  parseAddressParts,
  parsePhoneNumber,
  PHONE_COUNTRIES,
  searchMalaysianAddresses,
  type AddressParts,
  type AddressSuggestion,
} from './profileHelpers.js';

interface EducatorSettingsPanelProps {
  user: User;
  onUserUpdated: (user: User) => void;
  onGoToLearners: () => void;
  searchQuery?: string;
}

type SettingsSection = 'profile' | 'organization' | 'security';

const ORGANIZATION_WORKSPACE = {
  centreName: 'PPDK USM',
  platformName: 'MindSpark Digital Learning Platform',
  timezoneIana: 'Asia/Kuala_Lumpur',
  timezoneDisplay: 'Malaysia time (UTC+8)',
  privacyEmail: 'privacy@mindspark.my',
  complianceLabel: 'PDPA 2010 (Amendment 2024)',
  centreEmail: 'ppdk_kampusinduk@usm.my',
  centrePhone: '+60 4-653 2360',
  operatingHours: 'Monday–Friday, 8:00 AM – 5:00 PM',
  location: {
    building: 'Bangunan H41, Universiti Sains Malaysia',
    street: 'Jalan Universiti',
    postalCode: '11800',
    city: 'Gelugor',
    state: 'Pulau Pinang',
    country: 'Malaysia',
  },
} as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function getRoleLabel(role: User['role']): string {
  return role === 'ADMIN' ? 'Centre Administrator' : 'PPDK Educator';
}

export function EducatorSettingsPanel({
  user,
  onUserUpdated,
  onGoToLearners,
  searchQuery = '',
}: EducatorSettingsPanelProps) {
  const [section, setSection] = useState<SettingsSection>('profile');
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  const [draftName, setDraftName] = useState(user.fullName);
  const [draftDob, setDraftDob] = useState(user.dateOfBirth ?? '');
  const [draftGender, setDraftGender] = useState(user.gender ?? '');
  const [draftNationality, setDraftNationality] = useState(normalizeNationality(user.nationality));
  const [draftQualifications, setDraftQualifications] = useState(user.qualifications ?? '');
  const [draftOfficeDial, setDraftOfficeDial] = useState(
    () => parsePhoneNumber(user.officePhone).dialCode,
  );
  const [draftOfficeLocal, setDraftOfficeLocal] = useState(
    () => parsePhoneNumber(user.officePhone).localNumber,
  );
  const [draftPersonalDial, setDraftPersonalDial] = useState(
    () => parsePhoneNumber(user.personalPhone).dialCode,
  );
  const [draftPersonalLocal, setDraftPersonalLocal] = useState(
    () => parsePhoneNumber(user.personalPhone).localNumber,
  );
  const [draftRoomNumber, setDraftRoomNumber] = useState(user.roomNumber ?? '');
  const [draftAddressParts, setDraftAddressParts] = useState<AddressParts>(() =>
    parseAddressParts(user.homeAddress),
  );
  const [addressDirty, setAddressDirty] = useState(false);
  const [showManualAddress, setShowManualAddress] = useState(false);
  const [addressQuery, setAddressQuery] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [addressLookupPending, setAddressLookupPending] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(0);

  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);
  const [pendingCropImage, setPendingCropImage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    officePhone?: string;
    personalPhone?: string;
    form?: string;
  }>({});
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const editProfileBtnRef = useRef<HTMLButtonElement | null>(null);
  const displayNameInputRef = useRef<HTMLInputElement | null>(null);
  const officePhoneInputRef = useRef<HTMLInputElement | null>(null);
  const personalPhoneInputRef = useRef<HTMLInputElement | null>(null);

  const [resetPending, setResetPending] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  const [oauthProviders, setOauthProviders] = useState<OAuthProvidersConfig | null>(null);
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false);
  const [linkStatusMsg, setLinkStatusMsg] = useState<string | null>(null);
  const [linkErrorMsg, setLinkErrorMsg] = useState<string | null>(null);

  const [emailPrefs, setEmailPrefs] = useState<EmailNotificationPreferences>(() => ({
    ...DEFAULT_EMAIL_NOTIFICATION_PREFERENCES,
    ...(user.emailNotifications ?? {}),
  }));
  const [isSavingEmailPrefs, setIsSavingEmailPrefs] = useState(false);
  const [emailPrefsMsg, setEmailPrefsMsg] = useState<string | null>(null);
  const [emailPrefsError, setEmailPrefsError] = useState<string | null>(null);
  const [isSendingTestEmail, setIsSendingTestEmail] = useState(false);
  const [testEmailStatus, setTestEmailStatus] = useState<string | null>(null);
  const [testEmailError, setTestEmailError] = useState<string | null>(null);

  const [legalModalDoc, setLegalModalDoc] = useState<'terms' | 'privacy' | null>(null);
  const [educatorQrOpen, setEducatorQrOpen] = useState(false);
  const [educatorQrInstantPrint, setEducatorQrInstantPrint] = useState(false);
  const [staffQrToken, setStaffQrToken] = useState<string | null>(null);
  const [issuingStaffQr, setIssuingStaffQr] = useState(false);
  const [staffQrError, setStaffQrError] = useState<string | null>(null);

  const staffQrLoginUrl = useMemo(() => {
    if (!staffQrToken || typeof window === 'undefined') return null;
    return `${window.location.origin}/#/?staffQr=${encodeURIComponent(staffQrToken)}`;
  }, [staffQrToken]);

  async function handleGenerateStaffQr(mode: 'preview' | 'print' = 'preview', forceReset = false) {
    if (issuingStaffQr) return;
    setStaffQrError(null);

    if (staffQrToken && !forceReset) {
      if (mode === 'print') setEducatorQrInstantPrint(true);
      else setEducatorQrOpen(true);
      return;
    }

    setIssuingStaffQr(true);
    try {
      const issued = await profileService.issueStaffQrToken();
      setStaffQrToken(issued.qrToken);
      if (mode === 'print') setEducatorQrInstantPrint(true);
      else setEducatorQrOpen(true);
    } catch (err) {
      setStaffQrError(
        err instanceof Error ? err.message : 'Unable to generate your staff QR sign-in pass.',
      );
    } finally {
      setIssuingStaffQr(false);
    }
  }

  const phoneCountryOptions = useMemo(
    () =>
      PHONE_COUNTRIES.map((c) => ({
        value: c.dialCode,
        label: c.label,
        keywords: `${c.name} ${c.iso} ${c.dialCode}`,
      })),
    [],
  );

  const nationalityOptions = useMemo(() => {
    const normalized = normalizeNationality(user.nationality);
    if (
      normalized &&
      !NATIONALITY_OPTIONS.some((opt) => opt.value.toLowerCase() === normalized.toLowerCase())
    ) {
      return [{ value: normalized, label: normalized }, ...NATIONALITY_OPTIONS];
    }
    return NATIONALITY_OPTIONS;
  }, [user.nationality]);

  function syncDraftFromUser() {
    const office = parsePhoneNumber(user.officePhone);
    const personal = parsePhoneNumber(user.personalPhone);
    setDraftName(user.fullName);
    setDraftDob(user.dateOfBirth ?? '');
    setDraftGender(user.gender ?? '');
    setDraftNationality(normalizeNationality(user.nationality));
    setDraftQualifications(user.qualifications ?? '');
    setDraftOfficeDial(office.dialCode);
    setDraftOfficeLocal(office.localNumber);
    setDraftPersonalDial(personal.dialCode);
    setDraftPersonalLocal(personal.localNumber);
    setDraftRoomNumber(user.roomNumber ?? '');
    setDraftAddressParts(parseAddressParts(user.homeAddress));
    setAddressDirty(false);
    setShowManualAddress(false);
    setAddressQuery('');
    setAddressSuggestions([]);
  }

  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;
    if (
      q.includes('org') ||
      q.includes('centre') ||
      q.includes('location') ||
      q.includes('address') ||
      q.includes('hours') ||
      q.includes('zone') ||
      q.includes('compliance') ||
      q.includes('privacy') ||
      q.includes('scope') ||
      q.includes('usm') ||
      q.includes('ppdk')
    ) {
      setSection('organization');
    } else if (
      q.includes('pass') ||
      q.includes('google') ||
      q.includes('apple') ||
      q.includes('security') ||
      q.includes('sign') ||
      q.includes('terms') ||
      q.includes('learn')
    ) {
      setSection('security');
    } else if (q.includes('name') || q.includes('email') || q.includes('profile')) {
      setSection('profile');
    }
  }, [searchQuery]);

  useEffect(() => {
    if (!isEditingProfile) {
      syncDraftFromUser();
    }
  }, [user, isEditingProfile]);

  useEffect(() => {
    setEmailPrefs({
      ...DEFAULT_EMAIL_NOTIFICATION_PREFERENCES,
      ...(user.emailNotifications ?? {}),
    });
  }, [user.emailNotifications]);

  useEffect(() => {
    let active = true;
    profileService
      .getOAuthProviders()
      .then((cfg) => {
        if (active) setOauthProviders(cfg);
      })
      .catch(() => {
        // Optional provider discovery
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleToggleEmailPref(key: keyof EmailNotificationPreferences) {
    if (isSavingEmailPrefs) return;
    const prev = emailPrefs;
    const next: EmailNotificationPreferences = { ...prev, [key]: !prev[key] };
    setEmailPrefs(next);
    setEmailPrefsError(null);
    setEmailPrefsMsg(null);
    setIsSavingEmailPrefs(true);
    try {
      const updated = await profileService.updateProfile({
        emailNotifications: { [key]: next[key] },
      });
      onUserUpdated(updated);
      setEmailPrefsMsg('Email preferences saved');
    } catch (err) {
      setEmailPrefs(prev);
      setEmailPrefsError(
        err instanceof Error ? err.message : 'Unable to save email notification preferences.',
      );
    } finally {
      setIsSavingEmailPrefs(false);
    }
  }

  async function handleSendTestEmail() {
    if (isSendingTestEmail) return;
    setIsSendingTestEmail(true);
    setTestEmailStatus(null);
    setTestEmailError(null);
    try {
      const res = await notificationService.sendTestEmail();
      setTestEmailStatus(res.message);
    } catch (err) {
      setTestEmailError(err instanceof Error ? err.message : 'Unable to send test email.');
    } finally {
      setIsSendingTestEmail(false);
    }
  }

  async function handleLinkGoogleFromSettings() {
    if (isLinkingGoogle) return;
    setIsLinkingGoogle(true);
    setLinkStatusMsg(null);
    setLinkErrorMsg(null);
    try {
      const idToken = await requestGoogleIdToken(oauthProviders);
      const updated = await profileService.linkGoogleAccount(idToken);
      onUserUpdated(updated);
      setLinkStatusMsg('Google account linked to your MindSpark profile.');
    } catch (err) {
      setLinkErrorMsg(err instanceof Error ? err.message : 'Unable to link Google account.');
    } finally {
      setIsLinkingGoogle(false);
    }
  }

  useEffect(() => {
    if (!profileSavedMsg) return;
    const timer = window.setTimeout(() => {
      setProfileSavedMsg(null);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [profileSavedMsg]);

  useEffect(() => {
    if (!isEditingProfile) return;
    const q = addressQuery.trim();
    if (q.length < 3) {
      setAddressSuggestions([]);
      setAddressLookupPending(false);
      return;
    }

    const controller = new AbortController();
    setAddressLookupPending(true);
    const timer = window.setTimeout(() => {
      void searchMalaysianAddresses(q, controller.signal)
        .then((results) => {
          if (!controller.signal.aborted) {
            setAddressSuggestions(results);
            setActiveSuggestionIdx(0);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setAddressLookupPending(false);
          }
        });
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [addressQuery, isEditingProfile]);

  useEffect(() => {
    if (user.hasPassword === undefined) {
      void profileService
        .refreshCurrentUser()
        .then((fresh) => onUserUpdated(fresh))
        .catch(() => {
          // Keep current session view if background refresh fails
        });
    }
  }, [user.id, user.hasPassword]);

  function startEditProfile() {
    syncDraftFromUser();
    setFieldErrors({});
    setProfileSavedMsg(null);
    setIsEditingProfile(true);
    window.requestAnimationFrame(() => {
      displayNameInputRef.current?.focus();
    });
  }

  function cancelEditProfile() {
    syncDraftFromUser();
    setFieldErrors({});
    setIsEditingProfile(false);
  }

  function handlePhoneInputChange(which: 'office' | 'personal', rawValue: string) {
    if (rawValue.trim().startsWith('+')) {
      const parsed = parsePhoneNumber(rawValue);
      if (which === 'office') {
        setDraftOfficeDial(parsed.dialCode);
        setDraftOfficeLocal(parsed.localNumber);
      } else {
        setDraftPersonalDial(parsed.dialCode);
        setDraftPersonalLocal(parsed.localNumber);
      }
    } else if (which === 'office') {
      setDraftOfficeLocal(rawValue);
    } else {
      setDraftPersonalLocal(rawValue);
    }

    setFieldErrors((prev) => ({
      ...prev,
      [which === 'office' ? 'officePhone' : 'personalPhone']: undefined,
      form: undefined,
    }));
  }

  function applyAddressSuggestion(suggestion: AddressSuggestion) {
    setDraftAddressParts((prev) => ({
      unit: prev.unit,
      street: suggestion.street,
      postcode: suggestion.postcode,
      city: suggestion.city,
      state: suggestion.state,
      country: suggestion.country || 'Malaysia',
    }));
    setAddressDirty(true);
    setShowManualAddress(true);
    setAddressSuggestions([]);
    setAddressQuery('');
  }

  function handleAddressLookupKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (addressSuggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev + 1) % addressSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestionIdx(
        (prev) => (prev - 1 + addressSuggestions.length) % addressSuggestions.length,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = addressSuggestions[activeSuggestionIdx];
      if (chosen) applyAddressSuggestion(chosen);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setAddressSuggestions([]);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (isSavingProfile) return;
    setFieldErrors({});
    setProfileSavedMsg(null);

    const nextErrors: {
      fullName?: string;
      officePhone?: string;
      personalPhone?: string;
      form?: string;
    } = {};

    const trimmedName = draftName.trim();
    if (trimmedName.length < 2) {
      nextErrors.fullName = 'Display name must be at least 2 characters.';
    }

    const officeFormatted = formatPhoneForStorage(draftOfficeDial, draftOfficeLocal);
    if (officeFormatted.error) {
      nextErrors.officePhone = officeFormatted.error;
    }

    const personalFormatted = formatPhoneForStorage(draftPersonalDial, draftPersonalLocal);
    if (personalFormatted.error) {
      nextErrors.personalPhone = personalFormatted.error;
    }

    if (nextErrors.fullName || nextErrors.officePhone || nextErrors.personalPhone) {
      setFieldErrors(nextErrors);
      if (nextErrors.fullName) {
        displayNameInputRef.current?.focus();
      } else if (nextErrors.officePhone) {
        officePhoneInputRef.current?.focus();
      } else if (nextErrors.personalPhone) {
        personalPhoneInputRef.current?.focus();
      }
      return;
    }

    const resolvedAddress = addressDirty
      ? formatAddressParts(draftAddressParts)
      : (user.homeAddress ?? null);

    setIsSavingProfile(true);
    try {
      const updated = await profileService.updateProfile({
        fullName: trimmedName,
        dateOfBirth: draftDob.trim() || null,
        gender: draftGender.trim() || null,
        nationality: draftNationality.trim() || null,
        qualifications: draftQualifications.trim() || null,
        officePhone: officeFormatted.value,
        personalPhone: personalFormatted.value,
        roomNumber: draftRoomNumber.trim() || null,
        homeAddress: resolvedAddress,
      });
      onUserUpdated(updated);
      setIsEditingProfile(false);
      setProfileSavedMsg('Profile updated');
      window.requestAnimationFrame(() => {
        editProfileBtnRef.current?.focus();
      });
    } catch (err) {
      setFieldErrors({
        form: err instanceof Error ? err.message : 'Unable to save profile.',
      });
      displayNameInputRef.current?.focus();
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handlePhotoSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isSavingPhoto) return;

    if (!file.type.startsWith('image/')) {
      setFieldErrors({ form: 'Please choose an image file.' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFieldErrors({ form: 'Profile picture must be smaller than 10 MB.' });
      return;
    }

    setFieldErrors({});
    setProfileSavedMsg(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(new Error('Unable to read image file.'));
        reader.readAsDataURL(file);
      });
      setPendingCropImage(dataUrl);
    } catch (err) {
      setFieldErrors({
        form: err instanceof Error ? err.message : 'Unable to read image file.',
      });
    }
  }

  async function handleSaveCroppedPhoto(croppedDataUrl: string) {
    if (isSavingPhoto) return;
    setFieldErrors({});
    setProfileSavedMsg(null);
    setIsSavingPhoto(true);
    try {
      const updated = await profileService.updateProfile({ avatarUrl: croppedDataUrl });
      onUserUpdated(updated);
      setPendingCropImage(null);
      setProfileSavedMsg('Profile updated');
    } catch (err) {
      setFieldErrors({
        form: err instanceof Error ? err.message : 'Unable to update profile picture.',
      });
      setPendingCropImage(null);
    } finally {
      setIsSavingPhoto(false);
    }
  }

  async function handleSendPasswordReset() {
    if (resetPending) return;
    setResetPending(true);
    setResetMessage(null);
    setResetError(null);
    try {
      const res = await profileService.requestPasswordReset(user.email);
      setResetMessage(res.message);
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Unable to send password reset link.');
    } finally {
      setResetPending(false);
    }
  }

  return (
    <div className="ms-settings-page">
      <div className="ms-settings-header">
        <h2 className="ms-settings-title">Settings</h2>
        <div className="ms-settings-tabs" role="tablist" aria-label="Settings sections">
          <button
            type="button"
            role="tab"
            id="settings-tab-profile"
            aria-selected={section === 'profile'}
            aria-controls="settings-panel-profile"
            className={`ms-settings-tab ${section === 'profile' ? 'ms-settings-tab--active' : ''}`}
            onClick={() => setSection('profile')}
          >
            Profile
          </button>
          <button
            type="button"
            role="tab"
            id="settings-tab-organization"
            aria-selected={section === 'organization'}
            aria-controls="settings-panel-organization"
            className={`ms-settings-tab ${section === 'organization' ? 'ms-settings-tab--active' : ''}`}
            onClick={() => setSection('organization')}
          >
            Organization
          </button>
          <button
            type="button"
            role="tab"
            id="settings-tab-security"
            aria-selected={section === 'security'}
            aria-controls="settings-panel-security"
            className={`ms-settings-tab ${section === 'security' ? 'ms-settings-tab--active' : ''}`}
            onClick={() => setSection('security')}
          >
            Sign-in &amp; security
          </button>
        </div>
      </div>

      {section === 'profile' && (
        <div
          id="settings-panel-profile"
          role="tabpanel"
          aria-labelledby="settings-tab-profile"
          className="ms-settings-org-wrap"
        >
          <section className="ms-card ms-settings-card--profile" aria-label="Educator profile">
            <div className="ms-settings-profile-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0 }}>
                <div className="ms-settings-avatar-wrap">
                  <span className="ms-settings-avatar ms-settings-avatar--square ms-settings-avatar--compact">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={`${user.fullName} profile`}
                        className="ms-avatar-img"
                      />
                    ) : (
                      getInitials(user.fullName)
                    )}
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    aria-label="Change profile picture"
                    style={{ display: 'none' }}
                    onChange={(e) => void handlePhotoSelected(e)}
                  />
                  <button
                    type="button"
                    className="ms-settings-avatar-edit"
                    aria-label="Change profile picture"
                    title="Change profile picture"
                    disabled={isSavingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="ms-settings-profile-name">{user.fullName}</div>
                  <div className="ms-settings-profile-role">
                    {user.role === 'ADMIN' ? 'Administrator' : 'Educator'}
                  </div>
                </div>
              </div>
              <div className="ms-profile-head-actions">
                {profileSavedMsg && (
                  <span role="status" className="ms-profile-saved-pill">
                    {profileSavedMsg}
                  </span>
                )}
                {!isEditingProfile && (
                  <button
                    ref={editProfileBtnRef}
                    type="button"
                    className="ms-settings-icon-edit"
                    aria-label="Edit profile"
                    title="Edit profile"
                    onClick={startEditProfile}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                )}
              </div>
            </div>

            {fieldErrors.form && (
              <div role="alert" className="ms-alert-error" style={{ marginTop: '16px' }}>
                {fieldErrors.form}
              </div>
            )}

            {!isEditingProfile ? (
              <div className="ms-profile-view-columns">
                <div className="ms-profile-view-col">
                  <h3 className="ms-profile-view-heading">Personal details</h3>
                  <div className="ms-profile-view-stack">
                    <div>
                      <div className="ms-profile-view-label">
                        <svg
                          className="ms-settings-org-field-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
                          <line x1="16" x2="16" y1="2" y2="6" />
                          <line x1="8" x2="8" y1="2" y2="6" />
                          <line x1="3" x2="21" y1="10" y2="10" />
                        </svg>
                        Date of birth
                      </div>
                      <div
                        className={`ms-profile-view-value ${!user.dateOfBirth ? 'ms-profile-view-value--muted' : ''}`}
                      >
                        {formatDisplayDate(user.dateOfBirth)}
                      </div>
                    </div>
                    <div>
                      <div className="ms-profile-view-label">
                        <svg
                          className="ms-settings-org-field-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                        Gender
                      </div>
                      <div
                        className={`ms-profile-view-value ${!user.gender ? 'ms-profile-view-value--muted' : ''}`}
                      >
                        {user.gender || 'Not set'}
                      </div>
                    </div>
                    <div>
                      <div className="ms-profile-view-label">
                        <svg
                          className="ms-settings-org-field-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <circle cx="12" cy="12" r="10" />
                          <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
                          <path d="M2 12h20" />
                        </svg>
                        Nationality
                      </div>
                      <div
                        className={`ms-profile-view-value ${!user.nationality ? 'ms-profile-view-value--muted' : ''}`}
                      >
                        {normalizeNationality(user.nationality) || 'Not set'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="ms-profile-view-col">
                  <h3 className="ms-profile-view-heading">Work details</h3>
                  <div className="ms-profile-view-stack">
                    <div>
                      <div className="ms-profile-view-label">
                        <svg
                          className="ms-settings-org-field-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M13 4h3a2 2 0 0 1 2 2v14" />
                          <path d="M2 20h3" />
                          <path d="M13 20h9" />
                          <path d="M10 12v.01" />
                          <path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z" />
                        </svg>
                        Room number
                      </div>
                      <div
                        className={`ms-profile-view-value ${!user.roomNumber ? 'ms-profile-view-value--muted' : ''}`}
                      >
                        {user.roomNumber || 'Not set'}
                      </div>
                    </div>
                    <div>
                      <div className="ms-profile-view-label">
                        <svg
                          className="ms-settings-org-field-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                          <path d="M6 12v5c3 3 9 3 12 0v-5" />
                        </svg>
                        Qualifications
                      </div>
                      <div
                        className={`ms-profile-view-value ${!user.qualifications ? 'ms-profile-view-value--muted' : ''}`}
                      >
                        {user.qualifications || 'Not set'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="ms-profile-view-col ms-profile-view-col--contact">
                  <h3 className="ms-profile-view-heading">Contact details</h3>
                  <div className="ms-profile-view-stack">
                    <div>
                      <div className="ms-profile-view-label">
                        <svg
                          className="ms-settings-org-field-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <rect width="20" height="16" x="2" y="4" rx="2" />
                          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                        </svg>
                        Sign-in email
                      </div>
                      <div className="ms-profile-view-value ms-profile-view-value--email">
                        {user.email}
                      </div>
                    </div>
                    <div className="ms-profile-view-phones">
                      <div>
                        <div className="ms-profile-view-label">
                          <svg
                            className="ms-settings-org-field-icon"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                          </svg>
                          Office phone
                        </div>
                        <div
                          className={`ms-profile-view-value ${!user.officePhone ? 'ms-profile-view-value--muted' : ''}`}
                        >
                          {formatPhoneForDisplay(user.officePhone)}
                        </div>
                      </div>
                      <div>
                        <div className="ms-profile-view-label">
                          <svg
                            className="ms-settings-org-field-icon"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <rect width="14" height="20" x="5" y="2" rx="2" ry="2" />
                            <path d="M12 18h.01" />
                          </svg>
                          Personal phone
                        </div>
                        <div
                          className={`ms-profile-view-value ${!user.personalPhone ? 'ms-profile-view-value--muted' : ''}`}
                        >
                          {formatPhoneForDisplay(user.personalPhone)}
                        </div>
                      </div>
                    </div>
                    <div>
                      <div className="ms-profile-view-label">
                        <svg
                          className="ms-settings-org-field-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                          <circle cx="12" cy="10" r="3" />
                        </svg>
                        Home address
                      </div>
                      <div
                        className={`ms-profile-view-value ${!user.homeAddress ? 'ms-profile-view-value--muted' : ''}`}
                      >
                        {user.homeAddress || 'Not set'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} className="ms-profile-sections" noValidate>
                <div className="ms-profile-top-row">
                  <div className="ms-profile-section">
                    <h3 className="ms-profile-section-title">Personal details</h3>
                    <div className="ms-profile-grid">
                      <div className="ms-profile-field">
                        <label htmlFor="settings-full-name" className="ms-profile-label">
                          Display name
                        </label>
                        <input
                          ref={displayNameInputRef}
                          id="settings-full-name"
                          type="text"
                          className="ms-input"
                          value={draftName}
                          onChange={(e) => {
                            setDraftName(e.target.value);
                            if (fieldErrors.fullName) {
                              setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                            }
                          }}
                          aria-invalid={Boolean(fieldErrors.fullName)}
                          aria-describedby={
                            fieldErrors.fullName ? 'settings-full-name-error' : undefined
                          }
                          disabled={isSavingProfile}
                        />
                        {fieldErrors.fullName && (
                          <p
                            id="settings-full-name-error"
                            role="alert"
                            className="ms-field-error"
                            style={{ margin: '6px 0 0' }}
                          >
                            {fieldErrors.fullName}
                          </p>
                        )}
                      </div>

                      <div className="ms-profile-field">
                        <label htmlFor="settings-dob" className="ms-profile-label">
                          Date of birth
                        </label>
                        <input
                          id="settings-dob"
                          type="date"
                          className="ms-input"
                          value={draftDob}
                          onChange={(e) => setDraftDob(e.target.value)}
                          disabled={isSavingProfile}
                        />
                      </div>

                      <div className="ms-profile-field">
                        <label htmlFor="settings-gender" className="ms-profile-label">
                          Gender
                        </label>
                        <SearchableSelect
                          id="settings-gender"
                          ariaLabel="Gender"
                          value={draftGender}
                          options={GENDER_OPTIONS}
                          placeholder="Select gender…"
                          disabled={isSavingProfile}
                          onChange={(val) => setDraftGender(val)}
                        />
                      </div>

                      <div className="ms-profile-field">
                        <label htmlFor="settings-nationality" className="ms-profile-label">
                          Nationality
                        </label>
                        <SearchableSelect
                          id="settings-nationality"
                          ariaLabel="Nationality"
                          value={draftNationality}
                          options={nationalityOptions}
                          placeholder="Search nationality…"
                          disabled={isSavingProfile}
                          onChange={(val) => setDraftNationality(val)}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="ms-profile-section">
                    <h3 className="ms-profile-section-title">Work details</h3>
                    <div className="ms-profile-grid">
                      <div className="ms-profile-field">
                        <div className="ms-profile-label">Organization</div>
                        <div className="ms-profile-value">{ORGANIZATION_WORKSPACE.centreName}</div>
                      </div>

                      <div className="ms-profile-field">
                        <div className="ms-profile-label">Role</div>
                        <div className="ms-profile-value">{getRoleLabel(user.role)}</div>
                      </div>

                      <div className="ms-profile-field">
                        <label htmlFor="settings-room-number" className="ms-profile-label">
                          Room number
                        </label>
                        <input
                          id="settings-room-number"
                          type="text"
                          className="ms-input"
                          value={draftRoomNumber}
                          onChange={(e) => setDraftRoomNumber(e.target.value)}
                          disabled={isSavingProfile}
                        />
                      </div>

                      <div className="ms-profile-field ms-profile-field--full">
                        <label htmlFor="settings-qualifications" className="ms-profile-label">
                          Qualifications
                        </label>
                        <input
                          id="settings-qualifications"
                          type="text"
                          className="ms-input"
                          value={draftQualifications}
                          onChange={(e) => setDraftQualifications(e.target.value)}
                          disabled={isSavingProfile}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="ms-profile-section ms-profile-section--separated">
                  <h3 className="ms-profile-section-title">Contact details</h3>
                  <div className="ms-profile-grid">
                    <div className="ms-profile-field ms-profile-field--full">
                      <div className="ms-profile-label">Sign-in email</div>
                      <div className="ms-profile-value">{user.email}</div>
                    </div>

                    <div className="ms-profile-field ms-profile-field--full">
                      <label htmlFor="settings-office-phone" className="ms-profile-label">
                        Office phone
                      </label>
                      <div className="ms-phone-row">
                        <SearchableSelect
                          id="settings-office-country"
                          ariaLabel="Office phone country code"
                          value={draftOfficeDial}
                          options={phoneCountryOptions}
                          placeholder="Country code…"
                          disabled={isSavingProfile}
                          onChange={(val) => setDraftOfficeDial(val || '+60')}
                        />
                        <input
                          ref={officePhoneInputRef}
                          id="settings-office-phone"
                          type="tel"
                          className="ms-input"
                          placeholder="e.g. 4-653 2360"
                          value={draftOfficeLocal}
                          onChange={(e) => handlePhoneInputChange('office', e.target.value)}
                          aria-invalid={Boolean(fieldErrors.officePhone)}
                          aria-describedby={
                            fieldErrors.officePhone ? 'settings-office-phone-error' : undefined
                          }
                          disabled={isSavingProfile}
                        />
                      </div>
                      {fieldErrors.officePhone && (
                        <p
                          id="settings-office-phone-error"
                          role="alert"
                          className="ms-field-error"
                          style={{ margin: '6px 0 0' }}
                        >
                          {fieldErrors.officePhone}
                        </p>
                      )}
                    </div>

                    <div className="ms-profile-field ms-profile-field--full">
                      <label htmlFor="settings-personal-phone" className="ms-profile-label">
                        Personal phone
                      </label>
                      <div className="ms-phone-row">
                        <SearchableSelect
                          id="settings-personal-country"
                          ariaLabel="Personal phone country code"
                          value={draftPersonalDial}
                          options={phoneCountryOptions}
                          placeholder="Country code…"
                          disabled={isSavingProfile}
                          onChange={(val) => setDraftPersonalDial(val || '+60')}
                        />
                        <input
                          ref={personalPhoneInputRef}
                          id="settings-personal-phone"
                          type="tel"
                          className="ms-input"
                          placeholder="e.g. 12-476 7733"
                          value={draftPersonalLocal}
                          onChange={(e) => handlePhoneInputChange('personal', e.target.value)}
                          aria-invalid={Boolean(fieldErrors.personalPhone)}
                          aria-describedby={
                            fieldErrors.personalPhone ? 'settings-personal-phone-error' : undefined
                          }
                          disabled={isSavingProfile}
                        />
                      </div>
                      {fieldErrors.personalPhone && (
                        <p
                          id="settings-personal-phone-error"
                          role="alert"
                          className="ms-field-error"
                          style={{ margin: '6px 0 0' }}
                        >
                          {fieldErrors.personalPhone}
                        </p>
                      )}
                    </div>

                    <div className="ms-profile-field ms-profile-field--full">
                      <div className="ms-address-lookup-header">
                        <label
                          htmlFor="settings-find-address"
                          className="ms-profile-label"
                          style={{ marginBottom: 0 }}
                        >
                          Find address
                        </label>
                        <button
                          type="button"
                          className="ms-link-btn"
                          onClick={() => setShowManualAddress((prev) => !prev)}
                        >
                          {showManualAddress ? 'Hide manual fields' : 'Enter address manually'}
                        </button>
                      </div>

                      <div className="ms-address-lookup-wrap">
                        <input
                          id="settings-find-address"
                          type="search"
                          className="ms-input"
                          placeholder="Search Malaysian street, taman, or postcode…"
                          value={addressQuery}
                          onChange={(e) => setAddressQuery(e.target.value)}
                          onKeyDown={handleAddressLookupKeyDown}
                          disabled={isSavingProfile}
                        />
                        {addressLookupPending && (
                          <div
                            style={{
                              marginTop: '6px',
                              fontSize: '0.8125rem',
                              color: 'var(--ink-muted)',
                            }}
                          >
                            Searching addresses…
                          </div>
                        )}
                        {addressSuggestions.length > 0 && (
                          <ul
                            className="ms-address-suggestions"
                            role="listbox"
                            aria-label="Address suggestions"
                          >
                            {addressSuggestions.map((s, idx) => (
                              <li
                                key={s.id}
                                role="option"
                                aria-selected={idx === activeSuggestionIdx}
                              >
                                <button
                                  type="button"
                                  className={`ms-address-suggestion-btn ${
                                    idx === activeSuggestionIdx
                                      ? 'ms-address-suggestion-btn--active'
                                      : ''
                                  }`}
                                  onClick={() => applyAddressSuggestion(s)}
                                >
                                  <span className="ms-address-suggestion-title">{s.label}</span>
                                  <span className="ms-address-suggestion-detail">{s.detail}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {!showManualAddress && (
                        <div>
                          <div className="ms-profile-label">Home address</div>
                          <div
                            className={`ms-profile-value ${!user.homeAddress ? 'ms-profile-value--muted' : ''}`}
                          >
                            {user.homeAddress || 'Not set'}
                          </div>
                        </div>
                      )}

                      {showManualAddress && (
                        <div className="ms-address-manual-grid">
                          <div>
                            <label htmlFor="settings-addr-unit" className="ms-profile-label">
                              Unit / apartment
                            </label>
                            <input
                              id="settings-addr-unit"
                              type="text"
                              className="ms-input"
                              placeholder="e.g. No. 123 or Unit 4-2"
                              value={draftAddressParts.unit}
                              onChange={(e) => {
                                setAddressDirty(true);
                                setDraftAddressParts((prev) => ({ ...prev, unit: e.target.value }));
                              }}
                              disabled={isSavingProfile}
                            />
                          </div>
                          <div>
                            <label htmlFor="settings-addr-street" className="ms-profile-label">
                              Street address
                            </label>
                            <input
                              id="settings-addr-street"
                              type="text"
                              className="ms-input"
                              value={draftAddressParts.street}
                              onChange={(e) => {
                                setAddressDirty(true);
                                setDraftAddressParts((prev) => ({
                                  ...prev,
                                  street: e.target.value,
                                }));
                              }}
                              disabled={isSavingProfile}
                            />
                          </div>
                          <div>
                            <label htmlFor="settings-addr-postcode" className="ms-profile-label">
                              Postcode
                            </label>
                            <input
                              id="settings-addr-postcode"
                              type="text"
                              className="ms-input"
                              value={draftAddressParts.postcode}
                              onChange={(e) => {
                                setAddressDirty(true);
                                setDraftAddressParts((prev) => ({
                                  ...prev,
                                  postcode: e.target.value,
                                }));
                              }}
                              disabled={isSavingProfile}
                            />
                          </div>
                          <div>
                            <label htmlFor="settings-addr-city" className="ms-profile-label">
                              City
                            </label>
                            <input
                              id="settings-addr-city"
                              type="text"
                              className="ms-input"
                              value={draftAddressParts.city}
                              onChange={(e) => {
                                setAddressDirty(true);
                                setDraftAddressParts((prev) => ({ ...prev, city: e.target.value }));
                              }}
                              disabled={isSavingProfile}
                            />
                          </div>
                          <div>
                            <label htmlFor="settings-addr-state" className="ms-profile-label">
                              State
                            </label>
                            <input
                              id="settings-addr-state"
                              type="text"
                              className="ms-input"
                              value={draftAddressParts.state}
                              onChange={(e) => {
                                setAddressDirty(true);
                                setDraftAddressParts((prev) => ({
                                  ...prev,
                                  state: e.target.value,
                                }));
                              }}
                              disabled={isSavingProfile}
                            />
                          </div>
                          <div>
                            <label htmlFor="settings-addr-country" className="ms-profile-label">
                              Country
                            </label>
                            <input
                              id="settings-addr-country"
                              type="text"
                              className="ms-input"
                              value={draftAddressParts.country}
                              onChange={(e) => {
                                setAddressDirty(true);
                                setDraftAddressParts((prev) => ({
                                  ...prev,
                                  country: e.target.value,
                                }));
                              }}
                              disabled={isSavingProfile}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="ms-settings-edit-actions" style={{ marginTop: '4px' }}>
                  <button type="submit" className="btn btn-primary" disabled={isSavingProfile}>
                    {isSavingProfile ? 'Saving…' : 'Save changes'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-cancel"
                    onClick={cancelEditProfile}
                    disabled={isSavingProfile}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </section>

          <section
            className="ms-card ms-settings-card"
            aria-label="Educator QR Identity Card"
            style={{ marginTop: '16px' }}
          >
            <div
              className="ms-settings-section-head"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <h3 className="ms-card-title" style={{ marginBottom: '4px' }}>
                  Educator QR Identity Card
                </h3>
                <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                  Generate a scannable MindSpark staff pass to sign in with your camera or gallery.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {staffQrLoginUrl ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{
                        minHeight: '44px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        touchAction: 'manipulation',
                      }}
                      disabled={issuingStaffQr}
                      onClick={() => void handleGenerateStaffQr('preview')}
                    >
                      <Eye size={16} strokeWidth={2.2} aria-hidden="true" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-cancel"
                      style={{
                        minHeight: '44px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        touchAction: 'manipulation',
                      }}
                      disabled={issuingStaffQr}
                      onClick={() => void handleGenerateStaffQr('print')}
                    >
                      <Printer size={16} strokeWidth={2.2} aria-hidden="true" />
                      <span>Print Card</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-cancel"
                      style={{
                        minHeight: '44px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        touchAction: 'manipulation',
                      }}
                      disabled={issuingStaffQr}
                      onClick={() => void handleGenerateStaffQr('preview', true)}
                    >
                      <RotateCcw size={15} strokeWidth={2.2} aria-hidden="true" />
                      <span>{issuingStaffQr ? 'Resetting…' : 'Reset'}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{
                      minHeight: '44px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      touchAction: 'manipulation',
                    }}
                    disabled={issuingStaffQr}
                    onClick={() => void handleGenerateStaffQr('preview')}
                  >
                    <QrCode size={17} strokeWidth={2.2} aria-hidden="true" />
                    <span>{issuingStaffQr ? 'Generating…' : 'Generate QR'}</span>
                  </button>
                )}
              </div>
            </div>

            {staffQrError && (
              <div role="alert" className="ms-alert-error" style={{ marginTop: '12px' }}>
                {staffQrError}
              </div>
            )}

            {staffQrLoginUrl && (
              <>
                <QRIdentityCardModal
                  open={educatorQrOpen}
                  onClose={() => setEducatorQrOpen(false)}
                  role="educator"
                  fullName={user.fullName}
                  primarySubtitle={getRoleLabel(user.role)}
                  organization="PPDK Universiti Sains Malaysia"
                  avatarUrl={user.avatarUrl}
                  avatarColor="#1E3A8A"
                  qrValue={staffQrLoginUrl}
                  qrCaption="Scan to sign in"
                  metaLeft={[
                    { label: 'Centre', value: ORGANIZATION_WORKSPACE.centreName },
                    { label: 'Room', value: user.roomNumber || 'Main Centre' },
                  ]}
                  metaRight={[
                    { label: 'Email', value: user.email },
                    ...(user.officePhone || user.personalPhone
                      ? [
                          {
                            label: 'Phone',
                            value: formatPhoneForDisplay(user.officePhone || user.personalPhone),
                          },
                        ]
                      : user.qualifications
                        ? [{ label: 'Qualifications', value: user.qualifications }]
                        : []),
                  ]}
                  footerLeft="PPDK Universiti Sains Malaysia"
                  footerRight="MindSpark Staff"
                />
                <QRIdentityCardPrintPortal
                  active={educatorQrInstantPrint}
                  onDone={() => setEducatorQrInstantPrint(false)}
                  role="educator"
                  fullName={user.fullName}
                  primarySubtitle={getRoleLabel(user.role)}
                  organization="PPDK Universiti Sains Malaysia"
                  avatarUrl={user.avatarUrl}
                  avatarColor="#1E3A8A"
                  qrValue={staffQrLoginUrl}
                  qrCaption="Scan to sign in"
                  metaLeft={[
                    { label: 'Centre', value: ORGANIZATION_WORKSPACE.centreName },
                    { label: 'Room', value: user.roomNumber || 'Main Centre' },
                  ]}
                  metaRight={[
                    { label: 'Email', value: user.email },
                    ...(user.officePhone || user.personalPhone
                      ? [
                          {
                            label: 'Phone',
                            value: formatPhoneForDisplay(user.officePhone || user.personalPhone),
                          },
                        ]
                      : user.qualifications
                        ? [{ label: 'Qualifications', value: user.qualifications }]
                        : []),
                  ]}
                  footerLeft="PPDK Universiti Sains Malaysia"
                  footerRight="MindSpark Staff"
                />
              </>
            )}
          </section>

          <section
            className="ms-card ms-settings-card"
            aria-label="Connected accounts"
            style={{ marginTop: '16px' }}
          >
            <div className="ms-settings-section-head">
              <div>
                <h3 className="ms-card-title" style={{ marginBottom: '4px' }}>
                  Connected accounts
                </h3>
                <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                  External sign-in providers linked to your MindSpark profile.
                </p>
              </div>
            </div>

            {linkStatusMsg && (
              <div role="status" className="ms-alert-success" style={{ marginTop: '12px' }}>
                {linkStatusMsg}
              </div>
            )}
            {linkErrorMsg && (
              <div role="alert" className="ms-alert-error" style={{ marginTop: '12px' }}>
                {linkErrorMsg}
              </div>
            )}

            <div className="ms-linked-accounts-grid">
              <div className="ms-linked-account-tile" data-provider="google">
                <div className="ms-linked-account-info">
                  <span className="ms-provider-logo-wrap" aria-hidden="true">
                    <img
                      src="/assets/google-logo.webp"
                      alt="Google logo"
                      className="ms-provider-logo"
                    />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="ms-settings-label">Google</div>
                    <div className="ms-settings-value">
                      {user.googleConnected
                        ? user.googleEmail && user.googleEmail !== user.email
                          ? `Linked (${user.googleEmail})`
                          : 'Linked to this account'
                        : 'Not linked'}
                    </div>
                  </div>
                </div>
                <div className="ms-linked-account-action">
                  {user.googleConnected ? (
                    <span className="ms-status-badge ms-status-badge--completed">Linked</span>
                  ) : oauthProviders?.google.configured ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={isLinkingGoogle}
                      onClick={() => void handleLinkGoogleFromSettings()}
                    >
                      {isLinkingGoogle ? 'Connecting…' : 'Connect Google'}
                    </button>
                  ) : (
                    <span className="ms-settings-readonly">Not linked</span>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section
            className="ms-card ms-settings-card"
            aria-label="Email notifications"
            style={{ marginTop: '16px' }}
          >
            <div className="ms-settings-section-head">
              <div>
                <h3 className="ms-card-title" style={{ marginBottom: '4px' }}>
                  Email notifications
                </h3>
                <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                  Sent from <strong>mindspark.usm.support@gmail.com</strong> to your sign-in email.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {emailPrefsMsg && (
                  <span role="status" className="ms-profile-saved-pill">
                    {emailPrefsMsg}
                  </span>
                )}
                <button
                  type="button"
                  className="btn"
                  disabled={isSendingTestEmail}
                  onClick={() => void handleSendTestEmail()}
                >
                  {isSendingTestEmail ? 'Sending…' : 'Send test email'}
                </button>
              </div>
            </div>

            {emailPrefsError && (
              <div role="alert" className="ms-alert-error" style={{ marginTop: '12px' }}>
                {emailPrefsError}
              </div>
            )}
            {testEmailStatus && (
              <div role="status" className="ms-alert-success" style={{ marginTop: '12px' }}>
                {testEmailStatus}
              </div>
            )}
            {testEmailError && (
              <div role="alert" className="ms-alert-error" style={{ marginTop: '12px' }}>
                {testEmailError}
              </div>
            )}

            <div className="ms-settings-rows" style={{ marginTop: '14px' }}>
              {(
                [
                  {
                    key: 'enabled',
                    label: 'Enable teacher email notifications',
                    desc: 'Master switch for all activity, milestone, and weekly report emails.',
                    isMaster: true,
                  },
                  {
                    key: 'sessionCompleted',
                    label: 'Completed learning sessions',
                    desc: 'Receive an email when an assigned learner finishes an activity session.',
                  },
                  {
                    key: 'rewardUnlocked',
                    label: 'Sticker & reward milestones',
                    desc: 'Receive an email when an assigned learner unlocks a new sticker badge.',
                  },
                  {
                    key: 'observationAdded',
                    label: 'Co-teacher observations',
                    desc: 'Receive an email when another educator adds an observation for your learner.',
                  },
                  {
                    key: 'assignmentUpdated',
                    label: 'Learner & activity assignments',
                    desc: 'Receive an email when a new learner or activity is assigned to your queue.',
                  },
                  {
                    key: 'weeklyReportReady',
                    label: 'Weekly progress reports',
                    desc: 'Receive a weekly summary notice when reports are ready to print or export.',
                  },
                ] as Array<{
                  key: keyof EmailNotificationPreferences;
                  label: string;
                  desc: string;
                  isMaster?: boolean;
                }>
              ).map((item) => {
                const disabled = isSavingEmailPrefs || (!item.isMaster && !emailPrefs.enabled);
                const checked = item.isMaster
                  ? emailPrefs.enabled
                  : emailPrefs.enabled && emailPrefs[item.key];
                return (
                  <div
                    key={item.key}
                    className={`ms-settings-row ${!item.isMaster && !emailPrefs.enabled ? 'ms-settings-row--muted' : ''}`}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="ms-settings-label">{item.label}</div>
                      <div className="ms-settings-value">{item.desc}</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      aria-label={item.label}
                      disabled={disabled}
                      className={`ms-switch ${checked ? 'ms-switch--on' : ''}`}
                      onClick={() => void handleToggleEmailPref(item.key)}
                    >
                      <span className="ms-switch-thumb" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {section === 'organization' && (
        <div
          id="settings-panel-organization"
          role="tabpanel"
          aria-labelledby="settings-tab-organization"
          className="ms-settings-org-wrap"
        >
          <section className="ms-card ms-settings-card--org" aria-label="Organization details">
            <div className="ms-settings-org-head">
              <div className="ms-settings-org-identity">
                <span className="ms-settings-org-icon">
                  <img
                    src="/assets/ppdk-usm-logo.jpg"
                    alt="PPDK USM logo"
                    className="ms-settings-org-logo-img"
                  />
                </span>
                <div style={{ minWidth: 0 }}>
                  <h3 className="ms-settings-org-title">{ORGANIZATION_WORKSPACE.centreName}</h3>
                  <div className="ms-settings-org-subtitle">
                    {ORGANIZATION_WORKSPACE.platformName}
                  </div>
                </div>
              </div>
              <span
                className="ms-settings-readonly-icon"
                title="Read-only"
                data-tooltip="Read-only"
                aria-label="Read-only"
                tabIndex={0}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </span>
            </div>

            <div className="ms-settings-org-single-body">
              <div className="ms-settings-org-details">
                <div className="ms-settings-info-item">
                  <div className="ms-settings-org-label">
                    <svg
                      className="ms-settings-org-field-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    Your role
                  </div>
                  <div className="ms-settings-org-value">{getRoleLabel(user.role)}</div>
                </div>
                <div className="ms-settings-info-item">
                  <div className="ms-settings-org-label">
                    <svg
                      className="ms-settings-org-field-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                    Access scope
                  </div>
                  <div className="ms-settings-org-value">
                    {user.role === 'ADMIN' ? 'Centre-wide' : 'Assigned learners'}
                  </div>
                </div>
                <div className="ms-settings-info-item">
                  <div className="ms-settings-org-label">
                    <svg
                      className="ms-settings-org-field-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </svg>
                    Time zone
                  </div>
                  <div
                    className="ms-settings-org-value"
                    data-timezone={ORGANIZATION_WORKSPACE.timezoneIana}
                    title={ORGANIZATION_WORKSPACE.timezoneIana}
                  >
                    {ORGANIZATION_WORKSPACE.timezoneDisplay}
                  </div>
                </div>
                <div className="ms-settings-info-item">
                  <div className="ms-settings-org-label">
                    <svg
                      className="ms-settings-org-field-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                      <path d="m9 12 2 2 4-4" />
                    </svg>
                    Compliance
                  </div>
                  <div className="ms-settings-org-value">
                    {ORGANIZATION_WORKSPACE.complianceLabel}
                  </div>
                </div>
                <div className="ms-settings-info-item">
                  <div className="ms-settings-org-label">
                    <svg
                      className="ms-settings-org-field-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect width="20" height="16" x="2" y="4" rx="2" />
                      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                    </svg>
                    Privacy contact
                  </div>
                  <div className="ms-settings-org-value">
                    <a
                      className="ms-settings-inline-link"
                      href={`mailto:${ORGANIZATION_WORKSPACE.privacyEmail}`}
                    >
                      {ORGANIZATION_WORKSPACE.privacyEmail}
                    </a>
                  </div>
                </div>
                <div className="ms-settings-info-item">
                  <div className="ms-settings-org-label">
                    <svg
                      className="ms-settings-org-field-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                    </svg>
                    Centre contact
                  </div>
                  <div className="ms-settings-org-value">
                    <div>
                      <a
                        className="ms-settings-inline-link"
                        href={`mailto:${ORGANIZATION_WORKSPACE.centreEmail}`}
                      >
                        {ORGANIZATION_WORKSPACE.centreEmail}
                      </a>
                    </div>
                    <div style={{ marginTop: '2px' }}>
                      <a className="ms-settings-inline-link" href="tel:+6046532360">
                        {ORGANIZATION_WORKSPACE.centrePhone}
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="ms-settings-org-label" style={{ margin: '0 0 4px' }}>
                  <svg
                    className="ms-settings-org-field-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  Centre location
                </h3>
                <div className="ms-settings-address-lines">
                  <div className="ms-settings-address-building">
                    {ORGANIZATION_WORKSPACE.location.building}
                  </div>
                  <div>{ORGANIZATION_WORKSPACE.location.street}</div>
                  <div>
                    {ORGANIZATION_WORKSPACE.location.postalCode}{' '}
                    {ORGANIZATION_WORKSPACE.location.city}, {ORGANIZATION_WORKSPACE.location.state}
                  </div>
                  <div>{ORGANIZATION_WORKSPACE.location.country}</div>
                </div>

                <div className="ms-settings-location-meta">
                  <div className="ms-settings-org-label">
                    <svg
                      className="ms-settings-org-field-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
                      <line x1="16" x2="16" y1="2" y2="6" />
                      <line x1="8" x2="8" y1="2" y2="6" />
                      <line x1="3" x2="21" y1="10" y2="10" />
                    </svg>
                    Operating hours
                  </div>
                  <div className="ms-settings-org-value">
                    {ORGANIZATION_WORKSPACE.operatingHours}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {section === 'security' && (
        <div
          id="settings-panel-security"
          role="tabpanel"
          aria-labelledby="settings-tab-security"
          className="ms-settings-security-stack"
        >
          <section className="ms-card ms-settings-card" aria-label="Sign-in methods">
            <h3 className="ms-card-title" style={{ marginBottom: '4px' }}>
              Sign-in methods
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
              Methods currently enabled or linked to your MindSpark account.
            </p>

            {resetMessage && (
              <div role="status" className="ms-alert-success" style={{ marginBottom: '12px' }}>
                {resetMessage}
              </div>
            )}
            {resetError && (
              <div role="alert" className="ms-alert-error" style={{ marginBottom: '12px' }}>
                {resetError}
              </div>
            )}

            <div className="ms-settings-rows">
              <div className="ms-settings-row">
                <div style={{ minWidth: 0 }}>
                  <div className="ms-settings-label">Password</div>
                  <div className="ms-settings-value">
                    {user.hasPassword
                      ? 'Password sign-in enabled'
                      : 'Password sign-in is not set for this account'}
                  </div>
                </div>
                {user.hasPassword ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={resetPending}
                    onClick={() => void handleSendPasswordReset()}
                  >
                    {resetPending ? 'Sending…' : 'Send password reset link'}
                  </button>
                ) : (
                  <span className="ms-settings-readonly">Not set</span>
                )}
              </div>

              <div className="ms-settings-row">
                <div className="ms-linked-account-info" style={{ minWidth: 0 }}>
                  <span className="ms-provider-logo-wrap" aria-hidden="true">
                    <img
                      src="/assets/google-logo.webp"
                      alt="Google logo"
                      className="ms-provider-logo"
                    />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="ms-settings-label">Google</div>
                    <div className="ms-settings-value">
                      {user.googleConnected
                        ? user.googleEmail && user.googleEmail !== user.email
                          ? `Linked (${user.googleEmail})`
                          : 'Linked to this account'
                        : 'Not linked'}
                    </div>
                  </div>
                </div>
                {user.googleConnected ? (
                  <span className="ms-status-badge ms-status-badge--completed ms-icon-inline">
                    <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                    <span>Connected</span>
                  </span>
                ) : oauthProviders?.google.configured ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span className="ms-settings-readonly">Not connected</span>
                    <button
                      type="button"
                      className="btn"
                      disabled={isLinkingGoogle}
                      onClick={() => void handleLinkGoogleFromSettings()}
                    >
                      {isLinkingGoogle ? 'Connecting…' : 'Connect'}
                    </button>
                  </div>
                ) : (
                  <span className="ms-settings-readonly">Not connected</span>
                )}
              </div>
            </div>
          </section>

          <section className="ms-card ms-settings-card" aria-label="Legal and learner preferences">
            <h3 className="ms-card-title" style={{ marginBottom: '12px' }}>
              Legal &amp; learner preferences
            </h3>
            <div className="ms-settings-rows">
              <div className="ms-settings-row">
                <div style={{ minWidth: 0 }}>
                  <div className="ms-settings-label">Platform agreements</div>
                  <div className="ms-settings-value">Terms of Service &amp; Privacy Policy</div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="button" className="btn" onClick={() => setLegalModalDoc('terms')}>
                    Terms of Service
                  </button>
                  <button type="button" className="btn" onClick={() => setLegalModalDoc('privacy')}>
                    Privacy Policy
                  </button>
                </div>
              </div>

              <div className="ms-settings-row">
                <div style={{ minWidth: 0 }}>
                  <div className="ms-settings-label">Learner experience</div>
                  <div className="ms-settings-value">
                    Audio, visual contrast, and reward settings are stored per learner profile.
                  </div>
                </div>
                <button type="button" className="btn" onClick={onGoToLearners}>
                  Open Learners
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {legalModalDoc && (
        <LegalConsentModal doc={legalModalDoc} onClose={() => setLegalModalDoc(null)} />
      )}

      {pendingCropImage && (
        <ProfilePhotoCropModal
          imageSrc={pendingCropImage}
          isSaving={isSavingPhoto}
          onCancel={() => setPendingCropImage(null)}
          onSave={(cropped) => void handleSaveCroppedPhoto(cropped)}
        />
      )}
    </div>
  );
}
