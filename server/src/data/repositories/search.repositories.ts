import { prisma } from '../database_adapter/index.js';
import type { ActivityType, UserRole } from '@shared/models/index.js';
import type { SearchResponse, SearchResultItem } from '@shared/types/search.types.js';

export interface ISearchRepository {
  searchAuthorized(
    actorId: string,
    actorRole: UserRole,
    query: string,
    limitPerGroup: number,
  ): Promise<SearchResponse>;
}

const CATEGORY_KEYWORDS: Array<{ type: ActivityType; keywords: string[] }> = [
  { type: 'LITERACY', keywords: ['literacy', 'reading', 'letter', 'word', 'alphabet'] },
  { type: 'NUMERACY', keywords: ['numeracy', 'math', 'maths', 'number', 'counting'] },
  {
    type: 'VISUAL_MATCHING',
    keywords: ['visual', 'matching', 'shape', 'color', 'colour', 'emotion'],
  },
];

const CATEGORY_LABELS: Record<string, string> = {
  LITERACY: 'Literacy',
  NUMERACY: 'Numeracy',
  VISUAL_MATCHING: 'Visual matching',
};

const ASSISTANCE_LABELS: Record<string, string> = {
  INDEPENDENT: 'Independent',
  VERBAL_PROMPT: 'Verbal prompt',
  PHYSICAL_GUIDANCE: 'Gesture / light physical help',
  FULL_ASSISTANCE: 'Hand-over-hand',
};

function matchedCategories(qLower: string): ActivityType[] {
  return CATEGORY_KEYWORDS.filter((entry) =>
    entry.keywords.some((kw) => kw.includes(qLower) || qLower.includes(kw)),
  ).map((entry) => entry.type);
}

function matchedAssistanceLevels(qLower: string): string[] {
  return Object.entries(ASSISTANCE_LABELS)
    .filter(([code, label]) => {
      const labelLower = label.toLowerCase();
      const codeLower = code.toLowerCase().replace(/_/g, ' ');
      return (
        labelLower.includes(qLower) || qLower.includes(labelLower) || codeLower.includes(qLower)
      );
    })
    .map(([code]) => code);
}

