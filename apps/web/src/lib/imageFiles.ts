export const MAX_IMAGES_PER_REQUEST = 3;
export const MAX_IMAGE_DECODED_BYTES = 2 * 1024 * 1024; // 2 MiB
export const MAX_REQUEST_BYTES = 10 * 1024 * 1024; // 10 MiB
export const MAX_TEXT_CHARS = 20_000;

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";

const ALLOWED_MIMES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export interface LocalImageDraft {
  image_id: string;
  filename: string;
  mime_type: AllowedImageMime;
  decodedBytes: number;
  previewUrl: string;
  dataBase64: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function revokeImagePreviews(images: readonly LocalImageDraft[]): void {
  for (const img of images) {
    if (img.previewUrl) {
      URL.revokeObjectURL(img.previewUrl);
    }
  }
}

export async function processSelectedImageFiles(
  files: File[],
  existingCount: number
): Promise<{ added: LocalImageDraft[]; errors: string[] }> {
  const added: LocalImageDraft[] = [];
  const errors: string[] = [];

  for (const file of files) {
    if (existingCount + added.length >= MAX_IMAGES_PER_REQUEST) {
      errors.push(`Chỉ được tải lên tối đa ${MAX_IMAGES_PER_REQUEST} ảnh.`);
      break;
    }
    if (!ALLOWED_MIMES.has(file.type)) {
      errors.push(
        `Ảnh "${file.name}" sai định dạng (${file.type || "không rõ"}). Chỉ nhận JPEG, PNG hoặc WebP.`
      );
      continue;
    }
    if (file.size <= 0) {
      errors.push(`Ảnh "${file.name}" bị rỗng.`);
      continue;
    }
    if (file.size > MAX_IMAGE_DECODED_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(2);
      errors.push(
        `Ảnh "${file.name}" nặng ${mb} MiB, vượt giới hạn 2 MiB mỗi ảnh.`
      );
      continue;
    }

    try {
      const buffer = await file.arrayBuffer();
      const dataBase64 = arrayBufferToBase64(buffer);
      const previewUrl = URL.createObjectURL(file);
      const mimeType: AllowedImageMime =
        file.type === "image/png"
          ? "image/png"
          : file.type === "image/webp"
            ? "image/webp"
            : "image/jpeg";
      added.push({
        image_id: `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        filename: file.name,
        mime_type: mimeType,
        decodedBytes: file.size,
        previewUrl,
        dataBase64,
      });
    } catch {
      errors.push(`Không thể đọc tệp ảnh "${file.name}".`);
    }
  }

  return { added, errors };
}

export function estimateUtf8JsonBytes(payload: unknown): number {
  const serialized = JSON.stringify(payload);
  return new TextEncoder().encode(serialized).length;
}
