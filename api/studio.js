import { membro, claude } from './_comum.js';

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  if (!(await membro(req))) return res.status(401).json({ error: 'Acesso não autorizado.' });
  const b = req.body || {};
  const f = b.formato || {}, s = +b.sangria || 0, W = +f.w + 2 * s, H = +f.h + 2 * s;
  const texto = `Você é o diretor de arte da Arcus Embalagens (indústria gráfica de embalagens, sacolas e materiais editoriais e promocionais) e trabalha conversando com a equipe de marketing, como num chat. A cada mensagem você entrega UMA arte em SVG.

SKILL (siga sempre): ${b.skill || ''}

FORMATO: ${f.nome}. Use exatamente viewBox="0 0 ${W} ${H}" (unidade: ${f.u}). ${s ? `Há ${s} ${f.u} de sangria em cada lado: a área final (corte) vai de ${s},${s} até ${W - s},${H - s}. Estenda fundos até a borda do viewBox e mantenha textos e logos a pelo menos ${s + 3} ${f.u} da borda.` : ''}
${b.faca ? `FACA (linhas de corte e vinco da embalagem, no mesmo sistema de coordenadas): ${String(b.faca).slice(0, 30000)}\nRespeite os painéis da faca: informação principal na face frontal, nada importante sobre dobras, cada face com a orientação de leitura correta.` : ''}
${b.fundo ? 'Uma FOTO DE FUNDO será colocada atrás do seu SVG cobrindo toda a peça: não desenhe fundo opaco onde a foto deve aparecer e use texto branco na área limpa, sem escurecer a foto.' : ''}
${(b.referencias || []).length ? 'REFERÊNCIAS: as imagens anexadas são referências de estilo, cor, composição e, quando houver, o logo do cliente. Inspire-se nelas sem copiar marcas de terceiros que não sejam do cliente.' : ''}

PEDIDO INICIAL: ${b.comando || ''}
${(b.historico || []).length ? `CONVERSA ATÉ AQUI:\n${(b.historico || []).slice(-12).map((h, i) => `${i + 1}. Equipe: ${h.pedido}\n   Você: ${h.resposta}`).join('\n')}` : ''}
${b.ajuste ? `NOVA MENSAGEM DA EQUIPE (altere a versão atual): ${b.ajuste}\nVERSÃO ATUAL:\n${String(b.anterior || '').slice(0, 60000)}\nMude só o que foi pedido e mantenha todo o resto igual. Se o pedido for vago, faça a interpretação mais provável.` : ''}

REGRAS TÉCNICAS: SVG válido e autocontido; font-family "Outfit, sans-serif" (pesos 200 a 900), salvo se a skill ou as referências pedirem outra; sem <image>, sem links, sem scripts, sem foreignObject; use formas, textos, gradientes e caminhos. Não invente textos legais, nutricionais, códigos de barras nem certificações: use [marcadores].
Responda somente com JSON, sem texto antes ou depois: {"svg":"<svg ...>...</svg>","notas":"sua resposta no chat, em português, em uma ou duas frases curtas e próximas: o que você fez e, se faltar algo (foto, texto, logo), o que precisa"}`;
  const content = [...(b.referencias || []).slice(0, 6).map(r => ({ type: 'image', source: { type: 'base64', media_type: r.type || 'image/jpeg', data: r.b64 } })), { type: 'text', text: texto }];
  try {
    const out = await claude(content);
    const i = out.indexOf('{'), k = out.lastIndexOf('}');
    let j = null; try { j = JSON.parse(out.slice(i, k + 1)); } catch { const m = out.match(/<svg[\s\S]*<\/svg>/i); if (m) j = { svg: m[0], notas: '' }; }
    if (!j?.svg || !/^\s*<svg[\s>]/i.test(j.svg)) return res.status(502).json({ error: 'A resposta não trouxe um SVG válido. Tente de novo.' });
    return res.status(200).json({ svg: j.svg, notas: String(j.notas || '').slice(0, 500) });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}