export class PrismaSearchRepository implements ISearchRepository {
  async searchAuthorized(
    actorId: string,
    actorRole: UserRole,
    rawQuery: string,
    limitPerGroup = 6,
  ): Promise<SearchResponse> {
    const query = rawQuery.trim();
    const limit = Math.max(1, Math.min(20, limitPerGroup));

    if (!query) {
      return {
        query: '',
        total: 0,
        groups: { learners: [], activities: [], notes: [], reports: [] },
      };
    }

    // Enforce server-side educator-to-student authorization scoping before querying any learner data.
    let scopedStudentIds: string[] | null = null;
    if (actorRole !== 'ADMIN') {
      const accessRows = await prisma.educatorStudentAccess.findMany({
        where: { educatorId: actorId },
        select: { studentId: true },
      });
      scopedStudentIds = accessRows.map((r) => r.studentId);
    }

    const qLower = query.toLowerCase();
    const categoryMatches = matchedCategories(qLower);
    const assistanceMatches = matchedAssistanceLevels(qLower);
    const isReportIntent =
      qLower.includes('report') ||
      qLower.includes('progress') ||
      qLower.includes('weekly') ||
      qLower.includes('pdf');

    const studentScopeWhere =
      scopedStudentIds === null
        ? { isActive: true }
        : { isActive: true, id: { in: scopedStudentIds } };

    const canQueryStudents = scopedStudentIds === null || scopedStudentIds.length > 0;

    const [studentRows, reportStudentRows, activityRows, noteRows] = await Promise.all([
      canQueryStudents
        ? prisma.student.findMany({
            where: {
              ...studentScopeWhere,
              OR: [
                { displayName: { contains: query, mode: 'insensitive' } },
                { notes: { contains: query, mode: 'insensitive' } },
                { ageGroup: { contains: query, mode: 'insensitive' } },
              ],
            },
            include: { preferences: true },
            orderBy: { displayName: 'asc' },
            take: limit,
          })
        : Promise.resolve([]),

      canQueryStudents && isReportIntent
        ? prisma.student.findMany({
            where: studentScopeWhere,
            orderBy: { displayName: 'asc' },
            take: limit,
          })
        : Promise.resolve([]),

      prisma.activity.findMany({
        where: {
          isActive: true,
          OR: [
            { code: { contains: query, mode: 'insensitive' } },
            { title: { contains: query, mode: 'insensitive' } },
            { description: { contains: query, mode: 'insensitive' } },
            ...(categoryMatches.length > 0 ? [{ type: { in: categoryMatches } }] : []),
          ],
        },
        orderBy: { code: 'asc' },
        take: limit,
      }),

      canQueryStudents
        ? prisma.educatorNote.findMany({
            where: {
              student: { isActive: true },
              ...(scopedStudentIds !== null ? { studentId: { in: scopedStudentIds } } : {}),
              OR: [
                { text: { contains: query, mode: 'insensitive' } },
                { assistanceLevel: { contains: query, mode: 'insensitive' } },
                ...(assistanceMatches.length > 0
                  ? [{ assistanceLevel: { in: assistanceMatches } }]
                  : []),
                { student: { displayName: { contains: query, mode: 'insensitive' } } },
                { attempt: { activity: { title: { contains: query, mode: 'insensitive' } } } },
              ],
            },
            include: {
              student: { select: { id: true, displayName: true } },
              educator: { select: { fullName: true } },
              attempt: {
                select: {
                  id: true,
                  activity: { select: { title: true, code: true } },
                },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
          })
        : Promise.resolve([]),
    ]);

    const learners: SearchResultItem[] = studentRows.map((s) => ({
      id: `learner:${s.id}`,
      kind: 'LEARNER',
      title: s.displayName,
      subtitle: `${s.ageGroup ? `Age ${s.ageGroup} · ` : ''}${s.preferences?.difficulty ?? 'EASY'} · ${s.preferences?.audioEnabled === false ? 'Visual only' : 'Audio on'}`,
      meta: 'Learner profile',
      studentId: s.id,
    }));

    const activities: SearchResultItem[] = activityRows.map((a) => ({
      id: `activity:${a.id}`,
      kind: 'ACTIVITY',
      title: `${a.code} — ${a.title}`,
      subtitle: a.description,
      meta: `${CATEGORY_LABELS[a.type] ?? a.type} · ${a.estimatedMinutes} min`,
      activityId: a.id,
    }));

    const notes: SearchResultItem[] = noteRows.map((n) => ({
      id: `note:${n.id}`,
      kind: 'NOTE',
      title: `${n.student.displayName} · ${ASSISTANCE_LABELS[n.assistanceLevel] ?? n.assistanceLevel}`,
      subtitle: n.text || `${n.attempt.activity.title} observation`,
      meta: `${n.attempt.activity.code} · ${n.educator.fullName}`,
      studentId: n.studentId,
      attemptId: n.attemptId,
    }));

    // Build authorized report shortcuts for matching learners (or all assigned learners when searching "report"/"weekly").
    const reportMap = new Map<
      string,
      { id: string; displayName: string; ageGroup: string | null }
    >();
    for (const s of studentRows) {
      reportMap.set(s.id, { id: s.id, displayName: s.displayName, ageGroup: s.ageGroup });
    }
    for (const s of reportStudentRows) {
      if (!reportMap.has(s.id)) {
        reportMap.set(s.id, { id: s.id, displayName: s.displayName, ageGroup: s.ageGroup });
      }
    }

    const reports: SearchResultItem[] = Array.from(reportMap.values())
      .slice(0, limit)
      .map((s) => ({
        id: `report:${s.id}`,
        kind: 'REPORT',
        title: `${s.displayName} — Progress & Weekly Report`,
        subtitle: s.ageGroup
          ? `Age ${s.ageGroup} · Print or download weekly PDF`
          : 'View progress, print report, or download weekly PDF',
        meta: 'Progress report',
        studentId: s.id,
      }));

    const total = learners.length + activities.length + notes.length + reports.length;
    return {
      query,
      total,
      groups: { learners, activities, notes, reports },
    };
  }
}
