// contas e consumo no banco (Netlify Database)
// US$ por milhão de tokens [entrada, saída]; 180 créditos = US$ 1
const PRICES = { 'claude-haiku-4-5': [1, 5], 'claude-sonnet-5-5': [2, 10] };

export const credits = (model, input, output) => {
  const [i, o] = PRICES[model] || PRICES['claude-sonnet-5-5'];
  return (input * i + output * o) / 1e6 * 180;
};

export function dados(sql) {
  // cria a conta no primeiro acesso; a aprovação é feita pelo administrador
  async function account(user) {
    const [row] = await sql`
      INSERT INTO accounts (id, email, name) VALUES (${user.id}, ${user.email}, ${user.name || ''})
      ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email
      RETURNING *`;
    return row;
  }

  async function today(id) {
    const [row] = await sql`SELECT COUNT(*)::int AS n FROM usage WHERE account_id = ${id} AND created_at > NOW() - INTERVAL '24 hours'`;
    return row.n;
  }

  const record = (id, model, u) => sql`
    INSERT INTO usage (account_id, model, input_tokens, output_tokens)
    VALUES (${id}, ${model}, ${u.input_tokens}, ${u.output_tokens})`;

  // consumo do mês por conta; sem id, traz todas (visão do administrador)
  async function month(id = null) {
    const rows = await sql`
      SELECT a.id, a.email, a.name, a.approved, u.model,
             COUNT(u.id)::int AS reads,
             COALESCE(SUM(u.input_tokens), 0)::int AS input,
             COALESCE(SUM(u.output_tokens), 0)::int AS output
      FROM accounts a
      LEFT JOIN usage u ON u.account_id = a.id AND u.created_at >= date_trunc('month', NOW())
      WHERE ${id}::text IS NULL OR a.id = ${id}
      GROUP BY a.id, u.model
      ORDER BY a.email`;
    const accounts = new Map();
    for (const r of rows) {
      const a = accounts.get(r.id) || { id: r.id, email: r.email, name: r.name, approved: r.approved, reads: 0, credits: 0 };
      a.reads += r.reads;
      if (r.model) a.credits += credits(r.model, r.input, r.output);
      accounts.set(r.id, a);
    }
    return [...accounts.values()];
  }

  const approve = (id, approved) => sql`UPDATE accounts SET approved = ${approved} WHERE id = ${id}`;

  return { account, today, record, month, approve };
}
