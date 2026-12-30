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
import { getSavedGeminiKey, localApi } from './localEngine';

let modePromise: Promise<'server' | 'standalone'> | null = null;
let detectedMode: 'server' | 'standalone' = 'standalone';

export async function detectRuntimeMode(): Promise<'server' | 'standalone'> {
  if (modePromise) return modePromise;
  modePromise = (async () => {
    // Only probe /api/health when served over http(s) from a real host (not Tauri/Capacitor file/custom schemes)
    if (
      typeof window !== 'undefined' &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      !window.location.hostname.includes('tauri') &&
      window.location.hostname !== 'localhost'
    ) {
      // Static web hosts normally run standalone too
    }
    try {
      if (
        typeof window !== 'undefined' &&
        (window.location.protocol === 'tauri:' ||
          window.location.hostname === 'tauri.localhost' ||
          window.location.protocol === 'capacitor:')
      ) {
        detectedMode = 'standalone';
        return 'standalone';
      }
      const ctrl = new AbortController();
      const t = window.setTimeout(() => ctrl.abort(), 900);
      const resp = await fetch('/api/health', { signal: ctrl.signal });
      window.clearTimeout(t);
      if (resp.ok) {
        const j = await resp.json().catch(() => null);
        if (j?.ok) {
          detectedMode = 'server';
          return 'server';
        }
      }
    } catch {
      // No backend server — run 100% standalone!
    }
    detectedMode = 'standalone';
    return 'standalone';
  })();
  return modePromise;
}

export function isStandaloneMode(): boolean {
  return detectedMode === 'standalone';
}

export function needsUserApiKey(): boolean {
  return detectedMode === 'standalone' && !getSavedGeminiKey();
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const resp = await fetch(url, options);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || `Erro HTTP ${resp.status}`);
  return data as T;
}

export const api = {
  getState: async (): Promise<AppState> => {
    const mode = await detectRuntimeMode();
    return mode === 'server' ? request<AppState>('/api/state') : localApi.getState();
  },

  getLocalPdfs: async (): Promise<{ pdfs: LocalPdfInfo[] }> => {
    const mode = await detectRuntimeMode();
    return mode === 'server' ? request<{ pdfs: LocalPdfInfo[] }>('/api/local-pdfs') : localApi.getLocalPdfs();
  },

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

  uploadPdf: async (formData: FormData) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ course: Course; newlyUnlockedBadges: Badge[]; state: AppState }>(
          '/api/courses/upload',
          { method: 'POST', body: formData },
        )
      : localApi.uploadPdf(formData);
  },

  getCourse: async (courseId: string) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ course: Course }>(`/api/courses/${courseId}`)
      : localApi.getCourse(courseId);
  },

  generateNextUnit: async (
    courseId: string,
    payload: { startPage?: number; endPage?: number; focusHint?: string; density?: string } = {},
  ) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ course: Course; state: AppState }>(`/api/courses/${courseId}/generate-unit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : localApi.generateNextUnit(courseId, payload);
  },

  regenerateUnit: async (courseId: string, unitId: string, focusHint?: string, density = 'auto') => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ course: Course; state: AppState }>(
          `/api/courses/${courseId}/units/${unitId}/regenerate`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ focusHint, density }),
          },
        )
      : localApi.regenerateUnit(courseId, unitId, focusHint, density);
  },

  deleteCourse: async (courseId: string) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ state: AppState }>(`/api/courses/${courseId}`, { method: 'DELETE' })
      : localApi.deleteCourse(courseId);
  },

  startLesson: async (courseId: string, lessonId: string) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ lesson: Course['units'][0]['lessons'][0]; forcedFullDissertative: boolean }>(
          `/api/lessons/${courseId}/${lessonId}/start`,
          { method: 'POST' },
        )
      : localApi.startLesson(courseId, lessonId);
  },

  refreshLessonQuestions: async (courseId: string, lessonId: string, includeDissertative = true) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ lesson: Course['units'][0]['lessons'][0]; course: Course; modelUsed: string }>(
          `/api/lessons/${courseId}/${lessonId}/refresh-questions`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ includeDissertative }),
          },
        )
      : localApi.refreshLessonQuestions(courseId, lessonId);
  },

  submitAnswer: async (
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
  ) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<AnswerResponse>(`/api/lessons/${courseId}/${lessonId}/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : localApi.submitAnswer(courseId, lessonId, payload);
  },

  completeLesson: async (
    courseId: string,
    lessonId: string,
    payload: { correctCount: number; totalCount: number; hadLowDissertative?: boolean },
  ) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<CompleteLessonResponse>(`/api/lessons/${courseId}/${lessonId}/complete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : localApi.completeLesson(courseId, lessonId, payload);
  },

  addStudyTime: async (seconds: number) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ ok: boolean; todaySeconds?: number; newlyUnlockedBadges: Badge[]; state?: AppState }>(
          '/api/study-time',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ seconds }),
          },
        )
      : localApi.addStudyTime(seconds);
  },

  updateProfile: async (payload: {
    dailyGoalMinutes?: number;
    soundEnabled?: boolean;
    theme?: 'dark' | 'light';
    activeCourseId?: string;
  }) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ state: AppState; newlyUnlockedBadges: Badge[] }>('/api/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : localApi.updateProfile(payload);
  },

  refillHearts: async () => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ state: AppState }>('/api/profile/refill-hearts', { method: 'POST' })
      : localApi.refillHearts();
  },

  getStats: async (): Promise<StatsResponse> => {
    const mode = await detectRuntimeMode();
    return mode === 'server' ? request<StatsResponse>('/api/stats') : localApi.getStats();
  },

  exportBackupDownload: async () => {
    const mode = await detectRuntimeMode();
    if (mode === 'server') {
      const a = document.createElement('a');
      a.href = '/api/backup/export';
      a.download = 'daigaku-benkyo-backup.json';
      a.click();
      return;
    }
    const blob = new Blob([localApi.exportBackupJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'daigaku-benkyo-backup.json';
    a.click();
    URL.revokeObjectURL(url);
  },

  importBackup: async (data: unknown) => {
    const mode = await detectRuntimeMode();
    return mode === 'server'
      ? request<{ ok: boolean; state: AppState }>('/api/backup/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        })
      : localApi.importBackup(data);
  },
};
