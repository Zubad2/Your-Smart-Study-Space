import {
  activeFocusElapsedMs,
  calculateGradeProgress,
  calculateQuizScore,
  calculateStudyHabitAnalytics,
  calculateTopicMastery,
  getNextLearningAction,
  gradeLabel,
  parseSyllabusText,
  validateStudyMaterials,
  validateStudyPlan
} from "./study-core.mjs";

const STORAGE_KEY = "study-buddy-o-level-v2";
const DB_NAME = "study-buddy-local";
const DB_STORE = "workspace";
const workspaceStorageKey = STORAGE_KEY;
const workspaceDbKey = "state";

const defaultSubjects = [
  { id: "computers", name: "Computers", short: "CS", color: "#246b5b", bg: "#dceee8" },
  { id: "addmaths", name: "Add Maths", short: "AM", color: "#a7463d", bg: "#f7e7e2" },
  { id: "maths", name: "Maths D", short: "MD", color: "#557a3e", bg: "#e8efdf" },
  { id: "english", name: "English Language", short: "EN", color: "#8a5a18", bg: "#f3e2c7" },
  { id: "bengali", name: "Bengali", short: "BN", color: "#416b8a", bg: "#e4edf3" },
  { id: "biology", name: "Biology", short: "BIO", color: "#3d7661", bg: "#dceee8" }
];

const themes = [
  { id: "lofi", name: "Lofi", description: "Warm lamp light and a soft midnight palette", image: "assets/themes/lofi-study.jpg" },
  { id: "cyberpunk", name: "Cyberpunk 2077", description: "Neon accents, deep navy and a crisp grid", image: "assets/themes/cyberpunk-neon.jpg" },
  { id: "calm-rain", name: "Calm Rain", description: "Rainy window blues and quiet contrast", image: "assets/themes/calm-rain.jpg" },
  { id: "early-tech", name: "Early 2000s tech", description: "Glossy silver, icy blue and familiar pixels", image: "assets/themes/early-tech.jpg" },
  { id: "frutiger-aero", name: "Frutiger Aero", description: "Open sky, clear water and fresh greens", image: "assets/themes/frutiger-coast.jpg" },
  { id: "soft-winds", name: "Soft Winds", description: "Gentle light, soft grasses and open space", image: "assets/themes/soft-winds.jpg" }
];

const defaultState = {
  subjects: defaultSubjects.map(subject => ({ ...subject })),
  tasks: [],
  grades: Object.fromEntries(defaultSubjects.map(subject => [subject.id, ""])),
  gradeTargets: Object.fromEntries(defaultSubjects.map(subject => [subject.id, 80])),
  assessments: [],
  quizScores: [],
  studyMaterials: [],
  topics: [],
  questionAttempts: [],
  focusSessions: [],
  activeFocusSession: null,
  notes: [],
  reviews: [],
  rescheduleHistory: [],
  examDate: "",
  profileName: "Student",
  profileImage: "",
  profileGender: "",
  profileAge: "",
  profileGrade: "Grade 10",
  profileLearningNeeds: "",
  onboardingDismissed: false,
  updatedAt: 0,
  settings: { dailyGoal: 60, sessionMinutes: 25, largeText: false, highContrast: false, theme: "dark", visualTheme: "soft-winds", font: "humanist", eyeSafe: false, sleepMode: false, bedtime: "22:30", quietHours: true, remindersEnabled: false }
};

function normalizeSettings(settings = {}) {
  if (!settings || typeof settings !== "object") settings = {};
  const validTime = value => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  return {
    ...defaultState.settings,
    dailyGoal: [30, 60, 90, 120].includes(Number(settings.dailyGoal)) ? Number(settings.dailyGoal) : 60,
    sessionMinutes: [15, 25, 40, 60].includes(Number(settings.sessionMinutes)) ? Number(settings.sessionMinutes) : 25,
    largeText: Boolean(settings.largeText),
    highContrast: Boolean(settings.highContrast),
    theme: "dark",
    visualTheme: themes.some(theme => theme.id === settings.visualTheme) ? settings.visualTheme : defaultState.settings.visualTheme,
    font: ["humanist", "classic", "compact"].includes(settings.font) ? settings.font : "humanist",
    eyeSafe: Boolean(settings.eyeSafe),
    sleepMode: Boolean(settings.sleepMode),
    bedtime: validTime(settings.bedtime) ? settings.bedtime : defaultState.settings.bedtime,
    quietHours: settings.quietHours !== false,
    remindersEnabled: Boolean(settings.remindersEnabled)
  };
}

function normalizeSubjects(value) {
  const source = Array.isArray(value) ? value : defaultSubjects;
  const seen = new Set();
  const normalized = [];
  for (const subject of source.slice(0, 40)) {
    if (!subject || typeof subject.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/i.test(subject.id) ||
        typeof subject.name !== "string" || !subject.name.trim() || subject.name.trim().length > 50 ||
        seen.has(subject.id)) continue;
    seen.add(subject.id);
    const color = /^#[0-9a-f]{6}$/i.test(subject.color) ? subject.color : "#58745d";
    const short = typeof subject.short === "string" && subject.short.trim()
      ? subject.short.trim().slice(0, 3).toUpperCase()
      : subject.name.trim().slice(0, 3).toUpperCase();
    normalized.push({
      id: subject.id,
      name: subject.id === "computers" && subject.name.trim() === "Computer Science"
        ? "Computers"
        : subject.name.trim(),
      short,
      color,
      bg: /^#[0-9a-f]{6}$/i.test(subject.bg) ? subject.bg : "#e4ede3"
    });
  }
  return normalized.length ? normalized : defaultSubjects.map(subject => ({ ...subject }));
}

function normalizeAssessments(value, validIds) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 2000).filter(item => {
    if (!item || !validIds.has(item.subject) || typeof item.name !== "string" || !item.name.trim() ||
        item.name.length > 100) return false;
    const maxMarks = Number(item.maxMarks);
    const weight = Number(item.weight);
    if (!Number.isFinite(maxMarks) || maxMarks <= 0 || !Number.isFinite(weight) || weight <= 0 || weight > 100) return false;
    if (item.earnedMarks === null || item.earnedMarks === undefined || item.earnedMarks === "") return true;
    const earnedMarks = Number(item.earnedMarks);
    return Number.isFinite(earnedMarks) && earnedMarks >= 0 && earnedMarks <= maxMarks;
  }).map(item => ({
    id: typeof item.id === "string" ? item.id : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name: item.name.trim().slice(0, 100),
    subject: item.subject,
    earnedMarks: item.earnedMarks === null || item.earnedMarks === undefined || item.earnedMarks === ""
      ? null
      : Number(item.earnedMarks),
    maxMarks: Number(item.maxMarks),
    weight: Number(item.weight),
    date: typeof item.date === "string" ? item.date.slice(0, 10) : "",
    topicIds: Array.isArray(item.topicIds)
      ? [...new Set(item.topicIds.filter(id => typeof id === "string" && id.length <= 120))].slice(0, 100)
      : []
  }));
}

function normalizeTopics(value, validSubjectIds) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const topics = value.slice(0, 3000).filter(topic =>
    topic && typeof topic.id === "string" && /^topic-[a-z0-9-]{1,117}$/i.test(topic.id) &&
    !seen.has(topic.id) && validSubjectIds.has(topic.subject) &&
    typeof topic.title === "string" && topic.title.trim()
  ).map(topic => {
    seen.add(topic.id);
    return {
      id: topic.id,
      subject: topic.subject,
      title: topic.title.trim().slice(0, 120),
      code: typeof topic.code === "string" ? topic.code.slice(0, 30) : "",
      parentId: typeof topic.parentId === "string" ? topic.parentId : null,
      level: Number.isInteger(Number(topic.level)) ? Math.min(20, Math.max(0, Number(topic.level))) : 0,
      archived: Boolean(topic.archived)
    };
  });
  return topics.map(topic => ({
    ...topic,
    parentId: topic.parentId && seen.has(topic.parentId) ? topic.parentId : null
  }));
}

function normalizeQuestionAttempts(value, validSubjectIds, topics) {
  if (!Array.isArray(value)) return [];
  const topicSubjects = new Map(topics.map(topic => [topic.id, topic.subject]));
  return value.slice(-5000).filter(attempt =>
    attempt && validSubjectIds.has(attempt.subject) &&
    typeof attempt.quizId === "string" && attempt.quizId.length <= 120 &&
    typeof attempt.questionId === "string" && attempt.questionId.length <= 120 &&
    ["correct", "incorrect", "unanswered"].includes(attempt.outcome) &&
    typeof attempt.at === "string" && Number.isFinite(Date.parse(attempt.at)) &&
    (!attempt.topicId || topicSubjects.get(attempt.topicId) === attempt.subject)
  ).map(attempt => ({
    id: typeof attempt.id === "string" ? attempt.id.slice(0, 120) : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    quizId: attempt.quizId,
    questionId: attempt.questionId,
    subject: attempt.subject,
    topicId: attempt.topicId || "",
    outcome: attempt.outcome,
    response: typeof attempt.response === "string" ? attempt.response.slice(0, 180) : "",
    correctAnswer: typeof attempt.correctAnswer === "string" ? attempt.correctAnswer.slice(0, 180) : "",
    misconception: typeof attempt.misconception === "string" ? attempt.misconception.slice(0, 300) : "",
    mode: ["hard", "ai"].includes(attempt.mode) ? attempt.mode : "practice",
    at: attempt.at
  }));
}

function normalizeQuizScores(value, validIds) {
  if (!Array.isArray(value)) return [];
  return value.slice(-500).filter(item =>
    item && validIds.has(item.subject) &&
    Number.isFinite(Number(item.score)) && Number(item.score) >= 0 && Number(item.score) <= 100
  ).map(item => {
    const total = Number.isInteger(Number(item.total)) && Number(item.total) > 0
      ? Math.min(100, Number(item.total))
      : null;
    const correct = total !== null && Number.isInteger(Number(item.correct))
      ? Math.min(total, Math.max(0, Number(item.correct)))
      : null;
    return {
      subject: item.subject,
      score: Number(item.score),
      mode: ["hard", "ai"].includes(item.mode) ? item.mode : "practice",
      ...(total !== null ? { total, correct } : {}),
      questionIds: Array.isArray(item.questionIds)
        ? item.questionIds.filter(id => typeof id === "string" && id.length <= 100).slice(0, 20)
        : [],
      date: typeof item.date === "string" && !Number.isNaN(Date.parse(item.date)) ? item.date : ""
    };
  });
}

function normalizeStudyMaterials(value, validIds) {
  if (!Array.isArray(value)) return [];
  return value.slice(-200).filter(item =>
    item && validIds.has(item.subject) &&
    typeof item.title === "string" && item.title.trim() && item.title.trim().length <= 120 &&
    typeof item.approvedAt === "string" && Number.isFinite(Date.parse(item.approvedAt))
  ).flatMap(item => {
    try {
      return [{
        id: typeof item.id === "string" ? item.id.slice(0, 120) : createRecordId(),
        title: item.title.trim(),
        subject: item.subject,
        content: validateStudyMaterials(item.content),
        createdAt: typeof item.createdAt === "string" && Number.isFinite(Date.parse(item.createdAt))
          ? item.createdAt
          : item.approvedAt,
        approvedAt: item.approvedAt,
        sourceNoteIds: Array.isArray(item.sourceNoteIds)
          ? item.sourceNoteIds.filter(id => typeof id === "string").slice(0, 5)
          : []
      }];
    } catch (error) {
      console.warn("Ignoring malformed saved study materials.", error.message);
      return [];
    }
  });
}

function normalizeActiveFocusSession(value, validIds, topics = []) {
  if (!value || typeof value !== "object") return null;
  const finite = (candidate, fallback = 0) => Number.isFinite(Number(candidate)) ? Number(candidate) : fallback;
  const status = ["running", "paused", "break"].includes(value.status) ? value.status : "paused";
  const targetMinutes = [15, 25, 40, 60].includes(Number(value.targetMinutes)) ? Number(value.targetMinutes) : 25;
  return {
    id: typeof value.id === "string" ? value.id : String(Date.now()),
    taskId: typeof value.taskId === "string" ? value.taskId : null,
    subject: validIds.has(value.subject) ? value.subject : "",
    topicId: topics.some(topic => topic.id === value.topicId && topic.subject === value.subject) ? value.topicId : "",
    targetMinutes,
    elapsedMs: Math.max(0, Math.min(86400000, finite(value.elapsedMs))),
    breakMs: Math.max(0, Math.min(86400000, finite(value.breakMs))),
    status,
    startedAt: typeof value.startedAt === "string" && !Number.isNaN(Date.parse(value.startedAt))
      ? value.startedAt
      : new Date().toISOString(),
    lastStartedAt: Number.isFinite(Number(value.lastStartedAt)) ? Number(value.lastStartedAt) : null,
    breakStartedAt: Number.isFinite(Number(value.breakStartedAt)) ? Number(value.breakStartedAt) : null,
    lastSavedAt: Number.isFinite(Number(value.lastSavedAt)) ? Number(value.lastSavedAt) : 0
  };
}

function normalizeWorkspace(saved = {}) {
  const normalizedSubjects = normalizeSubjects(saved.subjects);
  const validIds = new Set(normalizedSubjects.map(subject => subject.id));
  const grades = { ...defaultState.grades, ...(saved.grades || {}) };
  const gradeTargets = { ...defaultState.gradeTargets, ...(saved.gradeTargets || {}) };
  for (const subject of normalizedSubjects) {
    const legacy = Number(grades[subject.id]);
    if (!Number.isFinite(Number(gradeTargets[subject.id]))) {
      gradeTargets[subject.id] = Number.isFinite(legacy) && legacy >= 0 && legacy <= 100 ? legacy : 80;
    }
  }
  for (const key of Object.keys(grades)) {
    if (!validIds.has(key)) delete grades[key];
  }
  for (const key of Object.keys(gradeTargets)) {
    if (!validIds.has(key)) delete gradeTargets[key];
    else {
      const target = Number(gradeTargets[key]);
      gradeTargets[key] = Number.isFinite(target) ? Math.min(100, Math.max(0, target)) : 80;
    }
  }
  const topics = normalizeTopics(saved.topics, validIds);
  const topicSubjects = new Map(topics.map(topic => [topic.id, topic.subject]));
  const normalizedAssessments = normalizeAssessments(saved.assessments, validIds).map(assessment => ({
    ...assessment,
    topicIds: assessment.topicIds.filter(topicId => topicSubjects.get(topicId) === assessment.subject)
  }));
  const focusSessions = Array.isArray(saved.focusSessions) ? saved.focusSessions : [];
  return {
    ...defaultState,
    ...saved,
    profileName: typeof saved.profileName === "string" ? saved.profileName.trim().slice(0, 30) || "Student" : "Student",
    profileImage: typeof saved.profileImage === "string" && /^data:image\/(?:jpeg|png|webp);base64,/i.test(saved.profileImage)
      ? saved.profileImage.slice(0, 700000)
      : "",
    profileGender: ["Female", "Male", "Non-binary", "Prefer not to say"].includes(saved.profileGender) ? saved.profileGender : "",
    profileAge: typeof saved.profileAge === "string" && /^\d{1,2}$/.test(saved.profileAge.trim()) &&
      Number(saved.profileAge) >= 10 && Number(saved.profileAge) <= 99
      ? saved.profileAge.trim()
      : "",
    profileGrade: typeof saved.profileGrade === "string" ? saved.profileGrade.trim().slice(0, 30) : "Grade 10",
    profileLearningNeeds: typeof saved.profileLearningNeeds === "string" ? saved.profileLearningNeeds.trim().slice(0, 500) : "",
    subjects: normalizedSubjects,
    tasks: Array.isArray(saved.tasks) ? saved.tasks : [],
    notes: Array.isArray(saved.notes) ? saved.notes : [],
    grades,
    gradeTargets,
    assessments: normalizedAssessments,
    quizScores: normalizeQuizScores(saved.quizScores, validIds),
    studyMaterials: normalizeStudyMaterials(saved.studyMaterials, validIds),
    topics,
    questionAttempts: normalizeQuestionAttempts(saved.questionAttempts, validIds, topics),
    focusSessions: focusSessions.filter(session => session && typeof session === "object").slice(-5000).map(session => ({
      ...session,
      topicId: topicSubjects.get(session.topicId) === session.subject ? session.topicId : ""
    })),
    activeFocusSession: normalizeActiveFocusSession(saved.activeFocusSession, validIds, topics),
    reviews: Array.isArray(saved.reviews) ? saved.reviews : [],
    rescheduleHistory: Array.isArray(saved.rescheduleHistory) ? saved.rescheduleHistory : [],
    onboardingDismissed: Boolean(saved.onboardingDismissed),
    settings: normalizeSettings(saved.settings)
  };
}

let state = loadState();
let activeSubject = "";
let masterySubject = "";
let activeTopicId = "";
let selectedNoteIds = new Set();
let currentFilter = "All";
let quiz = null;
let aiQuizDraft = null;
let studyPlanDraft = null;
let studyPlanContext = null;
let studyPlanStatus = "";
let studyPlanLoading = false;
let studyMaterialsDraft = null;
let studyMaterialsLoading = false;
let studyMaterialsStatus = "";
let tourStep = -1;
let aiQuizLoadingSubjectId = "";
let aiQuizStatusMessage = "";
let aiQuizStatusIsError = false;
let editingTaskId = null;
let dismissedTriageExamId = null;
let activeTriageExamId = null;
let dialogReturnFocus = null;
let dbPromise = openDatabase();
let focusInterval = null;
let quizInterval = null;
const shownReminderKeys = new Set();
const magneticButtonOrigins = new WeakMap();
const finePointerQuery = window.matchMedia("(pointer: fine)");
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(workspaceStorageKey) ||
      localStorage.getItem("studyflow-o-level-v1"));
    if (!saved) return structuredClone(defaultState);
    return normalizeWorkspace(saved);
  } catch (error) {
    console.error("Could not read the saved browser workspace.", error);
    return structuredClone(defaultState);
  }
}

function isQuietTime(date = new Date()) {
  if (!state.settings.quietHours) return false;
  const [bedtimeHour, bedtimeMinute] = (state.settings.bedtime || "22:30").split(":").map(Number);
  const minutes = date.getHours() * 60 + date.getMinutes();
  const bedtime = bedtimeHour * 60 + bedtimeMinute;
  return minutes >= bedtime || minutes < 7 * 60;
}

function checkDeadlineReminders() {
  if (!state.settings.remindersEnabled || !("Notification" in window) || Notification.permission !== "granted") return;
  const now = new Date();
  const today = localDateValue(now);
  const bedtimeMinutes = (Number(state.settings.bedtime.slice(0, 2)) * 60) + Number(state.settings.bedtime.slice(3, 5));
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const bedtimeKey = `study-buddy-bedtime:${today}`;
  if (currentMinutes >= bedtimeMinutes && currentMinutes < bedtimeMinutes + 5 && !shownReminderKeys.has(bedtimeKey)) {
    try {
      if (!localStorage.getItem(bedtimeKey)) {
        new Notification("Study Buddy · time to wind down", { body: "Save your work, take a breath and get ready for bed.", tag: bedtimeKey });
        localStorage.setItem(bedtimeKey, "shown");
      }
      shownReminderKeys.add(bedtimeKey);
    } catch (error) {
      console.warn("Could not save the bedtime reminder state.", error);
    }
  }
  if (isQuietTime(now)) return;
  for (const task of state.tasks) {
    if (task.done || !task.dueDate) continue;
    const due = task.dueTime
      ? getTaskDueDate(task)
      : new Date(`${task.dueDate}T23:59:00`).getTime();
    if (due < now.getTime() || due - now.getTime() > 24 * 60 * 60 * 1000) continue;
    const key = `study-buddy-reminder:${today}:${task.id}:${task.dueDate}`;
    try {
      if (shownReminderKeys.has(key) || localStorage.getItem(key)) continue;
      new Notification("Study Buddy · task due soon", {
        body: `${task.title} · ${relativeDue(task.dueDate)}`,
        tag: key
      });
      shownReminderKeys.add(key);
      localStorage.setItem(key, "shown");
    } catch (error) {
      console.warn("Could not display or save a task reminder.", error);
    }
  }
}

function saveState() {
  state.updatedAt = Date.now();
  const snapshot = structuredClone(state);
  try {
    localStorage.setItem(workspaceStorageKey, JSON.stringify(snapshot));
  } catch (error) {
    console.warn("Local storage is unavailable; using IndexedDB if possible.", error);
  }
  dbPromise.then(db => {
    if (!db) return;
    const transaction = db.transaction(DB_STORE, "readwrite");
    transaction.objectStore(DB_STORE).put(snapshot, workspaceDbKey);
    transaction.onerror = () => console.error("Could not save workspace to IndexedDB.", transaction.error);
  }).catch(error => console.error("Could not open local workspace storage.", error));
}

function openDatabase() {
  if (!("indexedDB" in window)) return Promise.resolve(null);
  return new Promise(resolve => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      console.error("IndexedDB is unavailable.", request.error);
      resolve(null);
    };
  });
}

async function hydrateFromIndexedDb() {
  const db = await dbPromise;
  if (!db) {
    restoreActiveFocusSession();
    return;
  }
  const transaction = db.transaction(DB_STORE, "readonly");
  const request = transaction.objectStore(DB_STORE).get(workspaceDbKey);
  request.onsuccess = async () => {
    const stored = request.result;
    if (stored && stored.updatedAt > (state.updatedAt || 0)) {
      state = normalizeWorkspace(stored);
      applyDisplayModes();
      updateProfile();
      updateTaskCount();
      openView(document.querySelector(".view.active").id.replace("View", "").toLowerCase());
    } else if (!stored) {
      const write = db.transaction(DB_STORE, "readwrite");
      write.objectStore(DB_STORE).put(structuredClone(state), workspaceDbKey);
      write.onerror = () => console.error("Could not initialise IndexedDB workspace.", write.error);
    }
    restoreActiveFocusSession();
  };
  request.onerror = () => {
    console.error("Could not read the IndexedDB workspace.", request.error);
    restoreActiveFocusSession();
  };
}

function subjectById(id) {
  return state.subjects.find(subject => subject.id === id) || { id: "", name: "Unsorted", short: "—", color: "#53625d", bg: "#eef2ef" };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}

