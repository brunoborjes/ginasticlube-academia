import { supabase } from './supabase.js';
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

let alunos = [];
let pagamentos = [];
let filtroAtual = 'todos';

const viewMeta = {
  dashboard: { title: 'Dashboard', subtitle: 'Visão geral da academia em tempo real' },
  alunos: { title: 'Alunos & Pesquisa', subtitle: 'Consulte matrículas, status e históricos' },
  cadastro: { title: 'Cadastro de Aluno', subtitle: 'Adicione ou edite informações de matrícula' },
  pagamentos: { title: 'Registrar Pagamento', subtitle: 'Baixa automática de mensalidade' },
  perfil: { title: 'Perfil do Aluno', subtitle: 'Dados cadastrais e histórico financeiro' }
};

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

// ===== NAVEGAÇÃO =====
window.navigateTo = function (viewName) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(`view-${viewName}`).classList.add('active');

  document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  if (viewMeta[viewName]) {
    document.getElementById('page-title').textContent = viewMeta[viewName].title;
    document.getElementById('page-subtitle').textContent = viewMeta[viewName].subtitle;
  }

  // Fecha menu mobile ao navegar
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('open');

  if (viewName === 'cadastro' && !document.getElementById('aluno-id').value) {
    prepararNovoCadastro();
  }
  if (viewName === 'pagamentos') {
    popularSelectPagamentos();
  }
};

// ===== CARREGAR DADOS DO SUPABASE =====
async function carregarDados() {
  const [resAlunos, resPags] = await Promise.all([
    supabase.from('alunos').select('*').order('created_at', { ascending: false }),
    supabase.from('pagamentos').select('*').order('data_pagamento', { ascending: false })
  ]);

  if (resAlunos.error) return showToast('Erro ao carregar alunos: ' + resAlunos.error.message, 'error');
  if (resPags.error) return showToast('Erro ao carregar pagamentos: ' + resPags.error.message, 'error');

  alunos = resAlunos.data || [];
  pagamentos = resPags.data || [];

  renderDashboard();
  renderTabelaAlunos();
  popularSelectPagamentos();
}

function getPagamentosPorAluno(alunoId) {
  return pagamentos.filter(p => p.aluno_id === alunoId);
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

  // Lista próximos vencimentos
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

  // Lista inadimplentes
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

  // Últimos cadastrados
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
            <button class="btn btn-ghost btn-sm" title="Ver Perfil" onclick="window.abrirPerfil('${a.id}')"><i data-lucide="eye"></i></button>
            <button class="btn btn-ghost btn-sm" title="Editar" onclick="window.editarAluno('${a.id}')"><i data-lucide="pencil"></i></button>
            <button class="btn btn-ghost btn-sm" title="Excluir" onclick="window.excluirAluno('${a.id}', '${a.nome_completo.replace(/'/g, '')}')"><i data-lucide="trash-2"></i></button>
          </div>
        </td>
      </tr>`;
  }).join('');
  lucide.createIcons();
}

// ===== CADASTRO & EDIÇÃO =====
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
  const ok = await showConfirm('Excluir aluno', `Deseja realmente excluir "${nome}" e todo o seu histórico de pagamentos?`);
  if (!ok) return;
  const { error } = await supabase.from('alunos').delete().eq('id', id);
  if (error) return showToast('Erro ao excluir: ' + error.message, 'error');
  showToast('Aluno excluído com sucesso.', 'success');
  await carregarDados();
};

// ===== PERFIL COMPLETO DO ALUNO =====
window.abrirPerfil = function (id) {
  const a = alunos.find(x => x.id === id);
  if (!a) return;
  const pags = getPagamentosPorAluno(id);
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
        <div class="info-box"><span>Limite (Próximo dia útil)</span><strong>${info.limitePagamento ? formatDateBR(info.limitePagamento) : '—'}</strong></div>
      </div>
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

    const { error } = id
      ? await supabase.from('alunos').update(payload).eq('id', id)
      : await supabase.from('alunos').insert([payload]);

    if (error) return showToast('Erro ao salvar: ' + error.message, 'error');
    showToast(id ? 'Aluno atualizado!' : 'Aluno cadastrado com sucesso!', 'success');
    await carregarDados();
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

    const { error } = await supabase.from('pagamentos').insert([payload]);
    if (error) return showToast('Erro ao registrar pagamento: ' + error.message, 'error');

    showToast('Pagamento registrado! Status atualizado para ADIMPLENTE.', 'success');
    document.getElementById('pag-obs').value = '';
    document.getElementById('pag-valor').value = '';
    await carregarDados();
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
  await carregarDados();
  lucide.createIcons();
}

initTheme();
bindEvents();
lucide.createIcons();
iniciarApp();
