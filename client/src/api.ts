import type {
  AnswerResponse,
  AppState,
  Badge,
  CompleteLessonResponse,
  Course,
  InspectedPdf,
  LocalPdfInfo,
  StatsResponse,
} from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const resp = await fetch(url, options);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `Erro HTTP ${resp.status}`);
  }
  return data as T;
}

export const api = {
  getState: () => request<AppState>('/api/state'),

  getLocalPdfs: () => request<{ pdfs: LocalPdfInfo[] }>('/api/local-pdfs'),

  inspectLocalPdf: (fileName: string) =>
    request<InspectedPdf>('/api/local-pdfs/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName }),
    }),

  createFromLocalPdf: (payload: {
    fileName: string;
    title?: string;
    startPage?: number;
    endPage?: number;
    focusHint?: string;
    density?: string;
  }) =>
    request<{ course: Course; newlyUnlockedBadges: Badge[]; state: AppState }>(
      '/api/courses/from-local',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    ),

  uploadPdf: (formData: FormData) =>
    request<{ course: Course; newlyUnlockedBadges: Badge[]; state: AppState }>(
      '/api/courses/upload',
      {
        method: 'POST',
        body: formData,
      },
    ),

  getCourse: (courseId: string) => request<{ course: Course }>(`/api/courses/${courseId}`),

  generateNextUnit: (
    courseId: string,
    payload: { startPage?: number; endPage?: number; focusHint?: string; density?: string } = {},
  ) =>
    request<{ course: Course; state: AppState }>(`/api/courses/${courseId}/generate-unit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteCourse: (courseId: string) =>
    request<{ state: AppState }>(`/api/courses/${courseId}`, { method: 'DELETE' }),

  submitAnswer: (
    courseId: string,
    lessonId: string,
    payload: {
      questionId: string;
      selectedIndex: number | null;
      textAnswer?: string;
      timedOut?: boolean;
      timeSpent: number;
      currentCombo: number;
    },
  ) =>
    request<AnswerResponse>(`/api/lessons/${courseId}/${lessonId}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  refreshLessonQuestions: (courseId: string, lessonId: string, includeDissertative = true) =>
    request<{ lesson: Course['units'][0]['lessons'][0]; course: Course; modelUsed: string }>(
      `/api/lessons/${courseId}/${lessonId}/refresh-questions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ includeDissertative }),
      },
    ),

  regenerateUnit: (courseId: string, unitId: string, focusHint?: string, density = 'auto') =>
    request<{ course: Course; state: AppState }>(
      `/api/courses/${courseId}/units/${unitId}/regenerate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ focusHint, density }),
      },
    ),

  createReinforcement: (
    courseId: string,
    unitId: string,
    payload: { sourceLessonId?: string; weakPointIds?: string[]; focusPoints?: string[] },
  ) =>
    request<{ course: Course; detourLessons: Course['units'][0]['lessons']; state: AppState }>(
      `/api/courses/${courseId}/units/${unitId}/reinforce`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    ),

  completeLesson: (
    courseId: string,
    lessonId: string,
    payload: { correctCount: number; totalCount: number },
  ) =>
    request<CompleteLessonResponse>(`/api/lessons/${courseId}/${lessonId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  addStudyTime: (seconds: number) =>
    request<{
      ok: boolean;
      todaySeconds?: number;
      newlyUnlockedBadges: Badge[];
      state?: AppState;
    }>('/api/study-time', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seconds }),
    }),

  updateProfile: (payload: {
    dailyGoalMinutes?: number;
    studyMode?: 'free' | 'lives';
    soundEnabled?: boolean;
    theme?: 'dark' | 'light';
    activeCourseId?: string;
  }) =>
    request<{ state: AppState; newlyUnlockedBadges: Badge[] }>('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  refillHearts: () =>
    request<{ state: AppState }>('/api/profile/refill-hearts', { method: 'POST' }),

  getStats: () => request<StatsResponse>('/api/stats'),
};
