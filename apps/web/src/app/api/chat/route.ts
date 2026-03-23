import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { env } from "@nextjs-crawler/env/server";
import {
	convertToModelMessages,
	createUIMessageStream,
	createUIMessageStreamResponse,
	type InferUIMessageChunk,
	stepCountIs,
	streamText,
	tool,
	type UIMessage,
	type UIMessageStreamWriter,
} from "ai";
import { z } from "zod";

import type {
	BrowserResultData,
	BrowserStatusData,
	CrawlerTaskStatus,
	CrawlerUIMessage,
} from "@/lib/ai/types";
import {
	type CrawlTask,
	cleanupExpiredTasks,
	createTask,
	getTask,
	touchTask,
} from "@/lib/crawler/session-store";
import { extractPageContent } from "@/lib/crawler/content-extractor";

export const runtime = "nodejs";
export const maxDuration = 120;

const systemPrompt = `
你是一个谨慎的网页爬取 agent。
目标是帮助用户访问目标网站、浏览页面、点击必要元素，并提取当前页面核心文本内容。

规则：
1. 优先使用最少步骤完成导航与提取。
2. 只有在页面明确出现登录表单、密码框、验证码输入框、扫码登录弹层，或正文被登录墙阻断时，才调用 requestUserLogin 工具并停止继续操作。不要因为正文、评论、按钮文案里提到“登录”就暂停。
3. 不要在不确定时盲点危险按钮，不要提交支付或删除类操作。
4. 页面完成后调用 extractPageContent 工具，再用中文简短总结结果。
5. 点击、输入前先尽量根据稳定 selector 描述目标。
`;

const requestSchema = z.object({
	messages: z.array(z.any()),
	triggerMode: z.enum(["start", "resume"]).default("start"),
	taskId: z.string().optional(),
	targetUrl: z.string().optional(),
});

function createInstructionMessage(): CrawlerUIMessage {
	return {
		id: "crawler-system-instructions",
		role: "user",
		parts: [
			{
				type: "text",
				text: `请严格遵守以下代理规则，并继续处理用户接下来的请求：\n${systemPrompt}`,
			},
		],
	};
}

function getModel() {
	if (!env.OPENAI_API_KEY || !env.OPENAI_BASE_URL || !env.OPENAI_MODEL) {
		throw new Error(
			"Missing OPENAI_API_KEY, OPENAI_BASE_URL, or OPENAI_MODEL.",
		);
	}

	const provider = createOpenAICompatible({
		name: "compatible-openai",
		apiKey: env.OPENAI_API_KEY,
		baseURL: env.OPENAI_BASE_URL,
		includeUsage: true,
	});

	return provider.chatModel(env.OPENAI_MODEL);
}

function normalizeTargetUrl(rawUrl: string) {
	const prefixed = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
	return z.url().parse(prefixed);
}

function statusData(
	task: CrawlTask,
	patch: Omit<BrowserStatusData, "taskId" | "status"> & {
		status?: CrawlerTaskStatus;
	},
): BrowserStatusData {
	return {
		taskId: task.id,
		status: patch.status ?? task.status,
		url: patch.url ?? task.latestUrl,
		title: patch.title ?? task.latestTitle,
		stepLabel: patch.stepLabel,
		message: patch.message,
	};
}

type StreamWriter = Pick<
	UIMessageStreamWriter<CrawlerUIMessage>,
	"write" | "merge"
>;

async function emitScreenshot(
	writer: StreamWriter,
	task: CrawlTask,
	label: string,
) {
	const screenshot = await task.runtime.screenshot(label);
	const [url, title] = await Promise.all([
		task.runtime.getUrl(),
		task.runtime.getTitle(),
	]);
	task.latestScreenshot = screenshot.imageUrl;
	task.latestUrl = url;
	task.latestTitle = title;

	writer.write({
		type: "data-browser-screenshot",
		id: `browser-screenshot-${task.id}`,
		data: {
			taskId: task.id,
			imageUrl: screenshot.imageUrl,
			url,
			title,
			label,
		},
	});
}

async function moveToWaitingForLogin(
	writer: StreamWriter,
	task: CrawlTask,
	message: string,
) {
	task.status = "waiting_for_login";
	touchTask(task);
	await emitScreenshot(writer, task, "login-required");

	writer.write({
		type: "data-browser-status",
		id: `browser-status-${task.id}`,
		data: statusData(task, {
			status: "waiting_for_login",
			stepLabel: "等待用户登录",
			message,
		}),
	});

	writer.write({
		type: "data-browser-login-required",
		id: `browser-login-${task.id}`,
		data: {
			taskId: task.id,
			url: task.latestUrl,
			title: task.latestTitle,
			message,
			screenshotUrl: task.latestScreenshot ?? "",
		},
	});
}

