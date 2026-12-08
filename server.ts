import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface SessionPayload {
  username: string;
  displayName: string;
  role: 'admin' | 'staff';
  exp: number;
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safeCompareText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  if (!safeCompareText(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.username || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getBearerSession(req: Request): SessionPayload | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return verifySessionToken(authHeader.slice(7).trim());
}

function requireOperatorAuth(req: Request, res: Response, next: NextFunction): void {
  const session = getBearerSession(req);
  if (!session) {
    res.status(401).json({ error: 'অবৈধ বা মেয়াদোত্তীর্ণ সেশন। অনুগ্রহ করে পুনরায় লগইন করুন।' });
    return;
  }
  (req as Request & { operator?: SessionPayload }).operator = session;
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, shop: 'চিত্তবিলাস' });
  });

  app.get('/api/auth/env-admin-status', (_req: Request, res: Response) => {
    const envPassword = process.env.ADMIN_PASSWORD?.trim();
    const envUsername = process.env.ADMIN_USERNAME?.trim() || 'champak';
    res.json({
      hasEnvAdmin: Boolean(envPassword),
      defaultAdminUsername: envUsername,
    });
  });

  app.post('/api/auth/hash-password', (req: Request, res: Response) => {
    const { password, isFirstRunSetup } = req.body as {
      password?: unknown;
      isFirstRunSetup?: unknown;
    };

    if (!isFirstRunSetup) {
      const session = getBearerSession(req);
      if (!session || session.role !== 'admin') {
        res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন নতুন পাসওয়ার্ড সেট করতে পারবেন।' });
        return;
      }
    }

    if (typeof password !== 'string' || password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৪ থেকে ১২৮ অক্ষরের মধ্যে হতে হবে।' });
      return;
    }

    const passwordHash = hashPasswordScrypt(password);
    res.json({ passwordHash });
  });

  app.post('/api/auth/verify-login', (req: Request, res: Response) => {
    const { username, password, storedUser } = req.body as {
      username?: unknown;
      password?: unknown;
      storedUser?: {
        username?: string;
        displayName?: string;
        role?: 'admin' | 'staff';
        passwordHash?: string;
        active?: boolean;
      } | null;
    };

    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      res.status(400).json({ error: 'ইউজার আইডি এবং পাসওয়ার্ড দিন।' });
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    const envAdminUsername = (process.env.ADMIN_USERNAME?.trim() || 'champak').toLowerCase();
    const envAdminPassword = process.env.ADMIN_PASSWORD?.trim();

    if (envAdminPassword && cleanUsername === envAdminUsername) {
      if (!safeCompareText(password, envAdminPassword)) {
        res.status(401).json({ error: 'ভুল ইউজার আইডি অথবা পাসওয়ার্ড।' });
        return;
      }
      const payload: SessionPayload = {
        username: envAdminUsername,
        displayName: envAdminUsername,
        role: 'admin',
        exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      };
      res.json({ token: signSessionToken(payload), user: payload });
      return;
    }

    if (!storedUser || !storedUser.passwordHash) {
      res.status(401).json({
        error: 'এই ইউজার আইডিটি খুঁজে পাওয়া যায়নি। অনুগ্রহ করে অ্যাডমিন সেটআপ বা অ্যাডমিন প্যানেল থেকে আইডি তৈরি করুন।',
      });
      return;
    }

    if (storedUser.active === false) {
      res.status(403).json({ error: 'এই অ্যাকাউন্টটি অ্যাডমিন দ্বারা নিষ্ক্রিয় করা হয়েছে।' });
      return;
    }

    const valid = verifyPasswordScrypt(password, storedUser.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'পাসওয়ার্ড ভুল হয়েছে। অনুগ্রহ করে সঠিক পাসওয়ার্ড দিন।' });
      return;
    }

    const payload: SessionPayload = {
      username: storedUser.username || cleanUsername,
      displayName: storedUser.displayName || cleanUsername,
      role: storedUser.role === 'admin' ? 'admin' : 'staff',
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    };

    res.json({ token: signSessionToken(payload), user: payload });
  });

  app.get('/api/auth/session', (req: Request, res: Response) => {
    const session = getBearerSession(req);
    if (!session) {
      res.status(401).json({ valid: false });
      return;
    }
    res.json({ valid: true, user: session });
  });

  type AiCacheEntry = { value: unknown; expiresAt: number };
  const aiResponseCache = new Map<string, AiCacheEntry>();

  function getCachedAi<T>(key: string): T | null {
    const entry = aiResponseCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      aiResponseCache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  function setCachedAi(key: string, value: unknown, ttlMs = 10 * 60 * 1000): void {
    if (aiResponseCache.size > 100) {
      const oldestKey = aiResponseCache.keys().next().value;
      if (oldestKey) aiResponseCache.delete(oldestKey);
    }
    aiResponseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  function getGeminiErrorDetails(err: unknown): { status: number; userMessage: string } {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const statusObj = err as { status?: number };
    const code = Number(statusObj?.status || 0);

    if (
      code === 429 ||
      rawMsg.includes('"code":429') ||
      rawMsg.includes('RESOURCE_EXHAUSTED')
    ) {
      return {
        status: 429,
        userMessage:
          'Gemini API-এর ফ্রি কোটা বা রেট-লিমিট পূর্ণ হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন, অথবা Settings > Secrets থেকে পেইড/অন্য API কী ব্যবহার করুন।',
      };
    }

    if (
      code === 403 ||
      code === 400 ||
      rawMsg.includes('PERMISSION_DENIED') ||
      rawMsg.includes('API_KEY_INVALID') ||
      rawMsg.includes('API key')
    ) {
      return {
        status: 403,
        userMessage:
          'Gemini API কী সঠিক নয় বা অনুমোদিত নয়। অনুগ্রহ করে Settings > Secrets প্যানেলে API কী যাচাই করুন।',
      };
    }

    return {
      status: 500,
      userMessage: 'AI পরিষেবায় সাময়িক সমস্যা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
    };
  }

  async function generateWithRetryAndFallback<T>(
    runCall: (model: string, isFallback: boolean) => Promise<T>
  ): Promise<T> {
    if (!process.env.GEMINI_API_KEY?.trim()) {
      const err = new Error('API_KEY_INVALID: Missing GEMINI_API_KEY') as Error & { status?: number };
      err.status = 403;
      throw err;
    }

    const attempts: Array<{ model: string; isFallback: boolean; delayMs: number }> = [
      { model: 'gemini-4-hydrogen', isFallback: false, delayMs: 0 },
      { model: 'gemini-4-hydrogen', isFallback: false, delayMs: 1200 },
      { model: 'gemini-3.1-flash-lite', isFallback: true, delayMs: 800 },
    ];

    let lastErr: unknown;
    for (const attempt of attempts) {
      if (attempt.delayMs > 0) {
        await new Promise((r) => setTimeout(r, attempt.delayMs));
      }
      try {
        return await runCall(attempt.model, attempt.isFallback);
      } catch (err) {
        lastErr = err;
        const { status } = getGeminiErrorDetails(err);
        if (status !== 429 && status !== 500) {
          throw err;
        }
      }
    }
    throw lastErr;
  }

  app.post('/api/ai/scan-product', requireOperatorAuth, async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, existingCategories } = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        existingCategories?: unknown;
      };

      if (typeof imageBase64 !== 'string' || imageBase64.length < 20 || imageBase64.length > 10_000_000) {
        res.status(400).json({ error: 'সঠিক ছবির ডেটা পাঠানো হয়নি।' });
        return;
      }

      const safeMime =
        typeof mimeType === 'string' && /^image\/(jpeg|jpg|png|webp|heic|heif)$/i.test(mimeType)
          ? mimeType
          : 'image/jpeg';

      const categoriesList = Array.isArray(existingCategories)
        ? existingCategories.filter((c): c is string => typeof c === 'string').slice(0, 40)
        : [
            'Bangles & Bracelets',
            'Creams & Facewash',
            'Earrings & Jewelry',
            'Eyeliner & Kajal',
            'Lipsticks',
            'Notebooks & Diaries',
            'Office & Art Stationery',
            'Pens & Pencils',
            'Perfumes & Deodorants',
          ];

      const prompt = `You are a retail product identification expert for an Indian Cosmetic, Imitation Jewelry, Perfume, and Stationery shop named Chittabilas.
Carefully inspect the product image. Even if text on the packaging is vertical, curved, small, or stylized, read the brand name and product name accurately.
Return clean English values:
- category: Choose the closest matching English category from [${categoriesList.join(', ')}], or suggest a concise English Title Case category if none fits.
- brand: The manufacturer or brand name in English Title Case (e.g. "Lakme", "Maybelline", "Classmate", "Fogg", "Cello", "Local Craft").
- productName: Clear English product name including shade/variant/pack size if visible (e.g. "9to5 Primer Matte Lipstick - Red Coat").
- estimatedSellingPrice: Estimated Indian retail MRP / selling price in INR as a positive number (e.g. 250).`;

      const response = await generateWithRetryAndFallback((model, isFallback) =>
        ai.models.generateContent({
          model,
          contents: {
            parts: [
              { inlineData: { mimeType: safeMime, data: imageBase64 } },
              { text: prompt },
            ],
          },
          config: {
            ...(isFallback ? {} : { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING, description: 'English category name' },
                brand: { type: Type.STRING, description: 'Brand or company name in English' },
                productName: { type: Type.STRING, description: 'Product name in English' },
                estimatedSellingPrice: { type: Type.NUMBER, description: 'Estimated retail price in INR' },
              },
              required: ['category', 'brand', 'productName', 'estimatedSellingPrice'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        category: String(parsed.category || 'Office & Art Stationery').trim(),
        brand: String(parsed.brand || 'Generic').trim(),
        productName: String(parsed.productName || 'Scanned Product').trim(),
        estimatedSellingPrice: Number(parsed.estimatedSellingPrice) > 0 ? Math.round(Number(parsed.estimatedSellingPrice)) : 0,
      });
    } catch (err) {
      const { status, userMessage } = getGeminiErrorDetails(err);
      if (status === 429) {
        console.warn('Gemini scan-product rate limited (429)');
      } else {
        console.error('Gemini scan-product error:', err);
      }
      res.status(status).json({ error: userMessage });
    }
  });

  interface BuyHatkeRawItem {
    prod?: string;
    price?: number;
    mrp?: number;
    pos?: number;
    link?: string;
    siteImage?: string;
    internalPid?: number | string;
    brandName?: string;
    rating?: number;
    rating_count?: number;
    popularity?: number;
    isActive?: number;
  }

  interface MarketRateItem {
    title: string;
    store: string;
    price: number;
    mrp: number;
    rating: number | null;
    storeUrl: string;
    buyhatkeUrl: string;
  }

  function detectStoreName(link: string, siteImage: string): string {
    const combined = `${link} ${siteImage}`.toLowerCase();
    if (combined.includes('amazon')) return 'Amazon';
    if (combined.includes('flipkart')) return 'Flipkart';
    if (combined.includes('myntra')) return 'Myntra';
    if (combined.includes('nykaa')) return 'Nykaa';
    if (combined.includes('meesho')) return 'Meesho';
    if (combined.includes('ajio')) return 'Ajio';
    if (combined.includes('purplle')) return 'Purplle';
    if (combined.includes('tatacliq')) return 'Tata CLiQ';
    if (combined.includes('bigbasket')) return 'BigBasket';
    if (combined.includes('jiomart')) return 'JioMart';
    if (combined.includes('snapdeal')) return 'Snapdeal';
    if (combined.includes('firstcry')) return 'FirstCry';
    if (combined.includes('tirabeauty')) return 'Tira';
    try {
      const host = new URL(link).hostname.replace(/^www\./, '').split('.')[0];
      return host ? host.charAt(0).toUpperCase() + host.slice(1) : 'Online Store';
    } catch {
      return 'Online Store';
    }
  }

  function sanitizeExternalHttpUrl(rawUrl: unknown): string {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      if (parsed.protocol === 'http:') {
        parsed.protocol = 'https:';
      }
      return parsed.toString();
    } catch {
      return '';
    }
  }

  async function queryBuyHatkeApi(prodQuery: string, brandFilter?: string): Promise<BuyHatkeRawItem[]> {
    const params = new URLSearchParams();
    params.set('prod', prodQuery);
    params.set('limit', '24');
    if (brandFilter) {
      params.set('brandList', brandFilter);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(`https://buyhatke.com/api/getSearchProductPopularity?${params.toString()}`, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        status?: number;
        data?: { categories?: Array<{ items?: BuyHatkeRawItem[] }> };
      };
      const categories = Array.isArray(data?.data?.categories) ? data.data.categories : [];
      return categories.flatMap((c) => (Array.isArray(c.items) ? c.items : []));
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  async function handleBuyHatkeMarketPrice(req: Request, res: Response): Promise<void> {
    try {
      const { productName, brand, category, sellingPrice } = req.body as {
        productName?: unknown;
        brand?: unknown;
        category?: unknown;
        sellingPrice?: unknown;
      };

      if (typeof productName !== 'string' || !productName.trim()) {
        res.status(400).json({ error: 'দাম যাচাই করার জন্য পণ্যের নাম লিখুন।' });
        return;
      }

      const cleanBrand = typeof brand === 'string' ? brand.trim() : '';
      const cleanCat = typeof category === 'string' ? category.trim() : '';
      const cleanName = productName.trim();
      const cleanSell = typeof sellingPrice === 'number' && sellingPrice > 0 ? Math.round(sellingPrice) : 0;

      const cacheKey = `bh:${cleanBrand.toLowerCase()}:${cleanName.toLowerCase()}:${cleanCat.toLowerCase()}:${cleanSell}`;
      const cached = getCachedAi<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const stopWords = new Set(['with', 'and', 'for', 'the', 'set', 'pack', 'of', 'in', 'to', 'by', 'at']);
      const tokenize = (txt: string) =>
        txt
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 2 && !stopWords.has(t));

      const isGenericBrand =
        !cleanBrand ||
        ['generic', 'local', 'local craft', 'unbranded', 'other'].includes(cleanBrand.toLowerCase());
      const brandTokens = isGenericBrand ? [] : tokenize(cleanBrand);
      const nameTokens = tokenize(cleanName);
      const coreTokens = nameTokens.slice(0, 4);
      const shortQuery = coreTokens.join(' ') || cleanName;
      const fullQuery = `${isGenericBrand ? '' : cleanBrand + ' '}${shortQuery}`.trim();

      let rawItems = await queryBuyHatkeApi(fullQuery);

      const hasBrandMatch = (items: BuyHatkeRawItem[]) =>
        brandTokens.length === 0
          ? items.length > 0
          : items.some((it) => {
              const txt = `${it.prod || ''} ${it.brandName || ''}`.toLowerCase();
              return brandTokens.every((bt) => txt.includes(bt));
            });

      if (!hasBrandMatch(rawItems) && !isGenericBrand) {
        const brandTitle = cleanBrand.charAt(0).toUpperCase() + cleanBrand.slice(1);
        const withBrandList = await queryBuyHatkeApi(shortQuery, brandTitle);
        if (withBrandList.length > 0) {
          rawItems = [...withBrandList, ...rawItems];
        }
      }

      if (!hasBrandMatch(rawItems) && nameTokens.length >= 2) {
        const tailQuery = `${isGenericBrand ? '' : cleanBrand + ' '}${nameTokens.slice(-2).join(' ')}`.trim();
        const tailItems = await queryBuyHatkeApi(tailQuery);
        if (tailItems.length > 0) {
          rawItems = [...tailItems, ...rawItems];
        }
      }

      // Deduplicate & score by relevance
      const seen = new Set<string>();
      const scored: Array<{ raw: BuyHatkeRawItem; score: number; brandMatched: boolean }> = [];

      for (const item of rawItems) {
        const price = Number(item.price) || 0;
        const safeStoreUrl = sanitizeExternalHttpUrl(item.link);
        if (!item.prod || price <= 0 || !safeStoreUrl) continue;

        const key = String(item.internalPid || safeStoreUrl);
        if (seen.has(key)) continue;
        seen.add(key);

        const itemText = `${item.prod} ${item.brandName || ''}`.toLowerCase();
        const brandMatched =
          brandTokens.length > 0 && brandTokens.every((bt) => itemText.includes(bt));

        let score = brandMatched ? 50 : 0;
        for (const nt of nameTokens) {
          if (itemText.includes(nt)) score += 15;
        }
        score += Math.min(10, Math.round((Number(item.popularity) || 0) / 1000));

        scored.push({ raw: item, score, brandMatched });
      }

      const brandFiltered = scored.some((s) => s.brandMatched)
        ? scored.filter((s) => s.brandMatched)
        : scored.filter((s) => s.score >= 15);

      const finalCandidates = (brandFiltered.length > 0 ? brandFiltered : scored)
        .sort((a, b) => b.score - a.score || (Number(a.raw.price) || 0) - (Number(b.raw.price) || 0))
        .slice(0, 8);

      const items: MarketRateItem[] = finalCandidates.map(({ raw }) => {
        const storeUrl = sanitizeExternalHttpUrl(raw.link);
        const price = Math.round(Number(raw.price) || 0);
        const mrp = Math.max(price, Math.round(Number(raw.mrp) || price));
        const store = detectStoreName(storeUrl, raw.siteImage || '');
        const cleanTitle = String(raw.prod || cleanName).split('*##*')[0].trim();
        return {
          title: cleanTitle,
          store,
          price,
          mrp,
          rating: Number(raw.rating) > 0 ? Number(Number(raw.rating).toFixed(1)) : null,
          storeUrl,
          buyhatkeUrl: `https://buyhatke.com/${storeUrl}`,
        };
      });

      let analysis = '';
      if (items.length === 0) {
        analysis = `BuyHatke-তে "${fullQuery}"-এর সরাসরি অনলাইন তালিকা পাওয়া যায়নি। নিচের লিংকে গিয়ে BuyHatke-তে ম্যানুয়ালি খুঁজে দেখতে পারেন।`;
      } else {
        const prices = items.map((i) => i.price);
        const minPrice = Math.min(...prices);
        const maxPrice = Math.max(...prices);
        const avgPrice = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
        const storesText = Array.from(new Set(items.map((i) => i.store))).slice(0, 4).join(', ');

        let adviceNote = `দোকানের জন্য প্রতিযোগিতামূলক বিক্রি দাম ₹${avgPrice}-এর আশেপাশে রাখতে পারেন।`;
        if (cleanSell > 0) {
          if (cleanSell <= minPrice) {
            adviceNote = `আপনার দাম ₹${cleanSell} অনলাইন সর্বনিম্ন দামের (₹${minPrice}) চেয়েও কম বা সমান — ক্রেতাদের জন্য দারুণ আকর্ষণীয়!`;
          } else if (cleanSell <= avgPrice) {
            adviceNote = `আপনার দাম ₹${cleanSell} অনলাইন গড় দামের (₹${avgPrice}) তুলনায় যথেষ্ট প্রতিযোগিতামূলক।`;
          } else {
            adviceNote = `আপনার দাম ₹${cleanSell} অনলাইন গড় দামের (₹${avgPrice}) তুলনায় কিছুটা বেশি; প্রয়োজনে ₹${minPrice}–₹${avgPrice}-এর মধ্যে সমন্বয় করতে পারেন।`;
          }
        }

        analysis = `BuyHatke-তে ${storesText} জুড়ে ${items.length}টি অনলাইন রেট পাওয়া গেছে:\n• সর্বনিম্ন রেট: ₹${minPrice} | গড় রেট: ₹${avgPrice} | সর্বোচ্চ: ₹${maxPrice}\n• পরামর্শ: ${adviceNote}`;
      }

      const result = {
        provider: 'BuyHatke',
        analysis,
        items,
        sources: [
          {
            uri: 'https://buyhatke.com/product-price-comparison',
            title: 'BuyHatke Price Comparison খুলুন',
          },
          ...items.slice(0, 3).map((i) => ({
            uri: i.buyhatkeUrl,
            title: `BuyHatke (${i.store}) — ₹${i.price}`,
          })),
        ],
      };

      setCachedAi(cacheKey, result, 15 * 60 * 1000);
      res.json(result);
    } catch (err) {
      console.error('BuyHatke market-price error:', err);
      res.status(500).json({ error: 'BuyHatke থেকে অনলাইন দাম যাচাই করা যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
    }
  }

  app.post('/api/market-price/buyhatke', requireOperatorAuth, handleBuyHatkeMarketPrice);
  app.post('/api/ai/market-price', requireOperatorAuth, handleBuyHatkeMarketPrice);

  app.post('/api/ai/restock-strategy', requireOperatorAuth, async (req: Request, res: Response) => {
    try {
      const { budget, inventorySummary } = req.body as {
        budget?: unknown;
        inventorySummary?: unknown;
      };
      const safeBudget = Number(budget) > 0 ? Number(budget) : 5000;
      const summaryJson = JSON.stringify(Array.isArray(inventorySummary) ? inventorySummary.slice(0, 35) : []);
      const cacheKey = `rs:${safeBudget}:${summaryJson}`;
      const cached = getCachedAi<{ advice: string }>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const prompt = `You are the AI Business Advisor for "চিত্তবিলাস" (Chittabilas), an Indian Cosmetic, Imitation Jewelry, Perfume, and Stationery shop.
Available Restock Budget: ₹${safeBudget}
Current Stock & Sales Summary (JSON):
${summaryJson}

Write a practical, concise Bengali action plan (maximum 5 bullet points) prioritizing:
- Urgent low-stock items with strong gross margin (%)
- Fast-selling items based on actual & estimated sales velocity
- How to allocate ₹${safeBudget} optimally for maximum profit.`;

      const response = await generateWithRetryAndFallback((model, isFallback) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: isFallback
            ? undefined
            : {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
        })
      );

      const result = { advice: (response.text ?? '').trim() };
      setCachedAi(cacheKey, result, 10 * 60 * 1000);
      res.json(result);
    } catch (err) {
      const { status, userMessage } = getGeminiErrorDetails(err);
      if (status === 429) {
        console.warn('Gemini restock-strategy rate limited (429)');
      } else {
        console.error('Gemini restock-strategy error:', err);
      }
      res.status(status).json({ error: userMessage });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Chittabilas server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
