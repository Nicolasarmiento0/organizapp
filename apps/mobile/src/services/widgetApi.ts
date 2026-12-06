import { API_BASE_URL, getAuthHeaders } from './authClient';

export interface WidgetTokenSummary {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string;
  lastUsedAt: number | null;
  createdAt: number;
}

export interface CreateWidgetTokenResponse {
  ok: boolean;
  token?: string;
  record?: WidgetTokenSummary;
  error?: string;
}

export interface ListWidgetTokensResponse {
  ok: boolean;
  tokens?: WidgetTokenSummary[];
  error?: string;
}

export interface RevokeWidgetTokenResponse {
  ok: boolean;
  id?: string;
  revokedAt?: number;
  error?: string;
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  const text = await res.text().catch(() => '');
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function listWidgetTokens(): Promise<{
  tokens: WidgetTokenSummary[];
  error: string | null;
}> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE_URL}/api/widget-tokens`, {
      method: 'GET',
      headers,
    });
    const data = await parseJsonSafe<ListWidgetTokensResponse>(res);
    if (!res.ok || !data?.ok) {
      return {
        tokens: [],
        error: data?.error || `Error HTTP ${res.status}`,
      };
    }
    return { tokens: data.tokens ?? [], error: null };
  } catch (err) {
    return {
      tokens: [],
      error: err instanceof Error ? err.message : 'No se pudo consultar tokens.',
    };
  }
}

export async function createWidgetToken(name = 'iPhone Widgets'): Promise<{
  token: string | null;
  record: WidgetTokenSummary | null;
  error: string | null;
}> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${API_BASE_URL}/api/widget-tokens`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name }),
    });
    const data = await parseJsonSafe<CreateWidgetTokenResponse>(res);
    if (!res.ok || !data?.ok || !data.token || !data.record) {
      return {
        token: null,
        record: null,
        error: data?.error || `Error HTTP ${res.status}`,
      };
    }
    return { token: data.token, record: data.record, error: null };
  } catch (err) {
    return {
      token: null,
      record: null,
      error: err instanceof Error ? err.message : 'No se pudo generar el token.',
    };
  }
}

export async function revokeWidgetToken(tokenId: string): Promise<{
  ok: boolean;
  error: string | null;
}> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(
      `${API_BASE_URL}/api/widget-tokens/${encodeURIComponent(tokenId)}`,
      {
        method: 'DELETE',
        headers,
      }
    );
    const data = await parseJsonSafe<RevokeWidgetTokenResponse>(res);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || `Error HTTP ${res.status}`,
      };
    }
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo revocar el token.',
    };
  }
}
