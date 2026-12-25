export type SearchResultKind = 'LEARNER' | 'ACTIVITY' | 'NOTE' | 'REPORT';

export interface SearchResultItem {
  id: string;
  kind: SearchResultKind;
  title: string;
  subtitle: string;
  meta?: string;
  studentId?: string;
  activityId?: string;
  attemptId?: string;
}

export interface SearchResponse {
  query: string;
  total: number;
  groups: {
    learners: SearchResultItem[];
    activities: SearchResultItem[];
    notes: SearchResultItem[];
    reports: SearchResultItem[];
  };
}
