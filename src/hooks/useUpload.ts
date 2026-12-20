import { useState, useCallback } from "react";
import { shrinkPhoto } from "@/lib/shrinkPhoto";

interface UploadResult {
  url: string;
  publicId: string;
  format: string;
  resourceType: string;
}

interface UseUploadOptions {
  folder?: string;
  type?: "image" | "video" | "audio" | "auto";
  onSuccess?: (result: UploadResult) => void;
  onError?: (error: string) => void;
}

export function useUpload(options: UseUploadOptions = {}) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(
    async (picked: File): Promise<UploadResult | null> => {
      setUploading(true);
      setError(null);
      setProgress(0);

      try {
        // Photos shrink on the phone first: less data, and no GPS in the file.
        const { file, hasAlpha } = options.type === "image" || options.type === "auto" || !options.type ? await shrinkPhoto(picked) : { file: picked, hasAlpha: false };
        const formData = new FormData();
        formData.append("file", file);
        formData.append("folder", options.folder || "pakalale");
        formData.append("type", options.type || "auto");
        if (hasAlpha) formData.append("hasAlpha", "true");

        const result = await new Promise<UploadResult>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", "/api/upload");
          xhr.withCredentials = true;
          xhr.upload.onprogress = (event) => {
            if (!event.lengthComputable) return;
            const percentage = Math.max(
              0,
              Math.min(100, Math.round((event.loaded / event.total) * 100))
            );
            setProgress(percentage);
            window.dispatchEvent(
              new CustomEvent("upload-progress", {
                detail: { progress: percentage, fileName: file.name },
              })
            );
          };
          xhr.onload = () => {
            try {
              const body = JSON.parse(xhr.responseText) as UploadResult & {
                error?: string;
              };
              if (xhr.status >= 200 && xhr.status < 300) resolve(body);
              else reject(new Error(body.error || "Upload failed"));
            } catch {
              reject(new Error("Upload failed"));
            }
          };
          xhr.onerror = () => reject(new Error("Upload failed"));
          xhr.send(formData);
        });

        setProgress(100);
        options.onSuccess?.(result);
        return result;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Upload failed";
        setError(message);
        options.onError?.(message);
        return null;
      } finally {
        setUploading(false);
      }
    },
    [options]
  );

  const reset = useCallback(() => {
    setProgress(0);
    setError(null);
  }, []);

  return { upload, uploading, progress, error, reset };
}
