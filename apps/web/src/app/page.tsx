"use client";

import { useChat } from "@ai-sdk/react";
import { Button } from "@nextjs-crawler/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@nextjs-crawler/ui/components/card";
import { Input } from "@nextjs-crawler/ui/components/input";
import { DefaultChatTransport } from "ai";
import { Globe, Lock, Play, RefreshCw, ScanSearch } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import type {
	BrowserLoginRequiredData,
	BrowserResultData,
	BrowserScreenshotData,
	BrowserSessionData,
	BrowserStatusData,
	CrawlerUIMessage,
} from "@/lib/ai/types";

function extractPlainText(message: CrawlerUIMessage) {
	return message.parts
		.filter((part) => part.type === "text")
		.map((part) => part.text)
		.join("");
}

function renderToolPart(part: unknown) {
	try {
		return JSON.stringify(part, null, 2);
	} catch {
		return String(part);
	}
}

function renderValue(value: unknown) {
	if (typeof value === "string") {
		return value;
	}

	if (value == null) {
		return "";
	}

	try {
		return JSON.stringify(value);
	} catch {
		return String(value);
	}
}

function getContentModeLabel(contentMode: BrowserResultData["contentMode"]) {
	switch (contentMode) {
		case "article":
			return "文章正文";
		case "main":
			return "主内容区域";
		case "fallback":
			return "页面文本回退";
	}
}

function getContentModeDescription(contentMode: BrowserResultData["contentMode"]) {
	switch (contentMode) {
		case "article":
			return "已使用通用正文算法提取文章主体。";
		case "main":
			return "未识别到稳定文章结构，已回退到页面主内容区域。";
		case "fallback":
			return "正文识别失败，当前展示的是页面文本回退结果。";
	}
}

