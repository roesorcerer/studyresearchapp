import Constants from 'expo-constants';
import { SensorContext, HabitId } from '../types';
import { HABITS } from '../constants/habits';

/** Reads the Gemini API key from app.config.js extra (works in Expo Go). */
export function getGeminiApiKey(): string | undefined {
  const key = (Constants.expoConfig?.extra?.geminiApiKey as string | null) ?? undefined;
  if (key) {
    console.log(`[Gemini] Key loaded — length: ${key.length}, starts: ${key.slice(0, 8)}, ends: ${key.slice(-4)}`);
  }
  return key;
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface NudgeMessage {
  title: string;
  body: string;
}

// ─── Constants ───────────────────────────────────────────────────────────────

/** Max time we'll wait for Gemini before falling back to a static message.
 *  Background tasks have limited execution windows, so keep this tight. */
const GEMINI_TIMEOUT_MS = 8000;

const GEMINI_REST_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent';

// ─── Prompt builder ──────────────────────────────────────────────────────────

function buildPrompt(habitId: HabitId, context: SensorContext): string {
  const habit = HABITS.find((h) => h.id === habitId);
  const habitName = habit?.name ?? habitId.replace(/_/g, ' ');

  const contextParts: string[] = [];

  if (context.stationaryMinutes >= 30) {
    contextParts.push(`been sitting still for ${context.stationaryMinutes} minutes`);
  }

  if (context.appOpenMinutes >= 60) {
    contextParts.push(`been focused on work for ${context.appOpenMinutes} minutes`);
  }

  if (context.workAppJustClosed && context.workAppSessionMinutes >= 45) {
    contextParts.push(`just wrapped up a ${context.workAppSessionMinutes}-minute work session`);
  }

  if (context.nextEventMinutes > 0 && context.nextEventMinutes <= 60) {
    const stressHint =
      context.eventStress === 'high'
        ? ' (high-stress event)'
        : context.eventStress === 'med'
          ? ' (medium-stress event)'
          : '';
    contextParts.push(`an event coming up in ${context.nextEventMinutes} minutes${stressHint}`);
  }

  const contextSentence =
    contextParts.length > 0
      ? `Context: the user has ${contextParts.join(' and ')}.`
      : 'Context: the user could use a mindfulness break.';

  return (
    `You are a friendly wellness coach for a student wellbeing app. ` +
    `Write a short push notification encouraging a quick "${habitName}" break. ` +
    `${contextSentence} ` +
    `Rules: title must be 4–6 words, body must be 10–18 words, tone should be warm and motivating, vary the message each time. ` +
    `Reply ONLY with valid JSON: {"title": "...", "body": "..."}`
  );
}

// ─── Fallback ─────────────────────────────────────────────────────────────────

function buildFallbackMessage(habitId: HabitId): NudgeMessage {
  const habit = HABITS.find((h) => h.id === habitId);
  const habitName = habit?.name ?? habitId.replace(/_/g, ' ');
  return {
    title: 'Time for a reset',
    body: `Try a quick ${habitName} — tap to start.`,
  };
}

// ─── Generator ───────────────────────────────────────────────────────────────

/**
 * Generates an AI-tailored notification message for the given habit and context.
 * Uses the Gemini REST API directly via fetch (no SDK — works in Expo Go).
 * Falls back to a static message if the API key is missing, the request times out,
 * or any network/parsing error occurs.
 */
export async function generateNudgeMessage(
  habitId: HabitId,
  context: SensorContext,
  apiKey: string | undefined
): Promise<NudgeMessage> {
  console.log('[Gemini] API key present:', !!apiKey);

  if (!apiKey) {
    console.warn('[Gemini] No API key — using fallback message');
    return buildFallbackMessage(habitId);
  }

  const timeoutPromise = new Promise<NudgeMessage>((resolve) =>
    setTimeout(() => {
      console.warn('[Gemini] Request timed out — using fallback message');
      resolve(buildFallbackMessage(habitId));
    }, GEMINI_TIMEOUT_MS)
  );

  const geminiPromise = (async (): Promise<NudgeMessage> => {
    try {
      const prompt = buildPrompt(habitId, context);
      console.log('[Gemini] Sending prompt:', prompt);

      const response = await fetch(`${GEMINI_REST_URL}?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.9,
            maxOutputTokens: 1024,
            responseMimeType: 'application/json',
            // gemini-flash-latest points to a 2.5-class model that uses
            // thinking tokens by default, which silently consumes the
            // output budget and truncates the JSON. Disable it.
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        console.error('[Gemini] HTTP error', response.status, errText);
        return buildFallbackMessage(habitId);
      }

      const json = await response.json();
      const candidate = json?.candidates?.[0];
      const text: string = candidate?.content?.parts?.[0]?.text ?? '';

      if (!text || text.trim().length === 0) {
        console.warn(
          '[Gemini] Empty response text — finishReason:',
          candidate?.finishReason,
          'usage:',
          json?.usageMetadata,
          'full:',
          JSON.stringify(json)
        );
        return buildFallbackMessage(habitId);
      }

      console.log('[Gemini] Raw response text:', text);

      const parsed = JSON.parse(text.trim()) as { title?: string; body?: string };

      if (
        typeof parsed.title === 'string' &&
        parsed.title.length > 0 &&
        typeof parsed.body === 'string' &&
        parsed.body.length > 0
      ) {
        console.log('[Gemini] Success:', parsed);
        return { title: parsed.title, body: parsed.body };
      }

      console.warn('[Gemini] Unexpected response shape — using fallback');
      return buildFallbackMessage(habitId);
    } catch (err) {
      console.error('[Gemini] Error generating message:', err);
      return buildFallbackMessage(habitId);
    }
  })();

  return Promise.race([geminiPromise, timeoutPromise]);
}
