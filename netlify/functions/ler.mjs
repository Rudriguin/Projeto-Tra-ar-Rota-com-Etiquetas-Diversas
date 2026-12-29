// lê a foto da etiqueta com IA de visão (Netlify AI Gateway: sem chave no código)
import Anthropic from '@anthropic-ai/sdk';
import { real, isAdmin } from '../lib/sessao.mjs';

const field = { type: 'string' };
const tool = {
  name: 'registrar_entregas',
  description: 'Registra o DESTINATÁRIO de cada etiqueta de envio visível na foto.',
  input_schema: {
    type: 'object',
    properties: {
      entregas: {
        type: 'array',
        items: {
          type: 'object',
          properties: { name: field, street: field, number: field, complement: field, district: field, city: field, uf: field, cep: field },
          required: ['name', 'street', 'number', 'cep'],
        },
      },
    },
    required: ['entregas'],
  },
};

export default async (req, context, client = new Anthropic(), deps = real()) => {
  const user = await deps.user();
  if (!user) return Response.json({ error: 'Entre na sua conta.' }, { status: 401 });
  deps.checkOrigin(req);
  const account = await deps.db.account(user);
  if (!account.approved && !isAdmin(user))
    return Response.json({ error: 'Sua conta aguarda liberação do administrador.' }, { status: 403 });
  const limit = Number(process.env.LIMITE_DIARIO) || 100;
  if (await deps.db.today(user.id) >= limit)
    return Response.json({ error: `Limite de ${limit} leituras em 24 horas atingido.` }, { status: 429 });
  const { image } = (await req.json().catch(() => null)) || {};
  if (typeof image !== 'string' || image.length > 5_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image))
    return Response.json({ error: 'Foto inválida ou grande demais.' }, { status: 400 });
  // o mais barato primeiro; se o modelo recusar, tenta o próximo
  let error;
  for (const model of ['claude-haiku-4-5', 'claude-sonnet-5-5']) {
    try {
      const message = await client.messages.create({
        model,
        max_tokens: 4000,
        tools: [tool],
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
            { type: 'text', text: 'Extraia o endereço de entrega (destinatário, nunca o remetente) de cada etiqueta e chame registrar_entregas. A foto pode estar torta ou girada. cep só com dígitos. Não invente: campo ilegível ou ausente fica "". Sem etiqueta legível, envie a lista vazia.' },
          ],
        }],
      });
      // falha ao registrar não pode perder a leitura já paga
      try { await deps.db.record(user.id, model, message.usage); } catch (e) { console.error('uso', e.message); }
      const call = message.content.find(c => c.type === 'tool_use');
      return Response.json({ entregas: call?.input.entregas ?? [] });
    } catch (e) {
      console.error(model, e.status, e.message);
      error = e;
    }
  }
  // o detalhe fica só no log do servidor
  return Response.json({ error: `IA indisponível (${error.status || 'sem resposta'}).` }, { status: 502 });
};

export const config = {
  path: '/api/ler',
  method: 'POST',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
