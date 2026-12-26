import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BookMarked, CalendarClock, ImagePlus, Trash2 } from 'lucide-react';
import type {
  Activity,
  CurriculumStandard,
  LessonAssetRecord,
  LessonAssetType,
  Student,
  VisualScheduleRecord,
} from '@shared/models/index.js';
import { classroomService } from '@service/classroom_service/index.js';
import { profileService } from '@service/profile_service/index.js';
import { activityCatalogService } from '@service/activity_catalog/index.js';

export function EducatorOperationsPanel() {
  const [students, setStudents] = useState<Student[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [standards, setStandards] = useState<CurriculumStandard[]>([]);
  const [schedules, setSchedules] = useState<VisualScheduleRecord[]>([]);
  const [assets, setAssets] = useState<LessonAssetRecord[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Visual Schedule Form
  const [scheduleTitle, setScheduleTitle] = useState('Morning Learning Strip');
  const [scheduleStudentId, setScheduleStudentId] = useState('');
  const [selectedActivityIds, setSelectedActivityIds] = useState<string[]>([]);

  // Curriculum Mapping Form
  const [mapActivityId, setMapActivityId] = useState('');
  const [mapStandardId, setMapStandardId] = useState('');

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
      const [stuList, actList, stdList, schedList, assetList] = await Promise.all([
        profileService.listStudents(),
        activityCatalogService.listActivities(),
        classroomService.listStandards().catch(() => []),
        classroomService.listVisualSchedules().catch(() => []),
        classroomService.listAssets().catch(() => []),
      ]);
      const activeStudents = stuList.filter((s) => s.isActive);
      setStudents(activeStudents);
      setActivities(actList);
      setStandards(stdList);
      setSchedules(schedList);
      setAssets(assetList);
      if (activeStudents[0] && !activeStudents.some((s) => s.id === scheduleStudentId)) {
        setScheduleStudentId(activeStudents[0].id);
      }
      if (actList[0] && !mapActivityId) setMapActivityId(actList[0].id);
      if (stdList[0] && !mapStandardId) setMapStandardId(stdList[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load classroom operations data.');
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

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
      setStatusMsg('Visual schedule saved and ordered for learner.');
      setSelectedActivityIds([]);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create visual schedule.');
    }
  }

  async function handleMapCurriculum(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!mapActivityId || !mapStandardId) return;
    try {
      await classroomService.mapActivityStandard({
        activityId: mapActivityId,
        standardId: mapStandardId,
      });
      setStatusMsg('Mapped activity module to curriculum standard.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save curriculum mapping.');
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
        activityId: mapActivityId || undefined,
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
      setStatusMsg('Private lesson media uploaded with short-lived signed URL protection.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Media upload failed.');
    }
  }

  return (
    <div className="ms-mgmt-stack">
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

      {/* Visual Schedule Builder (1-4 Ordered Modules) */}
      <section className="ms-card" aria-label="Visual Schedule Builder">
        <h3 className="ms-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CalendarClock size={18} aria-hidden="true" /> Visual Schedule (1–4 Ordered Modules)
        </h3>
        <form
          onSubmit={handleCreateSchedule}
          style={{ display: 'grid', gap: '12px', marginTop: '12px' }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '10px',
            }}
          >
            <label>
              <span className="ms-mgmt-label">Schedule Title</span>
              <input
                className="ms-input"
                value={scheduleTitle}
                onChange={(e) => setScheduleTitle(e.target.value)}
              />
            </label>
            <label>
              <span className="ms-mgmt-label">Target Learner</span>
              <select
                className="ms-input"
                value={scheduleStudentId}
                onChange={(e) => setScheduleStudentId(e.target.value)}
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} ({s.developmentalTier ?? 'PRIMARY'})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <span className="ms-mgmt-label">
              Select 1–4 Modules in Order ({selectedActivityIds.length}/4)
            </span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
              {activities.map((act) => {
                const orderIdx = selectedActivityIds.indexOf(act.id);
                const selected = orderIdx >= 0;
                return (
                  <button
                    key={act.id}
                    type="button"
                    className={`btn ${selected ? 'btn-primary' : ''}`}
                    aria-pressed={selected}
                    onClick={() => toggleScheduleActivity(act.id)}
                  >
                    {selected ? `#${orderIdx + 1} ` : ''}
                    {act.title}
                  </button>
                );
              })}
            </div>
          </div>

          <button type="submit" className="btn btn-primary" style={{ justifySelf: 'start' }}>
            Save Visual Schedule
          </button>
        </form>

        {schedules.length > 0 && (
          <div style={{ marginTop: '14px', display: 'grid', gap: '8px' }}>
            {schedules.slice(0, 4).map((sched) => (
              <div
                key={sched.id}
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: '12px',
                  padding: '10px 12px',
                }}
              >
                <strong>
                  {sched.title} ({sched.scheduledDate})
                </strong>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                  {sched.items.map((item) => (
                    <span key={item.id} className="ms-mgmt-pill ms-mgmt-pill--muted">
                      {item.sortOrder + 1}. {item.activityTitle ?? item.activityId} ({item.status})
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Curriculum Mapping */}
      <section className="ms-card" aria-label="Curriculum Mapping">
        <h3 className="ms-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <BookMarked size={18} aria-hidden="true" /> Curriculum Standard Mapping
        </h3>
        <form
          onSubmit={handleMapCurriculum}
          style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '10px' }}
        >
          <select
            aria-label="Activity module"
            className="ms-input"
            style={{ maxWidth: '280px' }}
            value={mapActivityId}
            onChange={(e) => setMapActivityId(e.target.value)}
          >
            {activities.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} — {a.title}
              </option>
            ))}
          </select>
          <select
            aria-label="Curriculum standard"
            className="ms-input"
            style={{ maxWidth: '340px' }}
            value={mapStandardId}
            onChange={(e) => setMapStandardId(e.target.value)}
          >
            {standards.map((std) => (
              <option key={std.id} value={std.id}>
                {std.code} ({std.domain}: {std.skill})
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-primary">
            Link Standard
          </button>
        </form>
      </section>

      {/* Private Lesson AAC / Photo / Voiceover Uploads */}
      <section className="ms-card" aria-label="Custom Lesson Assets">
        <h3 className="ms-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ImagePlus size={18} aria-hidden="true" /> Private AAC Symbols, Photos &amp; Voiceovers
        </h3>
        <form
          onSubmit={handleUploadAsset}
          style={{ display: 'grid', gap: '10px', marginTop: '10px' }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '10px',
            }}
          >
            <label>
              <span className="ms-mgmt-label">Asset Type</span>
              <select
                className="ms-input"
                value={assetType}
                onChange={(e) => setAssetType(e.target.value as LessonAssetType)}
              >
                <option value="AAC_SYMBOL">AAC Symbol</option>
                <option value="PHOTO">Approved Photograph</option>
                <option value="VOICEOVER">Teacher Voiceover</option>
              </select>
            </label>
            <label>
              <span className="ms-mgmt-label">Title</span>
              <input
                className="ms-input"
                value={assetTitle}
                onChange={(e) => setAssetTitle(e.target.value)}
                placeholder="e.g. Apple AAC Card"
              />
            </label>
            <label>
              <span className="ms-mgmt-label">Accessible Alt Description</span>
              <input
                className="ms-input"
                value={assetAltText}
                onChange={(e) => setAssetAltText(e.target.value)}
                placeholder="Red apple on a white background"
              />
            </label>
            <label>
              <span className="ms-mgmt-label">AAC Code (Optional)</span>
              <input
                className="ms-input"
                value={assetAacCode}
                onChange={(e) => setAssetAacCode(e.target.value)}
                placeholder="e.g. ARASAAC-2462"
              />
            </label>
          </div>
          <label>
            <span className="ms-mgmt-label">Media File (Private, max 1.5 MB)</span>
            <input
              type="file"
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
          <button type="submit" className="btn btn-primary" style={{ justifySelf: 'start' }}>
            Upload Private Asset
          </button>
        </form>

        {assets.length > 0 && (
          <div style={{ marginTop: '12px', display: 'grid', gap: '8px' }}>
            {assets.map((asset) => (
              <div
                key={asset.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '8px 12px',
                  gap: '10px',
                }}
              >
                <div>
                  <strong>{asset.title}</strong> ({asset.assetType} · {asset.language})
                  <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                    {asset.altText}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn"
                  aria-label={`Delete ${asset.title}`}
                  onClick={() => void classroomService.deleteAsset(asset.id).then(() => loadAll())}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