function formatDate(dateString) {
  const date = new Date(`${dateString}T12:00:00`);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function relativeDue(dateString) {
  if (!dateString) return "No date";
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const due = new Date(`${dateString}T12:00:00`);
  const days = Math.round((due - today) / 86400000);
  if (days < 0) return "Overdue";
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

function initials(name) {
  return name.split(" ").map(word => word[0]).join("").slice(0, 3).toUpperCase();
}

function localDateValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatFocusDuration(minutes) {
  const seconds = Math.round(Math.max(0, Number(minutes) || 0) * 60);
  if (seconds < 60) return `${seconds} sec`;
  const value = seconds / 60;
  return `${Number.isInteger(value) ? value : value.toFixed(1)} min`;
}

function parseCapture(input) {
  let title = input.trim();
  const lower = title.toLowerCase();
  let dueDate = "";
  const subjectMatches = [
    ["computers", /\b(computer science|computers?|ict|cs)\b/i],
    ["addmaths", /\b(add(?:itional)? maths?|addmaths)\b/i],
    ["maths", /\bmaths?(?:\s+d)?\b/i],
    ["english", /\benglish(?: language)?\b/i],
    ["bengali", /\bbengali\b/i],
    ["biology", /\bbiology\b/i]
  ];
  const subject = subjectMatches.find(([, pattern]) => pattern.test(input))?.[0] || "";
  const type = /\b(mock|exam|test)\b/i.test(input)
    ? "Exam"
    : /\b(homework|assignment|submit|submission)\b/i.test(input)
      ? "Homework"
      : /\bpast paper\b/i.test(input)
        ? "Past paper"
        : "Revision";

  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const wordDate = lower.match(/\b(today|tomorrow)\b/);
  const weekDate = lower.match(/\b(next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  const numericDate = lower.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  const monthDate = lower.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})\b/i);
  const timeMatch = lower.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b|\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  let dueTime = "";
  if (wordDate) {
    if (wordDate[1] === "tomorrow") today.setDate(today.getDate() + 1);
    dueDate = localDateValue(today);
  } else if (weekDate) {
    const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const target = weekdays.indexOf(weekDate[2]);
    let days = (target - today.getDay() + 7) % 7;
    if (days === 0 || weekDate[1]) days += 7;
    today.setDate(today.getDate() + days);
    dueDate = localDateValue(today);
  } else if (numericDate) {
    const first = Number(numericDate[1]);
    const second = Number(numericDate[2]);
    let year = numericDate[3] ? Number(numericDate[3]) : new Date().getFullYear();
    if (year < 100) year += 2000;
    const month = second;
    const day = first;
    const parsed = new Date(year, month - 1, day, 12);
    if (parsed < today && !numericDate[3]) parsed.setFullYear(year + 1);
    if (parsed.getMonth() === month - 1 && parsed.getDate() === day) dueDate = localDateValue(parsed);
  } else if (monthDate) {
    const month = new Date(`${monthDate[1]} 1, 2000`).getMonth();
    const day = Number(monthDate[2]);
    const parsed = new Date(new Date().getFullYear(), month, day, 12);
    if (parsed < today) parsed.setFullYear(parsed.getFullYear() + 1);
    if (parsed.getMonth() === month && parsed.getDate() === day) dueDate = localDateValue(parsed);
  }
  if (timeMatch) {
    if (timeMatch[3]) {
      let hour = Number(timeMatch[1]) % 12;
      if (timeMatch[3] === "pm") hour += 12;
      dueTime = `${String(hour).padStart(2, "0")}:${timeMatch[2] || "00"}`;
    } else {
      dueTime = `${String(Number(timeMatch[4])).padStart(2, "0")}:${timeMatch[5]}`;
    }
  }

  title = title
    .replace(/\b(today|tomorrow)\b/gi, "")
    .replace(/\bnext\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, "")
    .replace(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, "")
    .replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, "")
    .replace(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}\b/gi, "")
    .replace(/\b(1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(am|pm)\b/gi, "")
    .replace(/\b([01]?\d|2[0-3]):[0-5]\d\b/g, "")
    .replace(/\b(next|mock)\b/gi, "")
    .replace(/\b(test|exam|homework|assignment|submit|submission)\b/gi, "")
    .replace(/[,:;–—-]\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return { title: title || input.trim(), subject, type, dueDate, dueTime };
}

function isFixedDeadline(task) {
  return task.type === "Exam" || task.type === "Homework" || task.fixedDeadline === true;
}

function getTaskPriority(task) {
  const fixed = isFixedDeadline(task);
  const days = task.dueDate
    ? Math.ceil((new Date(`${task.dueDate}T23:59:00`) - new Date()) / 86400000)
    : null;
  let score = fixed ? 100 : 20;
  if (days !== null) {
    score += days < 0 ? (fixed ? 70 : 0) : Math.max(0, 60 - days * (fixed ? 8 : 4));
  }
  score += Math.min(3, Math.max(1, Number(task.importance) || 1)) * 5;
  if (task.confidence !== undefined) score += (100 - Number(task.confidence)) * 0.1;
  if (Number(task.duration) <= 25) score += 2;
  if (Array.isArray(task.dependencies) && task.dependencies.some(id => {
    const dependency = state.tasks.find(item => String(item.id) === String(id));
    return dependency && !dependency.done;
  })) score -= 20;
  if (task.done) score = -1;
  return {
    score,
    reason: fixed
      ? days !== null && days <= 1 ? `${task.type} deadline ${days < 0 ? "has passed" : "is close"}` : "Fixed deadline"
      : days !== null && days < 0 ? "Flexible revision can be rescheduled" : "Flexible study task"
  };
}

function sortByPriority(tasks) {
  return [...tasks].sort((a, b) => getTaskPriority(b).score - getTaskPriority(a).score);
}

function isStaleTask(task) {
  if (!task.dueDate || task.done) return false;
  return getTaskDueDate(task) < Date.now() - 30 * 86400000;
}

function getTaskDueDate(task) {
  if (!task.dueDate) return Number.POSITIVE_INFINITY;
  const time = task.dueTime || (task.type === "Exam" ? "23:59" : "09:00");
  return new Date(`${task.dueDate}T${time}:00`).getTime();
}

function renderExamTriage(exam, millisecondsLeft) {
  activeTriageExamId = exam.id;
  const hours = Math.floor(millisecondsLeft / 3600000);
  const minutes = Math.floor((millisecondsLeft % 3600000) / 60000);
  const subject = subjectById(exam.subject);
  const focusedTasks = sortByPriority(state.tasks.filter(task =>
    !task.done && task.id !== exam.id && task.subject === exam.subject && !isFixedDeadline(task)
  )).slice(0, 3);
  document.querySelector("#dashboardView").innerHTML = `
    <section class="triage-view">
      <div class="triage-intro">
        <span class="eyebrow">A quieter view for exam day</span>
        <h2>${escapeHtml(subject.name)} ${escapeHtml(exam.title)}</h2>
        <p>Your exam is in about ${hours}h ${minutes}m. Focus on the most useful review. You don’t need to cover everything tonight.</p>
        <div class="triage-actions">
          <button class="primary-button" type="button" data-action="start-focus" data-task-id="${exam.id}">Start a ${state.settings.sessionMinutes}-minute session</button>
          <button class="secondary-button" type="button" data-action="quick-quiz" data-subject="${subject.id}">Try a short quiz</button>
          <button class="text-button" type="button" data-action="exit-triage">Show full workspace</button>
        </div>
      </div>
      <div class="triage-columns">
        <section class="card card-pad"><h3>Useful next steps</h3>
          ${focusedTasks.length
            ? `<div class="task-list">${focusedTasks.map(renderTaskRow).join("")}</div>`
            : `<p class="muted-copy">No extra tasks for this subject. A short recall session and a proper rest can be enough.</p>`}
        </section>
        <section class="card card-pad"><h3>Keep it manageable</h3><ul class="triage-tips"><li>Review a topic you find difficult.</li><li>Try a few questions without notes.</li><li>Take a short break and leave time to sleep.</li></ul></section>
      </div>
    </section>
  `;
}

function setTodayLabel() {
  document.querySelector("#todayLabel").textContent = new Date().toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long"
  });
}

function renderSubjectCards() {
  return state.subjects.map(subject => {
    const scores = state.quizScores.filter(entry => entry.subject === subject.id).map(entry => Number(entry.score));
    const progress = scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null;
    return `
    <button class="subject-card" type="button" data-subject="${subject.id}">
      <div class="subject-icon" style="background:${subject.bg};color:${subject.color}">${escapeHtml(subject.short)}</div>
      <strong>${escapeHtml(subject.name)}</strong>
      <small>${progress === null ? "Ready when you are" : `${progress}% quiz average`}</small>
    </button>
  `;
  }).join("");
}

function renderDashboard() {
  const allOpenTasks = state.tasks.filter(task => !task.done && !isStaleTask(task));
  const triageExam = allOpenTasks
    .filter(task => task.type === "Exam" && task.dueDate && String(task.id) !== String(dismissedTriageExamId))
    .map(task => ({ task, until: getTaskDueDate(task) - Date.now() }))
    .filter(item => item.until >= 0 && item.until <= 12 * 60 * 60 * 1000)
    .sort((a, b) => a.until - b.until)[0];
  if (triageExam) {
    renderExamTriage(triageExam.task, triageExam.until);
    return;
  }
  const openTasks = sortByPriority(allOpenTasks);
  const completed = state.tasks.filter(task => task.done).length;
  const percent = state.tasks.length ? Math.round(completed / state.tasks.length * 100) : 0;
  const firstTask = openTasks[0];
  const urgentTasks = openTasks.filter(task => isFixedDeadline(task) && task.dueDate && getTaskDueDate(task) - Date.now() < 48 * 60 * 60 * 1000).length;
  const examDays = state.examDate ? Math.max(0, Math.ceil((new Date(`${state.examDate}T12:00:00`) - new Date()) / 86400000)) : null;
  const planned = openTasks.slice(0, 3);
  const onboarding = state.onboardingDismissed ? "" : `
    <section class="onboarding-card card" aria-labelledby="onboardingTitle">
      <div class="onboarding-heading">
        <div><span class="eyebrow">Optional guided tour · under a minute</span><h2 id="onboardingTitle">Set up your study space</h2></div>
        <button class="icon-button" type="button" data-action="dismiss-onboarding" aria-label="Dismiss getting started guide">
          <svg class="icon" aria-hidden="true"><use href="./assets/lucide-sprite.svg#x"></use></svg>
        </button>
      </div>
      <ol class="onboarding-steps">
        <li><button type="button" data-view="subjects"><span>1</span><strong>Choose your subjects</strong><small>Edit the starter list or add your own</small></button></li>
        <li><button type="button" data-view="mastery"><span>2</span><strong>Enter your syllabus</strong><small>Paste numbered topics to build a revision map</small></button></li>
        <li><button type="button" data-action="add-task"><span>3</span><strong>Create a task</strong><small>Save a deadline or revision session</small></button></li>
        <li><button type="button" data-view="learning"><span>4</span><strong>Try your first quiz</strong><small>Choose a subject and practise recall</small></button></li>
      </ol>
      <button class="secondary-button tour-start" type="button" data-action="start-tour">Take the 1-minute tour</button>
    </section>
  `;
  document.querySelector("#dashboardView").innerHTML = `
    ${onboarding}
    <div class="dashboard-grid">
      <div>
        <section class="hero-card">
          <div class="hero-copy">
            <span class="hero-kicker">Today’s focus</span>
            <h2>${firstTask ? escapeHtml(firstTask.title) : "Start with one small thing"}</h2>
            <p>${firstTask ? `${escapeHtml(getTaskPriority(firstTask).reason)}. A short session is enough to get moving.` : "Add a task or pick a subject to practise. Your workspace will grow with you."}</p>
            <div class="hero-actions">
              ${firstTask ? `<button class="primary-button" type="button" data-action="start-focus" data-task-id="${firstTask.id}">Start ${state.settings.sessionMinutes} min focus</button>` : `<button class="primary-button" type="button" data-action="add-task">Add your first task</button>`}
              <button class="secondary-button" type="button" data-action="open-plan">View plan</button>
            </div>
          </div>
        </section>

        <section class="today-plan card">
          <div class="section-heading">
            <div><span class="eyebrow">Your plan</span><h2>A simple route through today</h2></div>
            <div class="plan-heading-actions">
              <button class="text-button" type="button" data-action="reschedule-missed">Refresh missed revision</button>
              <button class="text-button" type="button" data-view="planner">Build an AI plan</button>
            </div>
          </div>
          <div class="plan-steps">
            ${planned.length ? planned.map((task, index) => {
              const details = getTaskPriority(task);
              return `<button class="plan-step ${index === 0 ? "active" : ""}" type="button" data-action="start-focus" data-task-id="${task.id}">
                <span class="plan-number">${index + 1}</span>
                <span><strong>${escapeHtml(task.title)}</strong><small>${task.duration || 25} min · ${escapeHtml(details.reason)}</small></span>
                <b>${index === 0 ? "Next" : "Later"}</b>
              </button>`;
            }).join("") : `<div class="plan-empty">No tasks yet. Add one when something comes up.</div>`}
          </div>
        </section>

        <div class="section-heading" style="margin-top:22px">
          <h2>My subjects</h2>
          <button class="text-button" type="button" data-view="subjects">View all</button>
        </div>
        <div class="subject-grid">${renderSubjectCards()}</div>

        <div class="section-heading" style="margin-top:22px">
          <h2>Upcoming work</h2>
          <button class="text-button" type="button" data-view="work">View all</button>
        </div>
        <div class="task-list">${openTasks.slice(0, 4).map(renderTaskRow).join("") || '<div class="card card-pad">No open tasks. Add your first task.</div>'}</div>
      </div>

      <aside class="right-column">
        <section class="card exam-card card-pad">
          <div class="exam-card-top"><span>O Level countdown</span><button class="exam-edit" type="button" data-view="settings">${examDays === null ? "Add date" : "Edit date"}</button></div>
          ${examDays === null
            ? `<p class="exam-date-empty">Set your exam date when you know it. No countdown until then.</p>`
            : `<div class="exam-count"><strong>${examDays}</strong><span>days<br>remaining</span></div><div class="exam-track"><span style="width:${Math.min(100, Math.max(8, 100 - examDays / 3.65))}%"></span></div>`}
        </section>
        <section class="card card-pad progress-summary">
          <div class="progress-ring" data-label="${percent}%" style="--progress:${percent}%"></div>
          <h3>Today’s progress</h3>
          <p>${completed} of ${state.tasks.length} tasks completed</p>
        </section>
        <section class="card card-pad">
          <div class="section-heading">
            <h2>Next deadlines</h2>
            ${urgentTasks ? `<span class="risk-badge">${urgentTasks} urgent</span>` : ""}
          </div>
          <div class="upcoming-list">${renderUpcoming()}</div>
        </section>
        <section class="card card-pad">
          <div class="section-heading">
            <h2>Quick quiz</h2>
          </div>
          <p style="color:var(--muted);font-size:13px;line-height:1.5">Practise recall with five short questions.</p>
          <button class="primary-button" type="button" data-action="quick-quiz" style="width:100%">Start quiz</button>
        </section>
      </aside>
    </div>
  `;
}

function renderUpcoming() {
  const upcoming = [...state.tasks]
    .filter(task => !task.done && task.dueDate && !isStaleTask(task))
    .sort((a, b) => getTaskDueDate(a) - getTaskDueDate(b))
    .slice(0, 4);
  return upcoming.map(task => {
    const date = new Date(`${task.dueDate}T12:00:00`);
    const subject = subjectById(task.subject);
    return `<div class="upcoming-item">
      <div class="date-box"><div><strong>${date.getDate()}</strong><span>${date.toLocaleDateString("en-GB", { month: "short" })}</span></div></div>
      <div><p>${escapeHtml(task.title)}</p><small>${escapeHtml(subject.name)} · ${relativeDue(task.dueDate)}</small></div>
    </div>`;
  }).join("") || '<p style="color:var(--muted)">No upcoming deadlines</p>';
}

function renderTaskRow(task) {
  const subject = subjectById(task.subject);
  const urgency = relativeDue(task.dueDate);
  const urgencyClass = urgency === "Overdue" ? "urgent" : (urgency === "Today" || urgency === "Tomorrow" ? "soon" : "");
  return `<div class="task-row ${task.done ? "done" : ""}">
    <button class="task-check ${task.done ? "done" : ""}" type="button" data-action="toggle-task" data-task-id="${task.id}" aria-label="${task.done ? "Mark incomplete" : "Mark complete"}">${task.done ? '<svg class="icon" aria-hidden="true"><use href="./assets/lucide-sprite.svg#check"></use></svg>' : ""}</button>
    <div>
      <div class="task-title">${escapeHtml(task.title)}</div>
      <div class="task-meta">${escapeHtml(subject.name)} · ${escapeHtml(task.type)}</div>
    </div>
    <span class="date-chip ${urgencyClass}">${task.dueDate ? `${formatDate(task.dueDate)}${task.done ? "" : ` · ${urgency}`}` : "No date"}</span>
    <div class="task-actions">
      <button class="task-action" type="button" data-action="edit-task" data-task-id="${task.id}" aria-label="Edit ${escapeHtml(task.title)}">Edit</button>
      <button class="task-action" type="button" data-action="delete-task" data-task-id="${task.id}" aria-label="Delete ${escapeHtml(task.title)}"><svg class="icon" aria-hidden="true"><use href="./assets/lucide-sprite.svg#x"></use></svg></button>
    </div>
  </div>`;
}

function getSubjectProgress(subjectId) {
  const scores = state.quizScores.filter(entry => entry.subject === subjectId).map(entry => Number(entry.score));
  return scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null;
}

function renderSubjects() {
  document.querySelector("#subjectsView").innerHTML = `
    <div class="section-heading">
      <div><span class="eyebrow">Make it yours</span><h2>Your subjects</h2></div>
      <button class="primary-button" type="button" data-action="add-subject">Add subject</button>
    </div>
    <div class="full-subject-grid">${state.subjects.map(subject => `
      <article class="subject-management-card card">
        <button class="subject-card" type="button" data-subject="${subject.id}">
          <div class="subject-icon" style="background:${subject.bg};color:${subject.color}">${escapeHtml(subject.short)}</div>
          <strong>${escapeHtml(subject.name)}</strong>
          <small>${getSubjectProgress(subject.id) === null ? "No quiz scores yet" : `${getSubjectProgress(subject.id)}% quiz average`}</small>
          <div class="subject-card-footer">
            <span>${state.tasks.filter(task => task.subject === subject.id && task.done).length} tasks done</span>
            <div class="mini-progress"><span style="width:${getSubjectProgress(subject.id) || 0}%"></span></div>
          </div>
        </button>
        <div class="subject-management-actions">
          <button class="secondary-button" type="button" data-action="edit-subject" data-subject-id="${subject.id}">Edit</button>
          <button class="danger-button" type="button" data-action="delete-subject" data-subject-id="${subject.id}">Delete</button>
        </div>
      </article>
    `).join("")}</div>
  `;
}

function renderWork() {
  const filters = ["All", "Homework", "Revision", "Past paper", "Exam"];
  const matchesFilter = task => currentFilter === "All" || task.type === currentFilter;
  const filtered = sortByPriority(state.tasks.filter(task => !isStaleTask(task) && matchesFilter(task)));
  const stale = sortByPriority(state.tasks.filter(task => isStaleTask(task) && matchesFilter(task)));
  document.querySelector("#workView").innerHTML = `
    <div class="work-toolbar">
      <div class="filter-pills">${filters.map(filter => `<button class="filter-pill toggle-squash ${filter === currentFilter ? "active" : ""}" type="button" data-filter="${filter}" aria-pressed="${filter === currentFilter}">${filter}</button>`).join("")}</div>
      <div class="work-actions">
        ${state.rescheduleHistory.length ? '<button class="secondary-button" type="button" data-action="undo-reschedule">Undo last refresh</button>' : ""}
        <button class="primary-button" type="button" data-action="add-task"><svg class="icon" aria-hidden="true"><use href="./assets/lucide-sprite.svg#plus"></use></svg> Add task</button>
      </div>
    </div>
    <div class="task-list">${filtered.map(renderTaskRow).join("") || '<div class="card card-pad">No tasks here yet. Add one when something comes up.</div>'}</div>
    ${stale.length ? `<details class="archive-list"><summary>Older tasks (${stale.length}) · kept separate so you can restart calmly</summary><div class="task-list">${stale.map(renderTaskRow).join("")}</div></details>` : ""}
  `;
}

