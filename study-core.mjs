export function calculateQuizScore(questions, answers) {
  if (!Array.isArray(questions) || !Array.isArray(answers) || questions.length !== answers.length) {
    throw new TypeError("Questions and answers must be arrays of equal length.");
  }
  if (questions.length === 0) throw new RangeError("A quiz must contain at least one question.");
  const correct = questions.reduce((score, question, index) =>
    score + (answers[index] !== null && answers[index] !== undefined &&
      Number(question.answer) === Number(answers[index]) ? 1 : 0), 0);
  return {
    correct,
    total: questions.length,
    percent: Math.round(correct / questions.length * 100)
  };
}

export function calculateGradeProgress(assessments, targetPercent, totalWeight = 100) {
  if (!Array.isArray(assessments)) throw new TypeError("Assessments must be an array.");
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) {
    throw new RangeError("Total assessment weight must be greater than zero.");
  }
  if (targetPercent !== null && targetPercent !== undefined &&
      (!Number.isFinite(targetPercent) || targetPercent < 0 || targetPercent > 100)) {
    throw new RangeError("Target percent must be between 0 and 100.");
  }

  let completedWeight = 0;
  let weightedContribution = 0;
  let pendingAssessmentCount = 0;
  for (const assessment of assessments) {
    const weight = Number(assessment.weight);
    if (!Number.isFinite(weight) || weight <= 0) {
      throw new RangeError("Assessment weight must be greater than zero.");
    }
    if (assessment.earnedMarks === null || assessment.earnedMarks === undefined || assessment.earnedMarks === "") {
      pendingAssessmentCount += 1;
      continue;
    }
    const earnedMarks = Number(assessment.earnedMarks);
    const maxMarks = Number(assessment.maxMarks);
    if (!Number.isFinite(maxMarks) || maxMarks <= 0 || !Number.isFinite(earnedMarks) ||
        earnedMarks < 0 || earnedMarks > maxMarks) {
      throw new RangeError("Assessment marks must be between zero and the maximum marks.");
    }
    completedWeight += weight;
    weightedContribution += earnedMarks / maxMarks * weight;
  }

  if (completedWeight > totalWeight + 1e-8) {
    throw new RangeError("Completed assessment weights exceed the total course weight.");
  }
  const remainingWeight = Math.max(0, totalWeight - completedWeight);
  const currentAverage = completedWeight ? weightedContribution / completedWeight * 100 : null;
  const projectedPercent = currentAverage === null
    ? null
    : (weightedContribution + currentAverage / 100 * remainingWeight) / totalWeight * 100;
  const requiredAverage = targetPercent === null || remainingWeight === 0
    ? null
    : (targetPercent / 100 * totalWeight - weightedContribution) / remainingWeight * 100;

  return {
    completedWeight,
    remainingWeight,
    weightedContribution,
    currentAverage,
    projectedPercent,
    requiredAverage,
    achievable: requiredAverage === null ? null : requiredAverage <= 100
  };
}

export function gradeLabel(percent, boundaries = [
  { minimum: 90, label: "A*" },
  { minimum: 80, label: "A" },
  { minimum: 70, label: "B" },
  { minimum: 60, label: "C" },
  { minimum: 50, label: "D" },
  { minimum: 0, label: "U" }
]) {
  if (!Number.isFinite(Number(percent)) || percent === null || percent === "") return "—";
  const score = Number(percent);
  const boundary = boundaries.find(item => score >= item.minimum);
  return boundary ? boundary.label : "U";
}

export function activeFocusElapsedMs(session, now = Date.now()) {
  if (!session) return 0;
  const accumulated = Math.max(0, Number(session.elapsedMs) || 0);
  if (session.status !== "running" || !Number.isFinite(Number(session.lastStartedAt))) return accumulated;
  return accumulated + Math.max(0, now - Number(session.lastStartedAt));
}

function validDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateStudyPlan(value, { startDate, days, dailyMinutes, subjectIds }) {
  if (!validDateKey(startDate) || !Number.isInteger(days) || days < 1 || days > 7 ||
      !Number.isInteger(dailyMinutes) || dailyMinutes < 15 || dailyMinutes > 480 ||
      !Array.isArray(subjectIds) || !subjectIds.length ||
      subjectIds.some(id => typeof id !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/i.test(id))) {
    throw new TypeError("Study plan limits or subjects are invalid.");
  }
  if (!value || !Array.isArray(value.days) || value.days.length !== days) {
    throw new TypeError("The study plan must include every requested day.");
  }

  const allowedSubjects = new Set(subjectIds);
  const start = new Date(`${startDate}T12:00:00Z`);
  const plan = value.days.map((day, dayIndex) => {
    const expectedDate = new Date(start.getTime() + dayIndex * 86400000).toISOString().slice(0, 10);
    if (!day || day.date !== expectedDate || !Array.isArray(day.items) || day.items.length > 8) {
      throw new TypeError("The study plan contains an invalid day or date.");
    }
    let totalMinutes = 0;
    const items = day.items.map(item => {
      const title = typeof item?.title === "string" ? item.title.trim() : "";
      const reason = typeof item?.reason === "string" ? item.reason.trim() : "";
      const duration = item?.duration;
      if (!title || title.length > 120 || !allowedSubjects.has(item.subject) ||
          !Number.isInteger(duration) || duration < 10 || duration > 120 ||
          !reason || reason.length > 240) {
        throw new TypeError("The study plan contains an invalid study session.");
      }
      totalMinutes += duration;
      return { title, subject: item.subject, duration, reason };
    });
    if (totalMinutes > dailyMinutes) {
      throw new TypeError("A study day exceeds the available study time.");
    }
    return { date: expectedDate, items };
  });
  if (!plan.some(day => day.items.length)) {
    throw new TypeError("The study plan must include at least one study session.");
  }
  return { days: plan };
}

