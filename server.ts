import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// gemini-3.5-transcribe is served on v1beta (@google/genai 3.x defaults to v1).
const transcribeAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/aac',
]);

function normalizeMimeType(raw: unknown): string {
  if (typeof raw !== 'string') return 'audio/webm';
  const base = raw.split(';')[0].trim().toLowerCase();
  return ALLOWED_AUDIO_MIME_TYPES.has(base) ? base : 'audio/webm';
}

function parseErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // raw is not pure JSON
  }
  return raw;
}

function isTransientUnavailableError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('ECONNRESET') ||
    raw.includes('ETIMEDOUT')
  );
}

async function withRetry<T>(fn: () => Promise<T>, delaysMs = [600, 1400]): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= delaysMs.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientUnavailableError(err) || attempt === delaysMs.length) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delaysMs[attempt]));
    }
  }
  throw lastError;
}

function extractErrorStatus(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const parsedMsg = parseErrorMessage(err);
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'API quota reached. Please check Settings > Secrets or try again shortly.',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key permission issue. Please check your key in Settings > Secrets.',
    };
  }
  if (isTransientUnavailableError(err)) {
    return {
      status: 503,
      message: 'The AI service is temporarily experiencing high demand. Please click Retry or try again in a few seconds.',
    };
  }
  return {
    status: 500,
    message: parsedMsg || 'Request processing failed.',
  };
}

async function generateAudioTranscript(
  audioBase64: string,
  mimeType: string,
  languageHint: string
): Promise<string> {
  const contents = {
    parts: [
      {
        inlineData: {
          mimeType,
          data: audioBase64,
        },
      },
      {
        text: `Transcribe this spoken audio accurately into text. The speaker may speak in Telugu, English, or mixed Telugu-English (${languageHint}). Return only the spoken words accurately.`,
      },
    ],
  };

  try {
    const res = await withRetry(() =>
      transcribeAi.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents,
      })
    );
    return (res.text ?? '').trim();
  } catch (err) {
    if (!isTransientUnavailableError(err)) {
      throw err;
    }
    const fallbackRes = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
      })
    );
    return (fallbackRes.text ?? '').trim();
  }
}