function renderNotes() {
  const subjectName = subjectById(activeSubject || state.subjects[0].id).name;
  const draft = studyMaterialsDraft;
  const draftReview = draft ? `
    <section class="card materials-review" aria-labelledby="materialsReviewTitle">
      <div class="section-heading"><div><span class="eyebrow">AI draft · not saved</span><h2 id="materialsReviewTitle">Review and edit before publishing</h2></div></div>
      <p class="muted-copy">Check every detail against your notes. Nothing is added to your study space until you approve it.</p>
      <label class="material-summary-field">Summary
        <textarea rows="4" data-material-text="summary">${escapeHtml(draft.content.summary)}</textarea>
      </label>
      <div class="material-edit-grid">
        <section><h3>Key definitions</h3>${draft.content.definitions.map((item, index) => `
          <div class="material-edit-item">
            <label>Term<input data-material-collection="definitions" data-material-index="${index}" data-material-field="term" value="${escapeHtml(item.term)}"></label>
            <label>Definition<textarea rows="2" data-material-collection="definitions" data-material-index="${index}" data-material-field="definition">${escapeHtml(item.definition)}</textarea></label>
          </div>`).join("") || '<p class="muted-copy">No definitions extracted.</p>'}</section>
        <section><h3>Important formulas</h3>${draft.content.formulas.map((item, index) => `
          <div class="material-edit-item">
            <label>Name<input data-material-collection="formulas" data-material-index="${index}" data-material-field="name" value="${escapeHtml(item.name)}"></label>
            <label>Formula<input data-material-collection="formulas" data-material-index="${index}" data-material-field="formula" value="${escapeHtml(item.formula)}"></label>
            <label>Explanation<textarea rows="2" data-material-collection="formulas" data-material-index="${index}" data-material-field="explanation">${escapeHtml(item.explanation)}</textarea></label>
          </div>`).join("") || '<p class="muted-copy">No formulas extracted.</p>'}</section>
        <section><h3>Revision questions</h3>${draft.content.questions.map((item, index) => `
          <div class="material-edit-item">
            <label>Question<textarea rows="2" data-material-collection="questions" data-material-index="${index}" data-material-field="question">${escapeHtml(item.question)}</textarea></label>
            <label>Answer<textarea rows="2" data-material-collection="questions" data-material-index="${index}" data-material-field="answer">${escapeHtml(item.answer)}</textarea></label>
          </div>`).join("") || '<p class="muted-copy">Add at least one revision question before approving.</p>'}</section>
      </div>
      <p class="ai-status ${studyMaterialsStatus ? "error" : ""}" role="status">${escapeHtml(studyMaterialsStatus)}</p>
      <div class="material-review-actions">
        <button class="primary-button" type="button" data-action="approve-materials">Approve and save</button>
        <button class="secondary-button" type="button" data-action="discard-materials">Discard draft</button>
      </div>
    </section>` : "";
  const approvedMaterials = state.studyMaterials.length ? `
    <section class="approved-materials" aria-labelledby="approvedMaterialsTitle">
      <div class="section-heading"><div><span class="eyebrow">Reviewed and approved</span><h2 id="approvedMaterialsTitle">AI revision packs</h2></div></div>
      <div class="approved-material-grid">${state.studyMaterials.map(material => `
        <article class="card approved-material-card">
          <span class="note-subject" style="background:${subjectById(material.subject).bg};color:${subjectById(material.subject).color}">${escapeHtml(subjectById(material.subject).name)}</span>
          <h3>${escapeHtml(material.title)}</h3>
          <p>${escapeHtml(material.content.summary)}</p>
          ${material.content.definitions.length ? `<h4>Definitions</h4><dl>${material.content.definitions.map(item => `<dt>${escapeHtml(item.term)}</dt><dd>${escapeHtml(item.definition)}</dd>`).join("")}</dl>` : ""}
          ${material.content.formulas.length ? `<h4>Formulas</h4><ul>${material.content.formulas.map(item => `<li><strong>${escapeHtml(item.name)} · ${escapeHtml(item.formula)}</strong><br>${escapeHtml(item.explanation)}</li>`).join("")}</ul>` : ""}
          ${material.content.questions.length ? `<h4>Revision questions</h4><ol>${material.content.questions.map(item => `<li>${escapeHtml(item.question)}<details><summary>Show answer</summary><p>${escapeHtml(item.answer)}</p></details></li>`).join("")}</ol>` : ""}
          <div class="note-card-footer"><span>Approved ${formatTopicTimestamp(material.approvedAt)}</span><button class="text-button danger-text" type="button" data-action="delete-material" data-material-id="${escapeHtml(material.id)}">Delete pack</button></div>
        </article>`).join("")}</div>
    </section>` : "";
  document.querySelector("#notesView").innerHTML = `
    <div class="notes-toolbar">
      <div><span class="eyebrow">One place for everything</span><h2 style="margin:4px 0 0">My notes</h2></div>
      <div class="notes-actions">
        <button class="secondary-button" type="button" data-action="summarise-notes" ${selectedNoteIds.size && !studyMaterialsLoading ? "" : "disabled"}>${studyMaterialsLoading ? "Preparing review…" : "Summarise selected"}</button>
        <button class="primary-button" type="button" data-action="add-note"><svg class="icon" aria-hidden="true"><use href="./assets/lucide-sprite.svg#plus"></use></svg> Add note</button>
      </div>
    </div>
    <p class="ai-disclosure note-ai-disclosure">Selected notes are sent to Groq for a draft. AI can make mistakes; review it against your source notes before approving.</p>
    ${studyMaterialsStatus && !draft ? `<p class="ai-status error" role="status">${escapeHtml(studyMaterialsStatus)}</p>` : ""}
    <div class="notes-grid">${state.notes.length ? state.notes.map(note => {
      const subject = subjectById(note.subject);
      return `<article class="card note-card">
        <label class="note-select"><input type="checkbox" data-note-select="${escapeHtml(note.id)}" ${selectedNoteIds.has(String(note.id)) ? "checked" : ""}> Include in AI summary</label>
        <span class="note-subject" style="background:${subject.bg};color:${subject.color};align-self:flex-start">${escapeHtml(subject.name)}</span>
        <h3>${escapeHtml(note.title)}</h3>
        <p>${escapeHtml(note.body)}</p>
        <div class="note-card-footer"><span>${new Date(note.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span><button class="text-button" type="button" data-action="delete-note" data-note-id="${note.id}">Delete</button></div>
      </article>`;
    }).join("") : `
      <section class="card note-card" style="grid-column:1/-1;min-height:220px;align-items:center;justify-content:center;text-align:center">
        <div class="note-empty-icon" aria-hidden="true"><svg class="icon"><use href="./assets/lucide-sprite.svg#notebook-pen"></use></svg></div>
        <h3>Your notes, tasks and deadlines in one place</h3>
        <p>Add a note while revising ${escapeHtml(subjectName)}. It will stay saved on this device.</p>
        <button class="primary-button" type="button" data-action="add-note" style="margin-top:14px"><svg class="icon" aria-hidden="true"><use href="./assets/lucide-sprite.svg#plus"></use></svg> Create first note</button>
      </section>
    `}</div>
    ${draftReview}
    ${approvedMaterials}
  `;
}

function renderStudyPlanner() {
  const today = localDateValue(new Date());
  const availableMinutes = studyPlanContext?.dailyMinutes || state.settings.dailyGoal;
  const dayCount = studyPlanContext?.days || 7;
  const draftReview = studyPlanDraft ? `
    <section class="card plan-review" aria-labelledby="planReviewTitle">
      <div class="section-heading">
        <div><span class="eyebrow">AI draft · nothing added yet</span><h2 id="planReviewTitle">Review your proposed sessions</h2></div>
      </div>
      <p class="muted-copy">Edit the session details, then approve to add new revision tasks. Existing tasks and deadlines will not be changed.</p>
      <div class="plan-draft-days">${studyPlanDraft.days.map((day, dayIndex) => `
        <section class="plan-draft-day" data-plan-day="${dayIndex}">
          <div class="plan-draft-day-heading"><h3>${formatDate(day.date)}</h3><span data-plan-total="${dayIndex}">${day.items.reduce((sum, item) => sum + item.duration, 0)} / ${studyPlanContext.dailyMinutes} min</span></div>
          ${day.items.length ? day.items.map((item, itemIndex) => `
            <div class="plan-draft-item">
              <label>Session<input type="text" maxlength="120" data-plan-day-index="${dayIndex}" data-plan-item-index="${itemIndex}" data-plan-field="title" value="${escapeHtml(item.title)}"></label>
              <label>Subject<select data-plan-day-index="${dayIndex}" data-plan-item-index="${itemIndex}" data-plan-field="subject">
                ${state.subjects.map(subject => `<option value="${escapeHtml(subject.id)}" ${subject.id === item.subject ? "selected" : ""}>${escapeHtml(subject.name)}</option>`).join("")}
              </select></label>
              <label>Minutes<input type="number" min="10" max="120" step="5" data-plan-day-index="${dayIndex}" data-plan-item-index="${itemIndex}" data-plan-field="duration" value="${item.duration}"></label>
              <label class="plan-reason-field">Why this session?<textarea rows="2" maxlength="240" data-plan-day-index="${dayIndex}" data-plan-item-index="${itemIndex}" data-plan-field="reason">${escapeHtml(item.reason)}</textarea></label>
            </div>`).join("") : '<p class="muted-copy">No session proposed for this day.</p>'}
        </section>`).join("")}</div>
      <p class="ai-status ${studyPlanStatus ? "error" : ""}" role="status">${escapeHtml(studyPlanStatus)}</p>
      <div class="material-review-actions">
        <button class="primary-button" type="button" data-action="approve-study-plan">Approve and add tasks</button>
        <button class="secondary-button" type="button" data-action="discard-study-plan">Discard plan</button>
      </div>
    </section>` : "";
  document.querySelector("#plannerView").innerHTML = `
    <section class="planner-intro card">
      <div><span class="eyebrow">Your schedule · you stay in control</span><h2>Build a realistic study plan</h2>
        <p>Groq can use your open tasks, upcoming assessments and subjects to suggest new revision sessions. You review and approve every task; existing deadlines are never edited.</p></div>
    </section>
    <section class="card planner-controls">
      <form id="studyPlanForm" class="planner-form">
        <label>Start date<input name="startDate" type="date" required min="${escapeHtml(today)}" value="${escapeHtml(studyPlanContext?.startDate || today)}"></label>
        <label>Plan length<select name="days">${[1, 3, 5, 7].map(count => `<option value="${count}" ${count === dayCount ? "selected" : ""}>${count} day${count === 1 ? "" : "s"}</option>`).join("")}</select></label>
        <label>Available study time per day <span>(minutes)</span><input name="dailyMinutes" type="number" min="15" max="480" step="5" required value="${escapeHtml(availableMinutes)}"></label>
        <button class="primary-button" type="submit" ${studyPlanLoading ? "disabled" : ""}>${studyPlanLoading ? "Building your plan…" : "Generate AI plan"}</button>
      </form>
      <p class="ai-disclosure">Only task titles, subjects, deadlines and assessment dates are sent to Groq. Avoid putting private details in task titles. AI can make mistakes; check dates and recommendations.</p>
      ${studyPlanStatus && !studyPlanDraft ? `<p class="ai-status error" role="status">${escapeHtml(studyPlanStatus)}</p>` : ""}
      <p class="muted-copy">${state.tasks.filter(task => !task.done).length} open tasks · ${state.assessments.filter(item => item.date && item.date >= today).length} upcoming assessments · ${state.subjects.length} subjects</p>
    </section>
    ${draftReview}
  `;
}

function renderStudyPlanDraft(value, context) {
  return validateStudyPlan(value, context);
}

async function generateStudyPlan(form) {
  if (studyPlanLoading) return;
  const values = new FormData(form);
  const startDate = String(values.get("startDate") || "");
  const days = Number(values.get("days"));
  const dailyMinutes = Number(values.get("dailyMinutes"));
  const context = {
    startDate,
    days,
    dailyMinutes,
    subjectIds: state.subjects.map(subject => subject.id)
  };
  const parsedStartDate = new Date(`${startDate}T12:00:00`);
  const dateIsValid = /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
    Number.isFinite(parsedStartDate.getTime()) && localDateValue(parsedStartDate) === startDate &&
    startDate >= localDateValue(new Date());
  if (!dateIsValid || !Number.isInteger(days) || days < 1 || days > 7 ||
      !Number.isInteger(dailyMinutes) || dailyMinutes < 15 || dailyMinutes > 480 ||
      !context.subjectIds.length) {
    studyPlanStatus = "Choose a valid start date, 1–7 days and 15–480 available minutes per day.";
    renderStudyPlanner();
    return;
  }
  studyPlanContext = context;
  studyPlanLoading = true;
  studyPlanDraft = null;
  studyPlanStatus = "";
  renderStudyPlanner();
  try {
    const request = {
      ...context,
      examDate: state.examDate || "",
      subjects: state.subjects.map(({ id, name }) => ({ id, name })),
      tasks: sortByPriority(state.tasks.filter(task => !task.done)).slice(0, 50).map(task => ({
        title: task.title,
        subject: task.subject,
        type: task.type,
        dueDate: task.dueDate || "",
        dueTime: task.dueTime || "",
        duration: Number(task.duration) || 25,
        done: task.done
      })),
      assessments: state.assessments.filter(item => item.date && item.date >= startDate)
        .slice(0, 100).map(item => ({ name: item.name, subject: item.subject, date: item.date }))
    };
    const response = await fetch("/api/study-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Groq couldn’t generate a study plan.");
    studyPlanDraft = {
      ...renderStudyPlanDraft(data, context),
      id: createRecordId()
    };
  } catch (error) {
    console.error("Could not generate an AI study plan.", error);
    studyPlanStatus = error instanceof TypeError
      ? "Couldn’t reach Groq. Check the connection and try again."
      : error.message;
  } finally {
    studyPlanLoading = false;
    renderStudyPlanner();
  }
}

function approveStudyPlan() {
  if (!studyPlanDraft || !studyPlanContext) return;
  let plan;
  try {
    plan = validateStudyPlan(studyPlanDraft, {
      ...studyPlanContext,
      subjectIds: state.subjects.map(subject => subject.id)
    });
  } catch (error) {
    studyPlanStatus = error.message;
    renderStudyPlanner();
    return;
  }
  const newTasks = plan.days.flatMap(day => day.items.map(item => ({
    id: createRecordId(),
    title: item.title,
    subject: item.subject,
    dueDate: day.date,
    dueTime: "",
    type: "Revision",
    duration: item.duration,
    importance: 2,
    fixedDeadline: false,
    done: false,
    source: "AI study plan · approved",
    createdAt: new Date().toISOString()
  })));
  state.tasks.push(...newTasks);
  saveState();
  updateTaskCount();
  studyPlanDraft = null;
  studyPlanContext = null;
  studyPlanStatus = `${newTasks.length} approved revision task${newTasks.length === 1 ? "" : "s"} added. Existing tasks and deadlines were left unchanged.`;
  renderStudyPlanner();
  showToast(`${newTasks.length} study task${newTasks.length === 1 ? "" : "s"} added`);
}

async function generateAiStudyMaterials() {
  if (studyMaterialsLoading) return;
  const selectedNotes = state.notes.filter(note => selectedNoteIds.has(String(note.id)));
  if (!selectedNotes.length) {
    studyMaterialsStatus = "Select one to five notes to summarise.";
    renderNotes();
    return;
  }
  if (selectedNotes.length > 5) {
    studyMaterialsStatus = "Select up to five notes at a time.";
    renderNotes();
    return;
  }
  const subjectIds = new Set(selectedNotes.map(note => note.subject));
  if (subjectIds.size !== 1 || !selectedNotes[0].subject) {
    studyMaterialsStatus = "Select notes assigned to one subject at a time.";
    renderNotes();
    return;
  }
  const subjectId = [...subjectIds][0];
  studyMaterialsLoading = true;
  studyMaterialsStatus = "";
  studyMaterialsDraft = null;
  renderNotes();
  try {
    const response = await fetch("/api/study-materials", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: subjectById(subjectId).name,
        notes: selectedNotes.map(note => ({ title: note.title, body: note.body.slice(0, 2400) }))
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Groq couldn’t summarise those notes.");
    const content = validateStudyMaterials(data);
    if (!content.questions.length) throw new Error("The generated materials need at least one revision question.");
    studyMaterialsDraft = {
      id: createRecordId(),
      title: selectedNotes.length === 1 ? `${selectedNotes[0].title} · revision pack` : `${subjectById(subjectId).name} · revision pack`,
      subject: subjectId,
      sourceNoteIds: selectedNotes.map(note => String(note.id)),
      content
    };
    selectedNoteIds.clear();
  } catch (error) {
    console.error("Could not summarise notes with AI.", error);
    studyMaterialsStatus = error instanceof TypeError
      ? "Couldn’t reach Groq. Check the connection and try again."
      : error.message;
  } finally {
    studyMaterialsLoading = false;
    renderNotes();
  }
}

function approveStudyMaterials() {
  if (!studyMaterialsDraft) return;
  try {
    const content = validateStudyMaterials(studyMaterialsDraft.content);
    if (!content.questions.length) throw new TypeError("Add at least one revision question before approving.");
    const approvedAt = new Date().toISOString();
    state.studyMaterials.unshift({
      ...studyMaterialsDraft,
      content,
      createdAt: approvedAt,
      approvedAt
    });
    state.studyMaterials = state.studyMaterials.slice(0, 200);
    studyMaterialsDraft = null;
    studyMaterialsStatus = "Reviewed study materials approved and saved on this device.";
    saveState();
    renderNotes();
  } catch (error) {
    studyMaterialsStatus = error.message;
    renderNotes();
  }
}

function updateStudyMaterialDraft(target) {
  if (!studyMaterialsDraft || !target) return;
  if (target.dataset.materialText === "summary") {
    studyMaterialsDraft.content.summary = target.value;
    return;
  }
  const collection = target.dataset.materialCollection;
  const item = studyMaterialsDraft.content[collection]?.[Number(target.dataset.materialIndex)];
  const field = target.dataset.materialField;
  if (item && field && Object.hasOwn(item, field)) item[field] = target.value;
}

function formatTopicTimestamp(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not recorded"
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function renderMastery() {
  if (!state.subjects.some(subject => subject.id === masterySubject)) {
    masterySubject = state.subjects[0]?.id || "";
  }
  const subject = subjectById(masterySubject);
  const topics = state.topics.filter(topic => topic.subject === subject.id && !topic.archived);
  const nextAction = getNextLearningAction(topics, state.questionAttempts, state.focusSessions, state.assessments);
  const unlinkedAttempts = state.questionAttempts.filter(attempt => attempt.subject === subject.id && !attempt.topicId).length;
  const statusLabels = {
    unassessed: "Not assessed",
    review: "Review this topic",
    due: "Review due",
    building: "Building recall",
    steady: "Steady on spaced checks"
  };
  const topicRows = topics.length ? topics.map(topic => {
    const mastery = calculateTopicMastery(topic, state.questionAttempts);
    const recentMiss = [...state.questionAttempts].reverse().find(attempt =>
      attempt.topicId === topic.id && attempt.outcome === "incorrect"
    );
    const assessment = [...state.assessments].reverse().find(item =>
      item.subject === topic.subject && item.topicIds?.includes(topic.id)
    );
    const assessmentContext = assessment
      ? `<p class="topic-assessment"><strong>Assessment coverage:</strong> ${escapeHtml(assessment.name)} · ${assessment.earnedMarks === null ? "not marked" : `${assessment.earnedMarks}/${assessment.maxMarks} overall`}. This mark covers ${assessment.topicIds.length} topic${assessment.topicIds.length === 1 ? "" : "s"} and is not attributed to this topic.</p>`
      : "";
    const missContext = recentMiss
      ? `<p class="topic-miss"><strong>Last response:</strong> ${recentMiss.response ? `“${escapeHtml(recentMiss.response)}”` : "unanswered"}${recentMiss.correctAnswer ? ` · expected “${escapeHtml(recentMiss.correctAnswer)}”` : ""}${recentMiss.misconception ? `<br><span>Possible mix-up: ${escapeHtml(recentMiss.misconception)}</span>` : ""}</p>`
      : "";
    const evidenceText = mastery.evidenceCount
      ? `${mastery.evidenceCount} quiz check${mastery.evidenceCount === 1 ? "" : "s"} · ${mastery.correctChecks} successful · ${mastery.missedChecks} missed`
      : "No topic-linked quiz checks";
    return `<article class="topic-row status-${mastery.status}" style="--topic-level:${Math.min(6, topic.level)}">
      <div class="topic-row-main">
        <div class="topic-title-line">
          <div>${topic.code ? `<span class="topic-code">${escapeHtml(topic.code)}</span>` : ""}<h3>${escapeHtml(topic.title)}</h3></div>
          <span class="topic-status">${statusLabels[mastery.status]}</span>
        </div>
        <p class="topic-reason">${escapeHtml(mastery.reason)}</p>
        <p class="topic-meta">${evidenceText}${mastery.lastEvidenceAt ? ` · last check ${formatTopicTimestamp(mastery.lastEvidenceAt)}` : ""}${mastery.nextReviewAt ? ` · next check ${formatTopicTimestamp(mastery.nextReviewAt)}` : ""}</p>
        ${missContext}${assessmentContext}
      </div>
      <div class="topic-actions">
        <button class="secondary-button" type="button" data-action="topic-quiz" data-topic-id="${escapeHtml(topic.id)}" data-subject-id="${escapeHtml(topic.subject)}">Quiz this topic</button>
        <button class="text-button" type="button" data-action="topic-focus" data-topic-id="${escapeHtml(topic.id)}">Focus on it</button>
      </div>
    </article>`;
  }).join("") : `<div class="topic-empty">
    <h3>No syllabus topics for ${escapeHtml(subject.name)} yet</h3>
    <p>Paste the topic headings below. Study Buddy extracts a simple numbered or indented outline; it does not read PDF files directly.</p>
  </div>`;
  const archivedTopics = state.topics.filter(topic => topic.subject === subject.id && topic.archived);
  const nextActionCard = nextAction
    ? `<section class="next-learning card">
        <div><span class="eyebrow">A useful next step</span><h2>${escapeHtml(nextAction.topic.title)}</h2><p>${escapeHtml(nextAction.reason)}</p></div>
        <button class="primary-button" type="button" data-action="topic-quiz" data-topic-id="${escapeHtml(nextAction.topic.id)}" data-subject-id="${escapeHtml(nextAction.topic.subject)}">Open a retrieval quiz</button>
      </section>`
    : `<section class="next-learning card">
        <div><span class="eyebrow">A useful next step</span><h2>No topic review is due</h2><p>Keep using spaced retrieval. Topic statuses describe recorded recall checks, not guaranteed exam mastery.</p></div>
      </section>`;

  document.querySelector("#masteryView").innerHTML = `
    <div class="mastery-heading">
      <div><span class="eyebrow">Evidence, not hours</span><h2>Topic mastery</h2><p class="muted-copy">See what you’ve recalled, what needs another check and why.</p></div>
      <label class="mastery-subject">Subject
        <select id="masterySubject">${state.subjects.map(item => `<option value="${escapeHtml(item.id)}" ${item.id === subject.id ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select>
      </label>
    </div>
    ${nextActionCard}
    <section class="card syllabus-import">
      <div class="section-heading"><div><span class="eyebrow">Step 1 · add your syllabus</span><h2>Extract a topic outline</h2></div></div>
      <p class="muted-copy" id="syllabusHelp">Paste text copied from your syllabus. Numbered headings such as “1. Topic” and indented subtopics are kept in a hierarchy. PDF reading and OCR are not included.</p>
      <form id="syllabusForm">
        <label for="syllabusSubject">Subject</label>
        <select id="syllabusSubject" name="subject">${state.subjects.map(item => `<option value="${escapeHtml(item.id)}" ${item.id === subject.id ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select>
        <label for="syllabusText">Syllabus text</label>
        <textarea id="syllabusText" name="syllabus" rows="6" maxlength="50000" aria-describedby="syllabusHelp" placeholder="1. Topic name&#10;  1.1 Subtopic&#10;  1.2 Another subtopic&#10;2. Next topic"></textarea>
        <div class="syllabus-actions">
          <button class="primary-button" type="submit">Extract topics</button>
          <button class="secondary-button" type="button" data-action="choose-syllabus-file">Choose a .txt file</button>
        </div>
        <p id="syllabusStatus" class="syllabus-status" role="status" aria-live="polite"></p>
      </form>
    </section>
    <section class="mastery-map">
      <div class="section-heading"><div><span class="eyebrow">Step 2 · check learning</span><h2>${escapeHtml(subject.name)} topics</h2></div><span class="mastery-count">${topics.length} topic${topics.length === 1 ? "" : "s"}</span></div>
      <p class="muted-copy">A status needs topic-linked quiz attempts. Focus minutes help suggest a next step but never increase a mastery status.</p>
      ${unlinkedAttempts ? `<p class="topic-unlinked">${unlinkedAttempts} quiz answer${unlinkedAttempts === 1 ? "" : "s"} ${unlinkedAttempts === 1 ? "is" : "are"} not linked to a topic, so ${unlinkedAttempts === 1 ? "it does" : "they do"} not affect this map.</p>` : ""}
      <div class="topic-list">${topicRows}</div>
      ${archivedTopics.length ? `<details class="topic-archive"><summary>Older syllabus topics (${archivedTopics.length})</summary><ul>${archivedTopics.map(topic => `<li>${escapeHtml(topic.code ? `${topic.code} · ` : "")}${escapeHtml(topic.title)}</li>`).join("")}</ul><p>Previous question evidence is kept for reference and is not used in the active topic map.</p></details>` : ""}
    </section>
  `;
}

function saveSyllabus(form) {
  const values = new FormData(form);
  const subjectId = String(values.get("subject") || "");
  const text = String(values.get("syllabus") || "");
  if (!state.subjects.some(subject => subject.id === subjectId)) {
    showToast("Choose a subject before extracting topics.");
    return false;
  }
  try {
    const extracted = parseSyllabusText(text, subjectId);
    const incomingIds = new Set(extracted.map(topic => topic.id));
    const existing = new Map(state.topics.map(topic => [topic.id, topic]));
    const updated = extracted.map(topic => ({
      ...existing.get(topic.id),
      ...topic,
      archived: false
    }));
    state.topics = [
      ...state.topics.map(topic => topic.subject === subjectId && !incomingIds.has(topic.id)
        ? { ...topic, archived: true }
        : topic.subject === subjectId && incomingIds.has(topic.id)
          ? existing.get(topic.id)
          : topic
      ).filter(topic => !incomingIds.has(topic.id)),
      ...updated
    ];
    masterySubject = subjectId;
    activeTopicId = "";
    saveState();
    renderMastery();
    const status = document.querySelector("#syllabusStatus");
    if (status) status.textContent = `Extracted ${extracted.length} topic${extracted.length === 1 ? "" : "s"}. Existing question evidence is kept for matching headings; removed headings are archived.`;
    showToast(`${extracted.length} topic${extracted.length === 1 ? "" : "s"} extracted`);
    return true;
  } catch (error) {
    const status = document.querySelector("#syllabusStatus");
    if (status) status.textContent = error instanceof Error ? error.message : "Could not extract topics from that text.";
    showToast(error instanceof Error ? error.message : "Could not extract topics from that text.");
    return false;
  }
}

function renderLearning() {
  if (quiz?.mode === "hard" && !quiz.answered && !quiz.finished && quiz.deadlineAt === null) {
    quiz.deadlineAt = Date.now() + Math.max(0, Number(quiz.remainingMs) || 0);
  }
  const subject = subjectById(activeSubject || state.subjects[0]?.id || "computers");
  const hasPracticeBank = Array.isArray(questionBank[subject.id]);
  const hasHardBank = Array.isArray(hardQuestionBank[subject.id]);
  const availableTopics = state.topics.filter(topic => topic.subject === subject.id && !topic.archived);
  if (!availableTopics.some(topic => topic.id === activeTopicId)) activeTopicId = "";
  const selectedTopic = availableTopics.find(topic => topic.id === activeTopicId);
  const subjectNotes = state.notes.filter(note => note.subject === subject.id && note.body.trim()).slice(0, 3);
  const aiQuizLoading = Boolean(aiQuizLoadingSubjectId);
  document.querySelector("#learningView").innerHTML = `
    <div class="learning-layout">
      <aside class="learning-subjects">${state.subjects.map(item => `
        <button class="learning-subject ${item.id === subject.id ? "active" : ""}" type="button" data-learning-subject="${item.id}">
          <span class="subject-dot" style="background:${escapeHtml(item.color)}"></span>${escapeHtml(item.name)}
        </button>`).join("")}</aside>
      <section class="card learning-card" id="learningCard">
        ${quiz ? renderQuiz() : aiQuizDraft ? renderAiQuizReview() : `
          <p class="eyebrow">${escapeHtml(subject.name)} · Study quiz</p>
          <h2 style="margin:4px 0 8px">${hasPracticeBank ? "Ready to practise?" : "Build your first quiz"}</h2>
          <p class="muted-copy">${hasPracticeBank
            ? `Short practice rounds with answer explanations help you spot what to revise next. These are starter questions, so check exact syllabus coverage with your teacher.`
            : `There isn’t a question set for ${escapeHtml(subject.name)} yet. Add a note or study material for this subject to get started.`}</p>
          ${availableTopics.length ? `<label class="quiz-topic-start">Topic to practise
            <select id="quizTopic" data-topic-start>
              <option value="">Choose for each question</option>
              ${availableTopics.map(topic => `<option value="${escapeHtml(topic.id)}" ${topic.id === activeTopicId ? "selected" : ""}>${escapeHtml(topic.code ? `${topic.code} · ${topic.title}` : topic.title)}</option>`).join("")}
            </select>
            <small>Only answers linked to a topic appear in its mastery evidence.</small>
          </label>` : `<p class="muted-copy"><button class="text-button" type="button" data-view="mastery">Add a syllabus to link quiz answers to topics</button></p>`}
          ${hasPracticeBank ? `<div class="quiz-start-actions">
            <button class="primary-button" type="button" data-action="generate-quiz" data-mode="practice" data-subject="${escapeHtml(subject.id)}">Start practice · 5 questions</button>
            ${hasHardBank ? `<button class="secondary-button" type="button" data-action="generate-quiz" data-mode="hard" data-subject="${escapeHtml(subject.id)}">Hard mode · timed</button>` : ""}
          </div>` : `<button class="primary-button" type="button" data-action="add-note">Add a study note</button>`}
          <div class="ai-quiz-start">
            <button class="secondary-button" type="button" data-action="generate-ai-quiz" data-subject="${escapeHtml(subject.id)}" ${subjectNotes.length && !aiQuizLoading ? "" : "disabled"}>
              ${aiQuizLoadingSubjectId === subject.id ? "Building your quiz…" : subjectNotes.length ? `Generate AI quiz from ${subjectNotes.length} note${subjectNotes.length === 1 ? "" : "s"}` : "Add a note to unlock an AI quiz"}
            </button>
            <p class="ai-disclosure">When you start, up to three recent notes for this subject are sent to Groq. Check generated questions against your notes.</p>
            ${aiQuizStatusMessage ? `<p id="aiQuizStatus" class="ai-status ${aiQuizStatusIsError ? "error" : ""}" role="status" tabindex="-1">${escapeHtml(aiQuizStatusMessage)}</p>` : ""}
          </div>
        `}
      </section>
    </div>
  `;
  clearInterval(quizInterval);
  quizInterval = null;
  if (quiz && quiz.mode === "hard" && !quiz.answered && !quiz.finished && quiz.index < quiz.questions.length) {
    quizInterval = setInterval(() => {
      if (!quiz || quiz.answered || quiz.finished) {
        clearInterval(quizInterval);
        quizInterval = null;
        return;
      }
      const remaining = Math.max(0, Math.ceil((quiz.deadlineAt - Date.now()) / 1000));
      const timer = document.querySelector("#quizTimer");
      if (timer) timer.textContent = `${remaining} sec left`;
      if (remaining === 0) answerQuiz(null);
    }, 250);
  }
}

const questionBank = {
  computers: [
    ["Which data structure uses FIFO order?", ["Queue", "Stack", "Array", "Tree"], 0, "FIFO means first in, first out, which is how a queue processes items."],
    ["Which protocol transfers web pages?", ["FTP", "HTTP", "SMTP", "DNS"], 1, "HTTP is the protocol used to request and transfer web pages."],
    ["What does a compiler do?", ["Store files", "Translate code", "Design a network", "Print data"], 1, "A compiler translates source code into a form the computer can execute."],
    ["Which value is Boolean?", ["42", "0.25", "true", "\"hello\""], 2, "Boolean values represent one of two states, commonly true or false."],
    ["What is a loop used for?", ["Repeat instructions", "Delete variables", "Format a disk", "Stop a program"], 0, "A loop repeats a set of instructions while a condition is met or for a set number of times."],
    ["Which device forwards packets between different networks?", ["Router", "Keyboard", "Hub", "Printer"], 0, "A router uses network addresses to forward packets between networks."],
    ["How many bits are in one byte?", ["4", "8", "16", "32"], 1, "One byte contains eight bits."]
  ],
  addmaths: [
    ["For y = x² - 4, the roots are:", ["x = ±2", "x = ±4", "x = 0", "x = 2"], 0, "Set y to zero: x² = 4, so x is either 2 or -2."],
    ["The derivative of x³ is:", ["3x", "x²", "3x²", "3x³"], 2, "Apply the power rule: d(xⁿ)/dx = nxⁿ⁻¹."],
    ["What is sin²θ + cos²θ?", ["0", "1", "2", "tan θ"], 1, "This is the Pythagorean identity for sine and cosine."],
    ["If dy/dx = 6x, y could be:", ["3x²", "6x²", "x³", "12x"], 0, "Integrating 6x gives 3x² plus a constant."],
    ["The gradient of y = 4x + 3 is:", ["3", "4", "7", "-4"], 1, "In y = mx + c, the coefficient m is the gradient."],
    ["Differentiate y = x² + 2x at x = 1.", ["2", "3", "4", "5"], 2, "dy/dx = 2x + 2, which equals 4 when x = 1."],
    ["Find the area under y = 2x from x = 0 to x = 2.", ["2", "4", "6", "8"], 1, "Integrate 2x to get x², then evaluate x² from 0 to 2."]
  ],
  maths: [
    ["What is 15% of 200?", ["30", "15", "45", "20"], 0, "10% of 200 is 20 and 5% is 10, giving 30."],
    ["The probability of a certain event is:", ["0", "0.5", "1", "100"], 2, "A certain event has probability 1."],
    ["Simplify 3(x + 4):", ["3x + 4", "x + 12", "3x + 12", "7x"], 2, "Multiply both terms inside the bracket by 3."],
    ["The interior angles of a triangle total:", ["90°", "180°", "270°", "360°"], 1, "The interior angles of every triangle add to 180 degrees."],
    ["What is 2³?", ["6", "8", "9", "12"], 1, "2³ means 2 × 2 × 2, which is 8."],
    ["A map scale is 1:50,000. What distance does 3 cm represent?", ["150 m", "1.5 km", "15 km", "150 km"], 1, "3 × 50,000 cm is 150,000 cm, or 1.5 km."],
    ["A value of 50 is reduced by 20%. What is the new value?", ["30", "35", "40", "45"], 2, "20% of 50 is 10, so the reduced value is 40."]
  ],
  english: [
    ["Which is a persuasive technique?", ["Rhetorical question", "Line graph", "Histogram", "Equation"], 0, "A rhetorical question encourages the reader to consider a point without expecting an answer."],
    ["Choose the complete sentence:", ["When he arrived.", "He arrived.", "Because it rained.", "Running quickly."], 1, "“He arrived” has a subject and a complete verb phrase."],
    ["Which word is a verb?", ["analyse", "analysis", "analytical", "analyst"], 0, "“Analyse” names an action; the other options are nouns or an adjective."],
    ["A synonym for “rapid” is:", ["slow", "quick", "careful", "quiet"], 1, "“Quick” has a similar meaning to “rapid”."],
    ["Which is the past tense of “write”?", ["writing", "wrote", "written", "writes"], 1, "“Wrote” is the simple past tense; “written” is the past participle."],
    ["What does a semicolon usually join?", ["Two closely related independent clauses", "A title and subtitle", "A question and its answer", "A verb and its object"], 0, "A semicolon can link two independent clauses that are closely related."],
    ["In “The wind whispered through the trees”, which technique is used?", ["Personification", "Hyperbole", "Rhyme", "Onomatopoeia"], 0, "The wind is given the human action of whispering."]
  ],
  bengali: [
    ["‘সুখ’ শব্দের বিপরীতার্থক শব্দ কোনটি?", ["আনন্দ", "দুঃখ", "শান্তি", "ভালো"], 1, "‘দুঃখ’ is the opposite of ‘সুখ’."],
    ["কোনটি বিশেষ্য?", ["বই", "দৌড়ানো", "লাল", "দ্রুত"], 0, "‘বই’ names a thing, so it is a noun (বিশেষ্য)."],
    ["‘সে বই পড়ে’ বাক্যে ক্রিয়া কোনটি?", ["সে", "বই", "পড়ে", "কোনটি"], 2, "‘পড়ে’ expresses the action in the sentence."],
    ["বাক্যের মূল ক্রিয়াকে কী বলে?", ["বিষয়", "সমাপিকা ক্রিয়া", "কারক", "বিভক্তি"], 1, "‘সমাপিকা ক্রিয়া’ completes the main action of a sentence."],
    ["‘নীল আকাশ’ কোন ধরনের বিশেষণ?", ["গুণবাচক", "রূপবাচক", "পরিমাণবাচক", "সংখ্যাবাচক"], 0, "‘নীল’ describes a quality of the sky, so it is a qualitative adjective."],
    ["‘সে প্রতিদিন বই পড়ে’ বাক্যে ‘প্রতিদিন’ কোন পদ?", ["বিশেষ্য", "ক্রিয়া", "ক্রিয়া বিশেষণ", "সর্বনাম"], 2, "‘প্রতিদিন’ tells when the action happens, so it is an adverb."],
    ["‘শিক্ষক’ শব্দটির স্ত্রীলিঙ্গ রূপ কোনটি?", ["শিক্ষিকা", "শিক্ষার্থী", "শিক্ষালয়", "শিক্ষকতা"], 0, "‘শিক্ষিকা’ is the feminine form of ‘শিক্ষক’."]
  ],
  biology: [
    ["Which organelle carries out photosynthesis?", ["Nucleus", "Chloroplast", "Ribosome", "Mitochondrion"], 1, "Chloroplasts contain chlorophyll and are the main site of photosynthesis."],
    ["Where does gas exchange occur in the lungs?", ["Bronchi", "Alveoli", "Trachea", "Diaphragm"], 1, "Alveoli have thin walls and a large surface area for gas exchange."],
    ["What carries oxygen in blood?", ["Plasma", "Platelets", "Red blood cells", "White blood cells"], 2, "Red blood cells contain haemoglobin, which binds to oxygen."],
    ["Which process makes genetically identical cells?", ["Meiosis", "Mitosis", "Fertilisation", "Diffusion"], 1, "Mitosis produces two daughter cells with the same genetic information."],
    ["Which vessel carries blood away from the heart?", ["Vein", "Capillary", "Artery", "Venule"], 2, "Arteries carry blood away from the heart."],
    ["Which substrate is broken down by amylase?", ["Starch", "Protein", "Fat", "Cellulose"], 0, "Amylase catalyses the breakdown of starch into smaller sugars."],
    ["Which plant tissue carries water from roots to leaves?", ["Phloem", "Xylem", "Epidermis", "Palisade layer"], 1, "Xylem transports water and mineral ions through the plant."]
  ]
};

const hardQuestionBank = {
  computers: [
    ["A sorted list has 1,024 entries. About how many halving steps does binary search need to isolate one entry?", ["10", "20", "512", "1,024"], 0, "Each step halves the remaining search space; 2¹⁰ equals 1,024."],
    ["A program pushes A then B onto a stack. Which item is returned by the next pop?", ["A", "B", "Both", "Neither"], 1, "A stack is last in, first out, so B is removed first."],
    ["A student must send a file securely and the recipient must recover the original. Which is appropriate?", ["Hashing", "Encryption", "Lossy compression", "Parity check"], 1, "Encryption is reversible with the correct key; a hash is designed to be one-way."],
    ["A router receives a packet for another network. Which address helps it choose the next network?", ["IP address", "File extension", "Screen resolution", "Process ID"], 0, "Routers use network-layer IP addressing to forward packets."],
    ["Why can binary search not be safely used on an unsorted list?", ["It needs an ordering to discard half the list", "It requires a stack", "It changes the values", "It only works on text"], 0, "Without sorted order, comparing the middle item cannot show which half contains the target."]
  ],
  addmaths: [
    ["For f(x) = x² - 4x, where is the stationary point?", ["(2, -4)", "(4, 0)", "(2, 0)", "(-2, 12)"], 0, "f′(x) = 2x - 4 = 0 gives x = 2; f(2) = -4."],
    ["Evaluate ∫₀² (3x² + 1) dx.", ["8", "9", "10", "12"], 2, "An antiderivative is x³ + x; its change from 0 to 2 is 8 + 2 = 10."],
    ["If tan θ = 3/4 and θ is acute, what is sin θ?", ["3/5", "4/5", "3/4", "4/3"], 0, "A 3–4–5 right triangle gives opposite/hypotenuse = 3/5."],
    ["A curve has gradient 2x - 6. At which x-value is its tangent horizontal?", ["-3", "0", "2", "3"], 3, "A horizontal tangent has gradient zero: 2x - 6 = 0 gives x = 3."],
    ["Solve x² - 5x + 6 = 0.", ["x = 1 or 6", "x = -2 or -3", "x = 2 or 3", "x = -1 or -6"], 2, "Factor the expression as (x - 2)(x - 3) = 0."]
  ],
  maths: [
    ["A bag has 3 red and 2 blue counters. Two are drawn without replacement. What is the probability both are red?", ["3/10", "6/25", "1/2", "2/5"], 0, "The probability is 3/5 × 2/4 = 6/20 = 3/10."],
    ["Two similar shapes have a length scale factor of 3. What is the area scale factor?", ["3", "6", "9", "27"], 2, "Area scales with the square of the length factor: 3² = 9."],
    ["Solve 2x - 3 < 7.", ["x < 2", "x < 5", "x > 5", "x > 2"], 1, "Add 3 to both sides, then divide by 2: x < 5."],
    ["A line passes through (2, 5) and (6, 13). What is its gradient?", ["1/2", "2", "4", "8"], 1, "Gradient = (13 - 5)/(6 - 2) = 8/4 = 2."],
    ["A price rises by 10% then falls by 10%. Compared with the start, the final price is:", ["Unchanged", "1% lower", "1% higher", "10% lower"], 1, "Multiplying by 1.1 then 0.9 gives 0.99, which is 1% below the start."]
  ],
  english: [
    ["“The city swallowed the last light.” Which interpretation best explains the image?", ["The city is described as consuming daylight", "The city literally eats", "The speaker is listing facts", "The sentence uses a simile"], 0, "“Swallowed” personifies the city and suggests darkness taking over."],
    ["“Although the route was longer, the team chose it because it was safer.” What does the subordinate clause signal?", ["A contrast or concession", "A direct quotation", "A sequence of events", "A definition"], 0, "“Although” introduces a concession that contrasts with the main clause."],
    ["A writer repeats “We will rebuild” at the start of three sentences. What is the main effect?", ["Emphasis and rhythm", "A change of narrator", "A technical definition", "A neutral list"], 0, "Repeated openings create emphasis and a deliberate rhetorical rhythm."],
    ["Which evidence most strongly supports the claim that a character is anxious?", ["They check the clock repeatedly and fidget", "They own a blue coat", "The room has two windows", "They arrive on Tuesday"], 0, "Repeated checking and fidgeting are observable actions that suggest anxiety."],
    ["A passage describes a damaged river, then quotes residents asking for action. What is the most supported purpose?", ["To inform about harm and persuade readers to act", "To explain a fictional magic system", "To give neutral assembly instructions", "To entertain with a comedy routine"], 0, "The evidence and call for action together support an informative, persuasive purpose."]
  ],
  bengali: [
    ["‘যে উপকারীর উপকার স্বীকার করে না’—এক কথায় তাকে কী বলে?", ["কৃতজ্ঞ", "কৃতঘ্ন", "পরোপকারী", "উদার"], 1, "‘কৃতঘ্ন’ means someone who does not acknowledge another person's help."],
    ["‘চোখের মণি’ বাগধারাটির অর্থ কী?", ["অতি প্রিয়", "অতি রাগী", "খুব অলস", "অজানা ব্যক্তি"], 0, "The idiom describes someone who is very dear."],
    ["‘সে কলম দিয়ে লেখে’ বাক্যে ‘কলম দিয়ে’ কোন কারক?", ["কর্তৃকারক", "কর্মকারক", "করণকারক", "অধিকরণকারক"], 2, "‘কলম দিয়ে’ identifies the instrument used for writing."],
    ["‘যে সব জানে’—এক কথায় কী?", ["সর্বজ্ঞ", "সর্বনাশ", "সর্বত্র", "সর্বজন"], 0, "‘সর্বজ্ঞ’ means all-knowing."],
    ["‘পরিশ্রম করলে সফলতা আসে’—বাক্যটির প্রধান ভাব কী?", ["পরিশ্রম সফলতার সহায়ক", "সফলতা সবসময় আকস্মিক", "পরিশ্রমের কোনো ফল নেই", "শুধু ভাগ্যই গুরুত্বপূর্ণ"], 0, "The sentence directly links effort with achieving success."]
  ],
  biology: [
    ["An enzyme works fastest at 37°C. At 70°C its activity falls sharply. What best explains this?", ["Its active site has changed shape", "It has gained more substrate", "Its molecules have stopped moving", "It has become a carbohydrate"], 0, "High temperature can denature an enzyme, changing the active site's shape."],
    ["A plant cell is placed in a concentrated sugar solution. What happens to water overall?", ["It leaves the cell by osmosis", "It enters by active transport", "It stays still because sugar diffuses", "It leaves through the nucleus"], 0, "Water moves across a partially permeable membrane from higher to lower water potential."],
    ["Why does an alveolus exchange oxygen rapidly?", ["Thin moist walls and a good blood supply maintain a gradient", "It has a thick dry wall", "It stores oxygen in the nucleus", "It has no nearby capillaries"], 0, "A large surface area, short diffusion distance and maintained concentration gradient speed gas exchange."],
    ["A plant is kept in darkness for 24 hours before a leaf test. Why?", ["To use stored starch before testing", "To increase chlorophyll", "To close every xylem vessel", "To make the leaf absorb glucose"], 0, "Destarching uses stored starch so later starch indicates photosynthesis during the experiment."],
    ["A red blood cell is placed in pure water. What is the likely result?", ["Water enters and the cell may burst", "Water leaves and it shrinks", "No water crosses its membrane", "It builds a cell wall"], 0, "Pure water has higher water potential than the cell contents, so water enters by osmosis."]
  ]
};

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

function generateQuiz(subjectId, mode = "practice") {
  const quizMode = mode === "hard" ? "hard" : "practice";
  const bank = quizMode === "hard" ? hardQuestionBank[subjectId] : questionBank[subjectId];
  if (!Array.isArray(bank) || !bank.length) {
    showToast("There isn’t a question set for this subject yet.");
    return;
  }
  const recentIds = new Set(state.quizScores
    .filter(result => result.subject === subjectId && result.mode === quizMode)
    .slice(-2)
    .flatMap(result => result.questionIds || []));
  const topicId = state.topics.some(topic => topic.id === activeTopicId && topic.subject === subjectId && !topic.archived)
    ? activeTopicId
    : "";
  const toQuestion = (item, index) => ({
    id: `${subjectId}-${quizMode}-${index}`,
    prompt: item[0],
    options: item[1],
    answer: item[2],
    explanation: item[3]
  });
  const fresh = bank.map(toQuestion).filter(item => !recentIds.has(item.id));
  const questions = shuffle(fresh.length >= Math.min(5, bank.length)
    ? fresh
    : bank.map(toQuestion)).slice(0, 5);
  quiz = {
    id: createRecordId(),
    subjectId,
    mode: quizMode,
    questions,
    topicAssignments: questions.map(() => topicId),
    index: 0,
    answers: [],
    results: [],
    answered: false,
    finished: false,
    deadlineAt: mode === "hard" ? Date.now() + 30000 : null
  };
  renderLearning();
}

function createRecordId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function generateAiQuiz(subjectId) {
  if (aiQuizLoadingSubjectId) return;
  const subject = subjectById(subjectId);
  const notes = state.notes.filter(note => note.subject === subjectId && note.body.trim()).slice(0, 3);
  if (!notes.length) {
    showToast("Add a note for this subject before generating an AI quiz.");
    return;
  }
  aiQuizLoadingSubjectId = subjectId;
  aiQuizStatusMessage = "Building a quiz from your notes…";
  aiQuizStatusIsError = false;
  renderLearning();
  document.querySelector("#aiQuizStatus")?.focus();
  try {
    const response = await fetch("/api/quiz", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: subject.name,
        topic: state.topics.find(topic =>
          topic.id === activeTopicId && topic.subject === subjectId && !topic.archived
        )?.title || "",
        notes: notes.map(note => ({ title: note.title, body: note.body.slice(0, 800) })),
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Groq couldn’t generate the quiz.");
    if (!Array.isArray(data.questions) || data.questions.length !== 5) {
      throw new Error("The generated quiz wasn’t complete. Try again.");
    }
    const questions = data.questions.map((item, index) => {
      const prompt = typeof item?.prompt === "string" ? item.prompt.trim() : "";
      const options = Array.isArray(item?.options) ? item.options.map(option => typeof option === "string" ? option.trim() : "") : [];
      const answer = item?.answer;
      const explanation = typeof item?.explanation === "string" ? item.explanation.trim() : "";
      if (!prompt || prompt.length > 320 || options.length !== 4 ||
          options.some(option => !option || option.length > 180) ||
          new Set(options.map(option => option.toLowerCase())).size !== 4 ||
          !Number.isInteger(answer) || answer < 0 || answer > 3 ||
          !explanation || explanation.length > 700) {
        throw new Error("The generated quiz wasn’t usable. Try again.");
      }
      return { id: `ai-${Date.now()}-${index}`, prompt, options, answer, explanation };
    });
    aiQuizDraft = {
      subjectId,
      questions
    };
    aiQuizStatusMessage = "";
  } catch (error) {
    console.error("Could not generate an AI quiz.", error);
    aiQuizStatusMessage = error instanceof TypeError ? "Couldn’t reach Groq. Check the connection and try again." : error.message;
    aiQuizStatusIsError = true;
    showToast(aiQuizStatusMessage);
  } finally {
    aiQuizLoadingSubjectId = "";
    renderLearning();
    if (aiQuizDraft) document.querySelector("#aiQuizReview input")?.focus();
    else if (aiQuizStatusIsError) document.querySelector("#aiQuizStatus")?.focus();
  }
}

function renderAiQuizReview() {
  const subject = subjectById(aiQuizDraft.subjectId);
  return `
    <div id="aiQuizReview">
      <p class="eyebrow">${escapeHtml(subject.name)} · AI quiz draft</p>
      <h2>Review and edit before starting</h2>
      <p class="ai-warning">AI can make mistakes. Check every question and answer against your notes. Nothing starts until you approve this draft.</p>
      ${aiQuizDraft.questions.map((item, questionIndex) => `
        <fieldset class="ai-quiz-edit-question">
          <legend>Question ${questionIndex + 1}</legend>
          <label>Question<textarea rows="2" maxlength="320" data-ai-quiz-field="prompt" data-ai-quiz-index="${questionIndex}">${escapeHtml(item.prompt)}</textarea></label>
          <div class="ai-quiz-options-edit">${item.options.map((option, optionIndex) => `
            <label>Option ${optionIndex + 1}<input type="text" maxlength="180" data-ai-quiz-field="option" data-ai-quiz-index="${questionIndex}" data-ai-quiz-option="${optionIndex}" value="${escapeHtml(option)}"></label>
            <label class="ai-answer-choice"><input type="radio" name="ai-answer-${questionIndex}" data-ai-quiz-answer="${questionIndex}" value="${optionIndex}" ${item.answer === optionIndex ? "checked" : ""}> Correct answer</label>
          `).join("")}</div>
          <label>Explanation<textarea rows="2" maxlength="700" data-ai-quiz-field="explanation" data-ai-quiz-index="${questionIndex}">${escapeHtml(item.explanation)}</textarea></label>
        </fieldset>`).join("")}
      ${aiQuizStatusMessage ? `<p class="ai-status ${aiQuizStatusIsError ? "error" : ""}" role="status">${escapeHtml(aiQuizStatusMessage)}</p>` : ""}
      <div class="material-review-actions">
        <button class="primary-button" type="button" data-action="approve-ai-quiz">Approve and start quiz</button>
        <button class="secondary-button" type="button" data-action="discard-ai-quiz">Discard draft</button>
      </div>
    </div>`;
}

function approveAiQuiz() {
  if (!aiQuizDraft) return;
  const questions = aiQuizDraft.questions;
  const valid = questions.length === 5 && questions.every(item =>
    item.prompt.trim() && item.prompt.length <= 320 &&
    item.options.length === 4 && item.options.every(option => option.trim() && option.length <= 180) &&
    new Set(item.options.map(option => option.trim().toLowerCase())).size === 4 &&
    Number.isInteger(item.answer) && item.answer >= 0 && item.answer <= 3 &&
    item.explanation.trim() && item.explanation.length <= 700
  );
  if (!valid) {
    aiQuizStatusMessage = "Check that every question has four distinct options, one answer and an explanation.";
    aiQuizStatusIsError = true;
    renderLearning();
    return;
  }
  const subjectId = aiQuizDraft.subjectId;
  const topicId = state.topics.some(topic => topic.id === activeTopicId && topic.subject === subjectId && !topic.archived)
    ? activeTopicId
    : "";
  quiz = {
    id: createRecordId(),
    subjectId,
    mode: "ai",
    questions,
    topicAssignments: questions.map(() => topicId),
    index: 0,
    answers: [],
    results: [],
    answered: false,
    finished: false,
    deadlineAt: null
  };
  aiQuizDraft = null;
  aiQuizStatusMessage = "";
  renderLearning();
}

function renderQuiz() {
  const subject = subjectById(quiz.subjectId);
  const modeName = quiz.mode === "hard" ? "Hard mode"
    : quiz.mode === "ai" ? "AI quiz"
      : "Practice";
  if (quiz.index >= quiz.questions.length) {
    const result = calculateQuizScore(quiz.questions, quiz.answers);
    const percent = result.percent;
    if (!quiz.finished) {
      const intervalDays = percent < 60 ? 1 : percent < 80 ? 3 : 7;
      const nextReview = new Date();
      nextReview.setDate(nextReview.getDate() + intervalDays);
      state.quizScores.push({
        subject: quiz.subjectId,
        score: percent,
        correct: result.correct,
        total: result.total,
        mode: quiz.mode,
        questionIds: quiz.questions.map(item => item.id),
        date: new Date().toISOString()
      });
      state.reviews = state.reviews.filter(item => item.subject !== quiz.subjectId || item.mode !== quiz.mode);
      state.reviews.push({ subject: quiz.subjectId, mode: quiz.mode, dueDate: localDateValue(nextReview), intervalDays, score: percent });
      quiz.finished = true;
      saveState();
    }
    return `
      <p class="eyebrow">${escapeHtml(subject.name)} · ${escapeHtml(modeName)} result</p>
      ${quiz.mode === "ai" ? '<p class="ai-warning">AI can make mistakes. Check explanations against your notes or syllabus.</p>' : ""}
      <h2>${result.correct} / ${result.total} correct · ${percent}%</h2>
      <p class="muted-copy">${percent >= 80 ? "Strong recall. Keep it up." : percent >= 60 ? "Good start. Revisit the questions you missed." : "Use the explanations to choose one topic to review next."}</p>
      <div class="quiz-result-review">${quiz.questions.map((item, index) => {
        const answer = quiz.answers[index];
        const response = Number.isInteger(answer) ? item.options[answer] : "No answer recorded";
        const correctAnswer = item.options[item.answer];
        const misconception = Number.isInteger(answer) ? item.misconceptions?.[answer] : "";
        return `<details><summary>${answer === item.answer ? "Correct" : "Review"} · ${escapeHtml(item.prompt)}</summary>
          <p class="quiz-answer-detail"><strong>Your answer:</strong> ${escapeHtml(response)} · <strong>Expected:</strong> ${escapeHtml(correctAnswer)}</p>
          ${misconception ? `<p class="quiz-misconception">Possible mix-up: ${escapeHtml(misconception)}</p>` : ""}
          <p>${escapeHtml(item.explanation)}</p></details>`;
      }).join("")}</div>
      <button class="primary-button" type="button" data-action="${quiz.mode === "ai" ? "generate-ai-quiz" : "generate-quiz"}" data-subject="${escapeHtml(subject.id)}" data-mode="${quiz.mode}">Try another set</button>
    `;
  }

  const item = quiz.questions[quiz.index];
  const topicOptions = state.topics.filter(topic => topic.subject === quiz.subjectId && !topic.archived);
  const topicPicker = topicOptions.length ? `<label class="quiz-topic-field">Topic for this question (optional)
    <select data-quiz-topic-index="${quiz.index}" ${quiz.answered ? "disabled" : ""}>
      <option value="">Not linked to a topic</option>
      ${topicOptions.map(topic => `<option value="${escapeHtml(topic.id)}" ${quiz.topicAssignments[quiz.index] === topic.id ? "selected" : ""}>${escapeHtml(topic.code ? `${topic.code} · ${topic.title}` : topic.title)}</option>`).join("")}
    </select>
  </label>` : "";
  const remaining = quiz.mode === "hard" ? Math.max(0, Math.ceil((quiz.deadlineAt - Date.now()) / 1000)) : null;
  const feedback = quiz.answered ? `
    <div class="quiz-feedback ${quiz.answers[quiz.index] === item.answer ? "correct" : "incorrect"}" role="status">
      <strong>${quiz.answers[quiz.index] === item.answer ? "That’s right." : "Not quite."}</strong>
      <p>${escapeHtml(item.explanation)}</p>
      ${Number.isInteger(quiz.answers[quiz.index]) && item.misconceptions?.[quiz.answers[quiz.index]] ? `<p class="quiz-misconception">Possible mix-up: ${escapeHtml(item.misconceptions[quiz.answers[quiz.index]])}</p>` : ""}
      <button class="primary-button" type="button" data-action="next-question">${quiz.index + 1 === quiz.questions.length ? "See result" : "Next question"}</button>
    </div>` : "";
  return `
    <p class="eyebrow">${escapeHtml(subject.name)} · ${escapeHtml(modeName)} · Question ${quiz.index + 1} of ${quiz.questions.length}</p>
    ${quiz.mode === "ai" ? '<p class="ai-warning">AI can make mistakes. Check this question against your notes.</p>' : ""}
    ${quiz.mode === "hard" && !quiz.answered ? `<p class="quiz-timer" id="quizTimer" aria-live="polite">${remaining} sec</p>` : ""}
    <h2 style="margin:4px 0 12px">${escapeHtml(item.prompt)}</h2>
    ${topicPicker}
    <div class="quiz-options">${item.options.map((option, index) => `
      <button class="quiz-option ${quiz.answered && index === item.answer ? "correct" : ""} ${quiz.answered && quiz.answers[quiz.index] === index && index !== item.answer ? "wrong" : ""}" type="button" data-quiz-answer="${index}" ${quiz.answered ? "disabled" : ""}>${escapeHtml(option)}</button>
    `).join("")}</div>
    ${feedback}
  `;
}

function answerQuiz(index) {
  if (quiz.answered) return;
  const item = quiz.questions[quiz.index];
  const answer = Number.isInteger(index) ? index : null;
  quiz.answered = true;
  quiz.answers[quiz.index] = answer;
  const selectedTopicId = quiz.topicAssignments[quiz.index] || "";
  quiz.results[quiz.index] = answer === null ? "unanswered" : answer === item.answer ? "correct" : "incorrect";
  state.questionAttempts.push({
    id: createRecordId(),
    quizId: quiz.id,
    questionId: item.id,
    subject: quiz.subjectId,
    topicId: selectedTopicId,
    outcome: quiz.results[quiz.index],
    response: answer === null ? "" : item.options[answer],
    correctAnswer: item.options[item.answer],
    misconception: answer === null ? "" : item.misconceptions?.[answer] || "",
    mode: quiz.mode,
    at: new Date().toISOString()
  });
  if (state.questionAttempts.length > 5000) state.questionAttempts.splice(0, state.questionAttempts.length - 5000);
  saveState();
  clearInterval(quizInterval);
  quizInterval = null;
  renderLearning();
}

function renderAssessmentTopicOptions(subjectId, selectedIds = []) {
  const selected = new Set(selectedIds);
  return state.topics.filter(topic => topic.subject === subjectId && !topic.archived)
    .map(topic => `<option value="${escapeHtml(topic.id)}" ${selected.has(topic.id) ? "selected" : ""}>${escapeHtml(topic.code ? `${topic.code} · ${topic.title}` : topic.title)}</option>`)
    .join("");
}

function updateAssessmentTopicOptions(subjectId) {
  const select = document.querySelector("#assessmentForm select[name='topicIds']");
  if (!select) return;
  select.innerHTML = renderAssessmentTopicOptions(subjectId);
}

function renderProgress() {
  const completed = state.tasks.filter(task => task.done).length;
  const average = state.quizScores.length
    ? Math.round(state.quizScores.reduce((sum, item) => sum + Number(item.score || 0), 0) / state.quizScores.length)
    : null;
  const totalMinutes = state.focusSessions.reduce((sum, session) => sum + Number(session.minutes || 0), 0);
  const initialAssessmentSubject = state.subjects.some(item => item.id === activeSubject)
    ? activeSubject
    : state.subjects[0]?.id || "";
  const todayKey = localDateValue(new Date());
  const todayMinutes = state.focusSessions.filter(session => session.date === todayKey)
    .reduce((sum, session) => sum + Number(session.minutes || 0), 0);
  const dailyActivity = Array.from({ length: 7 }, (_, offset) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - offset));
    const key = localDateValue(date);
    return {
      date,
      minutes: state.focusSessions.filter(session => session.date === key)
        .reduce((sum, session) => sum + Number(session.minutes || 0), 0)
    };
  });
  const habitAnalytics = calculateStudyHabitAnalytics(state);
  const maxBar = Math.max(...dailyActivity.map(item => item.minutes), 1);
  const subjectRows = state.subjects.map(subject => {
    const assessments = state.assessments.filter(item => item.subject === subject.id);
    const progress = calculateGradeProgress(assessments, Number(state.gradeTargets[subject.id] ?? 80));
    const quizzes = state.quizScores.filter(item => item.subject === subject.id);
    const quizAverage = quizzes.length
      ? quizzes.reduce((sum, item) => sum + Number(item.score || 0), 0) / quizzes.length
      : null;
    const legacy = state.grades[subject.id] === "" ? null : Number(state.grades[subject.id]);
    const current = progress.currentAverage ?? (Number.isFinite(legacy) ? legacy : null);
    const projected = progress.projectedPercent ?? current;
    const required = progress.requiredAverage;
    const needed = required === null
      ? progress.completedWeight >= 100 ? "All course weight marked" : "Add assessments to calculate"
      : required <= 0 ? "Target already reached"
        : progress.achievable ? `${required.toFixed(1)}% average needed`
          : "Target is not reachable with remaining weight";
    return `<tr>
      <th scope="row"><span class="grade-subject">${escapeHtml(subject.name)}</span><small>${quizAverage === null ? "No quiz results yet" : `${quizAverage.toFixed(0)}% quiz average`}</small></th>
      <td>${current === null ? "—" : `${current.toFixed(1)}%`}<small>${progress.currentAverage === null && current !== null ? "previous manual mark" : "assessed average"}</small></td>
      <td><label class="target-field"><span class="visually-hidden">Target percent for ${escapeHtml(subject.name)}</span><input type="number" min="0" max="100" step="1" value="${escapeHtml(state.gradeTargets[subject.id] ?? 80)}" data-target-grade="${subject.id}"><span>%</span></label></td>
      <td>${needed}${required !== null && required > 0 && required <= 100 ? `<small>Remaining course weight: ${progress.remainingWeight.toFixed(0)}%</small>` : ""}</td>
      <td>${projected === null ? "—" : `${projected.toFixed(1)}%`}<small>${projected === null ? "No marked work" : `Study Buddy estimate · ${gradeLabel(projected)}`}</small></td>
    </tr>`;
  }).join("");
  const assessmentRows = [...state.assessments]
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
    .map(item => {
      const covered = (item.topicIds || []).map(id => state.topics.find(topic => topic.id === id))
        .filter(topic => topic && !topic.archived);
      return `<tr>
        <td>${escapeHtml(item.name)}</td>
        <td>${escapeHtml(subjectById(item.subject).name)}</td>
        <td>${item.earnedMarks === null ? "Not marked" : `${item.earnedMarks} / ${item.maxMarks}`}</td>
        <td>${item.weight}%</td>
        <td>${covered.length ? escapeHtml(covered.map(topic => topic.title).join(", ")) : "—"}</td>
        <td><button class="text-button" type="button" data-action="edit-assessment" data-assessment-id="${escapeHtml(item.id)}">Edit</button><button class="text-button danger-text" type="button" data-action="delete-assessment" data-assessment-id="${escapeHtml(item.id)}">Delete</button></td>
      </tr>`;
    }).join("");
  const quizBars = habitAnalytics.quizAccuracy.slice(-8).map(item => {
    const mode = item.mode === "hard" ? "Hard mode"
      : item.mode === "ai" ? "AI quiz"
        : "Practice";
    return `<li class="quiz-trend-item ${item.mode === "hard" ? "hard" : item.mode === "ai" ? "ai" : ""}">
      <div class="quiz-trend-copy"><strong>${escapeHtml(subjectById(item.subject).name)}</strong><small>${escapeHtml(mode)} · ${formatTopicTimestamp(item.date)}</small></div>
      <div class="quiz-trend-track" aria-hidden="true"><span style="width:${item.accuracy}%"></span></div>
      <strong class="quiz-trend-value">${item.accuracy}%</strong>
    </li>`;
  }).join("");
  const subjectPerformance = state.subjects.map(subject => {
    const quizzes = state.quizScores.filter(item => item.subject === subject.id);
    const score = quizzes.length
      ? Math.round(quizzes.reduce((sum, item) => sum + Number(item.score || 0), 0) / quizzes.length)
      : null;
    const minutes = state.focusSessions.filter(item => item.subject === subject.id)
      .reduce((sum, session) => sum + Number(session.minutes || 0), 0);
    return { subject, score, minutes };
  });
  const weakSubjects = subjectPerformance.filter(item => item.score !== null && item.score < 70)
    .sort((a, b) => a.score - b.score).slice(0, 3);
  const hasRecentActivity = dailyActivity.some(item => item.minutes > 0);
  const topicStatuses = state.topics.filter(topic => !topic.archived)
    .map(topic => calculateTopicMastery(topic, state.questionAttempts));
  const dueTopics = topicStatuses.filter(item => item.status === "review" || item.status === "due").length;
  const steadyTopics = topicStatuses.filter(item => item.status === "steady").length;
  const unassessedTopics = topicStatuses.filter(item => item.status === "unassessed").length;
  const totalTimeText = totalMinutes < 1 ? formatFocusDuration(totalMinutes) : `${(totalMinutes / 60).toFixed(1)} h`;

  document.querySelector("#progressView").innerHTML = `
    <div class="progress-cards">
      <section class="card metric-card"><span>Tasks completed</span><strong>${completed}</strong></section>
      <section class="card metric-card"><span>Weekly consistency</span><strong>${habitAnalytics.activeDays} / 7 days</strong><small>${habitAnalytics.consistencyPercent}% of days with saved focus time</small></section>
      <section class="card metric-card"><span>Completed · overdue</span><strong>${habitAnalytics.tasks.completed} · ${habitAnalytics.tasks.overdue}</strong><small>Overdue means an open task due before today</small></section>
      <section class="card metric-card"><span>Average quiz score</span><strong>${average === null ? "—" : `${average}%`}</strong><small>${average === null ? "Complete a quiz to record a result" : "Across saved quiz attempts"}</small></section>
      <section class="card metric-card"><span>Total study time</span><strong>${totalTimeText}</strong><small>Tracked focus sessions</small></section>
      <section class="card metric-card"><span>Today’s goal</span><strong>${formatFocusDuration(todayMinutes)} / ${state.settings.dailyGoal} min</strong><small>Study time, not mastery</small></section>
      <section class="card metric-card topic-metric"><span>Topic recall</span><strong>${dueTopics} due</strong><small>${steadyTopics} steady · ${unassessedTopics} not assessed</small><button class="text-button" type="button" data-view="mastery">Open topic map</button></section>
    </div>
    <div class="page-grid" style="margin-top:16px">
      <section class="card card-pad">
        <div class="section-heading"><div><h2>Study activity</h2><p class="muted-copy">Tracked focus sessions · minutes per day</p></div></div>
        ${hasRecentActivity
          ? `<p class="chart-scale">Bars use a 0 to ${escapeHtml(formatFocusDuration(maxBar))} scale; labels show recorded time.</p>
            <ol class="activity-bars" aria-label="Daily focus time for the last seven days">${dailyActivity.map(item => `<li>
              <span class="activity-day">${item.date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>
              <span class="activity-track" aria-hidden="true"><span style="width:${Math.max(0, item.minutes / maxBar * 100)}%"></span></span>
              <strong>${escapeHtml(formatFocusDuration(item.minutes))}</strong>
            </li>`).join("")}</ol>`
          : `<div class="activity-empty"><p>${totalMinutes ? "No focus sessions in the last seven days." : "Start a focus session to see your study time here."}</p><button class="secondary-button" type="button" data-action="start-focus">Start a focus session</button></div>`}
      </section>
      <section class="card card-pad">
        <div class="section-heading"><div><h2>Quiz performance</h2><p class="muted-copy">Saved accuracy · latest eight attempts</p></div></div>
        ${quizBars
          ? `<ol class="quiz-trend" aria-label="Latest quiz scores">${quizBars}</ol>
            <div class="grade-legend"><span><i></i> Practice</span><span class="hard-legend"><i></i> Hard mode</span><span class="ai-legend"><i></i> AI quiz</span></div>`
          : `<div class="activity-empty"><p>Quiz scores appear here after you complete a practice round.</p><button class="secondary-button" type="button" data-view="learning">Start a quiz</button></div>`}
        <h3 class="subsection-title">Areas to revisit</h3>
        ${weakSubjects.length
          ? `<p class="muted-copy">Subject averages below 70%:</p><ul class="weak-subject-list">${weakSubjects.map(item => `<li><span>${escapeHtml(item.subject.name)}</span><strong>${item.score}%</strong></li>`).join("")}</ul>`
          : state.quizScores.length
            ? '<p class="muted-copy">No subject quiz averages below 70% yet.</p>'
            : '<p class="muted-copy">Quiz results will help surface subjects to revisit.</p>'}
        <h3 class="subsection-title">Subject study time</h3>
        <ul class="weak-subject-list">${subjectPerformance.map(item => `<li><span>${escapeHtml(item.subject.name)}</span><strong>${escapeHtml(formatFocusDuration(item.minutes))}</strong></li>`).join("")}</ul>
      </section>
    </div>
    <section class="card card-pad gradebook-card">
      <div class="section-heading"><div><h2>Grade tracker</h2><p class="muted-copy">Add assessment marks and their share of the course. Projections are estimates, not exam-board grades.</p></div></div>
      <div class="grade-table-wrap"><table class="grade-table">
        <thead><tr><th scope="col">Subject</th><th scope="col">Current average</th><th scope="col">Target</th><th scope="col">Needed on remaining work</th><th scope="col">Projected if current average continues</th></tr></thead>
        <tbody>${subjectRows}</tbody>
      </table></div>
      <div class="assessment-entry">
        <h3 class="subsection-title">Add an assessment</h3>
        <form id="assessmentForm" class="assessment-form">
          <label class="assessment-field">Assessment name
            <input name="name" type="text" maxlength="100" required placeholder="e.g. Biology topic test">
          </label>
          <label class="assessment-field">Subject
            <select name="subject" required>${state.subjects.map(item => `<option value="${item.id}" ${item.id === initialAssessmentSubject ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select>
          </label>
          <label class="assessment-field">Mark earned <span>optional until marked</span>
            <input name="earnedMarks" type="number" min="0" step="any" placeholder="e.g. 18">
          </label>
          <label class="assessment-field">Maximum marks
            <input name="maxMarks" type="number" min="0.01" step="any" required placeholder="e.g. 20">
          </label>
          <label class="assessment-field">Course weight
            <input name="weight" type="number" min="0.01" max="100" step="any" required placeholder="%">
          </label>
          <label class="assessment-field">Date <span>optional</span>
            <input name="date" type="date">
          </label>
          <label class="assessment-field assessment-topic-field">Topics covered <span>optional · overall marks are not split by topic</span>
            <select name="topicIds" multiple size="3" aria-describedby="assessmentTopicHelp">${renderAssessmentTopicOptions(initialAssessmentSubject)}</select>
            <small id="assessmentTopicHelp">This links the assessment to the revision plan. Its score will not be treated as an individual topic mark.</small>
          </label>
          <button class="primary-button" type="submit">Save assessment</button>
          <button class="secondary-button" type="button" data-action="cancel-assessment-edit" hidden>Cancel edit</button>
        </form>
      </div>
      <div class="assessment-list">
        <h3 class="subsection-title">Recorded assessments</h3>
        <div class="grade-table-wrap"><table class="grade-table assessment-table">
          <thead><tr><th scope="col">Assessment</th><th scope="col">Subject</th><th scope="col">Mark</th><th scope="col">Weight</th><th scope="col">Topics covered</th><th scope="col">Actions</th></tr></thead>
          <tbody>${assessmentRows || '<tr><td colspan="6" class="muted-copy">No assessments recorded yet.</td></tr>'}</tbody>
        </table></div>
      </div>
    </section>
  `;
}

function renderStakeholder() {
  const today = localDateValue(new Date());
  const analytics = calculateStudyHabitAnalytics(state);
  const completedTasks = state.tasks.filter(task => task.done).slice(-8).reverse();
  const upcoming = [
    ...state.tasks.filter(task => !task.done && task.type === "Exam" && task.dueDate >= today)
      .map(task => ({ name: task.title, subject: task.subject, date: task.dueDate, type: "Exam task" })),
    ...state.assessments.filter(item => item.date && item.date >= today)
      .map(item => ({ name: item.name, subject: item.subject, date: item.date, type: "Assessment" }))
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  const quizTrend = analytics.quizAccuracy.slice(-8).map(item => `
    <li class="quiz-trend-item ${item.mode === "hard" ? "hard" : item.mode === "ai" ? "ai" : ""}">
      <div class="quiz-trend-copy"><strong>${escapeHtml(subjectById(item.subject).name)}</strong><small>${escapeHtml(item.mode)} · ${formatTopicTimestamp(item.date)}</small></div>
      <div class="quiz-trend-track" aria-hidden="true"><span style="width:${item.accuracy}%"></span></div>
      <strong class="quiz-trend-value">${item.accuracy}%</strong>
    </li>`).join("");
  const subjectNeeds = state.subjects.map(subject => {
    const scores = state.quizScores.filter(item => item.subject === subject.id).map(item => Number(item.score));
    const averageScore = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : null;
    const reviewTopics = state.topics.filter(topic => topic.subject === subject.id && !topic.archived)
      .map(topic => calculateTopicMastery(topic, state.questionAttempts))
      .filter(item => item.status === "review" || item.status === "due").length;
    return { subject, averageScore, reviewTopics };
  }).filter(item => (item.averageScore !== null && item.averageScore < 70) || item.reviewTopics > 0);
  const totalWeeklyMinutes = analytics.week.reduce((sum, day) => sum + day.minutes, 0);
  const subjectTime = analytics.subjectMinutes.map(item => ({
    subject: subjectById(item.subject),
    minutes: item.minutes
  }));
  document.querySelector("#stakeholderView").innerHTML = `
    <div class="stakeholder-heading">
      <div><span class="eyebrow">Saved student data</span><h2>Stakeholder view</h2>
        <p class="muted-copy">A snapshot of this browser’s saved study information.</p></div>
      <button class="primary-button" type="button" data-view="dashboard">Return to student view</button>
    </div>
    <section class="card stakeholder-notice"><strong>Study overview</strong><span>Metrics are calculated only from records saved on this device.</span></section>
    <div class="progress-cards stakeholder-metrics">
      <section class="card metric-card"><span>Completed work</span><strong>${analytics.tasks.completed}</strong><small>Tasks currently marked complete</small></section>
      <section class="card metric-card"><span>Overdue work</span><strong>${analytics.tasks.overdue}</strong><small>Open tasks with a due date before today</small></section>
      <section class="card metric-card"><span>Focus this week</span><strong>${escapeHtml(formatFocusDuration(totalWeeklyMinutes))}</strong><small>${analytics.activeDays} active day${analytics.activeDays === 1 ? "" : "s"} of 7</small></section>
      <section class="card metric-card"><span>Quiz attempts</span><strong>${state.quizScores.length}</strong><small>Saved accuracy results available</small></section>
    </div>
    <div class="page-grid stakeholder-grid">
      <section class="card card-pad">
        <div class="section-heading"><div><h2>Upcoming assessments</h2><p class="muted-copy">From saved assessment records and exam tasks</p></div></div>
        ${upcoming.length ? `<ul class="stakeholder-list">${upcoming.map(item => `<li><div><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(subjectById(item.subject).name)} · ${escapeHtml(item.type)}</small></div><time datetime="${escapeHtml(item.date)}">${formatDate(item.date)}</time></li>`).join("")}</ul>` : '<p class="muted-copy">No future assessments or exam tasks are recorded.</p>'}
      </section>
      <section class="card card-pad">
        <div class="section-heading"><div><h2>Quiz accuracy trend</h2><p class="muted-copy">Saved results only · latest eight attempts</p></div></div>
        ${quizTrend ? `<ol class="quiz-trend">${quizTrend}</ol>` : '<p class="muted-copy">No quiz results have been saved yet.</p>'}
      </section>
      <section class="card card-pad">
        <div class="section-heading"><div><h2>Subject study time</h2><p class="muted-copy">Recorded focus sessions · all time</p></div></div>
        <ul class="weak-subject-list">${subjectTime.map(item => `<li><span>${escapeHtml(item.subject.name)}</span><strong>${escapeHtml(formatFocusDuration(item.minutes))}</strong></li>`).join("")}</ul>
      </section>
      <section class="card card-pad">
        <div class="section-heading"><div><h2>Subjects to revisit</h2><p class="muted-copy">Based on saved quiz averages and topic checks</p></div></div>
        ${subjectNeeds.length ? `<ul class="stakeholder-list">${subjectNeeds.map(item => `<li><div><strong>${escapeHtml(item.subject.name)}</strong><small>${item.averageScore === null ? "No quiz average" : `${item.averageScore}% quiz average`}${item.reviewTopics ? ` · ${item.reviewTopics} topic check${item.reviewTopics === 1 ? "" : "s"} due` : ""}</small></div><span>${item.averageScore !== null && item.averageScore < 70 ? "Review" : "Check due"}</span></li>`).join("")}</ul>` : '<p class="muted-copy">No low quiz averages or due topic checks are recorded.</p>'}
      </section>
      <section class="card card-pad stakeholder-completed">
        <div class="section-heading"><div><h2>Completed work</h2><p class="muted-copy">Tasks currently marked complete</p></div></div>
        ${completedTasks.length ? `<ul class="stakeholder-list">${completedTasks.map(task => `<li><div><strong>${escapeHtml(task.title)}</strong><small>${escapeHtml(subjectById(task.subject).name)} · ${escapeHtml(task.type)}</small></div><span>Complete</span></li>`).join("")}</ul>` : '<p class="muted-copy">No completed tasks are recorded yet.</p>'}
      </section>
    </div>
  `;
}

function resetAssessmentForm() {
  const form = document.querySelector("#assessmentForm");
  if (!form) return;
  form.reset();
  updateAssessmentTopicOptions(form.elements.subject.value);
  delete form.dataset.assessmentId;
  form.querySelector("button[type='submit']").textContent = "Save assessment";
  form.querySelector("[data-action='cancel-assessment-edit']").hidden = true;
}

function editAssessment(assessmentId) {
  const item = state.assessments.find(assessment => assessment.id === assessmentId);
  const form = document.querySelector("#assessmentForm");
  if (!item || !form) return;
  form.dataset.assessmentId = item.id;
  form.elements.name.value = item.name;
  form.elements.subject.value = item.subject;
  updateAssessmentTopicOptions(item.subject);
  [...form.elements.topicIds.options].forEach(option => {
    option.selected = item.topicIds?.includes(option.value) || false;
  });
  form.elements.earnedMarks.value = item.earnedMarks ?? "";
  form.elements.maxMarks.value = String(item.maxMarks);
  form.elements.weight.value = String(item.weight);
  form.elements.date.value = item.date || "";
  form.querySelector("button[type='submit']").textContent = "Update assessment";
  form.querySelector("[data-action='cancel-assessment-edit']").hidden = false;
  form.scrollIntoView({ behavior: "smooth", block: "center" });
  form.elements.name.focus();
}

function saveAssessment(form) {
  const values = new FormData(form);
  const name = String(values.get("name") || "").trim();
  const subject = String(values.get("subject") || "");
  const maxMarks = Number(values.get("maxMarks"));
  const weight = Number(values.get("weight"));
  const rawEarned = String(values.get("earnedMarks") || "").trim();
  const earnedMarks = rawEarned === "" ? null : Number(rawEarned);
  const topicIds = [...new Set(values.getAll("topicIds").map(String))];
  const id = form.dataset.assessmentId || "";
  if (!name || !state.subjects.some(item => item.id === subject) ||
      !Number.isFinite(maxMarks) || maxMarks <= 0 ||
      !Number.isFinite(weight) || weight <= 0 || weight > 100 ||
      (earnedMarks !== null && (!Number.isFinite(earnedMarks) || earnedMarks < 0 || earnedMarks > maxMarks))) {
    showToast("Check the assessment name, subject, marks and weight.");
    return;
  }
  if (topicIds.some(topicId => !state.topics.some(topic =>
    topic.id === topicId && topic.subject === subject && !topic.archived
  ))) {
    showToast("Choose only active topics from the selected subject.");
    return;
  }
  const assignedWeight = state.assessments
    .filter(item => item.subject === subject && item.id !== id)
    .reduce((sum, item) => sum + Number(item.weight || 0), 0);
  if (assignedWeight + weight > 100 + 1e-8) {
    showToast(`Assessment weights for ${subjectById(subject).name} can’t exceed 100%.`);
    return;
  }
  const assessment = {
    id: id || (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
    name: name.slice(0, 100),
    subject,
    earnedMarks,
    maxMarks,
    weight,
    date: String(values.get("date") || ""),
    topicIds
  };
  if (id) {
    const index = state.assessments.findIndex(item => item.id === id);
    if (index < 0) {
      showToast("That assessment no longer exists.");
      resetAssessmentForm();
      return;
    }
    state.assessments[index] = assessment;
  } else {
    state.assessments.push(assessment);
  }
  saveState();
  renderProgress();
  showToast(id ? "Assessment updated" : "Assessment saved");
}

function renderSettings() {
  document.querySelector("#settingsView").innerHTML = `
    <section class="card settings-card">
      <div class="section-heading"><div><span class="eyebrow">Make it yours</span><h2>Choose your study space</h2></div></div>
      <p class="muted-copy theme-intro">Pick a look that feels right. Each theme uses a real photo and changes the colours and type across the app.</p>
      <div class="theme-gallery" role="group" aria-label="Study space themes">
        ${themes.map(theme => `
          <article class="theme-card-wrap">
            <button class="theme-card toggle-squash ${state.settings.visualTheme === theme.id ? "active" : ""}" type="button" data-theme-choice="${theme.id}" aria-pressed="${state.settings.visualTheme === theme.id}">
              <span class="theme-preview" data-preview-theme="${theme.id}">
                <img class="theme-preview-image" src="${theme.image}" alt="" loading="lazy" decoding="async">
                <span class="theme-preview-brand"><svg class="icon" aria-hidden="true"><use href="./assets/lucide-sprite.svg#book-open"></use></svg> Study Buddy</span>
                <span class="theme-preview-window"><i></i><i></i><i></i></span>
                <span class="theme-preview-selected">selected</span>
              </span>
              <span class="theme-card-copy"><strong>${theme.name}</strong><small>${theme.description}</small></span>
            </button>
          </article>`).join("")}
      </div>
      <p class="theme-storage-note">Your choice is saved on this device. Theme photos are available offline.</p>
      <div class="privacy-profile-note">
        <strong>Private study profile</strong>
        <p>Your workspace stays on this device and is never sent to Groq unless you use a Groq-powered feature.</p>
      </div>
      <div class="settings-fields">
        <label>Writing feel
          <select id="fontChoice">
            <option value="humanist" ${state.settings.font === "humanist" ? "selected" : ""}>Friendly and rounded</option>
            <option value="classic" ${state.settings.font === "classic" ? "selected" : ""}>Clear and classic</option>
            <option value="compact" ${state.settings.font === "compact" ? "selected" : ""}>Clean and compact</option>
          </select>
        </label>
        <label>Daily study goal
          <select id="dailyGoal">
            ${[30, 60, 90, 120].map(minutes => `<option value="${minutes}" ${state.settings.dailyGoal === minutes ? "selected" : ""}>${minutes} minutes</option>`).join("")}
          </select>
        </label>
        <label>Focus session length
          <select id="sessionMinutes">
            ${[15, 25, 40, 60].map(minutes => `<option value="${minutes}" ${state.settings.sessionMinutes === minutes ? "selected" : ""}>${minutes} minutes</option>`).join("")}
          </select>
        </label>
        <label>Text size
          <select id="textSize">
            <option value="normal" ${!state.settings.largeText ? "selected" : ""}>Normal</option>
            <option value="large" ${state.settings.largeText ? "selected" : ""}>Large</option>
          </select>
        </label>
        <label>O Level exam date
          <input id="examDate" type="date" value="${escapeHtml(state.examDate)}">
        </label>
        <label>Bedtime reminder
          <input id="bedtime" type="time" value="${escapeHtml(state.settings.bedtime)}">
        </label>
      </div>
      <div class="settings-grid">
        <div class="setting-row">
          <div><strong>Eye-safe mode</strong><small>Warm, softer colours</small></div>
          <label class="switch toggle-squash"><input id="eyeSafe" type="checkbox" aria-label="Eye-safe mode" ${state.settings.eyeSafe ? "checked" : ""}><span></span></label>
        </div>
        <div class="setting-row">
          <div><strong>Sleep mode</strong><small>Dim and calm at bedtime</small></div>
          <label class="switch toggle-squash"><input id="sleepMode" type="checkbox" aria-label="Sleep mode" ${state.settings.sleepMode ? "checked" : ""}><span></span></label>
        </div>
        <div class="setting-row">
          <div><strong>High contrast</strong><small>Stronger text and control contrast</small></div>
          <label class="switch toggle-squash"><input id="highContrast" type="checkbox" aria-label="High contrast mode" ${state.settings.highContrast ? "checked" : ""}><span></span></label>
        </div>
        <div class="setting-row">
          <div><strong>Quiet hours</strong><small>Study Buddy won’t nudge you then</small></div>
          <label class="switch toggle-squash"><input id="quietHours" type="checkbox" aria-label="Quiet hours" ${state.settings.quietHours ? "checked" : ""}><span></span></label>
        </div>
      </div>
      <div class="data-tools reminder-tools">
        <h3>Deadline reminders</h3>
        <p>Optional browser notifications for tasks due in the next day. They work while Study Buddy is open. Quiet hours run from bedtime until 7 am.</p>
        <button class="secondary-button" type="button" data-action="enable-reminders">
          ${state.settings.remindersEnabled ? "Manage browser permission" : "Enable browser reminders"}
        </button>
      </div>
      <div class="data-tools">
        <h3>Your data stays yours</h3>
        <p>Saved on this device. Export a backup before moving browsers or devices. No account sync is set up.</p>
        <div class="data-actions">
          <button class="secondary-button" type="button" data-action="export-json">Download backup</button>
          <button class="secondary-button" type="button" data-action="export-csv">Export tasks as CSV</button>
          <button class="secondary-button" type="button" data-action="export-ics">Export calendar</button>
          <button class="secondary-button" type="button" data-action="import-file">Import file</button>
          <button class="danger-button" type="button" data-action="delete-data">Delete my data</button>
        </div>
        <small>Import supports Study Buddy JSON backups, task CSV, calendar files (.ics) and plain text. PDF extraction isn’t included yet.</small>
      </div>
      <button class="primary-button" type="button" data-action="save-settings">Save preferences</button>
    </section>
  `;
  document.querySelectorAll(".theme-preview-image").forEach(image => {
    image.addEventListener("error", () => {
      image.hidden = true;
      image.closest(".theme-preview").classList.add("image-unavailable");
    }, { once: true });
  });
  updateProfile();
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvEscape(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function csvParse(text) {
  const rows = [];
  let row = [];
  let value = "";
  let inQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"' && inQuotes && text[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }
  if (inQuotes) throw new Error("The CSV has an unfinished quoted field.");
  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }
  return rows;
}

function exportJson() {
  downloadFile("study-buddy-backup.json", JSON.stringify({
    format: "study-buddy-export-v1",
    exportedAt: new Date().toISOString(),
    state
  }, null, 2), "application/json");
}

function exportCsv() {
  const header = ["id", "title", "subject", "dueDate", "dueTime", "type", "duration", "importance", "done"];
  const rows = state.tasks.map(task => header.map(key => csvEscape(key === "subject" ? subjectById(task[key]).name : task[key])).join(","));
  downloadFile("study-buddy-tasks.csv", [header.join(","), ...rows].join("\r\n"), "text/csv;charset=utf-8");
}

function exportCalendar() {
  const escapeIcs = value => String(value || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const events = state.tasks.filter(task => task.dueDate).map(task => {
    const date = task.dueDate.replace(/-/g, "");
    const start = task.dueTime ? `DTSTART:${date}T${task.dueTime.replace(":", "")}00` : `DTSTART;VALUE=DATE:${date}`;
    return `BEGIN:VEVENT\r\nUID:${escapeIcs(task.id)}@studybuddy.local\r\n${start}\r\nSUMMARY:${escapeIcs(task.title)}\r\nDESCRIPTION:${escapeIcs(`${subjectById(task.subject).name} · ${task.type}`)}\r\nSTATUS:${task.done ? "COMPLETED" : "CONFIRMED"}\r\nEND:VEVENT`;
  });
  downloadFile("study-buddy-calendar.ics", `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Study Buddy//O Level Planner//EN\r\n${events.join("\r\n")}\r\nEND:VCALENDAR\r\n`, "text/calendar;charset=utf-8");
}

function createImportedTask(title, subject, dueDate, type = "Homework", source = "file import") {
  if (!title || (subject && !state.subjects.some(item => item.id === subject))) return null;
  const validTypes = ["Homework", "Revision", "Past paper", "Exam"];
  const validDate = typeof dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) &&
    !Number.isNaN(new Date(`${dueDate}T12:00:00`).getTime()) &&
    localDateValue(new Date(`${dueDate}T12:00:00`)) === dueDate;
  if (!validTypes.includes(type)) type = "Homework";
  return {
    id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title: title.slice(0, 180),
    subject,
    dueDate: validDate ? dueDate : "",
    dueTime: "",
    type,
    duration: 25,
    importance: type === "Exam" ? 3 : 1,
    fixedDeadline: type === "Exam" || type === "Homework",
    done: false,
    source,
    createdAt: new Date().toISOString()
  };
}

function sanitizeBackupState(rawState) {
  const validTypes = ["Homework", "Revision", "Past paper", "Exam"];
  const subjects = normalizeSubjects(rawState.subjects);
  const validIds = new Set(subjects.map(item => item.id));
  const topics = normalizeTopics(rawState.topics, validIds);
  const topicSubjects = new Map(topics.map(topic => [topic.id, topic.subject]));
  const validSubject = value => validIds.has(value);
  const validDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(new Date(`${value}T12:00:00`).getTime()) &&
    localDateValue(new Date(`${value}T12:00:00`)) === value;
  const tasks = rawState.tasks.slice(0, 2000).filter(task => task && typeof task.title === "string" && task.title.trim()).map(task => {
    const type = validTypes.includes(task.type) ? task.type : "Homework";
    return {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      title: task.title.trim().slice(0, 180),
      subject: validSubject(task.subject) ? task.subject : "",
      dueDate: validDate(task.dueDate) ? task.dueDate : "",
      dueTime: typeof task.dueTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(task.dueTime) ? task.dueTime : "",
      type,
      duration: [15, 25, 40, 60, 90].includes(Number(task.duration)) ? Number(task.duration) : 25,
      importance: Math.min(3, Math.max(1, Number(task.importance) || 1)),
      fixedDeadline: type === "Exam" || type === "Homework",
      done: Boolean(task.done),
      source: typeof task.source === "string" ? task.source.slice(0, 100) : "backup import",
      createdAt: typeof task.createdAt === "string" ? task.createdAt : new Date().toISOString()
    };
  });
  const notes = (Array.isArray(rawState.notes) ? rawState.notes : []).slice(0, 500)
    .filter(note => note && typeof note.title === "string" && typeof note.body === "string")
    .map(note => ({
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      title: note.title.slice(0, 120),
      subject: validSubject(note.subject) ? note.subject : "",
      body: note.body.slice(0, 20000),
      createdAt: typeof note.createdAt === "string" ? note.createdAt : new Date().toISOString()
    }));
  const grades = Object.fromEntries(subjects.map(subject => {
    const value = Number(rawState.grades?.[subject.id]);
    return [subject.id, Number.isFinite(value) && value >= 0 && value <= 100 ? String(value) : ""];
  }));
  const gradeTargets = Object.fromEntries(subjects.map(subject => {
    const target = Number(rawState.gradeTargets?.[subject.id]);
    return [subject.id, Number.isFinite(target) ? Math.min(100, Math.max(0, target)) : 80];
  }));
  const settings = rawState.settings && typeof rawState.settings === "object" ? rawState.settings : {};
  const assessments = normalizeAssessments(rawState.assessments, validIds).map(assessment => ({
    ...assessment,
    topicIds: assessment.topicIds.filter(topicId => topicSubjects.get(topicId) === assessment.subject)
  }));
  const focusSessions = Array.isArray(rawState.focusSessions) ? rawState.focusSessions.filter(session =>
    session && Number.isFinite(Number(session.minutes)) && Number(session.minutes) > 0 && Number(session.minutes) <= 600 &&
    validDate(session.date) && (!session.subject || validSubject(session.subject))
  ).slice(0, 1000).map(session => ({
    ...session,
    topicId: topicSubjects.get(session.topicId) === session.subject ? session.topicId : ""
  })) : [];
  return {
    ...defaultState,
    subjects,
    tasks,
    notes,
    studyMaterials: normalizeStudyMaterials(rawState.studyMaterials, validIds),
    profileName: typeof rawState.profileName === "string" ? rawState.profileName.slice(0, 30) : "Student",
    profileImage: typeof rawState.profileImage === "string" && /^data:image\/(?:jpeg|png|webp);base64,/i.test(rawState.profileImage)
      ? rawState.profileImage.slice(0, 700000)
      : "",
    profileGender: ["Female", "Male", "Non-binary", "Prefer not to say"].includes(rawState.profileGender) ? rawState.profileGender : "",
    profileAge: typeof rawState.profileAge === "string" && /^\d{1,2}$/.test(rawState.profileAge.trim()) &&
      Number(rawState.profileAge) >= 10 && Number(rawState.profileAge) <= 99
      ? rawState.profileAge.trim()
      : "",
    profileGrade: typeof rawState.profileGrade === "string" ? rawState.profileGrade.trim().slice(0, 30) : "Grade 10",
    profileLearningNeeds: typeof rawState.profileLearningNeeds === "string" ? rawState.profileLearningNeeds.trim().slice(0, 500) : "",
    grades,
    gradeTargets,
    assessments,
    quizScores: normalizeQuizScores(rawState.quizScores, validIds),
    topics,
    questionAttempts: normalizeQuestionAttempts(rawState.questionAttempts, validIds, topics),
    focusSessions,
    reviews: Array.isArray(rawState.reviews) ? rawState.reviews.filter(item =>
      item && validSubject(item.subject) && validDate(item.dueDate)
    ).map(item => ({ ...item, mode: ["hard", "ai"].includes(item.mode) ? item.mode : "practice" })).slice(0, 100) : [],
    examDate: validDate(rawState.examDate) ? rawState.examDate : "",
    onboardingDismissed: Boolean(rawState.onboardingDismissed),
    settings: normalizeSettings(settings)
  };
}

async function importFile(file) {
  const text = await file.text();
  const extension = file.name.split(".").pop().toLowerCase();
  let importedTasks = [];
  if (extension === "json") {
    const backup = JSON.parse(text);
    if (backup.format !== "study-buddy-export-v1" || !backup.state || !Array.isArray(backup.state.tasks)) {
      throw new Error("That JSON file isn’t a Study Buddy backup.");
    }
    state = sanitizeBackupState(backup.state);
    saveState();
    return state.tasks.length;
  }
  if (extension === "txt") {
    importedTasks = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
      const parsed = parseCapture(line);
      return createImportedTask(parsed.title, parsed.subject, parsed.dueDate, parsed.type, "text import");
    }).filter(Boolean);
  } else if (extension === "csv") {
    const rows = csvParse(text).filter(row => row.some(value => value.trim()));
    if (rows.length < 2) throw new Error("The CSV needs a header row and at least one task.");
    const header = rows[0].map(value => value.trim().toLowerCase());
    const column = name => header.indexOf(name);
    const titleIndex = column("title");
    if (titleIndex < 0) throw new Error("The CSV needs a title column.");
    importedTasks = rows.slice(1).map(row => {
      const subjectText = row[column("subject")] || "";
      const subject = state.subjects.find(item => item.id === subjectText || item.name.toLowerCase() === subjectText.toLowerCase())?.id || "";
      const item = createImportedTask(row[titleIndex], subject, row[column("duedate")] || "", row[column("type")] || "Homework", "CSV import");
      if (item) {
        item.done = (row[column("done")] || "").toLowerCase() === "true";
        const duration = Number(row[column("duration")]);
        item.duration = [15, 25, 40, 60, 90].includes(duration) ? duration : 25;
      }
      return item;
    }).filter(Boolean);
  } else if (extension === "ics") {
    const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
    let event = null;
    for (const line of lines) {
      if (line === "BEGIN:VEVENT") event = {};
      else if (line === "END:VEVENT" && event) {
        const title = (event.SUMMARY || "Imported calendar event").replace(/\\([,;\\])/g, "$1").replace(/\\n/gi, " ");
        const parsed = parseCapture(title);
        const task = createImportedTask(parsed.title, parsed.subject, event.DATE || "", /\b(test|exam)\b/i.test(title) ? "Exam" : "Homework", "calendar import");
        if (task) importedTasks.push(task);
        event = null;
      } else if (event) {
        const summary = line.match(/^SUMMARY(?:;[^:]*)?:(.*)$/i);
        const date = line.match(/^DTSTART(?:;VALUE=DATE)?:([0-9]{8})/i);
        if (summary) event.SUMMARY = summary[1];
        if (date) event.DATE = `${date[1].slice(0, 4)}-${date[1].slice(4, 6)}-${date[1].slice(6, 8)}`;
      }
    }
  } else {
    throw new Error("Choose a Study Buddy JSON backup, CSV, .ics calendar or plain text file.");
  }
  if (!importedTasks.length) throw new Error("No usable tasks were found in that file.");
  state.tasks.push(...importedTasks);
  saveState();
  updateTaskCount();
  return importedTasks.length;
}

function updateNavPill() {
  const navigation = document.querySelector(".main-nav");
  const activeItem = navigation?.querySelector(".nav-item.active");
  if (!navigation) return;
  if (!activeItem) {
    navigation.style.setProperty("--nav-pill-height", "0px");
    return;
  }
  navigation.style.setProperty("--nav-pill-y", `${activeItem.offsetTop}px`);
  navigation.style.setProperty("--nav-pill-height", `${activeItem.offsetHeight}px`);
}

function setMobileMenuOpen(isOpen) {
  const sidebar = document.querySelector(".sidebar");
  const menuButton = document.querySelector(".mobile-menu");
  if (isOpen) {
    const origin = menuButton.getBoundingClientRect();
    sidebar.style.setProperty("--menu-origin-x", `${origin.left + origin.width / 2}px`);
    sidebar.style.setProperty("--menu-origin-y", `${origin.top + origin.height / 2}px`);
  }
  sidebar.classList.toggle("open", isOpen);
  menuButton.setAttribute("aria-expanded", String(isOpen));
  menuButton.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
}

function openView(view) {
  const views = ["dashboard", "planner", "subjects", "work", "learning", "mastery", "notes", "progress", "stakeholder", "settings"];
  if (!views.includes(view)) view = "dashboard";
  if (view !== "learning" && quiz?.mode === "hard" && !quiz.answered && !quiz.finished && quiz.deadlineAt !== null) {
    quiz.remainingMs = Math.max(0, quiz.deadlineAt - Date.now());
    quiz.deadlineAt = null;
    clearInterval(quizInterval);
    quizInterval = null;
  }
  if (view === "learning" && !activeSubject) activeSubject = state.subjects[0]?.id || "";
  document.querySelectorAll(".view").forEach(element => element.classList.remove("active"));
  document.querySelector(`#${view}View`).classList.add("active");
  document.querySelectorAll(".nav-item").forEach(item => {
    const isActive = item.dataset.view === view;
    item.classList.toggle("active", isActive);
    if (isActive) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  updateNavPill();
  setMobileMenuOpen(false);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const name = state.profileName || "Student";
  const titles = {
    dashboard: `${greeting}, ${name}`,
    planner: "AI Study Planner",
    subjects: "My Subjects",
    work: "My Work",
    learning: "My Learning",
    mastery: "Topic Mastery",
    notes: "My Notes",
    progress: "My Progress",
    stakeholder: "Stakeholder View",
    settings: "Settings"
  };
  document.querySelector("#pageTitle").textContent = titles[view];

  if (view === "dashboard") renderDashboard();
  if (view === "planner") renderStudyPlanner();
  if (view === "subjects") renderSubjects();
  if (view === "work") renderWork();
  if (view === "learning") renderLearning();
  if (view === "mastery") renderMastery();
  if (view === "notes") renderNotes();
  if (view === "progress") renderProgress();
  if (view === "stakeholder") renderStakeholder();
  if (view === "settings") renderSettings();
  window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function updateTaskCount() {
  document.querySelector("#workCount").textContent = state.tasks.filter(task => !task.done && !isStaleTask(task)).length;
}

function openModal(backdropSelector, focusSelector) {
  const backdrop = document.querySelector(backdropSelector);
  dialogReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  backdrop.hidden = false;
  backdrop.querySelector(focusSelector)?.focus();
}

function restoreDialogFocus() {
  const target = dialogReturnFocus;
  dialogReturnFocus = null;
  if (target?.isConnected) target.focus();
  else document.querySelector("#pageTitle")?.focus();
}

function closeModal(backdropSelector, restoreFocus = true) {
  document.querySelector(backdropSelector).hidden = true;
  if (restoreFocus) restoreDialogFocus();
}

function openTaskModal() {
  editingTaskId = null;
  const subjectSelect = document.querySelector("#taskSubject");
  subjectSelect.innerHTML = `<option value="">Unsorted / add later</option>${state.subjects.map(subject => `<option value="${subject.id}">${escapeHtml(subject.name)}</option>`).join("")}`;
  const form = document.querySelector("#taskForm");
  form.reset();
  form.elements.subject.value = activeSubject;
  document.querySelector("#capturePreview").textContent = "Subject and date are picked up when they’re clear. You can change them below.";
  document.querySelector("#modalTitle").textContent = "Quick capture";
  openModal("#modalBackdrop", "#captureText");
}

function openEditTask(taskId) {
  const task = state.tasks.find(item => String(item.id) === String(taskId));
  if (!task) return;
  editingTaskId = task.id;
  const form = document.querySelector("#taskForm");
  form.reset();
  document.querySelector("#taskSubject").innerHTML = `<option value="">Unsorted / add later</option>${state.subjects.map(subject => `<option value="${subject.id}">${escapeHtml(subject.name)}</option>`).join("")}`;
  form.elements.title.value = task.title;
  form.elements.subject.value = task.subject;
  form.elements.type.value = task.type;
  form.elements.dueDate.value = task.dueDate || "";
  form.elements.dueTime.value = task.dueTime || "";
  form.elements.duration.value = String(task.duration || 25);
  form.elements.importance.value = String(task.importance || 1);
  document.querySelector("#capturePreview").textContent = "Change the details you need. The original task will be updated.";
  document.querySelector("#modalTitle").textContent = "Edit task";
  openModal("#modalBackdrop", "#captureText");
}

function closeTaskModal(restoreFocus = true) {
  closeModal("#modalBackdrop", restoreFocus);
  document.querySelector("#taskForm").reset();
  editingTaskId = null;
}

function openNoteModal() {
  const subjectSelect = document.querySelector("#noteSubject");
  const selectedSubject = activeSubject || state.subjects[0]?.id || "";
  subjectSelect.innerHTML = `<option value="">Unsorted / add later</option>${state.subjects.map(subject => `<option value="${subject.id}" ${subject.id === selectedSubject ? "selected" : ""}>${escapeHtml(subject.name)}</option>`).join("")}`;
  openModal("#noteModalBackdrop", '#noteForm [name="title"]');
}

function closeNoteModal(restoreFocus = true) {
  closeModal("#noteModalBackdrop", restoreFocus);
  document.querySelector("#noteForm").reset();
}

function openSubjectModal(subjectId = "") {
  const form = document.querySelector("#subjectForm");
  const subject = state.subjects.find(item => item.id === subjectId);
  form.reset();
  form.elements.id.value = subject?.id || "";
  form.elements.name.value = subject?.name || "";
  form.elements.short.value = subject?.short || "";
  form.elements.color.value = subject?.color || "#58745d";
  document.querySelector("#subjectModalTitle").textContent = subject ? "Edit subject" : "Add a subject";
  openModal("#subjectModalBackdrop", '[name="name"]');
}

function closeSubjectModal(restoreFocus = true) {
  closeModal("#subjectModalBackdrop", restoreFocus);
  document.querySelector("#subjectForm").reset();
}

function softenHexColor(hex) {
  const channels = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!channels) return "#e4ede3";
  const mixed = channels.slice(1).map(channel =>
    Math.round(Number.parseInt(channel, 16) * 0.18 + 255 * 0.82)
      .toString(16).padStart(2, "0")
  );
  return `#${mixed.join("")}`;
}

function saveSubject(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const id = form.elements.id.value;
  const name = form.elements.name.value.trim().slice(0, 50);
  const short = form.elements.short.value.trim().slice(0, 3).toUpperCase();
  const color = form.elements.color.value;
  if (!name || !short || !/^#[0-9a-f]{6}$/i.test(color)) {
    showToast("Add a subject name, short label and valid colour.");
    return;
  }
  if (state.subjects.some(item => item.name.toLowerCase() === name.toLowerCase() && item.id !== id)) {
    showToast("A subject with that name already exists.");
    return;
  }
  if (id) {
    const subject = state.subjects.find(item => item.id === id);
    if (!subject) {
      showToast("That subject no longer exists.");
      closeSubjectModal();
      return;
    }
    Object.assign(subject, { name, short, color, bg: softenHexColor(color) });
  } else {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "subject";
    const uniqueId = `${slug}-${typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(16).slice(2, 10)}`;
    state.subjects.push({ id: uniqueId, name, short, color, bg: softenHexColor(color) });
    state.grades[uniqueId] = "";
    state.gradeTargets[uniqueId] = 80;
  }
  closeSubjectModal(false);
  saveState();
  renderSubjects();
  renderDashboard();
  restoreDialogFocus();
  showToast(id ? "Subject updated" : "Subject added");
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => toast.classList.remove("show"), 5000);
}

const onboardingSteps = [
  {
    title: "1 · Choose your subjects",
    detail: "Open Subjects to rename the starter courses or add the subjects you study.",
    destination: "subjects",
    action: "tour-try-subjects",
    button: "Open subjects"
  },
  {
    title: "2 · Enter your syllabus",
    detail: "Open Topic mastery and paste a numbered outline such as “1. Topic” and “1.1 Subtopic”.",
    destination: "mastery",
    action: "tour-try-syllabus",
    button: "Open syllabus"
  },
  {
    title: "3 · Create a task",
    detail: "Add homework, an exam date or a revision task. Review the date before saving it.",
    destination: "task",
    action: "tour-try-task",
    button: "Create a task"
  },
  {
    title: "4 · Try your first quiz",
    detail: "Choose a subject in Learning and start a short practice round. Your results appear in Progress.",
    destination: "learning",
    action: "tour-try-quiz",
    button: "Open learning"
  }
];

function renderTour() {
  if (tourStep < 0) {
    document.querySelector("#tourRoot").innerHTML = "";
    return;
  }
  const step = onboardingSteps[tourStep];
  document.querySelector("#tourRoot").innerHTML = `
    <div class="tour-backdrop">
      <section class="tour-dialog card" role="dialog" aria-modal="true" aria-labelledby="tourTitle">
        <div class="tour-heading"><span class="eyebrow">Optional guided tour · under a minute</span><button class="text-button" type="button" data-action="close-tour">Skip tour</button></div>
        <p class="tour-count">Step ${tourStep + 1} of ${onboardingSteps.length}</p>
        <h2 id="tourTitle">${step.title}</h2>
        <p>${step.detail}</p>
        <div class="tour-actions">
          ${tourStep ? '<button class="secondary-button" type="button" data-action="tour-back">Back</button>' : ""}
          <button class="primary-button" type="button" data-action="${step.action}">${step.button}</button>
          ${tourStep < onboardingSteps.length - 1
            ? '<button class="text-button" type="button" data-action="tour-next">Next</button>'
            : '<button class="text-button" type="button" data-action="finish-tour">Finish</button>'}
        </div>
      </section>
    </div>`;
  document.querySelector(".tour-dialog .primary-button")?.focus();
}

function closeTour(markDismissed = false) {
  tourStep = -1;
  renderTour();
  if (markDismissed) {
    state.onboardingDismissed = true;
    saveState();
    if (document.querySelector("#dashboardView").classList.contains("active")) renderDashboard();
  }
}

function generateBalancedPlan() {
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
  const flex = sortByPriority(state.tasks.filter(task =>
    !task.done && !isFixedDeadline(task) && task.dueDate && getTaskDueDate(task) < Date.now()
  ));
  const batchId = typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  let refreshed = 0;
  for (const task of flex) {
    const from = task.dueDate;
    let target = new Date(tomorrow);
    for (let attempts = 0; attempts < 14; attempts += 1) {
      const targetDate = localDateValue(target);
      const scheduledMinutes = state.tasks
        .filter(item => item.id !== task.id && !item.done && item.dueDate === targetDate)
        .reduce((sum, item) => sum + (Number(item.duration) || 25), 0);
      if (scheduledMinutes + (Number(task.duration) || 25) <= Number(state.settings.dailyGoal || 60)) break;
      target.setDate(target.getDate() + 1);
    }
    task.dueDate = localDateValue(target);
    state.rescheduleHistory.push({ batchId, taskId: task.id, from, to: task.dueDate, at: new Date().toISOString() });
    refreshed += 1;
  }
  saveState();
  updateTaskCount();
  renderDashboard();
  showToast(refreshed ? `${refreshed} flexible task${refreshed === 1 ? "" : "s"} moved. Fixed deadlines stayed put.` : "No overdue flexible revisions to move.");
}

function undoLastReschedule() {
  const latest = state.rescheduleHistory[state.rescheduleHistory.length - 1];
  if (!latest) return;
  const batch = latest.batchId
    ? state.rescheduleHistory.filter(item => item.batchId === latest.batchId)
    : [latest];
  let restored = 0;
  for (const entry of batch) {
    const task = state.tasks.find(item => String(item.id) === String(entry.taskId));
    if (task && task.dueDate === entry.to) {
      task.dueDate = entry.from;
      restored += 1;
    }
  }
  state.rescheduleHistory = state.rescheduleHistory.filter(item =>
    latest.batchId ? item.batchId !== latest.batchId : item !== latest
  );
  saveState();
  updateTaskCount();
  const activeView = document.querySelector(".view.active").id.replace("View", "").toLowerCase();
  openView(activeView);
  showToast(restored ? `${restored} task${restored === 1 ? "" : "s"} moved back` : "Nothing could be moved back; those tasks have changed.");
}

function formatClock(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function pauseFocus() {
  const session = state.activeFocusSession;
  if (!session) return;
  const now = Date.now();
  if (session.status === "running") {
    session.elapsedMs = activeFocusElapsedMs(session, now);
  } else if (session.status === "break" && Number.isFinite(Number(session.breakStartedAt))) {
    session.breakMs = (Number(session.breakMs) || 0) + Math.max(0, now - Number(session.breakStartedAt));
  }
  session.status = "paused";
  session.lastStartedAt = null;
  session.breakStartedAt = null;
  clearInterval(focusInterval);
  focusInterval = null;
  saveState();
  renderFocusOverlay();
}

function resumeFocus() {
  const session = state.activeFocusSession;
  if (!session || session.status === "running") return;
  session.status = "running";
  session.lastStartedAt = Date.now();
  session.breakStartedAt = null;
  saveState();
  startFocusClock();
  renderFocusOverlay();
}

function startFocusBreak() {
  const session = state.activeFocusSession;
  if (!session || session.status !== "running") return;
  session.elapsedMs = activeFocusElapsedMs(session);
  session.lastStartedAt = null;
  session.breakStartedAt = Date.now();
  session.status = "break";
  saveState();
  renderFocusOverlay();
}

function endFocusBreak() {
  const session = state.activeFocusSession;
  if (!session || session.status !== "break") return;
  const now = Date.now();
  session.breakMs = (Number(session.breakMs) || 0) + Math.max(0, now - Number(session.breakStartedAt || now));
  session.breakStartedAt = null;
  session.status = "running";
  session.lastStartedAt = now;
  saveState();
  renderFocusOverlay();
}

function renderFocusOverlay() {
  const session = state.activeFocusSession;
  if (!session) return;
  const task = state.tasks.find(item => String(item.id) === String(session.taskId));
  const topic = state.topics.find(item => item.id === session.topicId);
  let overlay = document.querySelector(".focus-overlay");
  const isNew = !overlay;
  const previousStatus = overlay?.dataset.status;
  const taskId = session.taskId || "";
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.className = "focus-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "focusTitle");
    document.body.appendChild(overlay);
  }
  const elapsed = activeFocusElapsedMs(session);
  const targetMs = Math.max(1, Number(session.targetMinutes) || state.settings.sessionMinutes) * 60000;
  const currentBreak = session.status === "break"
    ? Math.max(0, Date.now() - Number(session.breakStartedAt || Date.now()))
    : 0;
  const clock = session.status === "break"
    ? formatClock(currentBreak)
    : formatClock(Math.max(0, targetMs - elapsed));
  const statusText = session.status === "running"
    ? "Timer running · it pauses when you leave this tab"
    : session.status === "break" ? "Break · this time won’t count as study"
      : "Paused · resume when you’re ready";
  if (!isNew && previousStatus === session.status && overlay.dataset.taskId === taskId) {
    const timer = overlay.querySelector("#timer");
    if (timer) {
      timer.textContent = clock;
      timer.setAttribute("aria-label", clock);
    }
    const elapsedLabel = overlay.querySelector("#focusElapsed");
    if (elapsedLabel) elapsedLabel.textContent = session.status === "break"
      ? "Breaks stay separate from study time."
      : `Study time: ${formatClock(elapsed)} · planned: ${session.targetMinutes} min`;
    return;
  }
  const controls = session.status === "running"
    ? `<button class="secondary-button" type="button" data-action="pause-focus">Pause</button><button class="secondary-button" type="button" data-action="start-break">Take a break</button>`
    : session.status === "break"
      ? `<button class="primary-button" type="button" data-action="end-break">End break</button>`
      : `<button class="primary-button" type="button" data-action="resume-focus">Resume</button>`;
  overlay.innerHTML = `
    <section class="focus-card">
      <p class="eyebrow">${session.status === "break" ? "Take a breather" : "One task, one quiet session"}</p>
      <h2 id="focusTitle">${task ? escapeHtml(task.title) : topic ? escapeHtml(topic.title) : escapeHtml(subjectById(session.subject).name || "Focus time")}</h2>
      <p class="focus-status" aria-live="polite">${statusText}</p>
      <div class="timer" id="timer" aria-label="${clock}">${clock}</div>
      <p class="muted-copy" id="focusElapsed">${session.status === "break" ? "Breaks stay separate from study time." : `Study time: ${formatClock(elapsed)} · planned: ${session.targetMinutes} min`}</p>
      <p class="focus-evidence-note">Time is tracked separately; only a topic-linked retrieval quiz changes its recall status.</p>
      <div class="focus-controls">${controls}</div>
      <button class="text-button" type="button" data-action="fullscreen-focus">Use full screen</button>
      <button class="primary-button" type="button" data-action="finish-focus">Finish and save</button>
      <button class="text-button" type="button" data-action="cancel-focus">Discard session</button>
    </section>
  `;
  overlay.dataset.status = session.status;
  overlay.dataset.taskId = taskId;
  overlay.querySelector(".focus-controls button")?.focus();
}

function restoreActiveFocusSession() {
  const session = state.activeFocusSession;
  if (!session) return;
  if (session.status === "running") {
    const now = Date.now();
    session.elapsedMs = activeFocusElapsedMs(session, now);
    session.lastStartedAt = null;
    session.status = "paused";
  } else if (session.status === "break") {
    const now = Date.now();
    session.breakMs = (Number(session.breakMs) || 0) +
      Math.max(0, now - Number(session.breakStartedAt || now));
    session.breakStartedAt = null;
    session.status = "paused";
  }
  saveState();
  renderFocusOverlay();
}

function startFocusClock() {
  clearInterval(focusInterval);
  focusInterval = setInterval(() => {
    const session = state.activeFocusSession;
    if (!session) {
      clearInterval(focusInterval);
      focusInterval = null;
      return;
    }
    if (session.status === "running") {
      const elapsed = activeFocusElapsedMs(session);
      const targetMs = Math.max(1, Number(session.targetMinutes) || state.settings.sessionMinutes) * 60000;
      if (elapsed >= targetMs) {
        session.elapsedMs = elapsed;
        session.lastStartedAt = null;
        session.status = "paused";
        clearInterval(focusInterval);
        focusInterval = null;
        saveState();
        showToast("Focus target reached. Finish or keep going when you’re ready.");
      } else if (Date.now() - Number(session.lastSavedAt || 0) >= 10000) {
        session.elapsedMs = elapsed;
        session.lastStartedAt = Date.now();
        session.lastSavedAt = Date.now();
        saveState();
      }
    }
    if (session.status === "break" && Date.now() - Number(session.lastSavedAt || 0) >= 10000) {
      session.breakMs = (Number(session.breakMs) || 0) + Math.max(0, Date.now() - Number(session.breakStartedAt || Date.now()));
      session.breakStartedAt = Date.now();
      session.lastSavedAt = Date.now();
      saveState();
    }
    renderFocusOverlay();
  }, 1000);
}

function startFocus(taskId, topicId = "") {
  if (state.activeFocusSession) {
    renderFocusOverlay();
    showToast("Finish or resume your active session first.");
    return;
  }
  dialogReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const task = state.tasks.find(item => String(item.id) === String(taskId));
  const topic = state.topics.find(item => item.id === topicId && !item.archived);
  state.activeFocusSession = {
    id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    taskId: task ? String(task.id) : null,
    subject: task?.subject || topic?.subject || activeSubject || "",
    topicId: topic?.id || "",
    targetMinutes: Number(state.settings.sessionMinutes) || 25,
    elapsedMs: 0,
    breakMs: 0,
    status: "running",
    startedAt: new Date().toISOString(),
    lastStartedAt: Date.now(),
    lastSavedAt: Date.now()
  };
  saveState();
  renderFocusOverlay();
  startFocusClock();
}

function cancelFocus() {
  if (!state.activeFocusSession) return;
  clearInterval(focusInterval);
  focusInterval = null;
  state.activeFocusSession = null;
  document.querySelector(".focus-overlay")?.remove();
  restoreDialogFocus();
  saveState();
  showToast("Session discarded");
}

function finishFocus() {
  const session = state.activeFocusSession;
  if (!session) return;
  const now = Date.now();
  const elapsedMs = activeFocusElapsedMs(session, now);
  const breakMs = (Number(session.breakMs) || 0) +
    (session.status === "break" ? Math.max(0, now - Number(session.breakStartedAt || now)) : 0);
  clearInterval(focusInterval);
  focusInterval = null;
  state.activeFocusSession = null;
  document.querySelector(".focus-overlay")?.remove();
  restoreDialogFocus();
  if (elapsedMs < 1000) {
    saveState();
    showToast("No study time to save yet.");
    return;
  }
  const startedAt = new Date(session.startedAt || now);
  const minutes = Math.round(elapsedMs / 1000) / 60;
  state.focusSessions.push({
    id: session.id,
    taskId: session.taskId || null,
    subject: session.subject || "",
    topicId: session.topicId || "",
    minutes,
    elapsedMs,
    breakMinutes: Math.round(breakMs / 6000) / 10,
    startedAt: startedAt.toISOString(),
    endedAt: new Date(now).toISOString(),
    date: localDateValue(startedAt)
  });
  saveState();
  showToast(`${formatFocusDuration(minutes)} added to your progress`);
  if (document.querySelector("#progressView").classList.contains("active")) renderProgress();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden && state.activeFocusSession?.status === "running") pauseFocus();
});

function openChat() {
  const panel = document.querySelector("#chatPanel");
  panel.classList.add("open");
  panel.setAttribute("aria-hidden", "false");
  if (!document.querySelector("#chatMessages").children.length) {
    document.querySelector("#chatMessages").innerHTML = `<div class="bubble bot">The optional live study helper uses Groq when it’s configured. AI can make mistakes; check academic answers against your syllabus or teacher.</div>`;
  }
  document.querySelector("#chatInput").focus();
}

function closeChat() {
  document.querySelector("#chatPanel").classList.remove("open");
  document.querySelector("#chatPanel").setAttribute("aria-hidden", "true");
}

document.addEventListener("click", event => {
  const themeChoice = event.target.closest("[data-theme-choice]");
  if (themeChoice) {
    const themeId = themeChoice.dataset.themeChoice;
    if (themes.some(theme => theme.id === themeId)) {
      state.settings.visualTheme = themeId;
      document.querySelectorAll("[data-theme-choice]").forEach(button => {
        const selected = button.dataset.themeChoice === themeId;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
      applyDisplayModes();
      showToast(`${themes.find(theme => theme.id === themeId).name} theme on`);
      saveState();
    }
  }

  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    openView(viewButton.dataset.view);
  }

  const subjectButton = event.target.closest("[data-subject]");
  if (subjectButton && subjectButton.dataset.subject) {
    activeSubject = subjectButton.dataset.subject;
    activeTopicId = "";
    openView("learning");
  }

  const learningButton = event.target.closest("[data-learning-subject]");
  if (learningButton) {
    activeSubject = learningButton.dataset.learningSubject;
    activeTopicId = "";
    quiz = null;
    renderLearning();
  }

  const filterButton = event.target.closest("[data-filter]");
  if (filterButton) {
    currentFilter = filterButton.dataset.filter;
    renderWork();
  }

  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    const action = actionButton.dataset.action;
    if (action === "start-tour") {
      tourStep = 0;
      renderTour();
    }
    if (action === "close-tour" || action === "finish-tour") closeTour(true);
    if (action === "tour-next" && tourStep < onboardingSteps.length - 1) {
      tourStep += 1;
      renderTour();
    }
    if (action === "tour-back" && tourStep > 0) {
      tourStep -= 1;
      renderTour();
    }
    if (action === "tour-try-subjects" || action === "tour-try-syllabus" ||
        action === "tour-try-task" || action === "tour-try-quiz") {
      const destination = onboardingSteps[tourStep]?.destination;
      closeTour(true);
      if (destination === "task") openTaskModal();
      else if (destination) openView(destination);
    }
    if (action === "summarise-notes") generateAiStudyMaterials();
    if (action === "approve-materials") approveStudyMaterials();
    if (action === "discard-materials") {
      studyMaterialsDraft = null;
      studyMaterialsStatus = "";
      renderNotes();
    }
    if (action === "delete-material") {
      const material = state.studyMaterials.find(item => item.id === actionButton.dataset.materialId);
      if (material && confirm(`Delete the approved revision pack “${material.title}”?`)) {
        state.studyMaterials = state.studyMaterials.filter(item => item.id !== material.id);
        saveState();
        renderNotes();
        showToast("Revision pack deleted");
      }
    }
    if (action === "approve-study-plan") approveStudyPlan();
    if (action === "discard-study-plan") {
      studyPlanDraft = null;
      studyPlanStatus = "";
      renderStudyPlanner();
    }
    if (action === "approve-ai-quiz") approveAiQuiz();
    if (action === "discard-ai-quiz") {
      aiQuizDraft = null;
      aiQuizStatusMessage = "";
      aiQuizStatusIsError = false;
      renderLearning();
    }
    if (action === "add-subject") openSubjectModal();
    if (action === "edit-subject") openSubjectModal(actionButton.dataset.subjectId);
    if (action === "delete-subject") {
      const subjectId = actionButton.dataset.subjectId;
      const subject = state.subjects.find(item => item.id === subjectId);
      if (!subject) return;
      if (state.subjects.length <= 1) {
        showToast("Keep at least one subject in your study space.");
      } else if (confirm(`Delete ${subject.name}? Linked tasks and notes will become unsorted. Its syllabus topics, quiz answers, assessments and targets will be removed.`)) {
        state.subjects = state.subjects.filter(item => item.id !== subjectId);
        state.tasks.forEach(task => { if (task.subject === subjectId) task.subject = ""; });
        state.notes.forEach(note => { if (note.subject === subjectId) note.subject = ""; });
        state.studyMaterials = state.studyMaterials.filter(material => material.subject !== subjectId);
        state.focusSessions.forEach(session => {
          if (session.subject === subjectId) {
            session.subject = "";
            session.topicId = "";
          }
        });
        if (state.activeFocusSession?.subject === subjectId) {
          state.activeFocusSession.subject = "";
          state.activeFocusSession.topicId = "";
        }
        state.assessments = state.assessments.filter(item => item.subject !== subjectId);
        state.quizScores = state.quizScores.filter(item => item.subject !== subjectId);
        state.questionAttempts = state.questionAttempts.filter(item => item.subject !== subjectId);
        state.topics = state.topics.filter(topic => topic.subject !== subjectId);
        state.reviews = state.reviews.filter(item => item.subject !== subjectId);
        delete state.grades[subjectId];
        delete state.gradeTargets[subjectId];
        if (activeSubject === subjectId) activeSubject = state.subjects[0].id;
        if (masterySubject === subjectId) masterySubject = state.subjects[0].id;
        saveState();
        renderSubjects();
        renderDashboard();
        renderProgress();
        showToast("Subject deleted");
      }
    }
    if (action === "dismiss-onboarding") {
      state.onboardingDismissed = true;
      saveState();
      renderDashboard();
    }
    if (action === "add-task") openTaskModal();
    if (action === "edit-task") openEditTask(actionButton.dataset.taskId);
    if (action === "delete-task") {
      if (confirm("Remove this task from your study space?")) {
        state.tasks = state.tasks.filter(task => String(task.id) !== String(actionButton.dataset.taskId));
        saveState();
        updateTaskCount();
        const view = document.querySelector(".view.active").id.replace("View", "").toLowerCase();
        openView(view);
        showToast("Task removed");
      }
    }
    if (action === "close-modal") closeTaskModal();
    if (action === "add-note") openNoteModal();
    if (action === "close-note") closeNoteModal();
    if (action === "close-subject") closeSubjectModal();
    if (action === "delete-note") {
      state.notes = state.notes.filter(note => String(note.id) !== String(actionButton.dataset.noteId));
      saveState();
      renderNotes();
      showToast("Note deleted");
    }
    if (action === "edit-assessment") editAssessment(actionButton.dataset.assessmentId);
    if (action === "delete-assessment") {
      const assessment = state.assessments.find(item => item.id === actionButton.dataset.assessmentId);
      if (assessment && confirm(`Delete the assessment “${assessment.name}”?`)) {
        state.assessments = state.assessments.filter(item => item.id !== assessment.id);
        saveState();
        renderProgress();
        showToast("Assessment deleted");
      }
    }
    if (action === "cancel-assessment-edit") resetAssessmentForm();
    if (action === "reschedule-missed") {
      generateBalancedPlan();
    }
    if (action === "undo-reschedule") undoLastReschedule();
    if (action === "toggle-task") {
      const task = state.tasks.find(item => String(item.id) === String(actionButton.dataset.taskId));
      if (task) {
        task.done = !task.done;
        saveState();
        updateTaskCount();
        const activeView = document.querySelector(".view.active").id;
        if (activeView === "dashboardView") renderDashboard();
        if (activeView === "workView") renderWork();
        showToast(task.done ? "Task completed" : "Task reopened");
      }
    }
    if (action === "open-plan") openView("work");
    if (action === "start-focus" || action === "finish-focus") {
      if (action === "start-focus") startFocus(actionButton.dataset.taskId);
      else finishFocus();
    }
    if (action === "pause-focus") pauseFocus();
    if (action === "resume-focus") resumeFocus();
    if (action === "start-break") startFocusBreak();
    if (action === "end-break") endFocusBreak();
    if (action === "cancel-focus") {
      cancelFocus();
    }
    if (action === "fullscreen-focus") {
      const overlay = document.querySelector(".focus-overlay");
      if (overlay && overlay.requestFullscreen) overlay.requestFullscreen().catch(() => showToast("Full screen isn’t available in this browser"));
    }
    if (action === "exit-triage") {
      dismissedTriageExamId = activeTriageExamId;
      renderDashboard();
    }
    if (action === "export-json") exportJson();
    if (action === "export-csv") exportCsv();
    if (action === "export-ics") exportCalendar();
    if (action === "import-file") document.querySelector("#importFile").click();
    if (action === "choose-syllabus-file") document.querySelector("#syllabusFile").click();
    if (action === "topic-quiz") {
      activeSubject = actionButton.dataset.subjectId;
      masterySubject = activeSubject;
      activeTopicId = actionButton.dataset.topicId;
      quiz = null;
      openView("learning");
    }
    if (action === "topic-focus") {
      const topic = state.topics.find(item => item.id === actionButton.dataset.topicId && !item.archived);
      if (topic) {
        activeSubject = topic.subject;
        masterySubject = topic.subject;
        activeTopicId = topic.id;
        startFocus("", topic.id);
      }
    }
    if (action === "enable-reminders") {
      if (!("Notification" in window)) {
        showToast("This browser doesn’t support notifications");
      } else {
        Notification.requestPermission().then(permission => {
          state.settings.remindersEnabled = permission === "granted";
          saveState();
          openView("settings");
          showToast(permission === "granted" ? "Browser reminders enabled" : "Browser notification permission wasn’t granted");
          checkDeadlineReminders();
        }).catch(error => {
          console.error("Could not request notification permission.", error);
          showToast("Couldn’t enable browser reminders");
        });
      }
    }
    if (action === "delete-data") {
      if (confirm("Delete all saved notes, tasks, quiz results and preferences from this browser? This can’t be undone.")) {
        state = structuredClone(defaultState);
        localStorage.removeItem(workspaceStorageKey);
        localStorage.removeItem("studyflow-o-level-v1");
        dbPromise.then(db => {
          if (db) db.transaction(DB_STORE, "readwrite").objectStore(DB_STORE).delete(workspaceDbKey);
        });
        applyDisplayModes();
        updateTaskCount();
        openView("dashboard");
        showToast("Your local study data was deleted");
      }
    }
    if (action === "quick-quiz" || action === "generate-quiz") {
      const mode = actionButton.dataset.mode || "practice";
      generateQuiz(actionButton.dataset.subject || state.subjects[0]?.id || "maths", mode);
    }
    if (action === "generate-ai-quiz") {
      generateAiQuiz(actionButton.dataset.subject || activeSubject || state.subjects[0]?.id || "");
    }
    if (action === "next-question" && quiz?.answered) {
      quiz.index += 1;
      quiz.answered = false;
      quiz.deadlineAt = quiz.mode === "hard" ? Date.now() + 30000 : null;
      renderLearning();
    }
    if (action === "save-settings") {
      state.settings.dailyGoal = Number(document.querySelector("#dailyGoal").value);
      state.settings.sessionMinutes = Number(document.querySelector("#sessionMinutes").value);
      state.settings.largeText = document.querySelector("#textSize").value === "large";
      state.settings.highContrast = document.querySelector("#highContrast").checked;
      state.settings.font = document.querySelector("#fontChoice").value;
      state.settings.eyeSafe = document.querySelector("#eyeSafe").checked;
      state.settings.sleepMode = document.querySelector("#sleepMode").checked;
      state.settings.bedtime = document.querySelector("#bedtime").value;
      state.settings.quietHours = document.querySelector("#quietHours").checked;
      state.examDate = document.querySelector("#examDate").value;
      saveState();
      applyDisplayModes();
      updateProfile();
      openView("dashboard");
      showToast("Preferences saved");
    }
  }

  const quizAnswer = event.target.closest("[data-quiz-answer]");
  if (quizAnswer) answerQuiz(Number(quizAnswer.dataset.quizAnswer));
});

document.querySelector(".mobile-menu").addEventListener("click", event => {
  const isOpen = !document.querySelector(".sidebar").classList.contains("open");
  setMobileMenuOpen(isOpen);
});

document.addEventListener("pointermove", event => {
  if (event.pointerType !== "mouse" || !finePointerQuery.matches || reducedMotionQuery.matches) return;
  const button = event.target instanceof Element
    ? event.target.closest(".primary-button, .chat-fab")
    : null;
  if (!button || button.disabled) return;
  let origin = magneticButtonOrigins.get(button);
  if (!origin) {
    const bounds = button.getBoundingClientRect();
    origin = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    magneticButtonOrigins.set(button, origin);
  }
  const strength = button.classList.contains("chat-fab") ? 0.1 : 0.07;
  const maxOffset = button.classList.contains("chat-fab") ? 7 : 5;
  const offsetX = Math.max(-maxOffset, Math.min(maxOffset, (event.clientX - origin.x) * strength));
  const offsetY = Math.max(-maxOffset, Math.min(maxOffset, (event.clientY - origin.y) * strength));
  button.style.setProperty("--magnetic-x", `${offsetX}px`);
  button.style.setProperty("--magnetic-y", `${offsetY}px`);
  button.classList.add("is-magnetic");
});

document.addEventListener("pointerout", event => {
  const button = event.target instanceof Element
    ? event.target.closest(".primary-button, .chat-fab")
    : null;
  if (!button || button.contains(event.relatedTarget)) return;
  button.classList.remove("is-magnetic");
  button.style.removeProperty("--magnetic-x");
  button.style.removeProperty("--magnetic-y");
  magneticButtonOrigins.delete(button);
});

window.addEventListener("resize", () => {
  updateNavPill();
  if (window.matchMedia("(min-width: 761px)").matches) setMobileMenuOpen(false);
});

document.querySelector("#focusButton").addEventListener("click", startFocus);
document.querySelector("#chatFab").addEventListener("click", openChat);
document.querySelector("[data-action='close-chat']").addEventListener("click", closeChat);

document.querySelector("#modalBackdrop").addEventListener("click", event => {
  if (event.target === event.currentTarget) closeTaskModal();
});
document.querySelector("#noteModalBackdrop").addEventListener("click", event => {
  if (event.target === event.currentTarget) closeNoteModal();
});
document.querySelector("#subjectModalBackdrop").addEventListener("click", event => {
  if (event.target === event.currentTarget) closeSubjectModal();
});

document.querySelector("#taskForm").addEventListener("submit", event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const wasEditing = editingTaskId !== null;
  const activeView = document.querySelector(".view.active").id.replace("View", "").toLowerCase();
  const title = String(form.get("title") || "").trim();
  if (!title) {
    showToast("Write a task title before saving.");
    event.currentTarget.elements.title.focus();
    return;
  }
  const taskData = {
    title,
    subject: form.get("subject"),
    dueDate: form.get("dueDate"),
    dueTime: form.get("dueTime"),
    type: form.get("type"),
    duration: Number(form.get("duration")) || 25,
    importance: Number(form.get("importance")) || 1,
    fixedDeadline: form.get("type") === "Exam" || form.get("type") === "Homework"
  };
  if (editingTaskId !== null) {
    const task = state.tasks.find(item => item.id === editingTaskId);
    if (task) Object.assign(task, taskData);
  } else {
    state.tasks.push({
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      ...taskData,
      done: false,
      createdAt: new Date().toISOString()
    });
  }
  saveState();
  updateTaskCount();
  closeTaskModal(false);
  openView(wasEditing ? activeView : "dashboard");
  restoreDialogFocus();
  showToast(wasEditing ? "Task updated" : "Saved to your study space");
});

