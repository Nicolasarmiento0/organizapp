import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { API_BASE_URL, getAuthHeaders } from './authClient';

export interface CompressedImagePayload {
  dataUrl: string;
  base64: string;
  contentType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  sizeBytes: number;
}

export interface UploadedMediaResult {
  url: string;
  key: string;
  sizeBytes: number;
  uploadedToR2: boolean;
}

export type MediaCompressionProfile = 'inline' | 'cover' | 'icon';

const PROFILE_LIMITS: Record<
  MediaCompressionProfile,
  { maxEdge: number; maxBytes: number }
> = {
  inline: { maxEdge: 1280, maxBytes: 85 * 1024 },
  cover: { maxEdge: 1440, maxBytes: 110 * 1024 },
  icon: { maxEdge: 256, maxBytes: 30 * 1024 },
};

const TARGET_MAX_EDGE = 1280;
const TARGET_MAX_BYTES = 85 * 1024; // Objetivo ~80 KB WebP
const QUALITY_STEPS = [0.78, 0.64, 0.5, 0.38, 0.28];

function estimateBase64Bytes(base64: string): number {
  return Math.floor((base64.length * 3) / 4);
}

function loadHtmlImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

function canvasToDataUrl(
  canvas: HTMLCanvasElement,
  mime: 'image/webp' | 'image/jpeg',
  quality: number
): string {
  return canvas.toDataURL(mime, quality);
}

/**
 * Comprime una imagen en Web a WebP (~80 KB, máx. 1280px) usando Canvas nativo.
 */
export async function compressWebImageFile(
  file: Blob,
  profile: MediaCompressionProfile = 'inline'
): Promise<CompressedImagePayload> {
  if (typeof document === 'undefined') {
    throw new Error('DOM Canvas no disponible');
  }

  const limits = PROFILE_LIMITS[profile] ?? {
    maxEdge: TARGET_MAX_EDGE,
    maxBytes: TARGET_MAX_BYTES,
  };
  const img = await loadHtmlImageFromBlob(file);
  const srcWidth = img.naturalWidth || img.width || limits.maxEdge;
  const srcHeight = img.naturalHeight || img.height || 720;
  const longest = Math.max(srcWidth, srcHeight);
  const scale = longest > limits.maxEdge ? limits.maxEdge / longest : 1;

  let width = Math.max(1, Math.round(srcWidth * scale));
  let height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto Canvas 2D no disponible');
  }
  ctx.drawImage(img, 0, 0, width, height);

  let bestDataUrl = '';
  let bestType: 'image/webp' | 'image/jpeg' = 'image/webp';
  let bestSize = Infinity;

  for (const quality of QUALITY_STEPS) {
    let dataUrl = canvasToDataUrl(canvas, 'image/webp', quality);
    let contentType: 'image/webp' | 'image/jpeg' = 'image/webp';
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvasToDataUrl(canvas, 'image/jpeg', quality);
      contentType = 'image/jpeg';
    }
    const base64 = dataUrl.split(',')[1] ?? '';
    const sizeBytes = estimateBase64Bytes(base64);

    bestDataUrl = dataUrl;
    bestType = contentType;
    bestSize = sizeBytes;

    if (sizeBytes <= limits.maxBytes) {
      break;
    }
  }

  // Último paso: si una imagen muy densa supera el límite, reduce escala un 25% adicional
  if (bestSize > limits.maxBytes && Math.max(width, height) > Math.min(720, limits.maxEdge)) {
    width = Math.max(1, Math.round(width * 0.75));
    height = Math.max(1, Math.round(height * 0.75));
    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(img, 0, 0, width, height);

    const retryUrl = canvasToDataUrl(canvas, bestType, 0.35);
    const retryBase64 = retryUrl.split(',')[1] ?? '';
    const retrySize = estimateBase64Bytes(retryBase64);
    if (retrySize < bestSize) {
      bestDataUrl = retryUrl;
      bestSize = retrySize;
    }
  }

  const finalBase64 = bestDataUrl.split(',')[1] ?? '';
  return {
    dataUrl: bestDataUrl,
    base64: finalBase64,
    contentType: bestType,
    width,
    height,
    sizeBytes: bestSize,
  };
}

function pickWebImageFiles(multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve([]);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = multiple;
    input.style.display = 'none';

    let settled = false;
    const finalize = (files: File[]) => {
      if (settled) return;
      settled = true;
      if (input.parentNode) input.parentNode.removeChild(input);
      resolve(files);
    };

    input.onchange = () => {
      finalize(input.files ? Array.from(input.files) : []);
    };
    input.oncancel = () => {
      finalize([]);
    };

    document.body.appendChild(input);
    input.click();
  });
}

function pickWebImageBlob(): Promise<File | null> {
  return pickWebImageFiles(false).then((files) => files[0] ?? null);
}

/**
 * Selecciona una imagen (Galería o Cámara) y la comprime localmente a WebP.
 */
