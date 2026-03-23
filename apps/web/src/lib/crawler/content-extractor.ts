import { Readability, isProbablyReaderable } from "@mozilla/readability";
import { JSDOM } from "jsdom";

export type ContentMode = "article" | "main" | "fallback";

export interface ExtractedPageContent {
	contentText: string;
	contentMode: ContentMode;
}

const MAX_CONTENT_LENGTH = 12_000;

const NOISE_SELECTORS = [
	"nav",
	"aside",
	"footer",
	"form",
	"dialog",
	"[role='navigation']",
	"[role='complementary']",
	"[aria-label*='comment' i]",
	"[aria-label*='评论' i]",
	".comment",
	".comments",
	".comment-list",
	".comment-box",
	".recommend",
	".recommendation",
	".related",
	".sidebar",
	".toc",
	".table-of-contents",
	".catalog",
	".share",
	".advertisement",
	".ad",
	".footer",
	".suspension-panel",
].join(", ");

const MAIN_CONTENT_SELECTORS = [
	"article",
	"main article",
	"main",
	"[role='main']",
	".article",
	".article-content",
	".article-body",
	".article-detail",
	".post-content",
	".post-body",
	".entry-content",
	".markdown-body",
	".rich-text",
	".content",
	"#content",
];

function normalizeText(text: string) {
	const lines = text
		.replace(/\u00a0/g, " ")
		.split("\n")
		.map((line) => line.replace(/\s+/g, " ").trim());

	const normalized: string[] = [];
	let previousBlank = true;

	for (const line of lines) {
		if (!line) {
			if (!previousBlank) {
				normalized.push("");
			}
			previousBlank = true;
			continue;
		}

		normalized.push(line);
		previousBlank = false;
	}

	return normalized.join("\n").trim().slice(0, MAX_CONTENT_LENGTH);
}

function cloneDocument(html: string, url: string) {
	return new JSDOM(html, { url }).window.document;
}

function removeNoise(document: Document) {
	for (const node of document.querySelectorAll(NOISE_SELECTORS)) {
		node.remove();
	}
}

function scoreElement(element: Element) {
	const text = element.textContent?.replace(/\s+/g, " ").trim() ?? "";
	const paragraphCount = element.querySelectorAll("p").length;
	const headingCount = element.querySelectorAll("h1, h2, h3").length;
	const articleHints = [
		"article",
		"post",
		"content",
		"entry",
		"markdown",
		"rich",
	].some((hint) => {
		const className = typeof element.className === "string" ? element.className : "";
		return (
			element.tagName.toLowerCase().includes(hint) ||
			className.toLowerCase().includes(hint) ||
			(element.getAttribute("id") ?? "").toLowerCase().includes(hint)
		);
	});

	return {
		text,
		score:
			text.length + paragraphCount * 120 + headingCount * 40 + (articleHints ? 400 : 0),
	};
}

function extractMainContent(html: string, url: string) {
	const document = cloneDocument(html, url);
	removeNoise(document);

	const candidates = MAIN_CONTENT_SELECTORS.flatMap((selector) =>
		Array.from(document.querySelectorAll(selector)),
	);

	const bestCandidate = candidates
		.map((candidate) => ({
			element: candidate,
			...scoreElement(candidate),
		}))
		.filter((candidate) => candidate.text.length >= 200)
		.sort((left, right) => right.score - left.score)[0];

	if (bestCandidate) {
		return normalizeText(bestCandidate.text);
	}

	const bestGenericBlock = Array.from(document.body?.querySelectorAll("section, div") ?? [])
		.map((candidate) => ({
			element: candidate,
			...scoreElement(candidate),
		}))
		.filter((candidate) => candidate.text.length >= 400)
		.sort((left, right) => right.score - left.score)[0];

	return normalizeText(bestGenericBlock?.text ?? document.body?.textContent ?? "");
}

function extractBodyText(html: string, url: string) {
	const document = cloneDocument(html, url);
	removeNoise(document);
	return normalizeText(document.body?.textContent ?? "");
}

export function extractPageContent(html: string, url: string): ExtractedPageContent {
	const readerDocument = cloneDocument(html, url);
	removeNoise(readerDocument);

	const article =
		isProbablyReaderable(readerDocument) ?
			new Readability(readerDocument).parse()
		:	null;
	const articleText = normalizeText(article?.textContent ?? "");

	if (articleText.length >= 200) {
		return {
			contentText: articleText,
			contentMode: "article",
		};
	}

	const mainContentText = extractMainContent(html, url);
	if (mainContentText.length >= 200) {
		return {
			contentText: mainContentText,
			contentMode: "main",
		};
	}

	return {
		contentText: extractBodyText(html, url),
		contentMode: "fallback",
	};
}