document.querySelector("#captureText").addEventListener("input", event => {
  if (editingTaskId !== null) return;
  const parsed = parseCapture(event.currentTarget.value);
  const form = document.querySelector("#taskForm");
  if (!event.currentTarget.value.trim()) {
    document.querySelector("#capturePreview").textContent = "Subject and date are picked up when they’re clear. You can change them below.";
    return;
  }
  form.elements.subject.value = parsed.subject;
  form.elements.type.value = parsed.type;
  form.elements.dueDate.value = parsed.dueDate;
  form.elements.dueTime.value = parsed.dueTime;
  const subject = subjectById(parsed.subject).name;
  document.querySelector("#capturePreview").textContent =
    `${subject} · ${parsed.type}${parsed.dueDate ? ` · ${formatDate(parsed.dueDate)}${parsed.dueTime ? ` at ${parsed.dueTime}` : ""}` : " · no date found"}`;
});

document.addEventListener("keydown", event => {
  const target = event.target;
  const editingText = target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
  const activeDialog = [...document.querySelectorAll('[aria-modal="true"]')]
    .find(dialog => dialog.getClientRects().length);
  if (activeDialog) {
    if (event.key === "Tab") {
      const focusable = [...activeDialog.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )].filter(element => element.getClientRects().length &&
        getComputedStyle(element).visibility !== "hidden");
      if (focusable.length) {
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || !activeDialog.contains(document.activeElement))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !activeDialog.contains(document.activeElement))) {
          event.preventDefault();
          first.focus();
        }
      }
    } else if (event.key === "Escape") {
      const backdrop = activeDialog.closest(".modal-backdrop");
      if (backdrop?.id === "modalBackdrop") closeTaskModal();
      else if (backdrop?.id === "noteModalBackdrop") closeNoteModal();
      else if (backdrop?.id === "subjectModalBackdrop") closeSubjectModal();
      else if (activeDialog.matches(".tour-dialog")) closeTour(true);
    }
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openTaskModal();
  } else if (event.key === "/" && !editingText && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    openTaskModal();
  } else if (event.key === "Escape") {
    setMobileMenuOpen(false);
    closeChat();
  }
});

