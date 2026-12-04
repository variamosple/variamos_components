import { fieldOf } from "../../Common/fieldOf";

export interface BugReport {
  title: string;
  description: string;
  category: string;
  /** One of BUG_COMPONENTS, or empty when the reporter does not know. */
  component?: string;
}

export interface BugReportSender {
  adminApiUrl: string;
  reporterEmail?: string;
  fetchImpl?: typeof fetch;
}

const SUBMIT_FAILED = "Failed to submit bug. Please try again.";

/** 413 of the proxy or of the admin: the attachment is over its limit. */
export const ATTACHMENT_TOO_LARGE =
  "The attached file is too large. Choose a smaller file, or send the report without it.";

/** An answer that is not the JSON of the admin: a proxy error page. */
export const serverRefused = (status: number) =>
  `The server could not take the report (error ${status}). Please try again later.`;

/** The JSON body of the answer, or undefined when it is not JSON. */
const bodyOf = (response: Response): Promise<unknown> =>
  response.json().catch(() => undefined);

/** The bug route, next to the versioned API: ".../v1" and ".../" give "/bugs". */
export const bugReportUrl = (adminApiUrl: string) =>
  `${adminApiUrl.replace(/\/v1$/, "").replace(/\/$/, "")}/bugs`;

/** Sends the report; resolves to null once sent, or to the message to show. */
export async function submitBugReport(
  report: BugReport,
  file: File | undefined,
  { adminApiUrl, reporterEmail, fetchImpl = fetch }: BugReportSender,
): Promise<string | null> {
  const formData = new FormData();
  formData.append("title", report.title);
  formData.append("description", report.description);
  formData.append("priority", "medium");
  formData.append("category", report.category);
  if (report.component) formData.append("component", report.component);
  if (reporterEmail) formData.append("reporterEmail", reporterEmail);
  if (file) formData.append("file", file);

  try {
    const response = await fetchImpl(bugReportUrl(adminApiUrl), {
      method: "POST",
      body: formData,
      credentials: "include",
    });
    // Before the body: a proxy answers 413 with a page of its own (CMP-13)
    if (response.status === 413) return ATTACHMENT_TOO_LARGE;
    const body = await bodyOf(response);
    if (body === undefined) {
      return response.ok ? SUBMIT_FAILED : serverRefused(response.status);
    }
    if (response.ok && !fieldOf(body, "errorCode")) return null;
    const message = fieldOf(body, "message");
    return typeof message === "string" && message !== ""
      ? message
      : SUBMIT_FAILED;
  } catch (error) {
    console.error(error);
    return SUBMIT_FAILED;
  }
}