export async function pickAndCompressImage(
  source: 'gallery' | 'camera' = 'gallery',
  profile: MediaCompressionProfile = 'inline'
): Promise<CompressedImagePayload | null> {
  if (Platform.OS === 'web') {
    const file = await pickWebImageBlob();
    if (!file) return null;
    return compressWebImageFile(file, profile);
  }

  const limits = PROFILE_LIMITS[profile] ?? {
    maxEdge: TARGET_MAX_EDGE,
    maxBytes: TARGET_MAX_BYTES,
  };

  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
  } else {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return null;
  }

  const pickerResult =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.9,
          exif: false,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.9,
          exif: false,
        });

  if (pickerResult.canceled || !pickerResult.assets?.[0]) {
    return null;
  }

  const asset = pickerResult.assets[0];
  const srcWidth = asset.width || limits.maxEdge;
  const srcHeight = asset.height || limits.maxEdge;
  const resizeAction =
    Math.max(srcWidth, srcHeight) > limits.maxEdge
      ? srcWidth >= srcHeight
        ? [{ resize: { width: limits.maxEdge } }]
        : [{ resize: { height: limits.maxEdge } }]
      : [];

  let bestPayload: CompressedImagePayload | null = null;

  for (const quality of QUALITY_STEPS) {
    const result = await manipulateAsync(asset.uri, resizeAction, {
      compress: quality,
      format: SaveFormat.WEBP,
      base64: true,
    });

    const base64 = result.base64 ?? '';
    const sizeBytes = estimateBase64Bytes(base64);
    bestPayload = {
      dataUrl: `data:image/webp;base64,${base64}`,
      base64,
      contentType: 'image/webp',
      width: result.width,
      height: result.height,
      sizeBytes,
    };

    if (sizeBytes <= limits.maxBytes) {
      break;
    }
  }

  return bestPayload;
}

/**
 * Selecciona una o múltiples imágenes para galerías dentro de una página.
 */
export async function pickAndCompressMultipleImages(
  profile: MediaCompressionProfile = 'inline'
): Promise<CompressedImagePayload[]> {
  if (Platform.OS === 'web') {
    const files = await pickWebImageFiles(true);
    const out: CompressedImagePayload[] = [];
    for (const file of files.slice(0, 8)) {
      out.push(await compressWebImageFile(file, profile));
    }
    return out;
  }

  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return [];

  const pickerResult = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: 6,
    quality: 0.9,
    exif: false,
  });

  if (pickerResult.canceled || !pickerResult.assets?.length) {
    return [];
  }

  const limits = PROFILE_LIMITS[profile] ?? {
    maxEdge: TARGET_MAX_EDGE,
    maxBytes: TARGET_MAX_BYTES,
  };
  const out: CompressedImagePayload[] = [];
  for (const asset of pickerResult.assets.slice(0, 6)) {
    const srcWidth = asset.width || limits.maxEdge;
    const srcHeight = asset.height || limits.maxEdge;
    const resizeAction =
      Math.max(srcWidth, srcHeight) > limits.maxEdge
        ? srcWidth >= srcHeight
          ? [{ resize: { width: limits.maxEdge } }]
          : [{ resize: { height: limits.maxEdge } }]
        : [];
    let bestPayload: CompressedImagePayload | null = null;
    for (const quality of QUALITY_STEPS) {
      const result = await manipulateAsync(asset.uri, resizeAction, {
        compress: quality,
        format: SaveFormat.WEBP,
        base64: true,
      });
      const base64 = result.base64 ?? '';
      const sizeBytes = estimateBase64Bytes(base64);
      bestPayload = {
        dataUrl: `data:image/webp;base64,${base64}`,
        base64,
        contentType: 'image/webp',
        width: result.width,
        height: result.height,
        sizeBytes,
      };
      if (sizeBytes <= limits.maxBytes) break;
    }
    if (bestPayload) out.push(bestPayload);
  }
  return out;
}

/**
 * Sube una imagen ya comprimida (~80 KB WebP) al Worker de Cloudflare R2 (`POST /api/media/upload`).
 * Si el bucket R2 no está configurado o falla la subida, conserva el dataUrl para sincronizarlo dentro de la nota.
 */
export async function uploadCompressedImageToR2(
  payload: Pick<CompressedImagePayload, 'dataUrl' | 'base64' | 'contentType' | 'sizeBytes'>
): Promise<UploadedMediaResult> {
  try {
    const headers = await getAuthHeaders({
      'Content-Type': 'application/json',
    });

    const response = await fetch(`${API_BASE_URL}/api/media/upload`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        base64: payload.base64,
        contentType: payload.contentType,
      }),
    });

    if (!response.ok) {
      return {
        url: payload.dataUrl,
        key: '',
        sizeBytes: payload.sizeBytes,
        uploadedToR2: false,
      };
    }

    const data = (await response.json()) as {
      ok?: boolean;
      key?: string;
      url?: string;
      sizeBytes?: number;
    };

    if (data?.ok && data.url) {
      const fullUrl = data.url.startsWith('http')
        ? data.url
        : `${API_BASE_URL}${data.url}`;
      return {
        url: fullUrl,
        key: data.key ?? '',
        sizeBytes: data.sizeBytes ?? payload.sizeBytes,
        uploadedToR2: true,
      };
    }
  } catch {
    // Fallback automático offline
  }

  return {
    url: payload.dataUrl,
    key: '',
    sizeBytes: payload.sizeBytes,
    uploadedToR2: false,
  };
}