document.querySelector("#noteForm").addEventListener("submit", event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  state.notes.unshift({
    id: Date.now(),
    title: form.get("title").trim(),
    subject: form.get("subject"),
    body: form.get("body").trim(),
    createdAt: new Date().toISOString()
  });
  saveState();
  closeNoteModal(false);
  openView("notes");
  restoreDialogFocus();
  showToast("Note saved");
});

document.querySelector("#subjectForm").addEventListener("submit", saveSubject);
document.addEventListener("submit", event => {
  if (event.target instanceof HTMLFormElement && event.target.id === "studyPlanForm") {
    event.preventDefault();
    generateStudyPlan(event.target);
  } else if (event.target instanceof HTMLFormElement && event.target.id === "assessmentForm") {
    event.preventDefault();
    saveAssessment(event.target);
  } else if (event.target instanceof HTMLFormElement && event.target.id === "syllabusForm") {
    event.preventDefault();
    saveSyllabus(event.target);
  }
});
document.addEventListener("input", event => {
  const target = event.target;
  updateStudyMaterialDraft(target);
  if (target.matches("[data-ai-quiz-field]") && aiQuizDraft) {
    const question = aiQuizDraft.questions[Number(target.dataset.aiQuizIndex)];
    if (question && target.dataset.aiQuizField === "option") {
      question.options[Number(target.dataset.aiQuizOption)] = target.value;
    } else if (question && ["prompt", "explanation"].includes(target.dataset.aiQuizField)) {
      question[target.dataset.aiQuizField] = target.value;
    }
  }
  if (target.matches("[data-plan-field]") && studyPlanDraft) {
    const day = studyPlanDraft.days[Number(target.dataset.planDayIndex)];
    const item = day?.items[Number(target.dataset.planItemIndex)];
    if (!item) return;
    const field = target.dataset.planField;
    item[field] = field === "duration" ? Number(target.value) : target.value;
    const total = day.items.reduce((sum, session) => sum + (Number.isFinite(session.duration) ? session.duration : 0), 0);
    const totalLabel = document.querySelector(`[data-plan-total="${target.dataset.planDayIndex}"]`);
    if (totalLabel) {
      totalLabel.textContent = `${total} / ${studyPlanContext.dailyMinutes} min`;
      totalLabel.classList.toggle("over-limit", total > studyPlanContext.dailyMinutes);
    }
  }
});
document.addEventListener("change", event => {
  const selectedNote = event.target.closest("[data-note-select]");
  if (selectedNote) {
    const noteId = selectedNote.dataset.noteSelect;
    if (selectedNote.checked) selectedNoteIds.add(noteId);
    else selectedNoteIds.delete(noteId);
    const summarizeButton = document.querySelector("[data-action='summarise-notes']");
    if (summarizeButton) {
      summarizeButton.disabled = selectedNoteIds.size === 0 || studyMaterialsLoading;
      summarizeButton.textContent = `Summarise ${selectedNoteIds.size} selected`;
    }
    return;
  }
  const aiAnswer = event.target.closest("[data-ai-quiz-answer]");
  if (aiAnswer && aiQuizDraft) {
    const question = aiQuizDraft.questions[Number(aiAnswer.dataset.aiQuizAnswer)];
    if (question) question.answer = Number(aiAnswer.value);
    return;
  }
  const topicStart = event.target.closest("[data-topic-start]");
  if (topicStart) {
    activeTopicId = topicStart.value;
    return;
  }
  const questionTopic = event.target.closest("[data-quiz-topic-index]");
  if (questionTopic && quiz) {
    quiz.topicAssignments[Number(questionTopic.dataset.quizTopicIndex)] = questionTopic.value;
    return;
  }
  if (event.target.id === "masterySubject") {
    masterySubject = event.target.value;
    activeSubject = masterySubject;
    renderMastery();
    return;
  }
  if (event.target.matches("#assessmentForm select[name='subject']")) {
    updateAssessmentTopicOptions(event.target.value);
    return;
  }
  const targetInput = event.target.closest("[data-target-grade]");
  if (!targetInput) return;
  const value = Number(targetInput.value);
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    showToast("Target must be between 0 and 100 percent.");
    targetInput.value = String(state.gradeTargets[targetInput.dataset.targetGrade] ?? 80);
    return;
  }
  state.gradeTargets[targetInput.dataset.targetGrade] = value;
  saveState();
  renderProgress();
});

