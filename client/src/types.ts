export type Difficulty = 'basica' | 'mediana' | 'dificil';

export type ProfessorExpression =
  | 'idle'
  | 'thinking'
  | 'writing'
  | 'correct'
  | 'correct_hard'
  | 'wrong'
  | 'wrong_silly'
  | 'timeout'
  | 'celebrating';

export type QuestionType = 'multipla' | 'dissertativa';

export interface TeachingTable {
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface VisualEventStep {
  icon: string;
  label: string;
  detail: string;
  color: string;
}

export interface VisualExample {
  title: string;
  style: 'flow' | 'timeline';
  steps: VisualEventStep[];
}

export interface TeachingCard {
  title: string;
  content: string;
  example?: string;
  table?: TeachingTable | null;
  visualExample?: VisualExample | null;
  keyTakeaway: string;
}

export interface Question {
  id: string;
  questionType?: QuestionType;
  difficulty: Difficulty;
  timerSeconds: number;
  prompt: string;
  options: string[];
  correctIndex: number;
  expectedPoints?: string[];
  modelAnswer?: string;
  explanation: string;
  pageRef: string;
  professorQuipCorrect: string;
  professorQuipHard: string;
  professorQuipWrong: string;
  professorQuipSilly: string;
}

export interface Lesson {
  id: string;
  order: number;
  type: 'lesson' | 'review' | 'boss' | 'reinforcement';
  isDetour?: boolean;
  detourAfterId?: string | null;
  weakPointIds?: string[];
  title: string;
  description: string;
  pageRef: string;
  xpReward: number;
  teachings: TeachingCard[];
  questions: Question[];
  completed: boolean;
  bestScore: number;
  stars: number;
  attempts: number;
  forcedFullDissertative?: boolean;
}

export interface Unit {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  pageStart: number;
  pageEnd: number;
  color: string;
  lessons: Lesson[];
}

export interface PdfOutlineItem {
  title: string;
  page: number | null;
  depth: number;
}

export interface Course {
  id: string;
  title: string;
  fileName: string;
  totalPages: number;
  outline: PdfOutlineItem[];
  lastGeneratedPage: number;
  modelUsed?: string;
  createdAt: string;
  units: Unit[];
}

export interface CourseSummary {
  id: string;
  title: string;
  fileName: string;
  totalPages: number;
  lastGeneratedPage: number;
  unitsCount: number;
  totalLessons: number;
  completedLessons: number;
  createdAt: string;
}

export interface Badge {
  id: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  rarity: 'comum' | 'rara' | 'epica' | 'lendaria';
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface Mission {
  id: string;
  title: string;
  current: number;
  target: number;
  unit: string;
  done: boolean;
  xpBonus: number;
}

export interface TodayLog {
  seconds: number;
  xp: number;
  lessonsCompleted: number;
  questionsAnswered: number;
  correct: number;
  wrong: number;
  sillyErrors: number;
  hardCorrects: number;
  timeouts: number;
}

export interface Profile {
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  streak: number;
  longestStreak: number;
  lastStudyDate: string | null;
  dailyGoalMinutes: number;
  hearts: number;
  maxHearts: number;
  soundEnabled: boolean;
  theme: 'dark' | 'light';
  bestCombo: number;
  activeCourseId: string | null;
}

export interface WeakPoint {
  id: string;
  courseId: string;
  courseTitle: string;
  unitId: string;
  unitTitle: string;
  lessonId: string;
  lessonTitle: string;
  questionType: QuestionType;
  score: number;
  prompt: string;
  missingPoints: string[];
  pageRef: string;
  createdAt: string;
  resolved: boolean;
  reinforcementLessonIds: string[];
}

export interface AppState {
  geminiReady: boolean;
  profile: Profile;
  allowedGoals: number[];
  today: TodayLog;
  missions: Mission[];
  badges: Badge[];
  courses: CourseSummary[];
  weakPoints: WeakPoint[];
}

export interface LocalPdfInfo {
  fileName: string;
  title: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface InspectedPdf {
  fileName: string;
  title: string;
  totalPages: number;
  fileSizeBytes: number;
  suggestedTitle: string | null;
  outline: PdfOutlineItem[];
  firstContentPage: number;
  hasSelectableText: boolean;
}

export interface DissertativeGrade {
  score: number;
  coveredPoints: string[];
  missingPoints: string[];
  modelAnswer: string;
}

export interface AnswerResponse {
  questionType?: QuestionType;
  correct: boolean;
  correctIndex: number;
  explanation: string;
  expression: ProfessorExpression;
  professorMessage: string;
  isSilly: boolean;
  isHard: boolean;
  isFast: boolean;
  xpEarned: number;
  newCombo: number;
  weakPoint?: WeakPoint | null;
  dissertative?: DissertativeGrade | null;
  newlyUnlockedBadges: Badge[];
  state: AppState;
}

export interface CompleteLessonResponse {
  bonusXp: number;
  stars: number;
  scorePct: number;
  allUnitDone: boolean;
  autoReinforcementsCreated?: number;
  autoReinforcementTitles?: string[];
  newlyUnlockedBadges: Badge[];
  course: Course;
  state: AppState;
}

export interface StatsResponse {
  days: Array<{
    date: string;
    label: string;
    minutes: number;
    xp: number;
    correct: number;
    wrong: number;
    lessonsCompleted: number;
  }>;
  byDifficulty: Record<
    Difficulty,
    { total: number; correct: number; avgTime: number; accuracy: number }
  >;
  sillyTotal: number;
  timeoutTotal: number;
  totalAnswered: number;
  recentMistakes: Array<{
    id: string;
    courseTitle: string;
    lessonTitle: string;
    difficulty: Difficulty;
    isSilly: boolean;
    timedOut: boolean;
    prompt: string;
    correctAnswer: string;
    explanation: string;
    pageRef: string;
    timestamp: string;
  }>;
}
