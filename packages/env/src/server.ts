import "dotenv/config";
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
	server: {
		DATABASE_URL: z.string().min(1),
		CORS_ORIGIN: z.url(),
		NODE_ENV: z
			.enum(["development", "production", "test"])
			.default("development"),
		OPENAI_API_KEY: z.string().min(1).optional(),
		OPENAI_BASE_URL: z.url().optional(),
		OPENAI_MODEL: z.string().min(1).optional(),
		AGENT_BROWSER_HEADLESS: z
			.enum(["true", "false"])
			.transform((value) => value === "true")
			.optional(),
	},
	runtimeEnv: process.env,
	emptyStringAsUndefined: true,
});