document.querySelector("#syllabusFile").addEventListener("change", async event => {
  const file = event.currentTarget.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    document.querySelector("#syllabusText").value = text.slice(0, 50000);
    document.querySelector("#syllabusStatus").textContent = `Loaded ${file.name}. Review the text then extract topics.`;
  } catch (error) {
    console.error("Could not read the syllabus text file.", error);
    document.querySelector("#syllabusStatus").textContent = "Could not read that .txt file.";
    showToast("Could not read that .txt file.");
  } finally {
    event.currentTarget.value = "";
  }
});

document.querySelector("#importFile").addEventListener("change", async event => {
  const file = event.currentTarget.files[0];
  if (!file) return;
  try {
    const count = await importFile(file);
    updateTaskCount();
    openView("dashboard");
    showToast(`Imported ${count} task${count === 1 ? "" : "s"}`);
  } catch (error) {
    console.error("Import failed.", error);
    showToast(error instanceof Error ? error.message : "Could not import that file");
  } finally {
    event.currentTarget.value = "";
  }
});

document.querySelector("#chatForm").addEventListener("submit", event => {
  event.preventDefault();
  const input = document.querySelector("#chatInput");
  const message = input.value.trim();
  if (!message) return;
  const messages = document.querySelector("#chatMessages");
  messages.insertAdjacentHTML("beforeend", `<div class="bubble user">${escapeHtml(message)}</div>`);
  input.value = "";
  const submit = event.currentTarget.querySelector("button[type='submit']");
  submit.disabled = true;
  const loading = document.createElement("div");
  loading.className = "bubble bot";
  loading.textContent = "Connecting to the live study helper…";
  messages.appendChild(loading);
  messages.scrollTop = messages.scrollHeight;
  fetch("/api/health").then(async response => {
    if (!response.ok) throw new Error("The live study helper is unavailable. Your workspace is still saved on this device.");
    let health;
    try {
      health = await response.json();
    } catch {
      throw new Error("The live study helper returned an unreadable status. Try again in a moment.");
    }
    if (!health.aiConfigured) throw new Error("Live AI isn’t configured. Ask the workspace owner to set GROQ_API_KEY in .env to enable it.");
    return fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message })
    });
  }).then(async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The study helper couldn’t reply.");
    loading.textContent = data.reply;
    const warning = document.createElement("small");
    warning.className = "ai-warning";
    warning.textContent = "AI can make mistakes. Check academic facts against your notes or syllabus.";
    loading.appendChild(warning);
  }).catch(error => {
    loading.textContent = error instanceof TypeError
      ? "The live study helper couldn’t be reached. Check the connection and try again."
      : error.message;
  }).finally(() => {
    submit.disabled = false;
    messages.scrollTop = messages.scrollHeight;
  });
});

