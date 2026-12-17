
# About

Study Buddy is a calm, private O Level study planner that combines task planning, focus tracking, notes, syllabus-based topic mastery, quizzes, grade tracking and AI assistance.

## Features

- Capture and organise study tasks by subject, deadline, type, importance and estimated duration
- Automatic subject and date extraction from quick task text
- Dashboard, exam countdown, overdue-task rescheduling and deadline reminders
- Focus timer with pause, breaks and saved study sessions
- Practice and timed quiz modes
- AI-generated five-question quizzes based on up to three student notes
- Optional AI study chat
- Syllabus text import for creating numbered topic hierarchies
- Topic-linked quiz evidence and spaced-retrieval mastery status
- Weighted assessment tracking and grade projections
- Local JSON, CSV and calendar import/export
- Offline static app caching through a service worker
- Custom themes, profile preferences, text size and contrast options

## Technology stack

- HTML5 and CSS3
- Vanilla JavaScript
- JavaScript ES modules
- Node.js native HTTP server
- Groq OpenAI-compatible Chat Completions API
- localStorage and IndexedDB
- Service Worker and Web App Manifest
- Lucide SVG icon sprite

No frontend framework or package installation is required.

## AI features

The optional AI features use Groq and, by default, the `openai/gpt-oss-120b` model.

- **Study chat:** sends the student's message and selected profile fields to Groq.
- **AI quiz:** sends the subject, optional topic and up to three recent notes to Groq, then validates the returned five-question JSON quiz locally.

The server protects the API key by keeping it outside browser code.

## Run locally

### 1. Configure environment

Copy the example configuration:

```powershell
Copy-Item .env.example .env

```

Edit `.env` and provide a Groq API key:

```env
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b
PORT=8080

```

An API key is optional. Without it, the planner remains usable and the live AI features are disabled.

Never commit `.env` or publish an API key. `.env` is excluded by `.gitignore`.

### 2. Start the server

```powershell
node server.mjs

```

Open `http://127.0.0.1:8080`.

