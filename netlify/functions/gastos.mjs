// consumo do mês: cada um vê o seu; o administrador vê todos e libera contas
import { real, isAdmin } from '../lib/sessao.mjs';

export default async (req, context, deps = real()) => {
  const user = await deps.user();
  if (!user) return Response.json({ error: 'Entre na sua conta.' }, { status: 401 });
  const admin = isAdmin(user);
  const me = await deps.db.account(user);

  if (req.method === 'POST') {
    deps.checkOrigin(req);
    if (!admin) return Response.json({ error: 'Só o administrador pode fazer isso.' }, { status: 403 });
    const { id, approved } = (await req.json().catch(() => null)) || {};
    if (typeof id !== 'string' || typeof approved !== 'boolean') return Response.json({ error: 'Pedido inválido.' }, { status: 400 });
    await deps.db.approve(id, approved);
  }

  return Response.json({ admin, approved: admin || me.approved, accounts: await deps.db.month(admin ? null : user.id) });
};

export const config = { path: '/api/gastos', method: ['GET', 'POST'] };