async function structureSpokenText(
  transcript: string,
  mode: string,
  languageHint: string
) {
  const prompt = [
    `You are an assistant for a bilingual Telugu & English field service dispatch platform (SevaDispatch).`,
    `Mode: ${mode}`,
    `Language hint: ${languageHint}`,
    `Spoken transcript: """${transcript}"""`,
    `Tasks:`,
    `1. Produce "cleanedText": clear, accurate punctuation preserving the speaker's original language (Telugu script, Tenglish, or English).`,
    `2. Produce "englishSummary": concise 1-2 sentence English summary of what was spoken.`,
    `3. Produce "teluguText": natural Telugu script version if spoken in Telugu/Tenglish, or brief Telugu translation if helpful.`,
    `4. Extract any mentioned customer or work details if present: customerName, phone (digits/+ only), serviceType (one of: Plumbing, Electrical, AC & Cooling, Home Delivery, Appliance Repair, Carpentry, Cleaning, General Service), addressHint, priority (normal, high, urgent), notes.`,
  ].join('\n');

  const config = {
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        cleanedText: { type: Type.STRING },
        englishSummary: { type: Type.STRING },
        teluguText: { type: Type.STRING },
        customerName: { type: Type.STRING },
        phone: { type: Type.STRING },
        serviceType: { type: Type.STRING },
        addressHint: { type: Type.STRING },
        priority: { type: Type.STRING },
        notes: { type: Type.STRING },
      },
      required: ['cleanedText', 'englishSummary', 'teluguText'],
    },
  };

  try {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config,
      })
    );
    const rawJson = (response.text ?? '{}').trim();
    return JSON.parse(rawJson) as Record<string, string>;
  } catch (err) {
    if (!isTransientUnavailableError(err)) {
      throw err;
    }
    const fallbackResponse = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config,
      })
    );
    const rawJson = (fallbackResponse.text ?? '{}').trim();
    return JSON.parse(rawJson) as Record<string, string>;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/voice/transcribe', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }

      const { audioBase64, mimeType, languageHint = 'Telugu and English', mode = 'general' } = req.body ?? {};
      if (typeof audioBase64 !== 'string' || audioBase64.length < 16) {
        res.status(400).json({ error: 'Valid audio data is required.' });
        return;
      }
      if (audioBase64.length > 12_000_000) {
        res.status(413).json({ error: 'Audio recording is too large. Please keep recordings under 60 seconds.' });
        return;
      }

      const safeMime = normalizeMimeType(mimeType);
      const transcript = await generateAudioTranscript(
        audioBase64,
        safeMime,
        String(languageHint)
      );

      if (!transcript) {
        res.json({
          transcript: '',
          cleanedText: '',
          englishSummary: '',
          teluguText: '',
          extracted: {},
        });
        return;
      }

      let structured: Record<string, string> = {};
      try {
        structured = await structureSpokenText(transcript, String(mode), String(languageHint));
      } catch (structErr) {
        // Keep the verified transcript if structuring hits a transient 503
        if (!isTransientUnavailableError(structErr)) {
          throw structErr;
        }
      }

      res.json({
        transcript,
        cleanedText: structured.cleanedText || transcript,
        englishSummary: structured.englishSummary || '',
        teluguText: structured.teluguText || '',
        extracted: {
          customerName: structured.customerName || '',
          phone: structured.phone || '',
          serviceType: structured.serviceType || '',
          addressHint: structured.addressHint || '',
          priority: structured.priority || 'normal',
          notes: structured.notes || '',
        },
      });
    } catch (err) {
      const { status, message } = extractErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/voice/structure', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }

      const { transcript, mode = 'general', languageHint = 'Telugu and English' } = req.body ?? {};
      if (typeof transcript !== 'string' || transcript.trim().length === 0) {
        res.status(400).json({ error: 'Transcript text is required.' });
        return;
      }
      if (transcript.length > 5000) {
        res.status(400).json({ error: 'Transcript is too long (max 5000 characters).' });
        return;
      }

      const structured = await structureSpokenText(transcript.trim(), String(mode), String(languageHint));
      res.json({
        transcript: transcript.trim(),
        cleanedText: structured.cleanedText || transcript.trim(),
        englishSummary: structured.englishSummary || '',
        teluguText: structured.teluguText || '',
        extracted: {
          customerName: structured.customerName || '',
          phone: structured.phone || '',
          serviceType: structured.serviceType || '',
          addressHint: structured.addressHint || '',
          priority: structured.priority || 'normal',
          notes: structured.notes || '',
        },
      });
    } catch (err) {
      const { status, message } = extractErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/maps/reverse-geocode', async (req: Request, res: Response) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
        return;
      }

      const mapsApiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
      if (!mapsApiKey) {
        res.status(500).json({ error: 'Google Maps API key is not configured.' });
        return;
      }

      const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
      url.searchParams.append('location.latitude', String(lat));
      url.searchParams.append('location.longitude', String(lng));
      url.searchParams.append('languageCode', 'en');

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsApiKey,
          'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents,plusCode',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      });

      if (response.status === 429) {
        res.status(429).json({
          error: 'Google Maps quota exceeded.',
          status: 'RESOURCE_EXHAUSTED',
        });
        return;
      }

      if (response.ok) {
        const data = (await response.json()) as {
          results?: Array<{ placeId?: string; formattedAddress?: string }>;
          plusCode?: { compoundCode?: string; globalCode?: string };
        };
        const first = data.results?.[0];
        if (first?.formattedAddress) {
          res.json({
            formattedAddress: first.formattedAddress,
            placeId: first.placeId || '',
            plusCode: data.plusCode?.compoundCode || data.plusCode?.globalCode || '',
          });
          return;
        }
      }

      // Fallback to standard Geocoding REST endpoint if v4 returns empty/unactivated
      const fallbackUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      fallbackUrl.searchParams.append('latlng', `${lat},${lng}`);
      fallbackUrl.searchParams.append('key', mapsApiKey);

      const fallbackRes = await fetch(fallbackUrl.toString());
      const fallbackData = (await fallbackRes.json()) as {
        status?: string;
        results?: Array<{ formatted_address?: string; place_id?: string }>;
        plus_code?: { compound_code?: string; global_code?: string };
      };

      if (fallbackRes.status === 429 || fallbackData.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({
          error: 'Google Maps quota exceeded.',
          status: 'RESOURCE_EXHAUSTED',
        });
        return;
      }

      const best = fallbackData.results?.[0];
      res.json({
        formattedAddress: best?.formatted_address || `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
        placeId: best?.place_id || '',
        plusCode: fallbackData.plus_code?.compound_code || fallbackData.plus_code?.global_code || '',
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Reverse geocoding failed.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SevaDispatch server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