document.addEventListener("change", event => {
  const input = event.target;
  if (input.id === "eyeSafe" || input.id === "sleepMode" ||
      input.id === "highContrast" || input.id === "quietHours") {
    state.settings.eyeSafe = document.querySelector("#eyeSafe").checked;
    state.settings.sleepMode = document.querySelector("#sleepMode").checked;
    state.settings.highContrast = document.querySelector("#highContrast").checked;
    state.settings.quietHours = document.querySelector("#quietHours").checked;
    saveState();
    applyDisplayModes();
  }
});

function applyDisplayModes() {
  state.settings.theme = "dark";
  document.body.classList.add("dark-mode");
  document.body.classList.toggle("eye-safe", Boolean(state.settings.eyeSafe));
  document.body.classList.toggle("sleep-mode", Boolean(state.settings.sleepMode));
  document.body.classList.toggle("high-contrast", Boolean(state.settings.highContrast));
  document.body.classList.toggle("large-text", Boolean(state.settings.largeText));
  document.body.dataset.theme = themes.some(theme => theme.id === state.settings.visualTheme)
    ? state.settings.visualTheme
    : defaultState.settings.visualTheme;
  document.body.dataset.font = state.settings.font || "humanist";

  const themeColor = getComputedStyle(document.body).getPropertyValue("--canvas").trim();
  document.querySelector('meta[name="theme-color"]').setAttribute("content", themeColor || "#12191d");
}

function updateProfile() {
  const name = state.profileName || "Student";
  document.querySelector("#profileName").textContent = name;
  document.querySelector("#profileGradeLabel").textContent = state.profileGrade || "O Level";
  const initials = name.split(/\s+/).filter(Boolean).map(part => part[0]).join("").slice(0, 2).toUpperCase();
  document.querySelector("#profileAvatar").textContent = initials || "ST";
  if (document.querySelector("#pageTitle").textContent.startsWith("Good ")) {
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    document.querySelector("#pageTitle").textContent = `${greeting}, ${name}`;
  }
}

setTodayLabel();
applyDisplayModes();
updateTaskCount();
updateProfile();
renderDashboard();
updateNavPill();
hydrateFromIndexedDb().catch(error => console.error("Could not restore local workspace data.", error));
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(error => console.warn("Offline app cache unavailable:", error));
}
checkDeadlineReminders();
setInterval(checkDeadlineReminders, 60 * 1000);
