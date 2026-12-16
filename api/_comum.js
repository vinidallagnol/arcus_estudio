import { createClient } from '@supabase/supabase-js';

const URL_ = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const MODELO = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

// Confere se quem chama é membro ativo do Arcus Studio
export async function membro(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return false;
  const sb = createClient(URL_, KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data, error } = await sb.rpc('e_membro');
  return !error && data === true;
}

export async function claude(content, maxTokens = 16000) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('A chave da API da Anthropic não está configurada no servidor.');
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODELO, max_tokens: maxTokens, messages: [{ role: 'user', content }] }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || 'Falha ao chamar o Claude.');
  return (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
}
