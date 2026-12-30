import { supabase, supabaseTemp } from './supabase.js';
import { getSession, login, logout } from './auth.js';
import {
  getHojeBrasilia,
  calcularStatusFinanceiro,
  calcularVencimentoMes
} from './financeiro.js';
import {
  formatDateBR,
  formatMoney,
  showToast,
  showConfirm
} from './utils.js';

// Lista fixa de Administradores (acesso total garantido)
const ADMIN_EMAILS = [
  'borjesbruno96@icloud.com',
  'ginasticlubenoturno@gmail.com'
];

let alunos = [];
let pagamentos = [];
let frequencias = [];
let funcionarios = [];
let usuarioAtual = null;
let filtroAtual = 'todos';

let freqAno = Number(getHojeBrasilia().slice(0, 4));
let freqMes = Number(getHojeBrasilia().slice(5, 7));

const viewMeta = {
  dashboard: { title: 'Dashboard', subtitle: 'Visão geral da academia em tempo real' },
  alunos: { title: 'Alunos & Pesquisa', subtitle: 'Consulte matrículas, status e históricos' },
  cadastro: { title: 'Cadastro de Aluno', subtitle: 'Adicione ou edite informações de matrícula' },
  frequencia: { title: 'Frequência', subtitle: 'Lance presenças no calendário e consulte o histórico' },
  pagamentos: { title: 'Registrar Pagamento', subtitle: 'Baixa automática de mensalidade' },
  perfil: { title: 'Perfil do Aluno', subtitle: 'Dados cadastrais, histórico financeiro e frequência' },
  funcionarios: { title: 'Funcionários', subtitle: 'Gerencie logins e permissões de acesso' }
};

function isEmailDeAdmin(email) {
  return ADMIN_EMAILS.includes(String(email || '').trim().toLowerCase());
}

// ===== TEMA CLARO / ESCURO =====
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('ginasticlube_theme', theme);
  const icon = document.getElementById('theme-icon');
  if (icon) {
    icon.setAttribute('data-lucide', theme === 'dark' ? 'sun' : 'moon');
    lucide.createIcons();
  }
}

function initTheme() {
  const saved = localStorage.getItem('ginasticlube_theme') || 'dark';
  applyTheme(saved);
  ['theme-toggle', 'theme-toggle-login'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  });
}

// ===== PERMISSÕES =====
async function carregarPermissoesUsuario(user) {
  const emailLimpo = String(user?.email || '').trim().toLowerCase();
  const isEmailAdmin = isEmailDeAdmin(emailLimpo);

  const { data } = await supabase
    .from('usuarios_permissoes')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (isEmailAdmin) {
    usuarioAtual = {
      id: user.id,
      email: emailLimpo,
      nome: data?.nome || emailLimpo.split('@')[0],
      cargo: 'admin',
      permissoes: {
        dashboard: true,
        alunos: true,
        cadastro: true,
        frequencia: true,
        pagamentos: true
      }
    };
  } else if (data) {
    usuarioAtual = data;
  } else {
    usuarioAtual = {
      id: user.id,
      email: emailLimpo,
      nome: emailLimpo.split('@')[0],
      cargo: 'funcionario',
      permissoes: {
        dashboard: false,
        alunos: true,
        cadastro: false,
        frequencia: true,
        pagamentos: false
      }
    };
  }

  aplicarPermissoesNaInterface();
}

function aplicarPermissoesNaInterface() {
  const isAdmin = usuarioAtual?.cargo === 'admin' || isEmailDeAdmin(usuarioAtual?.email);
  const perms = isAdmin
    ? { dashboard: true, alunos: true, cadastro: true, frequencia: true, pagamentos: true }
    : (usuarioAtual?.permissoes || {});

  const roleEl = document.getElementById('logged-user-role');
  if (roleEl) roleEl.textContent = isAdmin ? 'Administrador' : 'Funcionário';

  ['dashboard', 'alunos', 'cadastro', 'frequencia', 'pagamentos'].forEach(view => {
    const btn = document.querySelector(`.nav-item[data-view="${view}"]`);
    if (btn) btn.classList.toggle('hidden', !perms[view]);
  });

  document.querySelectorAll('.admin-only').forEach(el => {
    el.classList.toggle('hidden', !isAdmin);
  });

  if (!perms.dashboard) {
    const primeira = ['frequencia', 'alunos', 'cadastro', 'pagamentos'].find(v => perms[v]);
    if (primeira) window.navigateTo(primeira);
  }
}