export default function Home() {
	const [url, setUrl] = useState("");
	const [taskId, setTaskId] = useState<string | null>(null);
	const [browserStatus, setBrowserStatus] = useState<BrowserStatusData | null>(
		null,
	);
	const [latestScreenshot, setLatestScreenshot] =
		useState<BrowserScreenshotData | null>(null);
	const [loginRequirement, setLoginRequirement] =
		useState<BrowserLoginRequiredData | null>(null);
	const [result, setResult] = useState<BrowserResultData | null>(null);

	const { messages, sendMessage, setMessages, status, stop } =
		useChat<CrawlerUIMessage>({
		transport: new DefaultChatTransport({
			api: "/api/chat",
		}),
		experimental_throttle: 50,
		onData: (part) => {
			const typedPart = part as
				| { type: "data-browser-session"; data: BrowserSessionData }
				| { type: "data-browser-status"; data: BrowserStatusData }
				| { type: "data-browser-screenshot"; data: BrowserScreenshotData }
				| {
						type: "data-browser-login-required";
						data: BrowserLoginRequiredData;
				  }
				| { type: "data-browser-result"; data: BrowserResultData };

			if (typedPart.type === "data-browser-session") {
				setTaskId(typedPart.data.taskId);
			}

			if (typedPart.type === "data-browser-status") {
				setBrowserStatus(typedPart.data);

				if (typedPart.data.status !== "waiting_for_login") {
					setLoginRequirement(null);
				}
			}

			if (typedPart.type === "data-browser-screenshot") {
				setLatestScreenshot(typedPart.data);
			}

			if (typedPart.type === "data-browser-login-required") {
				setLoginRequirement(typedPart.data);
				setBrowserStatus({
					taskId: typedPart.data.taskId,
					status: "waiting_for_login",
					url: typedPart.data.url,
					title: typedPart.data.title,
					message: typedPart.data.message,
				});
			}

			if (typedPart.type === "data-browser-result") {
				setResult(typedPart.data);
			}
		},
		onError: (error) => {
			toast.error(error.message);
		},
		});

	const canStart = status === "ready" && url.trim().length > 0;
	const canResume =
		status === "ready" &&
		browserStatus?.status === "waiting_for_login" &&
		Boolean(taskId);

	const assistantMessages = useMemo(
		() => messages.filter((message) => message.role !== "system"),
		[messages],
	);

	function startCrawl() {
		const target = url.trim();
		if (!target) {
			return;
		}

		setMessages([]);
		setTaskId(null);
		setBrowserStatus(null);
		setLatestScreenshot(null);
		setLoginRequirement(null);
		setResult(null);

		sendMessage(
			{
				text: `请抓取这个网站并返回关键内容：${target}`,
			},
			{
				body: {
					triggerMode: "start",
					targetUrl: target,
				},
			},
		);
	}

	function resumeCrawl() {
		if (!taskId) {
			toast.error("当前没有可恢复的任务。");
			return;
		}

		sendMessage(
			{
				text: "我已经完成登录或扫码，请继续执行。",
			},
			{
				body: {
					triggerMode: "resume",
					taskId,
				},
			},
		);
	}

	return (
		<div className="mx-auto grid h-full w-full max-w-7xl gap-4 px-4 py-4 lg:grid-cols-[1.05fr_0.95fr]">
			<section className="grid min-h-0 gap-4">
				<Card className="border-foreground/15">
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-base">
							<ScanSearch className="size-4" />
							AI Crawler
						</CardTitle>
						<CardDescription>
							输入目标网站后，Agent
							会自动浏览页面；遇到登录页会暂停并把截图回传给你。
						</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-3">
						<div className="flex items-center gap-2">
							<Globe className="size-4 text-muted-foreground" />
							<Input
								placeholder="https://example.com"
								value={url}
								onChange={(event) => setUrl(event.currentTarget.value)}
							/>
						</div>
					</CardContent>
					<CardFooter className="gap-2">
						<Button disabled={!canStart} onClick={startCrawl}>
							<Play className="size-4" />
							开始爬取
						</Button>
						<Button
							disabled={!canResume}
							onClick={resumeCrawl}
							variant="outline"
						>
							<RefreshCw className="size-4" />
							已登录，继续执行
						</Button>
						{(status === "submitted" || status === "streaming") && (
							<Button onClick={stop} variant="ghost">
								停止
							</Button>
						)}
					</CardFooter>
				</Card>

				<Card className="min-h-0 flex-1 border-foreground/15">
					<CardHeader>
						<CardTitle>聊天与步骤</CardTitle>
						<CardDescription>
							基于 Vercel AI SDK chat stream 渲染 agent 文本与工具调用。
						</CardDescription>
					</CardHeader>
					<CardContent className="grid min-h-0 gap-3 overflow-y-auto">
						{assistantMessages.length === 0 ? (
							<div className="border border-foreground/15 border-dashed p-4 text-muted-foreground text-xs">
								还没有任务。输入一个网站地址后开始。
							</div>
						) : (
							assistantMessages.map((message) => {
								const plainText = extractPlainText(message);

								return (
									<div
										key={message.id}
										className="grid gap-2 border border-foreground/10 p-3 text-xs"
									>
										<div className="font-medium text-[11px] text-muted-foreground uppercase tracking-[0.2em]">
											{message.role === "user" ? "USER" : "ASSISTANT"}
										</div>

										{plainText ? (
											<div className="whitespace-pre-wrap text-sm">
												{plainText}
											</div>
										) : null}

										{message.parts
											.filter((part) => `${part.type}`.startsWith("tool-"))
											.map((part, index) => (
												<pre
													key={`${message.id}-tool-${index}`}
													className="overflow-x-auto border border-foreground/10 bg-muted/30 p-2 text-[11px]"
												>
													{renderToolPart(part)}
												</pre>
											))}
									</div>
								);
							})
						)}
					</CardContent>
				</Card>
			</section>

			<section className="grid min-h-0 gap-4">
				<Card className="border-foreground/15">
					<CardHeader>
						<CardTitle>浏览器状态</CardTitle>
						<CardDescription>
							{browserStatus?.message ??
								"Agent 的最新页面状态、登录等待和截图会显示在这里。"}
						</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-3">
						<div className="grid gap-1 border border-foreground/10 p-3 text-xs">
							<div>
								<span className="text-muted-foreground">任务：</span>
								{taskId ?? "未启动"}
							</div>
							<div>
								<span className="text-muted-foreground">状态：</span>
								{renderValue(browserStatus?.status ?? "idle")}
							</div>
							<div>
								<span className="text-muted-foreground">页面：</span>
								{renderValue(
									browserStatus?.title ?? latestScreenshot?.title ?? "暂无",
								)}
							</div>
							<div className="truncate">
								<span className="text-muted-foreground">URL：</span>
								{renderValue(
									browserStatus?.url ?? latestScreenshot?.url ?? "暂无",
								)}
							</div>
						</div>

						{loginRequirement ? (
							<div className="grid gap-2 border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
								<div className="flex items-center gap-2 font-medium text-amber-700 dark:text-amber-300">
									<Lock className="size-4" />
									需要人工登录
								</div>
								<div>{loginRequirement.message}</div>
								<div className="text-muted-foreground">
									在右侧截图对应页面完成扫码或登录，然后点击“已登录，继续执行”。
								</div>
							</div>
						) : null}

						<div className="overflow-hidden border border-foreground/10 bg-muted/20">
							{latestScreenshot?.imageUrl ? (
								<div className="h-[28rem] overflow-auto">
									<img
										alt={latestScreenshot.label ?? "Browser screenshot"}
										className="h-auto w-full object-top"
										src={latestScreenshot.imageUrl}
									/>
								</div>
							) : (
								<div className="flex min-h-72 items-center justify-center p-6 text-muted-foreground text-xs">
									暂无浏览器截图
								</div>
							)}
						</div>
					</CardContent>
				</Card>

				<Card className="min-h-0 flex-1 border-foreground/15">
					<CardHeader>
						<CardTitle>提取结果</CardTitle>
						<CardDescription>
							抓取完成后，这里展示最终页面文本与 agent 步骤。
						</CardDescription>
					</CardHeader>
					<CardContent className="grid min-h-0 gap-3 overflow-y-auto">
						{result ? (
							<>
								<div className="grid gap-1 border border-foreground/10 p-3 text-xs">
									<div>
										<span className="text-muted-foreground">标题：</span>
										{renderValue(result.title)}
									</div>
									<div className="truncate">
										<span className="text-muted-foreground">最终 URL：</span>
										{renderValue(result.finalUrl)}
									</div>
								</div>

								<div className="grid gap-2">
									<div className="flex items-center justify-between gap-3">
										<div className="font-medium text-muted-foreground text-xs uppercase tracking-[0.2em]">
											内容
										</div>
										<div className="text-muted-foreground text-xs">
											{getContentModeLabel(result.contentMode)}
										</div>
									</div>
									<div className="text-muted-foreground text-xs">
										{getContentModeDescription(result.contentMode)}
									</div>
									<div className="max-h-72 overflow-y-auto whitespace-pre-wrap border border-foreground/10 p-3 text-sm">
										{result.contentText || "没有提取到可用页面文本。"}
									</div>
								</div>

								<div className="grid gap-2">
									<div className="font-medium text-muted-foreground text-xs uppercase tracking-[0.2em]">
										步骤
									</div>
									<div className="grid gap-2">
										{result.steps.map((step, index) => (
											<div
												key={`${step}-${index}`}
												className="border border-foreground/10 px-3 py-2 text-xs"
											>
												{step}
											</div>
										))}
									</div>
								</div>
							</>
						) : (
							<div className="border border-foreground/15 border-dashed p-4 text-muted-foreground text-xs">
								任务完成后会在这里显示提取结果。
							</div>
						)}
					</CardContent>
				</Card>
			</section>
		</div>
	);
}
