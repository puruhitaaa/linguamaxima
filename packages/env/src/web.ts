import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

const serverEnv: Record<string, string | undefined> =
  typeof process !== "undefined" ? process.env : {};
const clientEnv: Record<string, string | undefined> =
  import.meta !== undefined && import.meta.env
    ? (import.meta.env as Record<string, string | undefined>)
    : {};

export const env = createEnv({
  clientPrefix: "VITE_",
  client: {
    VITE_API_URL: z.url().optional(),
  },
  runtimeEnv: {
    VITE_API_URL: clientEnv.VITE_API_URL ?? serverEnv.VITE_API_URL,
  },
  emptyStringAsUndefined: true,
});
