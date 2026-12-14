import { Product } from '../types';

export interface ParsedPurchaseItem {
  id: string;
  rawText: string;
  rawName: string;
  quantity: number | null;
  exactMatch: Product | null;
  suggestions: Product[];
}

export function normalizeArabicText(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip tashkeel & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function toAsciiDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function splitPurchaseSegments(note: string): string[] {
  const ascii = toAsciiDigits(note).trim();
  if (!ascii) return [];

  // Split "item 50 و item2 30" or "item 50 وitem2 30" safely after a quantity number
  const withWawSplits = ascii.replace(
    /(\d+(?:\.\d+)?)\s+و(?=\s*[\u0600-\u06FFa-zA-Z])/g,
    '$1\n'
  );

  return withWawSplits
    .split(/[\n,،;؛+|/\\]+/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseSegment(segment: string): { rawName: string; quantity: number | null } {
  const clean = toAsciiDigits(segment).replace(/\s+/g, ' ').trim();
  if (!clean) return { rawName: '', quantity: null };

  // Match number at the end: e.g. "موسفيت 50" or "فيوز كهربائي x 12" or "موسفيت50"
  const trailingMatch =
    clean.match(/^(.+?)\s*(?:[×xX*:-]\s*|\s+)(\d+(?:\.\d+)?)$/) ||
    clean.match(/^(.+?[\u0600-\u06FF])(\d+(?:\.\d+)?)$/);
  if (trailingMatch) {
    const qty = Number(trailingMatch[2]);
    const name = trailingMatch[1].replace(/[×xX*:-]+$/g, '').trim();
    if (name && Number.isFinite(qty) && qty > 0) {
      return { rawName: name, quantity: qty };
    }
  }

  // Match number at the start: e.g. "50 موسفيت" or "30 قطعة فيوز" or "50موسفيت"
  const leadingMatch =
    clean.match(/^(\d+(?:\.\d+)?)\s+(.+)$/) ||
    clean.match(/^(\d+(?:\.\d+)?)([\u0600-\u06FF].+)$/);
  if (leadingMatch) {
    const qty = Number(leadingMatch[1]);
    const name = leadingMatch[2].replace(/^[×xX*:-]+/g, '').trim();
    if (name && Number.isFinite(qty) && qty > 0) {
      return { rawName: name, quantity: qty };
    }
  }

  // Match number anywhere between words if there's exactly one clear number token (e.g., "فيوز 50 قطعة")
  const tokens = clean.split(' ');
  const numericIndices = tokens
    .map((t, idx) => ({ idx, val: Number(t) }))
    .filter((item) => /^\d+(?:\.\d+)?$/.test(tokens[item.idx]) && item.val > 0);

  if (numericIndices.length === 1) {
    const { idx, val } = numericIndices[0];
    const remainingWords = tokens.filter((_, i) => i !== idx).join(' ').trim();
    if (remainingWords) {
      return { rawName: remainingWords, quantity: val };
    }
  }

  // No clear quantity — never guess!
  return { rawName: clean, quantity: null };
}

function bigrams(str: string): string[] {
  const compact = str.replace(/\s+/g, '');
  if (compact.length < 2) return compact ? [compact] : [];
  const res: string[] = [];
  for (let i = 0; i < compact.length - 1; i++) {
    res.push(compact.slice(i, i + 2));
  }
  return res;
}

function similarityScore(queryRaw: string, productNameRaw: string): number {
  const q = normalizeArabicText(queryRaw);
  const p = normalizeArabicText(productNameRaw);
  if (!q || !p) return 0;
  if (q === p) return 1000;

  let score = 0;

  if (p.includes(q)) {
    score += 120 - Math.min(40, p.length - q.length);
  } else if (q.includes(p)) {
    score += 95 - Math.min(40, q.length - p.length);
  }

  const qTokens = q.split(' ').filter(Boolean);
  const pTokens = p.split(' ').filter(Boolean);
  let sharedTokens = 0;
  for (const qt of qTokens) {
    if (pTokens.some((pt) => pt === qt)) {
      sharedTokens += 2;
    } else if (pTokens.some((pt) => pt.includes(qt) || qt.includes(pt))) {
      sharedTokens += 1;
    }
  }
  if (sharedTokens > 0) {
    score += (sharedTokens / Math.max(qTokens.length, pTokens.length)) * 80;
  }

  // Dice coefficient on character bigrams
  const qBg = bigrams(q);
  const pBg = bigrams(p);
  if (qBg.length > 0 && pBg.length > 0) {
    const pCounts = new Map<string, number>();
    for (const bg of pBg) {
      pCounts.set(bg, (pCounts.get(bg) ?? 0) + 1);
    }
    let overlap = 0;
    for (const bg of qBg) {
      const cnt = pCounts.get(bg) ?? 0;
      if (cnt > 0) {
        overlap++;
        pCounts.set(bg, cnt - 1);
      }
    }
    score += ((2 * overlap) / (qBg.length + pBg.length)) * 60;
  }

  return score;
}

export function findProductMatches(
  rawName: string,
  products: Product[]
): { exactMatch: Product | null; suggestions: Product[] } {
  const normalizedQuery = normalizeArabicText(rawName);
  if (!normalizedQuery) {
    return { exactMatch: null, suggestions: products.slice(0, 3) };
  }

  const exactMatch =
    products.find((p) => normalizeArabicText(p.name) === normalizedQuery) ?? null;

  const ranked = products
    .filter((p) => !exactMatch || p.id !== exactMatch.id)
    .map((product) => ({
      product,
      score: similarityScore(rawName, product.name),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((entry) => entry.product);

  return { exactMatch, suggestions: ranked };
}

export function parsePurchaseNote(note: string, products: Product[]): ParsedPurchaseItem[] {
  const segments = splitPurchaseSegments(note);
  const items: ParsedPurchaseItem[] = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const { rawName, quantity } = parseSegment(seg);
    if (!rawName) continue;
    const { exactMatch, suggestions } = findProductMatches(rawName, products);
    items.push({
      id: `item_${i}_${Date.now()}`,
      rawText: seg,
      rawName,
      quantity,
      exactMatch,
      suggestions,
    });
  }

  return items;
}
