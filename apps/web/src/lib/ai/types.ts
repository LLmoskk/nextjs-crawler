import type { UIMessage } from "ai";

export type CrawlerTaskStatus =
	| "idle"
	| "running"
	| "waiting_for_login"
	| "resuming"
	| "completed"
	| "failed"
	| "cancelled"
	| "expired";

export interface BrowserStatusData {
	taskId: string;
	status: CrawlerTaskStatus;
	url?: string;
	title?: string;
	stepLabel?: string;
	message?: string;
}

export interface BrowserScreenshotData {
	taskId: string;
	imageUrl: string;
	url?: string;
	title?: string;
	label?: string;
}

export interface BrowserLoginRequiredData {
	taskId: string;
	url?: string;
	title?: string;
	message: string;
	screenshotUrl: string;
}

export interface BrowserSessionData {
	taskId: string;
	status: CrawlerTaskStatus;
	targetUrl: string;
}

export interface BrowserResultData {
	taskId: string;
	url: string;
	finalUrl: string;
	title: string;
	contentText: string;
	contentMode: "article" | "main" | "fallback";
	snapshot: string;
	steps: string[];
}

export interface CrawlerDataParts {
	[key: string]: unknown;
	"browser-session": BrowserSessionData;
	"browser-status": BrowserStatusData;
	"browser-screenshot": BrowserScreenshotData;
	"browser-login-required": BrowserLoginRequiredData;
	"browser-result": BrowserResultData;
}

export interface CrawlerMessageMetadata {
	model?: string;
	taskId?: string;
}

export type CrawlerUIMessage = UIMessage<
	CrawlerMessageMetadata,
	CrawlerDataParts
>;
