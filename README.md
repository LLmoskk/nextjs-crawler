# nextjs-crawler

[English](./README.en.md)

一个基于 Next.js、Vercel AI SDK 和 `agent-browser` 的 AI 网页爬取 Demo。

用户输入目标网址后，服务端会启动浏览器自动访问页面、检测登录态、在需要人工介入时暂停任务并回传截图；用户完成登录或扫码后，可以继续执行并获取页面核心内容摘要。

## 项目特点

- AI 驱动的网页访问流程，基于流式 chat 接口返回状态、截图和结果
- 内置登录态检测，遇到登录页、扫码页、验证码或二次验证时主动暂停
- 支持“开始爬取 / 登录后继续执行”的任务恢复体验
- 使用 `agent-browser` 驱动 Chromium 浏览器执行导航、点击、输入、截图等动作
- 前端基于 Next.js App Router，UI 使用共享的 `packages/ui`
- Monorepo 结构，包含 `web`、`api`、`db`、`env` 等包

## 技术栈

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

## 目录结构

```text
nextjs-crawler/
├── apps/
│   └── web/                 # Web UI 与 chat / crawler API
├── packages/
│   ├── api/                 # 共享 API 定义
│   ├── db/                  # Drizzle 与数据库配置
│   ├── env/                 # 环境变量校验
│   ├── ui/                  # 共享 UI 组件
│   └── config/              # 共享 TS 配置
├── package.json
├── turbo.json
└── pnpm-workspace.yaml
```

## 环境要求

- Node.js 20+
- pnpm 10+
- 可用的 PostgreSQL 实例
- 可用的 OpenAI-compatible 模型服务
- 本地可启动 Chromium 的运行环境

## 环境变量

建议在 `apps/web/.env` 中至少配置以下变量：

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/nextjs_crawler
CORS_ORIGIN=http://localhost:3001
OPENAI_API_KEY=your_api_key
OPENAI_BASE_URL=https://your-openai-compatible-endpoint/v1
OPENAI_MODEL=gpt-4.1-mini
AGENT_BROWSER_HEADLESS=false
```

说明：

- `DATABASE_URL` 当前仍是必填，因为数据库包初始化时会读取它
- `CORS_ORIGIN` 需要是合法 URL，开发环境通常填 `http://localhost:3001`
- `AGENT_BROWSER_HEADLESS=false` 便于本地调试登录、扫码和页面行为

## 快速开始

1. 安装依赖

```bash
pnpm install
```

2. 配置环境变量

在 `apps/web/.env` 中写入上面的配置。

3. 初始化数据库配置

```bash
pnpm run db:push
```

虽然当前没有实际表结构，这一步可以提前验证数据库连接是否正常。

4. 启动开发环境

```bash
pnpm run dev
```

然后访问 `http://localhost:3001`。

## 使用方式

1. 在页面输入目标网站 URL
2. 点击“开始爬取”
3. Agent 自动打开页面并尝试导航
4. 如果检测到登录、扫码或验证码，会暂停并回传截图
5. 你在浏览器中完成登录后，点击“已登录，继续执行”
6. Agent 继续执行，并返回页面标题、正文文本片段、页面快照和步骤记录

## English

For the English version, see [README.en.md](./README.en.md).
