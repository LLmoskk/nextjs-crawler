import { executeCommand } from "agent-browser/dist/actions.js";
import { BrowserManager } from "agent-browser/dist/browser.js";

export interface PageSummary {
	finalUrl: string;
	title: string;
	contentText: string;
	contentMode: "article" | "main" | "fallback";
	snapshot: string;
}

interface ExtractedPageContent {
	contentText: string;
	contentMode: "article" | "main" | "fallback";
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
			script: expression,
		});

		return result.result;
	}

	async content() {
		const result = await this.execute<{ html: string }>({
			action: "content",
		});

		return result.html;
	}

	async summarizePage(
		extractContent: (html: string, url: string) => ExtractedPageContent,
	): Promise<PageSummary> {
		const [finalUrl, title, snapshot, html] = await Promise.all([
			this.getUrl(),
			this.getTitle(),
			this.snapshot(),
			this.content(),
		]);
		const { contentText, contentMode } = extractContent(html, finalUrl);

		return {
			finalUrl,
			title,
			snapshot,
			contentText,
			contentMode,
		};
	}

	async detectLoginSignals() {
		const [url, title, signal] = await Promise.all([
			this.getUrl(),
			this.getTitle(),
			this.evaluate<{
				text: string;
				hasPasswordField: boolean;
				hasCaptchaField: boolean;
				hasLoginButton: boolean;
				hasLoginForm: boolean;
				hasAuthOverlay: boolean;
				hasQrAuthHint: boolean;
				hasContentLockHint: boolean;
			}>(
				`(() => {
          const text = document.body?.innerText?.slice(0, 4000) ?? "";
          const selectors = (items) =>
            items.some((selector) => document.querySelector(selector));
          const hasPasswordField = Boolean(
            document.querySelector('input[type="password"]'),
          );
          const hasCaptchaField = selectors([
            'input[name*="captcha" i]',
            'input[id*="captcha" i]',
            'input[placeholder*="验证码" i]',
            'input[name*="verify" i]',
            'input[id*="verify" i]',
            'input[autocomplete="one-time-code"]',
          ]);
          const hasLoginButton = Array.from(
            document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]'),
          ).some((element) => {
            const label = (element.textContent || element.getAttribute('value') || '').replace(/\\s+/g, ' ').trim();
            return /^(登录|立即登录|去登录|扫码登录|sign in|log in|login)$/i.test(label);
          });
          const hasLoginForm = Array.from(document.forms).some((form) => {
            const formText = form.innerText?.replace(/\\s+/g, ' ').trim() ?? '';
            const hasPassword = Boolean(form.querySelector('input[type="password"]'));
            const hasCredentialField = Boolean(
              form.querySelector('input[type="email"], input[type="tel"], input[name*="user" i], input[name*="login" i], input[autocomplete="username"]'),
            );
            return hasPassword || (hasCredentialField && /(登录|sign in|log in|login)/i.test(formText));
          });
          const hasAuthOverlay = selectors([
            '[class*="login-modal" i]',
            '[class*="signin-modal" i]',
            '[class*="auth-modal" i]',
            '[class*="login-dialog" i]',
            '[class*="login-popup" i]',
            '[data-login]',
            '[data-signin]',
          ]);
          const hasQrAuthHint = Array.from(document.querySelectorAll('img, canvas, [class*="qr" i], [class*="qrcode" i]')).some((element) => {
            const label = [
              element.getAttribute?.('alt') ?? '',
              element.getAttribute?.('aria-label') ?? '',
              element.getAttribute?.('title') ?? '',
              element.className ?? '',
            ].join(' ');
            return /(二维码|扫码|qrcode|qr code)/i.test(label);
          });
          const hasContentLockHint =
            /(登录后查看|登录后可见|请登录后查看|登录阅读全文|登录查看更多|continue reading after sign in|sign in to continue)/i.test(text);

          return {
            text,
            hasPasswordField,
            hasCaptchaField,
            hasLoginButton,
            hasLoginForm,
            hasAuthOverlay,
            hasQrAuthHint,
            hasContentLockHint,
          };
        })()`,
			),
		]);

		const titleSuggestsAuth =
			/(登录|扫码|sign in|log in|login|verify|验证码|二次验证|2fa)/i.test(title) &&
			/(login|signin|auth|passport|account|verify|captcha|oauth|sso)/i.test(url);
		const matched =
			signal.hasPasswordField ||
			signal.hasCaptchaField ||
			signal.hasLoginForm ||
			signal.hasQrAuthHint ||
			(signal.hasLoginButton && (signal.hasAuthOverlay || signal.hasQrAuthHint)) ||
			(signal.hasContentLockHint &&
				(signal.hasLoginButton ||
					signal.hasPasswordField ||
					signal.hasCaptchaField ||
					signal.hasAuthOverlay ||
					titleSuggestsAuth));

		return {
			matched,
			url,
			title,
			text: signal.text,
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
