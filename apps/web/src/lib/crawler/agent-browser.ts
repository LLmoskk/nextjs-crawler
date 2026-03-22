import { executeCommand } from "agent-browser/dist/actions.js";
import { BrowserManager } from "agent-browser/dist/browser.js";

export interface PageSummary {
	finalUrl: string;
	title: string;
	contentText: string;
	snapshot: string;
}

function toId() {
	return Math.random().toString(36).slice(2, 10);
}

export class AgentBrowserRuntime {
	private browser = new BrowserManager();

	async ensureLaunched(headless = true) {
		await this.execute({
			action: "launch",
			headless,
			viewport: {
				width: 1440,
				height: 960,
			},
			browser: "chromium",
		});
	}

	async navigate(url: string) {
		return this.execute<{ url: string; title: string }>({
			action: "navigate",
			url,
			waitUntil: "networkidle",
		});
	}

	async click(selector: string) {
		await this.execute({
			action: "click",
			selector,
		});
	}

	async type(selector: string, text: string, clear = true) {
		if (clear) {
			await this.execute({
				action: "fill",
				selector,
				value: text,
			});
			return;
		}

		await this.execute({
			action: "type",
			selector,
			text,
		});
	}

	async waitForSelector(selector: string, timeout = 10_000) {
		await this.execute({
			action: "wait",
			selector,
			timeout,
		});
	}

	async waitForTimeout(timeoutMs: number) {
		await this.execute({
			action: "wait",
			timeout: timeoutMs,
		});
	}

	async screenshot(label?: string) {
		const result = await this.execute<{ base64?: string; path?: string }>({
			action: "screenshot",
			fullPage: true,
		});

		return {
			label,
			imageUrl: result.base64 ? `data:image/png;base64,${result.base64}` : "",
		};
	}

	async getUrl() {
		const result = await this.execute<{ url: string }>({
			action: "url",
		});

		return result.url;
	}

	async getTitle() {
		const result = await this.execute<{ title: string }>({
			action: "title",
		});

		return result.title;
	}

	async snapshot() {
		const result = await this.execute<{ snapshot: string }>({
			action: "snapshot",
		});

		return result.snapshot;
	}

	async evaluate<T>(expression: string) {
		const result = await this.execute<{ result: T }>({
			action: "evaluate",
			expression,
		});

		return result.result;
	}

	async summarizePage(): Promise<PageSummary> {
		const [finalUrl, title, snapshot, contentText] = await Promise.all([
			this.getUrl(),
			this.getTitle(),
			this.snapshot(),
			this.evaluate<string>(
				`(() => {
          const body = document.body?.innerText ?? "";
          return body.slice(0, 12000);
        })()`,
			),
		]);

		return {
			finalUrl,
			title,
			snapshot,
			contentText,
		};
	}

	async detectLoginSignals() {
		const [url, title, text] = await Promise.all([
			this.getUrl(),
			this.getTitle(),
			this.evaluate<string>(
				`(() => {
          const body = document.body?.innerText ?? "";
          return body.slice(0, 4000);
        })()`,
			),
		]);

		const haystack = `${url}\n${title}\n${text}`.toLowerCase();
		const matched = [
			"login",
			"log in",
			"sign in",
			"扫码",
			"登录",
			"验证码",
			"verify",
			"2fa",
			"two-factor",
			"authenticator",
		].some((keyword) => haystack.includes(keyword));

		return {
			matched,
			url,
			title,
			text,
		};
	}

	async close() {
		if (this.browser.isLaunched()) {
			await this.browser.close();
		}
	}

	private async execute<T>(command: Record<string, unknown>) {
		const response = await executeCommand(
			{
				id: toId(),
				...command,
			} as never,
			this.browser,
		);

		if (!response.success) {
			throw new Error(response.error);
		}

		return response.data as T;
	}
}