export function validateStudyMaterials(value) {
  const cleanText = (candidate, maximum, field) => {
    const text = typeof candidate === "string" ? candidate.trim() : "";
    if (!text || text.length > maximum) throw new TypeError(`The generated ${field} is invalid.`);
    return text;
  };
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Generated study materials must be an object.");
  }
  const summary = cleanText(value.summary, 1800, "summary");
  const list = (items, maximum, transform, field) => {
    if (!Array.isArray(items) || items.length > 12) {
      throw new TypeError(`Generated ${field} must be a list of up to 12 items.`);
    }
    return items.map(transform);
  };
  const definitions = list(value.definitions, 12, item => ({
    term: cleanText(item?.term, 100, "definition term"),
    definition: cleanText(item?.definition, 500, "definition")
  }), "definitions");
  const formulas = list(value.formulas, 12, item => ({
    name: cleanText(item?.name, 100, "formula name"),
    formula: cleanText(item?.formula, 180, "formula"),
    explanation: cleanText(item?.explanation, 300, "formula explanation")
  }), "formulas");
  const questions = list(value.questions, 12, item => ({
    question: cleanText(item?.question, 300, "revision question"),
    answer: cleanText(item?.answer, 500, "revision answer")
  }), "revision questions");
  return { summary, definitions, formulas, questions };
}

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function calculateStudyHabitAnalytics({ tasks = [], focusSessions = [], quizScores = [], subjects = [] }, now = new Date()) {
  if (!Array.isArray(tasks) || !Array.isArray(focusSessions) ||
      !Array.isArray(quizScores) || !Array.isArray(subjects) ||
      !(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new TypeError("Study analytics require saved data arrays and a valid date.");
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(date.getDate() - (6 - index));
    const key = localDateKey(date);
    const minutes = focusSessions.reduce((total, session) =>
      total + (session?.date === key && Number.isFinite(Number(session.minutes))
        ? Math.max(0, Number(session.minutes))
        : 0), 0);
    return { date: key, minutes };
  });
  const subjectMinutes = subjects.map(subject => ({
    subject: subject.id,
    minutes: focusSessions.reduce((total, session) =>
      total + (session?.subject === subject.id && Number.isFinite(Number(session.minutes))
        ? Math.max(0, Number(session.minutes))
        : 0), 0)
  }));
  const quizAccuracy = quizScores.slice(-12).map(result => {
    const total = Number(result?.total);
    const correct = Number(result?.correct);
    const hasAnswerCounts = Number.isInteger(total) && total > 0 &&
      Number.isInteger(correct) && correct >= 0 && correct <= total;
    const score = Number(result?.score);
    return {
      date: typeof result?.date === "string" ? result.date : "",
      subject: typeof result?.subject === "string" ? result.subject : "",
      mode: ["hard", "ai"].includes(result?.mode) ? result.mode : "practice",
      accuracy: hasAnswerCounts ? Math.round(correct / total * 100)
        : Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : null
    };
  }).filter(result => result.accuracy !== null);
  const todayKey = localDateKey(today);
  const completed = tasks.filter(task => Boolean(task?.done)).length;
  const overdue = tasks.filter(task => !task?.done &&
    typeof task?.dueDate === "string" && validDateKey(task.dueDate) && task.dueDate < todayKey).length;
  return {
    week,
    activeDays: week.filter(day => day.minutes > 0).length,
    consistencyPercent: Math.round(week.filter(day => day.minutes > 0).length / 7 * 100),
    subjectMinutes,
    quizAccuracy,
    tasks: {
      completed,
      overdue,
      open: tasks.filter(task => !task?.done).length
    }
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function hashTitle(value) {
  let hash = 2166136261;
  for (const character of value.toLowerCase().normalize("NFKD")) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function parseSyllabusText(text, subjectId) {
  if (typeof text !== "string" || text.length > 50000) {
    throw new TypeError("Syllabus text must be a string under 50,000 characters.");
  }
  if (typeof subjectId !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/i.test(subjectId)) {
    throw new TypeError("Choose a valid subject before importing a syllabus.");
  }

  const lines = text.split(/\r?\n/);
  const topics = [];
  const stack = [];
  const usedIds = new Set();
  for (const [lineIndex, line] of lines.entries()) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = line.match(/^(\s*)(?:(\d+(?:\.\d+)*)(?:[.)])?\s+)?(?:[-*•]\s+)?(.+?)\s*$/u);
    if (!match || !match[3]) continue;
    const title = match[3].trim().slice(0, 120);
    const code = match[2] || "";
    const requestedLevel = code
      ? code.split(".").length - 1
      : Math.floor((match[1].replace(/\t/g, "  ").length || 0) / 2);
    const level = Math.min(requestedLevel, stack.length);
    stack.length = level;
    const parentId = level ? stack[level - 1]?.id || null : null;
    const slug = title.toLowerCase().normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || `item-${lineIndex + 1}`;
    const titleSignature = `${slug.slice(0, 26)}-${hashTitle(title)}`;
    const codePath = code ? code.replace(/\./g, "-").slice(0, 24) : "";
    const parent = level ? stack[level - 1] : null;
    const parentPath = parent
      ? `${parent.code ? `${parent.code.replace(/\./g, "-").slice(0, 10)}-` : ""}${hashTitle(parent.title)}`
      : "";
    const path = codePath
      ? `${parentPath ? `${parentPath}-` : ""}${codePath}-${titleSignature}`
      : `${parentPath ? `${parentPath}-` : ""}${titleSignature}`;
    let id = `topic-${subjectId}-${path}`.slice(0, 120);
    if (usedIds.has(id)) id = `${id}-${lineIndex + 1}`.slice(0, 120);
    usedIds.add(id);
    const topic = { id, subject: subjectId, title, code, parentId, level };
    topics.push(topic);
    stack[level] = topic;
    stack.length = level + 1;
    if (topics.length > 200) throw new RangeError("A syllabus can contain up to 200 topics.");
  }
  if (!topics.length) {
    throw new Error("No topics found. Use numbered headings or an indented topic list.");
  }
  return topics;
}

function reviewIntervalDays(successfulChecks) {
  if (successfulChecks <= 1) return 1;
  if (successfulChecks === 2) return 3;
  if (successfulChecks === 3) return 7;
  return 14;
}

export function calculateTopicMastery(topic, attempts = [], now = Date.now()) {
  if (!topic || typeof topic.id !== "string" || !Array.isArray(attempts)) {
    throw new TypeError("A topic and an array of question attempts are required.");
  }
  const sessions = new Map();
  for (const attempt of attempts) {
    if (!attempt || attempt.topicId !== topic.id || typeof attempt.quizId !== "string") continue;
    const timestamp = Date.parse(attempt.at);
    if (!Number.isFinite(timestamp)) continue;
    const session = sessions.get(attempt.quizId) || {
      at: timestamp,
      outcome: "correct",
      questionIds: new Set(),
      incorrectResponses: []
    };
    session.at = Math.max(session.at, timestamp);
    if (attempt.outcome === "incorrect") session.outcome = "incorrect";
    else if (attempt.outcome === "unanswered" && session.outcome === "correct") session.outcome = "unanswered";
    if (typeof attempt.questionId === "string") session.questionIds.add(attempt.questionId);
    if (attempt.outcome === "incorrect") {
      session.incorrectResponses.push({
        response: typeof attempt.response === "string" ? attempt.response : "",
        correctAnswer: typeof attempt.correctAnswer === "string" ? attempt.correctAnswer : "",
        misconception: typeof attempt.misconception === "string" ? attempt.misconception : ""
      });
    }
    sessions.set(attempt.quizId, session);
  }

  const evidence = [...sessions.values()].sort((a, b) => a.at - b.at);
  if (!evidence.length) {
    return {
      status: "unassessed",
      evidenceCount: 0,
      correctChecks: 0,
      missedChecks: 0,
      spacedChecks: 0,
      uniqueQuestions: 0,
      lastOutcome: null,
      lastEvidenceAt: null,
      nextReviewAt: null,
      reason: "No topic-linked retrieval has been recorded.",
      recommendation: "Try a short quiz and link its questions to this topic."
    };
  }

  let successfulChecks = 0;
  let spacedChecks = 0;
  let firstSuccessfulAt = null;
  let nextReviewAt = null;
  let correctChecks = 0;
  let missedChecks = 0;
  const uniqueQuestions = new Set();
  for (const session of evidence) {
    for (const questionId of session.questionIds) uniqueQuestions.add(questionId);
    if (session.outcome !== "correct") {
      missedChecks += 1;
      successfulChecks = 0;
      spacedChecks = 0;
      firstSuccessfulAt = null;
      nextReviewAt = session.at + DAY_MS;
      continue;
    }
    correctChecks += 1;
    if (successfulChecks === 0) {
      successfulChecks = 1;
      firstSuccessfulAt = session.at;
      nextReviewAt = session.at + DAY_MS;
    } else if (session.at >= nextReviewAt) {
      successfulChecks += 1;
      spacedChecks += 1;
      nextReviewAt = session.at + reviewIntervalDays(successfulChecks) * DAY_MS;
    }
  }

  const latest = evidence[evidence.length - 1];
  const lastIncorrect = latest.outcome !== "correct";
  const steadyAcrossTime = !lastIncorrect && spacedChecks >= 3 &&
    firstSuccessfulAt !== null && latest.at - firstSuccessfulAt >= 7 * DAY_MS &&
    uniqueQuestions.size >= 2;
  const due = !lastIncorrect && nextReviewAt <= now;
  const status = lastIncorrect ? "review" : due ? "due" : steadyAcrossTime ? "steady" : "building";
  const latestResponse = latest.incorrectResponses[latest.incorrectResponses.length - 1];
  const reason = lastIncorrect
    ? latestResponse?.misconception
      ? `A recent response suggests: ${latestResponse.misconception}`
      : latestResponse?.response
        ? `The latest response was “${latestResponse.response}”; the correct answer was “${latestResponse.correctAnswer}”.`
        : "The latest retrieval was unanswered."
    : due
      ? "The next spaced retrieval check is due."
      : steadyAcrossTime
        ? `${spacedChecks + 1} successful checks include distinct questions across more than a week.`
        : `${correctChecks} successful check${correctChecks === 1 ? "" : "s"} recorded; more spaced evidence is needed.`;
  const recommendation = lastIncorrect
    ? "Review the explanation, then try a fresh recall question tomorrow."
    : due
      ? "Take a short retrieval quiz without notes."
      : steadyAcrossTime
        ? "Keep the next spaced check; this is evidence of recent recall, not a guarantee of mastery."
        : "Continue with another short quiz after a gap; study time alone does not change this status.";

  return {
    status,
    evidenceCount: evidence.length,
    correctChecks,
    missedChecks,
    spacedChecks,
    uniqueQuestions: uniqueQuestions.size,
    lastOutcome: latest.outcome,
    lastEvidenceAt: new Date(latest.at).toISOString(),
    nextReviewAt: Number.isFinite(nextReviewAt) ? new Date(nextReviewAt).toISOString() : null,
    reason,
    recommendation
  };
}

export function getNextLearningAction(topics, attempts = [], focusSessions = [], assessments = [], now = Date.now()) {
  if (!Array.isArray(topics) || !Array.isArray(attempts) ||
      !Array.isArray(focusSessions) || !Array.isArray(assessments)) {
    throw new TypeError("Learning history must be provided as arrays.");
  }
  const candidates = topics.map(topic => {
    const mastery = calculateTopicMastery(topic, attempts, now);
    const latestFocus = focusSessions
      .filter(session => session && session.topicId === topic.id && Date.parse(session.endedAt || session.startedAt) > 0)
      .sort((a, b) => Date.parse(b.endedAt || b.startedAt) - Date.parse(a.endedAt || a.startedAt))[0];
    const latestRetrieval = Date.parse(mastery.lastEvidenceAt || "");
    const focusedSinceRetrieval = latestFocus &&
      (!Number.isFinite(latestRetrieval) || Date.parse(latestFocus.endedAt || latestFocus.startedAt) > latestRetrieval);
    const latestAssessment = assessments
      .filter(item => item && Array.isArray(item.topicIds) && item.topicIds.includes(topic.id) &&
        item.earnedMarks !== null && item.earnedMarks !== undefined)
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))[0];
    let priority = 10;
    let reason = mastery.recommendation;
    if (mastery.status === "review") priority = 0;
    else if (mastery.status === "due") priority = 1;
    else if (mastery.status === "unassessed") priority = focusedSinceRetrieval ? 2 : 3;
    else if (mastery.status === "building" && mastery.nextReviewAt && Date.parse(mastery.nextReviewAt) <= now) priority = 1;
    if (focusedSinceRetrieval && mastery.status === "unassessed") {
      reason = "You recorded focus time for this topic, but time spent is not evidence of recall. Try a short retrieval quiz.";
    } else if (latestAssessment && mastery.status === "unassessed") {
      reason = `“${latestAssessment.name}” covers this topic, but its overall mark cannot be attributed to the topic. A short retrieval quiz can check it directly.`;
    }
    return { topic, mastery, priority, reason };
  }).filter(item => item.priority < 10)
    .sort((a, b) => a.priority - b.priority ||
      Date.parse(a.mastery.nextReviewAt || a.mastery.lastEvidenceAt || "") -
      Date.parse(b.mastery.nextReviewAt || b.mastery.lastEvidenceAt || ""));
  if (!candidates.length) return null;
  return { topic: candidates[0].topic, reason: candidates[0].reason, status: candidates[0].mastery.status };
}
