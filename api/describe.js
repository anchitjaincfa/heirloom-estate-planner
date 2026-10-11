// Optional server-side image description. Never exposes Gateway credentials to the browser.
import { timingSafeEqual } from 'node:crypto';
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_BODY_BYTES = 3 * 1024 * 1024;
const GATEWAY_URL = 'https://ai-gateway.vercel.sh/v1/chat/completions';
const MODEL = 'anthropic/claude-sonnet-4.5';

function send(res, status, value) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(value);
}

function enabled() {
  return process.env.AI_ENABLED === 'true' &&
    Boolean(process.env.AI_GATEWAY_API_KEY) &&
    Boolean(process.env.AI_ACCESS_TOKEN && process.env.AI_ACCESS_TOKEN.trim().length >= 24);
}

function authorized(header) {
  const secret = (process.env.AI_ACCESS_TOKEN || '').trim();
  const token = typeof header === 'string' && header.startsWith('Bearer ')
    ? header.slice(7) : '';
  if (secret.length < 24 || token.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(token), Buffer.from(secret));
}

async function readBody(req) {
  if (req.body !== undefined) {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) throw new Error('too_large');
    return JSON.parse(raw);
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) throw new Error('too_large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function validImage(image) {
  if (typeof image !== 'string') return false;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if (!match || match[2].length % 4 !== 0) return false;
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return false;
  const mime = match[1];
  const magic = mime === 'jpeg'
    ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : mime === 'png'
      ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      : bytes.subarray(0, 4).toString() === 'RIFF' &&
        bytes.subarray(8, 12).toString() === 'WEBP';
  return magic ? image : false;
}

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function parseDescription(text) {
  let raw;
  try {
    const first = text.indexOf('{');
    const last = text.lastIndexOf('}');
    if (first < 0 || last <= first) return null;
    raw = JSON.parse(text.slice(first, last + 1));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const result = {
    title: clean(raw.title, 90),
    category: clean(raw.category, 60),
    description: clean(raw.description, 500),
    markings: clean(raw.markings, 300),
    confidence: ['low', 'medium', 'high'].includes(String(raw.confidence).toLowerCase()) ? String(raw.confidence).toLowerCase() : 'low'
  };
  const prose = [result.title, result.category, result.description, result.markings].join(' ');
  if (/(?:[$£€]\s?\d|\b\d+(?:[.,]\d+)?\s?(?:usd|dollars?|euros?|pounds?)\b|\b(?:worth|valued|valuation|appraised|authentic|genuine)\b)/i.test(prose)) return null;
  return result.title && result.description ? result : null;
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return send(res, 200, { enabled: enabled(), maxImageBytes: MAX_IMAGE_BYTES });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, { error: 'Method not allowed' });
  }
  if (!enabled()) return send(res, 404, { error: 'AI description is not enabled' });
  if (!authorized(req.headers.authorization)) return send(res, 401, { error: 'Unauthorized' });
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    return send(res, 415, { error: 'Expected JSON' });
  }
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > MAX_BODY_BYTES) return send(res, 413, { error: 'Image is too large' });

  let body;
  try {
    body = await readBody(req);
  } catch (error) {
    return send(res, error.message === 'too_large' ? 413 : 400, { error: 'Invalid request body' });
  }
  const image = validImage(body && body.image);
  if (!image) return send(res, 400, { error: 'Expected a JPEG, PNG, or WebP image up to 2 MB' });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(GATEWAY_URL, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.AI_GATEWAY_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: MODEL,
        stream: false,
        temperature: 0,
        max_tokens: 650,
        messages: [
          {
            role: 'system',
            content: 'Describe visible household objects conservatively for an estate inventory. Return only a JSON object with string fields title, category, description, markings, confidence. confidence must be low, medium, or high. Report only markings clearly visible. Say uncertain when uncertain. Do not infer provenance, authenticity, value, rarity, condition beyond what is visible, or prices. Do not include personal information visible in the image. Keep title under 90 characters, category under 60, description under 500, and markings under 300.'
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Describe the main object in this image for a family estate inventory.' },
              { type: 'image_url', image_url: { url: image, detail: 'auto' } }
            ]
          }
        ]
      }),
      signal: controller.signal
    });
    if (!response.ok) {
      console.error('AI Gateway status:', response.status);
      return send(res, 502, { error: 'AI service unavailable' });
    }
    const gateway = await response.json();
    const content = gateway && gateway.choices && gateway.choices[0] &&
      gateway.choices[0].message && gateway.choices[0].message.content;
    if (gateway.choices[0].finish_reason === 'length') {
      console.error('AI Gateway response truncated');
      return send(res, 502, { error: 'AI response was incomplete' });
    }
    const description = typeof content === 'string' ? parseDescription(content) : null;
    if (!description) return send(res, 502, { error: 'AI response could not be read' });
    return send(res, 200, description);
  } catch (error) {
    console.error('AI Gateway request failed:', error.name);
    return send(res, error.name === 'AbortError' ? 504 : 502, { error: 'AI service unavailable' });
  } finally {
    clearTimeout(timer);
  }
}
