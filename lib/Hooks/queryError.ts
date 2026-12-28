import { fieldOf } from "../Common/fieldOf";
import { type PageTexts, pageText } from "../Common/pageText";
import type { ResponseModel } from "../Model";

// cspell:disable -- texts in Spanish and French
export const QUERY_ERROR_TEXTS = Object.freeze({
  failed: {
    en: "The request failed. Please try again.",
    es: "La solicitud falló. Inténtelo de nuevo.",
    fr: "La requête a échoué. Veuillez réessayer.",
  },
  network: {
    en: "Could not reach the server. Check your connection and try again.",
    es: "No se pudo conectar con el servidor. Revise su conexión e inténtelo de nuevo.",
    fr: "Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.",
  },
  timeout: {
    en: "The request timed out. Please try again.",
    es: "La solicitud tardó demasiado. Inténtelo de nuevo.",
    fr: "La requête a expiré. Veuillez réessayer.",
  },
} satisfies Record<string, PageTexts>);
// cspell:enable

/** Shown when a failed answer gives no message of its own. */
export const QUERY_FAILED = QUERY_ERROR_TEXTS.failed.en;

const TIMEOUT_PATTERN =
  /timeout of \d+\s*ms exceeded|\b(?:ETIMEDOUT|ECONNABORTED|AbortError|TimeoutError)\b|signal timed out/i;
const NETWORK_PATTERN =
  /^(?:network error|failed to fetch|load failed)$|^networkerror\b|\bERR_NETWORK\b/i;
const TECHNICAL_PATTERN =
  /^(?:TypeError|SyntaxError|ReferenceError|RangeError|URIError|EvalError|DOMException)\b|^Cannot read (?:property|properties)\b|^Unexpected token\b/i;

function readStringField(value: unknown, key: string): string {
  const field = fieldOf(value, key);
  return typeof field === "string" ? field.trim() : "";
}

function classifyTechnicalError(text: string): PageTexts | null {
  if (TIMEOUT_PATTERN.test(text)) return QUERY_ERROR_TEXTS.timeout;
  if (NETWORK_PATTERN.test(text)) return QUERY_ERROR_TEXTS.network;
  if (TECHNICAL_PATTERN.test(text)) return QUERY_ERROR_TEXTS.failed;
  return null;
}

/**
 * The error of a structured response: preserves domain messages while
 * replacing missing or raw technical error strings with a safe localized message.
 */
export const errorOfResponse = (
  response: ResponseModel<unknown>,
): string | null => {
  if (!response.errorCode) return null;
  const rawMessage = response.message ?? "";
  const message = rawMessage.trim();
  if (!message) return pageText(QUERY_ERROR_TEXTS.failed);
  const sanitized = classifyTechnicalError(message);
  return sanitized ? pageText(sanitized) : rawMessage;
};

/**
 * The error of a rejected request: never leaks raw technical Error messages
 * (such as "Network Error", axios timeout strings, or runtime TypeErrors).
 */
export const errorOfFailure = (failure: unknown): string => {
  const code = readStringField(failure, "code");
  const name = readStringField(failure, "name");
  const message =
    failure instanceof Error
      ? failure.message.trim()
      : readStringField(failure, "message");

  for (const hint of [code, name, message]) {
    if (!hint) continue;
    if (TIMEOUT_PATTERN.test(hint)) return pageText(QUERY_ERROR_TEXTS.timeout);
    if (NETWORK_PATTERN.test(hint)) return pageText(QUERY_ERROR_TEXTS.network);
  }
  return pageText(QUERY_ERROR_TEXTS.failed);
};
