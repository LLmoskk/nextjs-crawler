# nextjs-crawler

[中文说明](./README.md)

An AI-assisted web crawling demo built with Next.js, Vercel AI SDK, and `agent-browser`.

After a user enters a target URL, the server launches a browser, navigates the page, detects login requirements, pauses when manual intervention is needed, and streams screenshots plus task status back to the UI. Once the user finishes login or QR scanning, the task can resume and return a summarized result.

## Features

- AI-driven web navigation and extraction over a streaming chat interface
- Automatic login-page detection for sign-in, QR, verification, and 2FA flows
- Pause/resume workflow for browser tasks
- Chromium automation powered by `agent-browser`
- Next.js App Router frontend with shared UI components from `packages/ui`
- Monorepo structure with dedicated `web`, `api`, `db`, and `env` packages

## Stack

- Next.js 15
- React 19
- Vercel AI SDK 5
- `agent-browser`
- oRPC
- Drizzle ORM
- PostgreSQL
- Tailwind CSS 4
- Biome
- Turborepo
- pnpm workspace

## Project Structure

```text
nextjs-crawler/
├── apps/
│   └── web/                 # Web UI and chat / crawler API
├── packages/
│   ├── api/                 # Shared API definitions
│   ├── db/                  # Drizzle and database setup
│   ├── env/                 # Environment validation
│   ├── ui/                  # Shared UI components
│   └── config/              # Shared TS config
├── package.json
├── turbo.json
└── pnpm-workspace.yaml
```

## Requirements

- Node.js 20+
- pnpm 10+
- A reachable PostgreSQL instance
- An OpenAI-compatible model endpoint
- A local environment capable of launching Chromium

## Environment Variables

Create `apps/web/.env` with at least:

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/nextjs_crawler
CORS_ORIGIN=http://localhost:3001
OPENAI_API_KEY=your_api_key
OPENAI_BASE_URL=https://your-openai-compatible-endpoint/v1
OPENAI_MODEL=gpt-4.1-mini
AGENT_BROWSER_HEADLESS=false
```

Notes:

- `DATABASE_URL` is still required because the DB package initializes from it
- `CORS_ORIGIN` must be a valid URL, typically `http://localhost:3001` in development
- `AGENT_BROWSER_HEADLESS=false` is useful for debugging login and QR flows locally

## Quick Start

1. Install dependencies

```bash
pnpm install
```

2. Configure environment variables

Put the required values into `apps/web/.env`.

3. Initialize database connectivity

```bash
pnpm run db:push
```

There are no actual tables yet, but this still validates the database connection early.

4. Start development

```bash
pnpm run dev
```

Then open `http://localhost:3001`.

## Usage

1. Enter a target website URL
2. Click "开始爬取"
3. The agent opens and navigates the page
4. If login, QR scan, or verification is detected, the task pauses and returns a screenshot
5. Complete the login manually
6. Click "已登录，继续执行" to resume
7. The agent returns the final URL, title, extracted text, snapshot, and step log