// ===== NAVEGAÇÃO =====
window.navigateTo = function (viewName) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const target = document.getElementById(`view-${viewName}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  if (viewMeta[viewName]) {
    document.getElementById('page-title').textContent = viewMeta[viewName].title;
    document.getElementById('page-subtitle').textContent = viewMeta[viewName].subtitle;
  }

  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('open');

  if (viewName === 'cadastro' && !document.getElementById('aluno-id').value) {
    prepararNovoCadastro();
  }
  if (viewName === 'pagamentos') {
    popularSelectPagamentos();
  }
  if (viewName === 'frequencia') {
    popularSelectFrequencia();
    renderCalendarioFrequencia();
    renderConsultaFrequencia();
  }
  if (viewName === 'funcionarios') {
    carregarFuncionarios();
  }
};

// ===== CARREGAR DADOS DO SUPABASE =====
async function carregarDados() {
  const [resAlunos, resPags, resFreq] = await Promise.all([
    supabase.from('alunos').select('*').order('created_at', { ascending: false }),
    supabase.from('pagamentos').select('*').order('data_pagamento', { ascending: false }),
    supabase.from('frequencias').select('*').order('data_presenca', { ascending: false })
  ]);

  if (resAlunos.error) return showToast('Erro ao carregar alunos: ' + resAlunos.error.message, 'error');
  if (resPags.error) return showToast('Erro ao carregar pagamentos: ' + resPags.error.message, 'error');
  if (resFreq.error) return showToast('Erro ao carregar frequências: ' + resFreq.error.message, 'error');

  alunos = resAlunos.data || [];
  pagamentos = resPags.data || [];
  frequencias = resFreq.data || [];

  renderTudoLocal();
}

function renderTudoLocal() {
  renderDashboard();
  renderTabelaAlunos();
  popularSelectPagamentos();
  popularSelectFrequencia();
  renderCalendarioFrequencia();
  renderConsultaFrequencia();
}

function getPagamentosPorAluno(alunoId) {
  return pagamentos.filter(p => p.aluno_id === alunoId);
}

function getFrequenciasPorAluno(alunoId) {
  return frequencias.filter(f => f.aluno_id === alunoId);
}

// ===== DASHBOARD =====
function renderDashboard() {
  const total = alunos.length;
  const ativas = alunos.filter(a => a.status_matricula === 'Ativa');
  const inativas = total - ativas.length;

  let adimplentes = 0;
  const listaInadimplentes = [];
  const listaProximos = [];

  ativas.forEach(aluno => {
    const info = calcularStatusFinanceiro(aluno, getPagamentosPorAluno(aluno.id));
    if (info.status === 'ADIMPLENTE') {
      adimplentes++;
      if (!info.pago && info.diasParaVencer !== null && info.diasParaVencer >= 0 && info.diasParaVencer <= 7) {
        listaProximos.push({ aluno, info });
      }
    } else if (info.status === 'INADIMPLENTE') {
      listaInadimplentes.push({ aluno, info });
    }
  });

  document.getElementById('kpi-total').textContent = total;
  document.getElementById('kpi-adimplentes').textContent = adimplentes;
  document.getElementById('kpi-inadimplentes').textContent = listaInadimplentes.length;
  document.getElementById('kpi-ativas').textContent = ativas.length;
  document.getElementById('kpi-inativas').textContent = inativas;

  const pctOk = ativas.length ? Math.round((adimplentes / ativas.length) * 100) : 0;
  const pctLate = ativas.length ? 100 - pctOk : 0;
  document.getElementById('finance-bar-ok').style.width = `${pctOk}%`;
  document.getElementById('finance-bar-late').style.width = `${pctLate}%`;
  document.getElementById('finance-ratio-text').textContent = `${pctOk}% das matrículas ativas em dia`;

  document.getElementById('count-proximos').textContent = listaProximos.length;
  const elProximos = document.getElementById('list-proximos');
  elProximos.innerHTML = listaProximos.length
    ? listaProximos.map(({ aluno, info }) => `
      <div class="mini-item" onclick="window.abrirPerfil('${aluno.id}')">
        <div>
          <strong>${aluno.nome_completo}</strong>
          <small>Mat. ${aluno.matricula} • Vence em ${formatDateBR(info.vencimentoMes)}</small>
        </div>
        <span class="badge warning">${info.diasParaVencer === 0 ? 'Hoje' : `Em ${info.diasParaVencer}d`}</span>
      </div>`).join('')
    : `<div class="empty-state"><p>Nenhum vencimento nos próximos 7 dias.</p></div>`;

  document.getElementById('count-inadimplentes').textContent = listaInadimplentes.length;
  const elInad = document.getElementById('list-inadimplentes');
  elInad.innerHTML = listaInadimplentes.length
    ? listaInadimplentes.map(({ aluno, info }) => `
      <div class="mini-item" onclick="window.abrirPerfil('${aluno.id}')">
        <div>
          <strong>${aluno.nome_completo}</strong>
          <small>Mat. ${aluno.matricula} • Venceu ${formatDateBR(info.vencimentoMes)}</small>
        </div>
        <span class="badge danger">INADIMPLENTE</span>
      </div>`).join('')
    : `<div class="empty-state"><p>Nenhum aluno inadimplente no momento!</p></div>`;

  const ultimos = alunos.slice(0, 5);
  document.getElementById('list-ultimos').innerHTML = ultimos.length
    ? `<table class="data-table">
        <thead><tr><th>Matrícula</th><th>Nome</th><th>Início</th><th>Dia Pagto.</th><th>Status</th></tr></thead>
        <tbody>
          ${ultimos.map(a => `
            <tr onclick="window.abrirPerfil('${a.id}')" style="cursor:pointer">
              <td><strong>${a.matricula}</strong></td>
              <td>${a.nome_completo}</td>
              <td>${formatDateBR(a.data_inicio)}</td>
              <td>Dia ${a.dia_pagamento}</td>
              <td><span class="badge ${a.status_matricula === 'Ativa' ? 'success' : 'neutral'}">${a.status_matricula}</span></td>
            </tr>`).join('')}
        </tbody>
      </table>`
    : `<div class="empty-state"><p>Nenhum aluno cadastrado ainda.</p></div>`;
}

// ===== TABELA DE ALUNOS & PESQUISA =====
function renderTabelaAlunos() {
  const termo = document.getElementById('search-input').value.trim().toLowerCase();
  const tbody = document.getElementById('alunos-table-body');
  const empty = document.getElementById('alunos-empty');

  const filtrados = alunos.filter(aluno => {
    const info = calcularStatusFinanceiro(aluno, getPagamentosPorAluno(aluno.id));
    const matchBusca = !termo ||
      aluno.nome_completo.toLowerCase().includes(termo) ||
      aluno.matricula.toLowerCase().includes(termo);

    let matchFiltro = true;
    if (filtroAtual === 'adimplente') matchFiltro = info.status === 'ADIMPLENTE';
    if (filtroAtual === 'inadimplente') matchFiltro = info.status === 'INADIMPLENTE';
    if (filtroAtual === 'ativa') matchFiltro = aluno.status_matricula === 'Ativa';
    if (filtroAtual === 'inativa') matchFiltro = aluno.status_matricula === 'Inativa';

    return matchBusca && matchFiltro;
  });

  if (!filtrados.length) {
    tbody.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  tbody.innerHTML = filtrados.map(a => {
    const info = calcularStatusFinanceiro(a, getPagamentosPorAluno(a.id));
    const finBadge = info.status === 'ADIMPLENTE' ? 'success'
      : info.status === 'INADIMPLENTE' ? 'danger' : 'neutral';

    return `
      <tr>
        <td><strong>${a.matricula}</strong></td>
        <td><span class="row-link" onclick="window.abrirPerfil('${a.id}')">${a.nome_completo}</span></td>
        <td>${formatDateBR(a.data_nascimento)}</td>
        <td>${formatDateBR(a.data_inicio)}</td>
        <td>Dia ${a.dia_pagamento}</td>
        <td><span class="badge ${a.status_matricula === 'Ativa' ? 'success' : 'neutral'}">${a.status_matricula}</span></td>
        <td><span class="badge ${finBadge}">${info.status}</span></td>
        <td class="text-right">
          <div class="action-btns">
            <button class="btn btn-ghost btn-sm" title="Lançar Frequência" onclick="window.irParaFrequencia('${a.id}')"><i data-lucide="calendar-check"></i></button>
            <button class="btn btn-ghost btn-sm" title="Ver Perfil" onclick="window.abrirPerfil('${a.id}')"><i data-lucide="eye"></i></button>
            <button class="btn btn-ghost btn-sm" title="Editar" onclick="window.editarAluno('${a.id}')"><i data-lucide="pencil"></i></button>
            <button class="btn btn-ghost btn-sm" title="Excluir" onclick="window.excluirAluno('${a.id}', '${a.nome_completo.replace(/'/g, '')}')"><i data-lucide="trash-2"></i></button>
          </div>
        </td>
      </tr>`;
  }).join('');
  lucide.createIcons();
}

// ===== MÓDULO DE FREQUÊNCIA (ATUALIZAÇÃO LOCAL INSTANTÂNEA) =====
function popularSelectFrequencia() {
  const sel = document.getElementById('freq-aluno');
  if (!sel) return;
  const valorAnterior = sel.value;

  sel.innerHTML = alunos.length
    ? alunos.map(a => `<option value="${a.id}">${a.matricula} — ${a.nome_completo} (${a.status_matricula})</option>`).join('')
    : '<option value="">Cadastre um aluno primeiro</option>';

  if (valorAnterior && alunos.some(a => a.id === valorAnterior)) {
    sel.value = valorAnterior;
  }

  const inputConsultaMes = document.getElementById('freq-consulta-mes');
  if (inputConsultaMes && !inputConsultaMes.value) {
    inputConsultaMes.value = getHojeBrasilia().slice(0, 7);
  }
}

window.irParaFrequencia = function (alunoId) {
  window.navigateTo('frequencia');
  const sel = document.getElementById('freq-aluno');
  if (sel) sel.value = alunoId;
  const hoje = getHojeBrasilia();
  freqAno = Number(hoje.slice(0, 4));
  freqMes = Number(hoje.slice(5, 7));
  renderCalendarioFrequencia();
};

function renderCalendarioFrequencia() {
  const grid = document.getElementById('freq-calendar-grid');
  const label = document.getElementById('freq-month-label');
  const badgeTotal = document.getElementById('freq-mes-total');
  const sel = document.getElementById('freq-aluno');
  if (!grid || !label || !sel) return;

  const hoje = getHojeBrasilia();
  const mesAtualNum = Number(hoje.slice(5, 7));
  const anoAtualNum = Number(hoje.slice(0, 4));

  const btnNext = document.getElementById('freq-next-month');
  btnNext.disabled = (freqAno > anoAtualNum) || (freqAno === anoAtualNum && freqMes >= mesAtualNum);

  const nomeMes = new Date(Date.UTC(freqAno, freqMes - 1, 15)).toLocaleDateString('pt-BR', {
    month: 'long', year: 'numeric', timeZone: 'UTC'
  });
  label.textContent = nomeMes;

  const alunoId = sel.value;
  const mesStr = `${freqAno}-${String(freqMes).padStart(2, '0')}`;
  const presencasMes = new Set(
    getFrequenciasPorAluno(alunoId)
      .filter(f => f.data_presenca.startsWith(mesStr))
      .map(f => f.data_presenca)
  );

  badgeTotal.textContent = `${presencasMes.size} ${presencasMes.size === 1 ? 'presença' : 'presenças'} no mês`;

  const primeiroDiaSemana = new Date(Date.UTC(freqAno, freqMes - 1, 1)).getUTCDay();
  const diasNoMes = new Date(Date.UTC(freqAno, freqMes, 0)).getUTCDate();

  let html = '';
  for (let i = 0; i < primeiroDiaSemana; i++) {
    html += `<div class="cal-day empty"></div>`;
  }

  for (let dia = 1; dia <= diasNoMes; dia++) {
    const dataISO = `${mesStr}-${String(dia).padStart(2, '0')}`;
    const isFuturo = dataISO > hoje;
    const isHoje = dataISO === hoje;
    const isPresente = presencasMes.has(dataISO);

    const classes = ['cal-day'];
    if (isHoje) classes.push('today');
    if (isPresente) classes.push('present');
    if (isFuturo) classes.push('future');

    html += `
      <button type="button"
        class="${classes.join(' ')}"
        ${isFuturo || !alunoId ? 'disabled' : ''}
        onclick="window.clicarDiaFrequencia('${dataISO}', ${isPresente})">
        <span>${dia}</span>
        ${isPresente ? '<small>OK</small>' : ''}
      </button>`;
  }

  grid.innerHTML = html;
}

window.clicarDiaFrequencia = async function (dataISO, jaPresente) {
  const hoje = getHojeBrasilia();
  if (dataISO > hoje) {
    return showToast('Não é permitido lançar frequência em datas futuras.', 'error');
  }

  const alunoId = document.getElementById('freq-aluno').value;
  const aluno = alunos.find(a => a.id === alunoId);
  if (!aluno) return showToast('Selecione um aluno válido.', 'error');

  if (jaPresente) {
    const remover = await showConfirm(
      'Remover presença',
      `Deseja remover a presença de "${aluno.nome_completo}" no dia ${formatDateBR(dataISO)}?`
    );
    if (!remover) return;

    const { error } = await supabase
      .from('frequencias')
      .delete()
      .eq('aluno_id', alunoId)
      .eq('data_presenca', dataISO);

    if (error) return showToast('Erro ao remover presença: ' + error.message, 'error');

    // Atualização local instantânea (sem recarregar todo o banco)
    frequencias = frequencias.filter(f => !(f.aluno_id === alunoId && f.data_presenca === dataISO));
    showToast('Presença removida.', 'info');
  } else {
    const confirmar = await showConfirm(
      'Confirmar presença',
      `Confirmar presença de "${aluno.nome_completo}" no dia ${formatDateBR(dataISO)}?`
    );
    if (!confirmar) return;

    const { data, error } = await supabase
      .from('frequencias')
      .insert([{
        aluno_id: alunoId,
        matricula: aluno.matricula,
        data_presenca: dataISO
      }])
      .select()
      .single();

    if (error) return showToast('Erro ao confirmar presença: ' + error.message, 'error');

    // Atualização local instantânea mantendo ordem por data mais recente
    frequencias.push(data);
    frequencias.sort((a, b) => b.data_presenca.localeCompare(a.data_presenca));
    showToast(`Presença confirmada em ${formatDateBR(dataISO)}!`, 'success');
  }

  renderCalendarioFrequencia();
  renderConsultaFrequencia();
};

function renderConsultaFrequencia() {
  const tbody = document.getElementById('freq-consulta-body');
  const empty = document.getElementById('freq-consulta-empty');
  const mesFiltro = document.getElementById('freq-consulta-mes').value || getHojeBrasilia().slice(0, 7);
  const termo = (document.getElementById('freq-search-input').value || '').trim().toLowerCase();
  if (!tbody) return;

  const filtrados = alunos.filter(a =>
    !termo ||
    a.nome_completo.toLowerCase().includes(termo) ||
    a.matricula.toLowerCase().includes(termo)
  );

  if (!filtrados.length) {
    tbody.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  tbody.innerHTML = filtrados.map(a => {
    const freqs = getFrequenciasPorAluno(a.id);
    const noMes = freqs.filter(f => f.data_presenca.startsWith(mesFiltro));
    const ultima = freqs.length ? formatDateBR(freqs[0].data_presenca) : '—';

    return `
      <tr>
        <td><strong>${a.matricula}</strong></td>
        <td><span class="row-link" onclick="window.abrirPerfil('${a.id}')">${a.nome_completo}</span></td>
        <td><span class="badge ${a.status_matricula === 'Ativa' ? 'success' : 'neutral'}">${a.status_matricula}</span></td>
        <td><strong>${noMes.length}</strong> ${noMes.length === 1 ? 'dia' : 'dias'}</td>
        <td>${ultima}</td>
        <td class="text-right">
          <button class="btn btn-ghost btn-sm" onclick="window.irParaFrequencia('${a.id}')">
            <i data-lucide="calendar"></i> Abrir Calendário
          </button>
        </td>
      </tr>`;
  }).join('');
  lucide.createIcons();
}

// ===== MÓDULO DE FUNCIONÁRIOS & PERMISSÕES =====
function prepararNovoFuncionario() {
  const form = document.getElementById('func-form');
  if (!form) return;
  form.reset();
  document.getElementById('func-id').value = '';
  document.getElementById('func-form-title').textContent = 'Cadastrar Funcionário';
  document.getElementById('btn-save-func-text').textContent = 'Criar Usuário e Salvar Permissões';
  document.getElementById('btn-cancel-func-edit').classList.add('hidden');

  const emailInput = document.getElementById('func-email');
  emailInput.readOnly = false;

  const senhaGroup = document.getElementById('func-senha-group');
  const senhaInput = document.getElementById('func-senha');
  senhaGroup.classList.remove('hidden');
  senhaInput.required = true;

  document.getElementById('perm-dashboard').checked = false;
  document.getElementById('perm-alunos').checked = true;
  document.getElementById('perm-cadastro').checked = false;
  document.getElementById('perm-frequencia').checked = true;
  document.getElementById('perm-pagamentos').checked = false;
}

window.editarFuncionario = function (id) {
  const f = funcionarios.find(x => x.id === id);
  if (!f) return;

  document.getElementById('func-id').value = f.id;
  document.getElementById('func-nome').value = f.nome;

  const emailInput = document.getElementById('func-email');
  emailInput.value = f.email;
  emailInput.readOnly = true;

  const senhaGroup = document.getElementById('func-senha-group');
  const senhaInput = document.getElementById('func-senha');
  senhaGroup.classList.add('hidden');
  senhaInput.required = false;

  const perms = f.permissoes || {};
  document.getElementById('perm-dashboard').checked = !!perms.dashboard;
  document.getElementById('perm-alunos').checked = !!perms.alunos;
  document.getElementById('perm-cadastro').checked = !!perms.cadastro;
  document.getElementById('perm-frequencia').checked = !!perms.frequencia;
  document.getElementById('perm-pagamentos').checked = !!perms.pagamentos;

  document.getElementById('func-form-title').textContent = `Editar Permissões — ${f.nome}`;
  document.getElementById('btn-save-func-text').textContent = 'Salvar Alterações';
  document.getElementById('btn-cancel-func-edit').classList.remove('hidden');

  document.getElementById('func-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
};

async function carregarFuncionarios() {
  if (usuarioAtual?.cargo !== 'admin' && !isEmailDeAdmin(usuarioAtual?.email)) return;
  const { data, error } = await supabase
    .from('usuarios_permissoes')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) return showToast('Erro ao carregar funcionários: ' + error.message, 'error');
  funcionarios = data || [];
  renderTabelaFuncionarios();
}

function renderTabelaFuncionarios() {
  const tbody = document.getElementById('func-table-body');
  if (!tbody) return;

  const labels = {
    dashboard: 'Dashboard',
    alunos: 'Alunos',
    cadastro: 'Cadastro',
    frequencia: 'Frequência',
    pagamentos: 'Pagamentos'
  };

  tbody.innerHTML = funcionarios.map(f => {
    const isAdminRow = f.cargo === 'admin' || isEmailDeAdmin(f.email);
    const badges = isAdminRow
      ? '<span class="badge brand-badge">Acesso Total</span>'
      : Object.entries(f.permissoes || {})
          .filter(([, ativo]) => ativo)
          .map(([k]) => `<span class="badge neutral" style="margin-right:4px;">${labels[k] || k}</span>`)
          .join('') || '<span class="muted">Nenhum acesso</span>';

    return `
      <tr>
        <td><strong>${f.nome}</strong></td>
        <td>${f.email}</td>
        <td><span class="badge ${isAdminRow ? 'success' : 'neutral'}">${isAdminRow ? 'Admin' : 'Funcionário'}</span></td>
        <td>${badges}</td>
        <td class="text-right">
          ${isAdminRow
            ? '<span class="muted">—</span>'
            : `<div class="action-btns">
                 <button class="btn btn-ghost btn-sm" onclick="window.editarFuncionario('${f.id}')" title="Editar permissões"><i data-lucide="pencil"></i></button>
                 <button class="btn btn-ghost btn-sm" onclick="window.removerFuncionario('${f.id}', '${f.nome.replace(/'/g, '')}')" title="Remover acesso"><i data-lucide="trash-2"></i></button>
               </div>`
          }
        </td>
      </tr>`;
  }).join('');
  lucide.createIcons();
}

window.removerFuncionario = async function (id, nome) {
  const ok = await showConfirm('Remover funcionário', `Deseja remover as permissões de acesso de "${nome}"?`);
  if (!ok) return;
  const { error } = await supabase.from('usuarios_permissoes').delete().eq('id', id);
  if (error) return showToast('Erro ao remover: ' + error.message, 'error');

  funcionarios = funcionarios.filter(f => f.id !== id);
  renderTabelaFuncionarios();
  showToast('Acesso removido com sucesso.', 'success');
};

// ===== CADASTRO & EDIÇÃO DE ALUNOS =====
function prepararNovoCadastro() {
  document.getElementById('aluno-form').reset();
  document.getElementById('aluno-id').value = '';
  document.getElementById('cadastro-title').textContent = 'Novo Aluno';
  document.getElementById('btn-cancel-edit').classList.add('hidden');
  document.getElementById('aluno-matricula').value = '';
  document.getElementById('aluno-inicio').value = getHojeBrasilia();
}

window.editarAluno = function (id) {
  const a = alunos.find(x => x.id === id);
  if (!a) return;
  document.getElementById('aluno-id').value = a.id;
  document.getElementById('aluno-matricula').value = a.matricula;
  document.getElementById('aluno-nome').value = a.nome_completo;
  document.getElementById('aluno-nascimento').value = a.data_nascimento;
  document.getElementById('aluno-inicio').value = a.data_inicio;
  document.getElementById('aluno-status').value = a.status_matricula;
  document.getElementById('aluno-dia').value = a.dia_pagamento;
  document.getElementById('cadastro-title').textContent = `Editar Aluno (${a.matricula})`;
  document.getElementById('btn-cancel-edit').classList.remove('hidden');
  window.navigateTo('cadastro');
};

window.excluirAluno = async function (id, nome) {
  const ok = await showConfirm('Excluir aluno', `Deseja realmente excluir "${nome}", seu histórico de pagamentos e frequências?`);
  if (!ok) return;
  const { error } = await supabase.from('alunos').delete().eq('id', id);
  if (error) return showToast('Erro ao excluir: ' + error.message, 'error');

  // Atualização local instantânea
  alunos = alunos.filter(a => a.id !== id);
  pagamentos = pagamentos.filter(p => p.aluno_id !== id);
  frequencias = frequencias.filter(f => f.aluno_id !== id);
  renderTudoLocal();
  showToast('Aluno excluído com sucesso.', 'success');
};

// ===== PERFIL COMPLETO DO ALUNO =====
window.abrirPerfil = function (id) {
  const a = alunos.find(x => x.id === id);
  if (!a) return;
  const pags = getPagamentosPorAluno(id);
  const freqs = getFrequenciasPorAluno(id);
  const mesAtual = getHojeBrasilia().slice(0, 7);
  const freqsMesAtual = freqs.filter(f => f.data_presenca.startsWith(mesAtual)).length;

  const info = calcularStatusFinanceiro(a, pags);
  const finBadge = info.status === 'ADIMPLENTE' ? 'success'
    : info.status === 'INADIMPLENTE' ? 'danger' : 'neutral';

  document.getElementById('perfil-content').innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <div>
          <h3>${a.nome_completo}</h3>
          <span class="muted">Matrícula: ${a.matricula}</span>
        </div>
        <div class="action-btns">
          <span class="badge ${finBadge}">${info.status}</span>
          <button class="btn btn-ghost btn-sm" onclick="window.irParaFrequencia('${a.id}')">Lançar Frequência</button>
          <button class="btn btn-primary btn-sm" onclick="window.irParaPagamento('${a.id}')">Registrar Pagamento</button>
          <button class="btn btn-ghost btn-sm" onclick="window.editarAluno('${a.id}')">Editar</button>
        </div>
      </div>

      <div class="profile-grid">
        <div class="info-box"><span>Status da Matrícula</span><strong>${a.status_matricula}</strong></div>
        <div class="info-box"><span>Data de Nascimento</span><strong>${formatDateBR(a.data_nascimento)}</strong></div>
        <div class="info-box"><span>Data de Início</span><strong>${formatDateBR(a.data_inicio)}</strong></div>
        <div class="info-box"><span>Dia de Pagamento</span><strong>Dia ${a.dia_pagamento}</strong></div>
        <div class="info-box"><span>Vencimento do Mês</span><strong>${info.vencimentoMes ? formatDateBR(info.vencimentoMes) : '—'}</strong></div>
        <div class="info-box"><span>Presenças no Mês Atual</span><strong>${freqsMesAtual} ${freqsMesAtual === 1 ? 'dia' : 'dias'}</strong></div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header"><h3>Histórico de Frequência (Últimas Presenças)</h3></div>
      ${freqs.length ? `
        <div class="table-responsive">
          <table class="data-table">
            <thead><tr><th>Data da Presença</th><th>Status</th></tr></thead>
            <tbody>
              ${freqs.slice(0, 15).map(f => `
                <tr>
                  <td><strong>${formatDateBR(f.data_presenca)}</strong></td>
                  <td><span class="badge success">PRESENTE</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`
      : `<div class="empty-state"><p>Nenhuma presença registrada para este aluno ainda.</p></div>`}
    </div>

    <div class="panel">
      <div class="panel-header"><h3>Histórico de Pagamentos</h3></div>
      ${pags.length ? `
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr><th>Mês Ref.</th><th>Vencimento</th><th>Pago em</th><th>Valor</th><th>Forma</th><th>Obs.</th></tr>
            </thead>
            <tbody>
              ${pags.map(p => `
                <tr>
                  <td><strong>${p.mes_referencia}</strong></td>
                  <td>${formatDateBR(p.data_vencimento)}</td>
                  <td>${formatDateBR(p.data_pagamento)}</td>
                  <td>${formatMoney(p.valor_pago)}</td>
                  <td>${p.forma_pagamento}</td>
                  <td>${p.observacoes || '—'}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`
      : `<div class="empty-state"><p>Nenhum pagamento registrado para este aluno.</p></div>`}
    </div>`;

  window.navigateTo('perfil');
  lucide.createIcons();
};

// ===== PAGAMENTOS =====
function popularSelectPagamentos() {
  const sel = document.getElementById('pag-aluno');
  sel.innerHTML = alunos.length
    ? alunos.map(a => `<option value="${a.id}">${a.matricula} — ${a.nome_completo} (${a.status_matricula})</option>`).join('')
    : '<option value="">Cadastre um aluno primeiro</option>';

  const hoje = getHojeBrasilia();
  document.getElementById('pag-mes').value = hoje.slice(0, 7);
  document.getElementById('pag-data').value = hoje;
  atualizarVencimentoFormPagamento();
}

function atualizarVencimentoFormPagamento() {
  const alunoId = document.getElementById('pag-aluno').value;
  const mesRef = document.getElementById('pag-mes').value;
  const a = alunos.find(x => x.id === alunoId);
  if (a && mesRef) {
    document.getElementById('pag-vencimento').value = calcularVencimentoMes(a.dia_pagamento, mesRef);
  }
}

window.irParaPagamento = function (alunoId) {
  window.navigateTo('pagamentos');
  document.getElementById('pag-aluno').value = alunoId;
  atualizarVencimentoFormPagamento();
};

// ===== EVENTOS & INICIALIZAÇÃO =====
function bindEvents() {
  document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
    btn.addEventListener('click', () => window.navigateTo(btn.dataset.view));
  });

  document.getElementById('open-sidebar').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebar-overlay').classList.add('open');
  });
  document.getElementById('close-sidebar').addEventListener('click', () => {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');
  });
  document.getElementById('sidebar-overlay').addEventListener('click', () => {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');
  });

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const email = document.getElementById('login-email').value.trim();
      const pass = document.getElementById('login-password').value;
      await login(email, pass);
      await iniciarApp();
    } catch (err) {
      showToast('Falha no login: ' + err.message, 'error');
    }
  });

  document.getElementById('btn-logout').addEventListener('click', async () => {
    await logout();
    usuarioAtual = null;
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('login-screen').classList.remove('hidden');
  });

  document.getElementById('search-input').addEventListener('input', renderTabelaAlunos);
  document.querySelectorAll('#quick-filters .pill').forEach(p => {
    p.addEventListener('click', () => {
      document.querySelectorAll('#quick-filters .pill').forEach(x => x.classList.remove('active'));
      p.classList.add('active');
      filtroAtual = p.dataset.filter;
      renderTabelaAlunos();
    });
  });

  // Eventos de Frequência
  document.getElementById('freq-aluno').addEventListener('change', renderCalendarioFrequencia);
  document.getElementById('freq-prev-month').addEventListener('click', () => {
    freqMes--;
    if (freqMes < 1) { freqMes = 12; freqAno--; }
    renderCalendarioFrequencia();
  });
  document.getElementById('freq-next-month').addEventListener('click', () => {
    const hoje = getHojeBrasilia();
    const anoAtual = Number(hoje.slice(0, 4));
    const mesAtual = Number(hoje.slice(5, 7));
    if (freqAno === anoAtual && freqMes >= mesAtual) return;
    freqMes++;
    if (freqMes > 12) { freqMes = 1; freqAno++; }
    renderCalendarioFrequencia();
  });
  document.getElementById('freq-consulta-mes').addEventListener('change', renderConsultaFrequencia);
  document.getElementById('freq-search-input').addEventListener('input', renderConsultaFrequencia);

  // Eventos de Funcionários (Criação e Edição)
  const btnCancelFuncEdit = document.getElementById('btn-cancel-func-edit');
  if (btnCancelFuncEdit) {
    btnCancelFuncEdit.addEventListener('click', prepararNovoFuncionario);
  }

  const funcForm = document.getElementById('func-form');
  if (funcForm) {
    funcForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (usuarioAtual?.cargo !== 'admin' && !isEmailDeAdmin(usuarioAtual?.email)) {
        return showToast('Apenas administradores podem gerenciar funcionários.', 'error');
      }

      const funcId = document.getElementById('func-id').value;
      const nome = document.getElementById('func-nome').value.trim();
      const email = document.getElementById('func-email').value.trim();
      const password = document.getElementById('func-senha').value;

      const permissoes = {
        dashboard: document.getElementById('perm-dashboard').checked,
        alunos: document.getElementById('perm-alunos').checked,
        cadastro: document.getElementById('perm-cadastro').checked,
        frequencia: document.getElementById('perm-frequencia').checked,
        pagamentos: document.getElementById('perm-pagamentos').checked
      };

      // MODO EDIÇÃO (atualização local instantânea)
      if (funcId) {
        const { data: updated, error: updErr } = await supabase
          .from('usuarios_permissoes')
          .update({ nome, permissoes })
          .eq('id', funcId)
          .select()
          .single();

        if (updErr) return showToast('Erro ao atualizar permissões: ' + updErr.message, 'error');

        funcionarios = funcionarios.map(f => f.id === funcId ? updated : f);
        renderTabelaFuncionarios();
        showToast(`Permissões de "${nome}" atualizadas!`, 'success');
        prepararNovoFuncionario();
        return;
      }

      // MODO CRIAÇÃO
      const { data: authData, error: authErr } = await supabaseTemp.auth.signUp({ email, password });
      if (authErr) return showToast('Erro ao criar login: ' + authErr.message, 'error');
      if (!authData.user?.id) return showToast('Não foi possível obter o ID do usuário criado.', 'error');

      const { data: inserted, error: permErr } = await supabase
        .from('usuarios_permissoes')
        .insert([{
          id: authData.user.id,
          email,
          nome,
          cargo: 'funcionario',
          permissoes
        }])
        .select()
        .single();

      if (permErr) return showToast('Login criado, mas erro ao salvar permissões: ' + permErr.message, 'error');

      funcionarios.unshift(inserted);
      renderTabelaFuncionarios();
      showToast(`Funcionário "${nome}" criado com sucesso!`, 'success');
      prepararNovoFuncionario();
    });
  }

  document.getElementById('btn-cancel-edit').addEventListener('click', prepararNovoCadastro);

  document.getElementById('aluno-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('aluno-id').value;
    const matricula = document.getElementById('aluno-matricula').value.trim();

    if (!matricula) return showToast('Informe o número da matrícula.', 'error');

    const duplicada = alunos.some(a => a.matricula.toLowerCase() === matricula.toLowerCase() && a.id !== id);
    if (duplicada) return showToast(`A matrícula "${matricula}" já está em uso.`, 'error');

    const payload = {
      matricula,
      nome_completo: document.getElementById('aluno-nome').value.trim(),
      data_nascimento: document.getElementById('aluno-nascimento').value,
      data_inicio: document.getElementById('aluno-inicio').value,
      status_matricula: document.getElementById('aluno-status').value,
      dia_pagamento: Number(document.getElementById('aluno-dia').value)
    };

    const { data, error } = id
      ? await supabase.from('alunos').update(payload).eq('id', id).select().single()
      : await supabase.from('alunos').insert([payload]).select().single();

    if (error) return showToast('Erro ao salvar: ' + error.message, 'error');

    // Atualização local instantânea
    if (id) {
      alunos = alunos.map(a => a.id === id ? data : a);
    } else {
      alunos.unshift(data);
    }

    renderTudoLocal();
    showToast(id ? 'Aluno atualizado!' : 'Aluno cadastrado com sucesso!', 'success');
    prepararNovoCadastro();
    window.navigateTo('alunos');
  });

  document.getElementById('pag-aluno').addEventListener('change', atualizarVencimentoFormPagamento);
  document.getElementById('pag-mes').addEventListener('change', atualizarVencimentoFormPagamento);

  document.getElementById('pagamento-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alunoId = document.getElementById('pag-aluno').value;
    const aluno = alunos.find(x => x.id === alunoId);
    if (!aluno) return showToast('Selecione um aluno válido.', 'error');

    const payload = {
      aluno_id: alunoId,
      matricula: aluno.matricula,
      mes_referencia: document.getElementById('pag-mes').value,
      data_vencimento: document.getElementById('pag-vencimento').value,
      data_pagamento: document.getElementById('pag-data').value,
      valor_pago: Number(document.getElementById('pag-valor').value),
      forma_pagamento: document.getElementById('pag-forma').value,
      observacoes: document.getElementById('pag-obs').value.trim() || null
    };

    const { data, error } = await supabase
      .from('pagamentos')
      .insert([payload])
      .select()
      .single();

    if (error) return showToast('Erro ao registrar pagamento: ' + error.message, 'error');

    // Atualização local instantânea
    pagamentos.unshift(data);
    pagamentos.sort((a, b) => b.data_pagamento.localeCompare(a.data_pagamento));
    renderDashboard();
    renderTabelaAlunos();

    showToast('Pagamento registrado! Status atualizado para ADIMPLENTE.', 'success');
    document.getElementById('pag-obs').value = '';
    document.getElementById('pag-valor').value = '';
    window.abrirPerfil(alunoId);
  });
}

async function iniciarApp() {
  const session = await getSession();
  if (!session) {
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('app-shell').classList.add('hidden');
    return;
  }

  document.getElementById('logged-user-email').textContent = session.user.email;
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  document.getElementById('today-badge').textContent = `Brasília: ${formatDateBR(getHojeBrasilia())}`;

  // Executa permissões e carregamento de dados EM PARALELO (abre bem mais rápido)
  await Promise.all([
    carregarPermissoesUsuario(session.user),
    carregarDados()
  ]);

  lucide.createIcons();
}

initTheme();
bindEvents();
lucide.createIcons();
iniciarApp();
