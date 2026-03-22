import type { BrowserResultData, CrawlerTaskStatus } from "@/lib/ai/types";
import { AgentBrowserRuntime } from "@/lib/crawler/agent-browser";

export interface CrawlTask {
	id: string;
	targetUrl: string;
	status: CrawlerTaskStatus;
	runtime: AgentBrowserRuntime;
	latestScreenshot?: string;
	latestUrl?: string;
	latestTitle?: string;
	result?: BrowserResultData;
	steps: string[];
	expiresAt: number;
}

const TASK_TTL_MS = 1000 * 60 * 30;

function getStore() {
	const globalStore = globalThis as typeof globalThis & {
		__crawlerTasks?: Map<string, CrawlTask>;
	};

	if (!globalStore.__crawlerTasks) {
		globalStore.__crawlerTasks = new Map<string, CrawlTask>();
	}

	return globalStore.__crawlerTasks;
}

function makeId() {
	return Math.random().toString(36).slice(2, 10);
}

export function createTask(targetUrl: string) {
	cleanupExpiredTasks();

	const task: CrawlTask = {
		id: makeId(),
		targetUrl,
		status: "idle",
		runtime: new AgentBrowserRuntime(),
		steps: [],
		expiresAt: Date.now() + TASK_TTL_MS,
	};

	getStore().set(task.id, task);

	return task;
}

export function getTask(taskId: string) {
	cleanupExpiredTasks();
	return getStore().get(taskId);
}

export function touchTask(task: CrawlTask) {
	task.expiresAt = Date.now() + TASK_TTL_MS;
}

export async function cleanupExpiredTasks() {
	const store = getStore();
	const now = Date.now();

	for (const [taskId, task] of store.entries()) {
		if (task.expiresAt > now) {
			continue;
		}

		task.status = "expired";
		await task.runtime.close().catch(() => undefined);
		store.delete(taskId);
	}
}

export async function destroyTask(taskId: string) {
	const task = getStore().get(taskId);
	if (!task) {
		return;
	}

	await task.runtime.close().catch(() => undefined);
	getStore().delete(taskId);
}