async function inspectForLogin(
	writer: StreamWriter,
	task: CrawlTask,
	stepLabel: string,
) {
	const signal = await task.runtime.detectLoginSignals();
	task.latestUrl = signal.url;
	task.latestTitle = signal.title;

	if (signal.matched) {
		await moveToWaitingForLogin(
			writer,
			task,
			"检测到当前页面可能需要登录或扫码。请在右侧预览中完成登录，然后点击继续执行。",
		);
	} else {
		writer.write({
			type: "data-browser-status",
			id: `browser-status-${task.id}`,
			data: statusData(task, {
				status: task.status,
				stepLabel,
				url: signal.url,
				title: signal.title,
			}),
		});
	}
}

async function buildResult(task: CrawlTask): Promise<BrowserResultData> {
	const pageSummary = await task.runtime.summarizePage(extractPageContent);

	return {
		taskId: task.id,
		url: task.targetUrl,
		finalUrl: pageSummary.finalUrl,
		title: pageSummary.title,
		contentText: pageSummary.contentText,
		contentMode: pageSummary.contentMode,
		snapshot: pageSummary.snapshot,
		steps: [...task.steps],
	};
}

function assertRunnable(task: CrawlTask) {
	if (task.status === "waiting_for_login") {
		throw new Error(
			"Crawler is waiting for the user to finish login. Ask the user to click continue.",
		);
	}
}

function appendStep(task: CrawlTask, step: string) {
	task.steps.push(step);
	touchTask(task);
}

