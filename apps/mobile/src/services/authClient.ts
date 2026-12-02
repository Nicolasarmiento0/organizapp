import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { clearLegacyLocalStorageData } from '../db/client';
import { clearToken, getToken, saveToken } from './storage';

export const DEFAULT_CLOUD_API_URL = 'https://organizapp.nsarmiento.workers.dev';

function resolveApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;
  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.location?.origin
  ) {
    const { hostname, origin } = window.location;
    if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
      return origin.replace(/\/+$/, '');
    }
  }
  return DEFAULT_CLOUD_API_URL;
}

export const API_BASE_URL = resolveApiBaseUrl();

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface AuthSessionData {
  user: AuthUser;
}

export interface AuthError {
  message: string;
  status?: number;
  code?: string;
}

export interface AuthResult {
  data: { token: string; user: AuthUser } | null;
  error: AuthError | null;
}

interface SessionStoreState {
  data: AuthSessionData | null;
  isPending: boolean;
  isRefetching: boolean;
}

const REQUEST_TIMEOUT_MS = 10_000;

let sessionState: SessionStoreState = {
  data: null,
  isPending: true,
  isRefetching: false,
};

let bootstrapStarted = false;
let inFlightMePromise: Promise<AuthUser | null> | null = null;
const sessionListeners = new Set<(state: SessionStoreState) => void>();

function emitSessionState(next: SessionStoreState): void {
  sessionState = next;
  for (const listener of sessionListeners) {
    listener(sessionState);
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  const text = await response.text().catch(() => '');
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function getAuthHeaders(
  extra?: Record<string, string>
): Promise<Record<string, string>> {
  const token = await getToken();
  const headers: Record<string, string> = { ...extra };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function refreshSession(isInitial = false): Promise<AuthUser | null> {
  if (inFlightMePromise) {
    return inFlightMePromise;
  }

  const run = (async (): Promise<AuthUser | null> => {
    emitSessionState({
      data: sessionState.data,
      isPending: isInitial ? true : sessionState.isPending,
      isRefetching: !isInitial,
    });

    const token = await getToken();
    if (!token) {
      emitSessionState({
        data: null,
        isPending: false,
        isRefetching: false,
      });
      return null;
    }

    try {
      const response = await fetchWithTimeout(`${API_BASE_URL}/api/auth/me`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        await clearToken();
        emitSessionState({
          data: null,
          isPending: false,
          isRefetching: false,
        });
        return null;
      }

      if (!response.ok) {
        emitSessionState({
          data: sessionState.data,
          isPending: false,
          isRefetching: false,
        });
        return sessionState.data?.user ?? null;
      }

      const payload = await parseJsonSafe<{ user?: AuthUser }>(response);
      const user = payload?.user ?? null;
      if (!user) {
        await clearToken();
        emitSessionState({
          data: null,
          isPending: false,
          isRefetching: false,
        });
        return null;
      }

      emitSessionState({
        data: { user },
        isPending: false,
        isRefetching: false,
      });
      return user;
    } catch {
      emitSessionState({
        data: sessionState.data,
        isPending: false,
        isRefetching: false,
      });
      return sessionState.data?.user ?? null;
    }
  })().finally(() => {
    inFlightMePromise = null;
  });

  inFlightMePromise = run;
  return run;
}

function ensureSessionBootstrapped(): void {
  if (bootstrapStarted) return;
  bootstrapStarted = true;
  void refreshSession(true);
}

async function authenticate(
  endpoint: '/api/auth/login' | '/api/auth/register',
  body: Record<string, string>
): Promise<AuthResult> {
  try {
    const response = await fetchWithTimeout(`${API_BASE_URL}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const payload = await parseJsonSafe<{
      token?: string;
      user?: AuthUser;
      error?: string;
      message?: string;
    }>(response);

    if (!response.ok || !payload?.token || !payload?.user) {
      return {
        data: null,
        error: {
          message:
            payload?.error ||
            payload?.message ||
            (endpoint === '/api/auth/register'
              ? 'No se pudo crear la cuenta.'
              : 'No se pudo iniciar sesión.'),
          status: response.status,
        },
      };
    }

    await saveToken(payload.token);
    bootstrapStarted = true;
    emitSessionState({
      data: { user: payload.user },
      isPending: false,
      isRefetching: false,
    });

    return {
      data: {
        token: payload.token,
        user: payload.user,
      },
      error: null,
    };
  } catch (error) {
    const isAbort =
      error instanceof Error && error.name === 'AbortError';
    return {
      data: null,
      error: {
        message: isAbort
          ? 'Tiempo de espera agotado.'
          : error instanceof Error
            ? error.message
            : 'Error de red',
        status: 0,
        code: isAbort ? 'AUTH_TIMEOUT' : 'NETWORK_ERROR',
      },
    };
  }
}

export async function invalidateLocalSession(): Promise<void> {
  await clearToken();
  bootstrapStarted = true;
  emitSessionState({
    data: null,
    isPending: false,
    isRefetching: false,
  });
}

function useSession() {
  const [state, setState] = useState<SessionStoreState>(() => sessionState);

  useEffect(() => {
    sessionListeners.add(setState);
    setState(sessionState);
    ensureSessionBootstrapped();
    return () => {
      sessionListeners.delete(setState);
    };
  }, []);

  const refetch = useCallback(() => refreshSession(false), []);

  return {
    data: state.data,
    isPending: state.isPending,
    isRefetching: state.isRefetching,
    refetch,
  };
}

export const authClient = {
  useSession,
  signIn: {
    email: ({ email, password }: { email: string; password: string }) =>
      authenticate('/api/auth/login', { email, password }),
  },
  signUp: {
    email: ({
      name,
      email,
      password,
    }: {
      name: string;
      email: string;
      password: string;
    }) => authenticate('/api/auth/register', { name, email, password }),
  },
  signOut: async (): Promise<void> => {
    const token = await getToken();
    if (token) {
      try {
        await fetchWithTimeout(
          `${API_BASE_URL}/api/auth/logout`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
          5000
        );
      } catch {
        // Permitir cierre de sesión incluso si el servidor no responde
      }
    }
    await invalidateLocalSession();
  },
};

export async function signOutAndReset(): Promise<void> {
  try {
    await authClient.signOut();
  } catch {
    await invalidateLocalSession();
  }
  clearLegacyLocalStorageData();
}

export function getUserInitials(
  name?: string | null,
  email?: string | null
): string {
  const source = name?.trim() || email?.trim() || 'O';
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function resolveActiveUserId(authenticatedUserId?: string | null): string {
  return authenticatedUserId?.trim() || '';
}
