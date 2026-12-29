// login, cadastro, recuperação de senha e tela de gastos
(() => {
  let mode = 'entrar', invite = '';
  const say = t => ($('auth-status').textContent = t);
  const TITLES = { entrar: 'Entrar', cadastrar: 'Criar conta', esqueci: 'Recuperar senha', senha: 'Nova senha' };

  function setMode(next) {
    mode = next;
    $('auth-title').textContent = $('auth-send').textContent = TITLES[mode];
    $('auth-name').hidden = mode !== 'cadastrar';
    $('auth-email').hidden = mode === 'senha';
    $('auth-password').hidden = mode === 'esqueci';
    $('auth-password').autocomplete = mode === 'entrar' ? 'current-password' : 'new-password';
    for (const b of document.querySelectorAll('[data-mode]')) b.hidden = b.dataset.mode === mode;
    say('');
  }

  function enter(user) {
    Store.switchUser(user.id);
    $('auth').hidden = true;
    $('app').hidden = false;
    $('who').textContent = user.email;
  }

  function leave() {
    closeCamera();
    $('app').hidden = true;
    $('auth').hidden = false;
    setMode('entrar');
  }

  const ERRORS = { 401: 'E-mail ou senha incorretos, ou conta ainda não confirmada.', 422: 'Confira o e-mail e use uma senha com 8 caracteres ou mais.', 429: 'Muitas tentativas. Espere 15 minutos.' };

  $('auth-form').onsubmit = async e => {
    e.preventDefault();
    const email = $('auth-email').value.trim(), password = $('auth-password').value;
    if (mode !== 'esqueci' && mode !== 'entrar' && password.length < 8) return say('Use uma senha com 8 caracteres ou mais.');
    say('Aguarde…');
    try {
      if (mode === 'entrar') enter(await Auth.login(email, password));
      else if (mode === 'cadastrar') {
        await Auth.signup(email, password, { full_name: $('auth-name').value.trim() });
        setMode('entrar');
        say('Conta criada. Confirme pelo link enviado ao seu e-mail.');
      } else if (mode === 'esqueci') {
        await Auth.requestPasswordRecovery(email);
        say('Se o e-mail existir, o link chega em instantes.');
      } else if (invite) {
        enter(await Auth.acceptInvite(invite, password));
      } else {
        enter(await Auth.updateUser({ password }));
      }
      $('auth-password').value = '';
    } catch (err) {
      say(ERRORS[err.status] || 'Não deu certo. Tente de novo.');
    }
  };

  for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => setMode(b.dataset.mode);
  $('logout').onclick = async () => { await Auth.logout().catch(() => {}); leave(); };

  async function start() {
    setMode('entrar');
    try {
      const result = await Auth.handleAuthCallback();
      if (result?.type === 'invite') { invite = result.token; return setMode('senha'); }
      if (result?.type === 'recovery') return setMode('senha');
      const user = await Auth.getUser();
      if (user) enter(user);
    } catch {
      say('Link inválido ou expirado. Entre ou peça outro.');
    }
  }

  window.showSpending = async (options) => {
    const box = $('spending');
    if (!options) box.textContent = 'Carregando…';
    const res = await fetch('/api/gastos', options);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return (box.textContent = body.error || 'Não consegui carregar o consumo.');
    box.textContent = '';
    if (!body.approved) box.append(line('Sua conta aguarda liberação do administrador.'));
    if (body.admin) {
      const total = body.accounts.reduce((t, a) => t + a.credits, 0);
      box.append(card('Total do mês', line(`${total.toFixed(1)} créditos de IA (estimativa)`)));
    }
    for (const a of body.accounts) {
      const item = card(a.name || a.email, line(a.email), line(`${a.reads} leitura(s) · ${a.credits.toFixed(1)} créditos`));
      if (body.admin) {
        item.append(button(a.approved ? 'Bloquear' : 'Liberar', () => showSpending({
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a.id, approved: !a.approved }),
        }), a.approved ? 'btn-danger' : 'btn-primary'));
      }
      box.append(item);
    }
  };

  start();
})();