export async function POST(request: Request) {
	const { messages, targetUrl, taskId, triggerMode } = requestSchema.parse(
		await request.json(),
	);
	const model = getModel();

	let task: CrawlTask;

	if (triggerMode === "resume") {
		if (!taskId) {
			return Response.json(
				{ error: "taskId is required for resume." },
				{ status: 400 },
			);
		}

		const existingTask = getTask(taskId);
		if (!existingTask) {
			return Response.json(
				{ error: "Task not found or expired." },
				{ status: 404 },
			);
		}

		existingTask.status = "resuming";
		touchTask(existingTask);
		task = existingTask;
	} else {
		if (!targetUrl) {
			return Response.json(
				{ error: "targetUrl is required." },
				{ status: 400 },
			);
		}

		task = createTask(normalizeTargetUrl(targetUrl));
		task.status = "running";
		await task.runtime.ensureLaunched(env.AGENT_BROWSER_HEADLESS ?? true);
	}

	await cleanupExpiredTasks();

	const stream = createUIMessageStream<CrawlerUIMessage>({
		execute: async ({ writer }) => {
			writer.write({
				type: "data-browser-session",
				id: `browser-session-${task.id}`,
				data: {
					taskId: task.id,
					status: task.status,
					targetUrl: task.targetUrl,
				},
			});

			writer.write({
				type: "data-browser-status",
				id: `browser-status-${task.id}`,
				data: statusData(task, {
					stepLabel: triggerMode === "resume" ? "恢复任务" : "初始化任务",
					message:
						triggerMode === "resume"
							? "浏览器会话已恢复，继续执行自动化操作。"
							: "浏览器会话已创建，开始访问目标网站。",
				}),
			});

			const result = streamText({
				model,
				messages: await convertToModelMessages([
					createInstructionMessage(),
					...(messages as CrawlerUIMessage[]),
				] as UIMessage[]),
				stopWhen: stepCountIs(12),
				abortSignal: request.signal,
				tools: {
					openPage: tool({
						description:
							"Open the target URL or another page URL in the current browser tab.",
						inputSchema: z.object({
							url: z.string().min(1),
						}),
						execute: async ({ url }) => {
							assertRunnable(task);
							appendStep(task, `Open page: ${url}`);

							const data = await task.runtime.navigate(normalizeTargetUrl(url));
							task.latestUrl = data.url;
							task.latestTitle = data.title;
							await emitScreenshot(writer, task, "page-opened");
							await inspectForLogin(writer, task, "页面已打开");

							return {
								status: task.status,
								...data,
							};
						},
					}),
					clickElement: tool({
						description: "Click an element by a stable CSS/text selector.",
						inputSchema: z.object({
							selector: z.string().min(1),
						}),
						execute: async ({ selector }) => {
							assertRunnable(task);
							appendStep(task, `Click element: ${selector}`);

							await task.runtime.click(selector);
							await emitScreenshot(writer, task, `clicked-${selector}`);
							await inspectForLogin(writer, task, "已点击页面元素");

							return {
								status: task.status,
								selector,
							};
						},
					}),
					typeIntoField: tool({
						description:
							"Type text into a field selected by a stable CSS/text selector.",
						inputSchema: z.object({
							selector: z.string().min(1),
							text: z.string(),
							clear: z.boolean().default(true),
						}),
						execute: async ({ selector, text, clear }) => {
							assertRunnable(task);
							appendStep(task, `Type into field: ${selector}`);

							await task.runtime.type(selector, text, clear);
							await emitScreenshot(writer, task, `typed-${selector}`);
							await inspectForLogin(writer, task, "已填写页面字段");

							return {
								status: task.status,
								selector,
							};
						},
					}),
					waitForElement: tool({
						description: "Wait for a selector to appear on the page.",
						inputSchema: z.object({
							selector: z.string().min(1),
							timeoutMs: z.number().int().positive().max(20000).default(10000),
						}),
						execute: async ({ selector, timeoutMs }) => {
							assertRunnable(task);
							appendStep(task, `Wait for selector: ${selector}`);

							await task.runtime.waitForSelector(selector, timeoutMs);
							await inspectForLogin(writer, task, "等待页面元素完成");

							return {
								selector,
								timeoutMs,
							};
						},
					}),
					captureScreenshot: tool({
						description:
							"Capture the current browser screenshot and send it to the UI.",
						inputSchema: z.object({
							label: z.string().default("manual-capture"),
						}),
						execute: async ({ label }) => {
							assertRunnable(task);
							appendStep(task, `Capture screenshot: ${label}`);

							await emitScreenshot(writer, task, label);
							return {
								taskId: task.id,
								label,
								imageUrl: task.latestScreenshot,
							};
						},
					}),
					requestUserLogin: tool({
						description:
							"Use this when the current page requires login, QR code scan, verification, or captcha. This pauses the crawler until the user clicks continue.",
						inputSchema: z.object({
							reason: z.string().min(1),
						}),
						execute: async ({ reason }) => {
							appendStep(task, `Pause for login: ${reason}`);
							await moveToWaitingForLogin(writer, task, reason);

							return {
								taskId: task.id,
								status: task.status,
								reason,
							};
						},
					}),
					extractPageContent: tool({
						description:
							"Extract the current page content and mark the task as completed.",
						inputSchema: z.object({
							note: z.string().optional(),
						}),
						execute: async ({ note }) => {
							assertRunnable(task);
							appendStep(task, `Extract content${note ? `: ${note}` : ""}`);

							const pageResult = await buildResult(task);
							task.result = pageResult;
							task.status = "completed";
							touchTask(task);

							writer.write({
								type: "data-browser-result",
								id: `browser-result-${task.id}`,
								data: pageResult,
							});

							writer.write({
								type: "data-browser-status",
								id: `browser-status-${task.id}`,
								data: statusData(task, {
									status: "completed",
									stepLabel: "抓取完成",
									url: pageResult.finalUrl,
									title: pageResult.title,
								}),
							});

							return pageResult;
						},
					}),
				},
				onFinish: async () => {
					if (task.status === "running" || task.status === "resuming") {
						const fallbackResult = await buildResult(task);
						task.result = fallbackResult;
						task.status = "completed";

						writer.write({
							type: "data-browser-result",
							id: `browser-result-${task.id}`,
							data: fallbackResult,
						});

						writer.write({
							type: "data-browser-status",
							id: `browser-status-${task.id}`,
							data: statusData(task, {
								status: "completed",
								stepLabel: "抓取完成",
								url: fallbackResult.finalUrl,
								title: fallbackResult.title,
							}),
						});
					}
				},
			});

			writer.merge(
				result.toUIMessageStream({
					originalMessages: messages as CrawlerUIMessage[],
				}) as ReadableStream<InferUIMessageChunk<CrawlerUIMessage>>,
			);
		},
	});

	return createUIMessageStreamResponse({
		stream,
		headers: {
			"x-crawler-task-id": task.id,
		},
	});
}
