import { membro, claude } from './_comum.js';

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  if (!(await membro(req))) return res.status(401).json({ error: 'Acesso não autorizado.' });
  const b = req.body || {};
  const f = b.formato || {}, s = +b.sangria || 0, W = +f.w + 2 * s, H = +f.h + 2 * s;
  const texto = `Você é diretor de arte da Arcus Embalagens, indústria gráfica de embalagens, sacolas e materiais editoriais e promocionais. Crie UMA arte em SVG.

SKILL (siga sempre): ${b.skill || ''}

FORMATO: ${f.nome}. Use exatamente viewBox="0 0 ${W} ${H}" (unidade: ${f.u}). ${s ? `Há ${s} ${f.u} de sangria em cada lado: a área final (corte) vai de ${s},${s} até ${W - s},${H - s}. Estenda fundos até a borda do viewBox e mantenha textos e logos a pelo menos ${s + 3} ${f.u} da borda.` : ''}
${b.faca ? `FACA (linhas de corte e vinco da embalagem, no mesmo sistema de coordenadas): ${String(b.faca).slice(0, 30000)}\nRespeite os painéis da faca: informação principal na face frontal, nada importante sobre dobras, cada face com a orientação de leitura correta.` : ''}
${b.fundo ? 'Uma FOTO DE FUNDO será colocada atrás do seu SVG cobrindo toda a peça: não desenhe fundo opaco onde a foto deve aparecer e use texto branco na área limpa, sem escurecer a foto.' : ''}
${(b.referencias || []).length ? 'REFERÊNCIAS: as imagens anexadas são referências de estilo, cor, composição e, quando houver, o logo do cliente. Inspire-se nelas sem copiar marcas de terceiros que não sejam do cliente.' : ''}

COMANDO: ${b.comando || ''}
${b.ajuste ? `AJUSTE PEDIDO SOBRE A VERSÃO ANTERIOR: ${b.ajuste}\nVERSÃO ANTERIOR:\n${String(b.anterior || '').slice(0, 60000)}\nMantenha tudo o que não foi pedido para mudar.` : ''}

REGRAS TÉCNICAS: SVG válido e autocontido; font-family "Outfit, sans-serif" (pesos 200 a 900), salvo se a skill ou as referências pedirem outra; sem <image>, sem links, sem scripts, sem foreignObject; use formas, textos, gradientes e caminhos. Não invente textos legais, nutricionais, códigos de barras nem certificações: use [marcadores].
Responda somente com JSON, sem texto antes ou depois: {"svg":"<svg ...>...</svg>","notas":"uma ou duas frases sobre as escolhas e o que falta preencher"}`;
  const content = [...(b.referencias || []).slice(0, 6).map(r => ({ type: 'image', source: { type: 'base64', media_type: r.type || 'image/jpeg', data: r.b64 } })), { type: 'text', text: texto }];
  try {
    const out = await claude(content);
    const i = out.indexOf('{'), k = out.lastIndexOf('}');
    let j = null; try { j = JSON.parse(out.slice(i, k + 1)); } catch { const m = out.match(/<svg[\s\S]*<\/svg>/i); if (m) j = { svg: m[0], notas: '' }; }
    if (!j?.svg || !/^\s*<svg[\s>]/i.test(j.svg)) return res.status(502).json({ error: 'A resposta não trouxe um SVG válido. Tente de novo.' });
    return res.status(200).json({ svg: j.svg, notas: String(j.notas || '').slice(0, 500) });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}
