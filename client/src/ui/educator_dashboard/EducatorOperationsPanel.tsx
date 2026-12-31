import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CalendarClock, ImagePlus, Search, Trash2, X } from 'lucide-react';
import type {
  Activity,
  LearningStage,
  LessonAssetRecord,
  LessonAssetType,
  Student,
  VisualScheduleRecord,
} from '@shared/models/index.js';
import { classroomService } from '@service/classroom_service/index.js';
import { profileService } from '@service/profile_service/index.js';
import { activityCatalogService } from '@service/activity_catalog/index.js';
import './AppleWorkspace.css';

type StageFilter = 'ALL' | LearningStage;

const STAGE_OPTIONS: Array<{ value: StageFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'EARLY_YEARS', label: 'Early Years' },
  { value: 'PRIMARY', label: 'Primary' },
  { value: 'SECONDARY', label: 'Secondary' },
];

const TIER_DISPLAY: Record<string, string> = {
  KINDERGARTEN: 'Early Years',
  EARLY_YEARS: 'Early Years',
  PRIMARY: 'Primary',
  SECONDARY: 'Secondary',
};

export function EducatorOperationsPanel() {
  const [students, setStudents] = useState<Student[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [schedules, setSchedules] = useState<VisualScheduleRecord[]>([]);
  const [assets, setAssets] = useState<LessonAssetRecord[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Visual Schedule Form
  const [scheduleTitle, setScheduleTitle] = useState('Morning Learning Strip');
  const [scheduleStudentId, setScheduleStudentId] = useState('');
  const [selectedActivityIds, setSelectedActivityIds] = useState<string[]>([]);
  const [moduleSearch, setModuleSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<StageFilter>('ALL');

  // Private AAC/Media Asset Form
  const [assetType, setAssetType] = useState<LessonAssetType>('AAC_SYMBOL');
  const [assetTitle, setAssetTitle] = useState('');
  const [assetAltText, setAssetAltText] = useState('');
  const [assetAacCode, setAssetAacCode] = useState('');
  const [assetFileData, setAssetFileData] = useState<{ mimeType: string; base64: string } | null>(
    null,
  );
  const fileReadGenRef = useRef<number>(0);

  async function loadAll() {
    try {
      const [stuList, actList, schedList, assetList] = await Promise.all([
        profileService.listStudents(),
        activityCatalogService.listActivities({ summary: true }),
        classroomService.listVisualSchedules().catch(() => []),
        classroomService.listAssets().catch(() => []),
      ]);
      const activeStudents = stuList.filter((s) => s.isActive);
      setStudents(activeStudents);
      setActivities(actList);
      setSchedules(schedList);
      setAssets(assetList);
      if (activeStudents[0] && !activeStudents.some((s) => s.id === scheduleStudentId)) {
        setScheduleStudentId(activeStudents[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load classroom operations data.');
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const filteredActivities = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    return activities.filter((act) => {
      if (stageFilter !== 'ALL' && act.learningStage && act.learningStage !== stageFilter) {
        return false;
      }
      if (q && !act.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activities, moduleSearch, stageFilter]);

  function toggleScheduleActivity(actId: string) {
    setSelectedActivityIds((prev) => {
      if (prev.includes(actId)) return prev.filter((id) => id !== actId);
      if (prev.length >= 4) return prev;
      return [...prev, actId];
    });
  }

  async function handleCreateSchedule(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!scheduleStudentId || selectedActivityIds.length === 0) {
      setErrorMsg('Select a learner and 1 to 4 modules for the visual schedule.');
      return;
    }
    try {
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kuala_Lumpur',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      await classroomService.createVisualSchedule({
        title: scheduleTitle.trim() || 'Daily Visual Schedule',
        studentId: scheduleStudentId,
        scheduledDate: today,
        items: selectedActivityIds.map((activityId, idx) => ({
          activityId,
          difficulty: 'EASY',
          sortOrder: idx,
        })),
      });
      setStatusMsg('Visual schedule saved for learner.');
      setSelectedActivityIds([]);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create visual schedule.');
    }
  }

  async function handleUploadAsset(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!assetTitle.trim() || !assetAltText.trim() || !assetFileData) {
      setErrorMsg('Provide title, accessible alt description, and a valid media file.');
      return;
    }
    try {
      await classroomService.uploadAsset({
        assetType,
        title: assetTitle.trim(),
        altText: assetAltText.trim(),
        aacSymbolCode: assetAacCode.trim() || undefined,
        language: 'en-MY',
        mimeType: assetFileData.mimeType,
        contentBase64: assetFileData.base64,
      });
      setAssetTitle('');
      setAssetAltText('');
      setAssetAacCode('');
      setAssetFileData(null);
      setStatusMsg('Private lesson media uploaded.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Media upload failed.');
    }
  }

  return (
    <div className="ap-stack">
      {errorMsg && (
        <div role="alert" className="ms-alert-error">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div role="status" className="ms-alert-success">
          {statusMsg}
        </div>
      )}

      {/* Visual Schedule Builder */}
      <section className="ap-surface" aria-label="Visual Schedule Builder">
        <div className="ap-header">
          <div className="ap-title-row">
            <CalendarClock size={19} strokeWidth={2} color="#2563eb" aria-hidden="true" />
            <h2 className="ap-title">Visual Schedule</h2>
          </div>
          <span
            className={`ap-pill ${selectedActivityIds.length > 0 ? 'ap-pill--blue' : 'ap-pill--slate'}`}
          >
            {selectedActivityIds.length} of 4 selected
          </span>
        </div>

        <form onSubmit={handleCreateSchedule} className="ap-stack" style={{ gap: '16px' }}>
          <div className="ap-form-grid">
            <label className="ap-field">
              <span className="ap-field-label">Schedule Title</span>
              <input
                className="ap-input"
                value={scheduleTitle}
                onChange={(e) => setScheduleTitle(e.target.value)}
              />
            </label>
            <label className="ap-field">
              <span className="ap-field-label">Target Learner</span>
              <select
                className="ap-input"
                value={scheduleStudentId}
                onChange={(e) => setScheduleStudentId(e.target.value)}
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} (
                    {TIER_DISPLAY[s.developmentalTier ?? 'PRIMARY'] ??
                      s.developmentalTier ??
                      'Primary'}
                    )
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ap-group">
            <div className="ap-filter-bar">
              <div className="ap-search-wrap">
                <Search size={15} strokeWidth={2} className="ap-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  className="ap-search-input"
                  placeholder="Filter modules..."
                  aria-label="Filter visual schedule modules"
                  value={moduleSearch}
                  onChange={(e) => setModuleSearch(e.target.value)}
                />
                {moduleSearch && (
                  <button
                    type="button"
                    className="ap-search-clear"
                    aria-label="Clear module filter"
                    onClick={() => setModuleSearch('')}
                  >
                    <X size={14} strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="ap-segmented" role="group" aria-label="Filter modules by stage">
                {STAGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`ap-segmented-btn ${stageFilter === opt.value ? 'ap-segmented-btn--active' : ''}`}
                    aria-pressed={stageFilter === opt.value}
                    onClick={() => setStageFilter(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ap-module-picker-grid">
              {filteredActivities.map((act) => {
                const orderIdx = selectedActivityIds.indexOf(act.id);
                const selected = orderIdx >= 0;
                return (
                  <button
                    key={act.id}
                    type="button"
                    className={`ap-module-chip ${selected ? 'ap-module-chip--selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => toggleScheduleActivity(act.id)}
                  >
                    <span>{act.title}</span>
                    {selected && <span className="ap-step-badge">{orderIdx + 1}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ap-actions">
            <button type="submit" className="ap-btn ap-btn--primary">
              Save Visual Schedule
            </button>
            {selectedActivityIds.length > 0 && (
              <button type="button" className="ap-btn" onClick={() => setSelectedActivityIds([])}>
                Clear selection
              </button>
            )}
          </div>
        </form>

        {schedules.length > 0 && (
          <div className="ap-group">
            <div className="ap-group-divider">
              <span className="ap-group-label">Saved Schedules</span>
              <span className="ap-group-line" aria-hidden="true" />
              <span className="ap-group-count">{Math.min(schedules.length, 4)} recent</span>
            </div>

            <ul className="ap-inset-list">
              {schedules.slice(0, 4).map((sched) => (
                <li key={sched.id} className="ap-inset-row" style={{ alignItems: 'flex-start' }}>
                  <div className="ap-row-body" style={{ width: '100%', gap: '8px' }}>
                    <div className="ap-row-title-line" style={{ justifyContent: 'space-between' }}>
                      <span className="ap-row-title">{sched.title}</span>
                      <span className="ap-row-meta">{sched.scheduledDate}</span>
                    </div>
                    <div className="ap-actions">
                      {sched.items.map((item) => (
                        <span
                          key={item.id}
                          className={`ap-pill ${
                            item.status === 'CURRENT'
                              ? 'ap-pill--blue'
                              : item.status === 'COMPLETED'
                                ? 'ap-pill--green'
                                : 'ap-pill--slate'
                          }`}
                        >
                          {item.sortOrder + 1}. {item.activityTitle ?? item.activityId}
                        </span>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Private Lesson Assets */}
      <section className="ap-surface" aria-label="Custom Lesson Assets">
        <div className="ap-header">
          <div className="ap-title-row">
            <ImagePlus size={19} strokeWidth={2} color="#2563eb" aria-hidden="true" />
            <h2 className="ap-title">Lesson Assets</h2>
          </div>
          <span className="ap-count-pill">
            {assets.length} {assets.length === 1 ? 'asset' : 'assets'}
          </span>
        </div>

        <form onSubmit={handleUploadAsset} className="ap-stack" style={{ gap: '14px' }}>
          <div className="ap-form-grid">
            <label className="ap-field">
              <span className="ap-field-label">Asset Type</span>
              <select
                className="ap-input"
                value={assetType}
                onChange={(e) => setAssetType(e.target.value as LessonAssetType)}
              >
                <option value="AAC_SYMBOL">AAC Symbol</option>
                <option value="PHOTO">Approved Photograph</option>
                <option value="VOICEOVER">Teacher Voiceover</option>
              </select>
            </label>
            <label className="ap-field">
              <span className="ap-field-label">Title</span>
              <input
                className="ap-input"
                value={assetTitle}
                onChange={(e) => setAssetTitle(e.target.value)}
                placeholder="e.g. Apple AAC Card"
              />
            </label>
            <label className="ap-field">
              <span className="ap-field-label">Accessible Alt Description</span>
              <input
                className="ap-input"
                value={assetAltText}
                onChange={(e) => setAssetAltText(e.target.value)}
                placeholder="Red apple on a white background"
              />
            </label>
            <label className="ap-field">
              <span className="ap-field-label">AAC Code (Optional)</span>
              <input
                className="ap-input"
                value={assetAacCode}
                onChange={(e) => setAssetAacCode(e.target.value)}
                placeholder="e.g. ARASAAC-2462"
              />
            </label>
          </div>

          <label className="ap-field">
            <span className="ap-field-label">Media File (Private, max 1.5 MB)</span>
            <input
              type="file"
              className="ap-input"
              accept="image/png,image/jpeg,image/webp,audio/mpeg,audio/mp4,audio/wav,audio/webm"
              onChange={(e) => {
                const readGen = ++fileReadGenRef.current;
                setAssetFileData(null);
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  if (readGen !== fileReadGenRef.current) return;
                  const dataUrl = String(reader.result ?? '');
                  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
                  setAssetFileData({ mimeType: file.type, base64 });
                };
                reader.onerror = () => {
                  if (readGen !== fileReadGenRef.current) return;
                  setAssetFileData(null);
                  setErrorMsg('Unable to read the selected file. Please choose another file.');
                };
                reader.readAsDataURL(file);
              }}
            />
          </label>

          <div className="ap-actions">
            <button type="submit" className="ap-btn ap-btn--primary">
              Upload Private Asset
            </button>
          </div>
        </form>

        {assets.length > 0 && (
          <ul className="ap-inset-list">
            {assets.map((asset) => (
              <li key={asset.id} className="ap-inset-row">
                <div className="ap-row-body">
                  <span className="ap-row-title">{asset.title}</span>
                  <span className="ap-row-meta">
                    {asset.assetType} · {asset.language} · {asset.altText}
                  </span>
                </div>
                <button
                  type="button"
                  className="ap-btn ap-btn--icon"
                  aria-label={`Delete ${asset.title}`}
                  onClick={() => void classroomService.deleteAsset(asset.id).then(() => loadAll())}
                >
                  <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
