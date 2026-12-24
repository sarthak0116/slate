import { ApiError } from "./api";

const MAX_PDF_BYTES = 5 * 1024 * 1024;
export const RESUME_LIMITS = "It takes a PDF up to 5 MB and 20 pages, or the text pasted in.";
export const MAX_RESUME_CHARS = 200_000;

/** Whether a file can be read as a resume, before it is sent. */
export const readablePdf = (f: File) => (f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")) && f.size <= MAX_PDF_BYTES;

/** The API's error from an upload's status and body, with the same messages `apiFetch` gives. */
export function uploadError(status: number, body: string): ApiError {
  if (status === 0) return new ApiError(0, "network", "Slate can't reach its server right now.");
  let error: { code?: string; message?: string } | undefined;
  try {
    error = JSON.parse(body)?.error;
  } catch {
    error = undefined;
  }
  return new ApiError(status, error?.code ?? "http_error", error?.message ?? `The server answered ${status}.`);
}

/** POSTs a form with upload progress (0 to 1), which `fetch` cannot report. Resolves with the JSON answer. */
export function uploadWithProgress<T>(path: string, token: string, form: FormData, onProgress: (share: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}${path}`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.upload.onload = () => onProgress(1);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as T);
        } catch {
          reject(uploadError(xhr.status, ""));
        }
      } else reject(uploadError(xhr.status, xhr.responseText));
    };
    xhr.onerror = () => reject(uploadError(0, ""));
    xhr.send(form);
  });
}
