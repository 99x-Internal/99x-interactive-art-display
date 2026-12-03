// Editable content (public/content.json): the mark text and the values words that bloom. No code changes needed.

export interface Content {
  mark: string;
  values: string[];
}

const FALLBACK: Content = { mark: '99x', values: ['Support', 'Own', 'Learn', 'Initiate', 'Discern'] };

export async function loadContent(): Promise<Content> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}content.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const json = await res.json();
    const values = Array.isArray(json.values) ? json.values.filter((v: unknown) => typeof v === 'string' && v.trim()) : [];
    return {
      mark: typeof json.mark === 'string' && json.mark.trim() ? json.mark : FALLBACK.mark,
      values: values.length ? values : FALLBACK.values,
    };
  } catch (err) {
    console.warn('content.json unavailable, using defaults', err);
    return FALLBACK;
  }
}
