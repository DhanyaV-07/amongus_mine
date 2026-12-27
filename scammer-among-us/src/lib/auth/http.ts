import { NextResponse } from "next/server";
import { z } from "zod";

const uuidSchema = z.string().uuid();

export class AppError extends Error {
  public readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}

export function noStoreJson<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
    },
  });
}

function isNextInternalControlError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("digest" in error)) {
    return false;
  }
  const digest = (error as { digest?: unknown }).digest;
  return (
    typeof digest === "string" &&
    (digest === "HANGING_PROMISE_REJECTION" ||
      digest === "DYNAMIC_SERVER_USAGE" ||
      digest.startsWith("NEXT_REDIRECT") ||
      digest.startsWith("NEXT_HTTP_ERROR_FALLBACK"))
  );
}

export function handleApiError(error: unknown, fallbackMessage = "Request failed.") {
  if (isNextInternalControlError(error)) {
    throw error;
  }

  if (error instanceof AppError) {
    return noStoreJson({ error: error.message }, error.status);
  }

  if (error instanceof z.ZodError) {
    return noStoreJson(
      {
        error: error.issues[0]?.message ?? "Invalid request payload.",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      400
    );
  }

  console.error("[API Error]", error);
  return noStoreJson({ error: fallbackMessage }, 500);
}

export function assertValidUuid(value: string, label = "ID") {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(`Invalid ${label}.`, 400);
  }
  return parsed.data;
}

export function sanitizeNextPath(
  rawNext: string | null | undefined,
  allowedPrefixes: string[],
  fallbackPath: string
) {
  if (!rawNext) return fallbackPath;
  if (!rawNext.startsWith("/") || rawNext.startsWith("//") || rawNext.includes("\\")) {
    return fallbackPath;
  }

  const isAllowed = allowedPrefixes.some(
    (prefix) => rawNext === prefix || rawNext.startsWith(`${prefix}/`) || rawNext.startsWith(`${prefix}?`)
  );
  return isAllowed ? rawNext : fallbackPath;
}