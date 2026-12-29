export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers=new Headers();
  if(body!==undefined&&!isForm)headers.set('Content-Type','application/json');
  if(method==='POST') headers.set('X-SehatSlot-Verify','1');
  const run=()=>fetch(`/api${path}`, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
  });
  let res=await run();
  const site=res.headers.get('X-SehatSlot-Site');
  const action=res.headers.get('X-SehatSlot-Action');
  if(res.status===428 && site && action && method==='POST'){
    const {challenge}=await import('./turnstile');
    const token=await challenge(site,action);
    headers.set('X-SehatSlot-Turnstile',token);
    res=await run();
  }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json().catch(() => ({})) : await res.text();
  if (!res.ok) throw new ApiError(res.status, (data as any)?.error || 'Request failed. Please try again.');
  return data as T;
}

export const api = {
  get: <T = any>(p: string) => request<T>('GET', p),
  post: <T = any>(p: string, b: unknown = {}) => request<T>('POST', p, b),
  put: <T = any>(p: string, b: unknown) => request<T>('PUT', p, b),
  del: <T = any>(p: string) => request<T>('DELETE', p),
};

export function toForm(fields: Record<string, string | number | boolean | File | null | undefined>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === undefined || v === '') continue;
    f.append(k, v instanceof File ? v : String(v));
  }
  return f;
}

export const qs = (o: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};
