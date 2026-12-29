# Auditoria de segurança

Revisão manual do código, `npm audit` e `pip-audit` (nenhuma vulnerabilidade conhecida nas dependências na data da revisão).

| Risco | Gravidade | Situação |
|---|---|---|
| Qualquer visitante pode usar a IA e gastar créditos | Alta | **Só resolve ao definir `CODIGO_ACESSO`**; limite reduzido para 20 leituras/min por IP |
| Mensagem interna do provedor de IA exibida ao usuário | Baixa | Corrigido |
| Sem cabeçalhos de segurança | Média | Corrigido (CSP, anti-iframe, nosniff, Referrer e Permissions Policy) |
| Entrada da função pouco validada | Baixa | Corrigido |
| Versão do SDK flutuante | Baixa | Corrigido |
| Endereços de clientes permanecem no aparelho | Média | Mitigado com o botão **Apagar tudo** |
| `ml-digitos` aceitava NaN e rodava como root no Docker | Baixa | Corrigido |
| Endereços enviados a serviços de terceiros | Informativo | Inerente ao funcionamento; ver README |
| `ml-digitos` com dependências Python sem versão fixa | Baixa | Em aberto |
| IA sem autenticação | Alta | Corrigido: exige login e conta liberada pelo administrador |
| Troca de aparelho mistura dados de contas diferentes | Média | Corrigido: cada conta tem seus dados no aparelho |

Não foi feito teste de invasão no site publicado.
