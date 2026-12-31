// Obtém a data atual no fuso horário de Brasília (America/Sao_Paulo) no formato YYYY-MM-DD
export function getHojeBrasilia() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

// Calcula a Páscoa (Algoritmo de Meeus) para gerar feriados móveis (Carnaval, Sexta-Feira Santa, Corpus Christi)
function calcularPascoa(ano) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

function addDiasUTC(dateObj, dias) {
  const d = new Date(dateObj.getTime());
  d.setUTCDate(d.getUTCDate() + dias);
  return d;
}

function toISODate(d) {
  return d.toISOString().slice(0, 10);
}

// Lista de feriados nacionais do Brasil para um ano
export function getFeriadosNacionais(ano) {
  const fixos = [
    `${ano}-01-01`, // Confraternização Universal
    `${ano}-04-21`, // Tiradentes
    `${ano}-05-01`, // Dia do Trabalho
    `${ano}-09-07`, // Independência do Brasil
    `${ano}-10-12`, // Nossa Senhora Aparecida
    `${ano}-11-02`, // Finados
    `${ano}-11-15`, // Proclamação da República
    `${ano}-11-20`, // Consciência Negra (Lei 14.759/2023)
    `${ano}-12-25`  // Natal
  ];

  const pascoa = calcularPascoa(ano);
  const sextaSanta = toISODate(addDiasUTC(pascoa, -2));
  const carnavalSeg = toISODate(addDiasUTC(pascoa, -48));
  const carnavalTer = toISODate(addDiasUTC(pascoa, -47));
  const corpusChristi = toISODate(addDiasUTC(pascoa, 60));

  return new Set([...fixos, sextaSanta, carnavalSeg, carnavalTer, corpusChristi]);
}

export function isDiaUtil(dateStr) {
  const [ano, mes, dia] = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  const dow = d.getUTCDay(); // 0 = dom, 6 = sáb
  if (dow === 0 || dow === 6) return false;
  const feriados = getFeriadosNacionais(ano);
  return !feriados.has(dateStr);
}

// Se não for dia útil, avança para o próximo dia útil
export function proximoDiaUtilOuProprio(dateStr) {
  let atual = dateStr;
  while (!isDiaUtil(atual)) {
    const [a, m, d] = atual.split('-').map(Number);
    atual = toISODate(addDiasUTC(new Date(Date.UTC(a, m - 1, d)), 1));
  }
  return atual;
}

// Próximo dia útil ESTRITAMENTE após a data informada
export function proximoDiaUtilApos(dateStr) {
  const [a, m, d] = dateStr.split('-').map(Number);
  let atual = toISODate(addDiasUTC(new Date(Date.UTC(a, m - 1, d)), 1));
  while (!isDiaUtil(atual)) {
    const [na, nm, nd] = atual.split('-').map(Number);
    atual = toISODate(addDiasUTC(new Date(Date.UTC(na, nm - 1, nd)), 1));
  }
  return atual;
}

// Retorna a data de vencimento ajustada para um mês/ano específico (YYYY-MM)
export function calcularVencimentoMes(diaPagamento, mesRef) {
  const [ano, mes] = mesRef.split('-').map(Number);
  const ultimoDiaMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const diaReal = Math.min(Number(diaPagamento), ultimoDiaMes);
  const raw = `${ano}-${String(mes).padStart(2, '0')}-${String(diaReal).padStart(2, '0')}`;
  return proximoDiaUtilOuProprio(raw);
}

// Retorna o próximo mês no formato YYYY-MM
function getProximoMes(mesRef) {
  const [ano, mes] = mesRef.split('-').map(Number);
  if (mes === 12) return `${ano + 1}-01`;
  return `${ano}-${String(mes + 1).padStart(2, '0')}`;
}

/**
 * Calcula automaticamente o status financeiro do aluno:
 * - Alunos Inativos nunca entram como inadimplentes (retorna 'Inativo').
 * - Se existe pagamento para o mês de referência atual -> 'ADIMPLENTE'.
 * - Se entrou no mês atual APÓS o seu dia fixo de vencimento (ex: entrou dia 27, vencimento dia 10):
 *    - O primeiro mês é proporcional e a próxima cobrança cheia fica para o mês seguinte -> 'ADIMPLENTE'.
 * - Se não existe pagamento:
 *    - Até o encerramento do 1º dia útil APÓS o vencimento ajustado -> 'ADIMPLENTE'.
 *    - Após o 1º dia útil seguinte ao vencimento -> 'INADIMPLENTE'.
 */
export function calcularStatusFinanceiro(aluno, pagamentosDoAluno) {
  if (aluno.status_matricula !== 'Ativa') {
    return { status: 'Inativo', vencimentoMes: null, limitePagamento: null, diasParaVencer: null, pago: false };
  }

  const hoje = getHojeBrasilia();
  const mesAtual = hoje.slice(0, 7); // YYYY-MM

  const vencimentoMes = calcularVencimentoMes(aluno.dia_pagamento, mesAtual);
  const limitePagamento = proximoDiaUtilApos(vencimentoMes);

  const pagouMesAtual = (pagamentosDoAluno || []).some(p => p.mes_referencia === mesAtual);

  // Calcula diferença em dias entre vencimento e hoje
  const msVenc = new Date(vencimentoMes + 'T00:00:00Z').getTime();
  const msHoje = new Date(hoje + 'T00:00:00Z').getTime();
  const diasParaVencer = Math.round((msVenc - msHoje) / (1000 * 60 * 60 * 24));

  if (pagouMesAtual) {
    return { status: 'ADIMPLENTE', vencimentoMes, limitePagamento, diasParaVencer: null, pago: true };
  }

  // Regra do proporcional: se iniciou no mês atual e o dia de pagamento fixo já havia passado na data de entrada
  const mesInicio = String(aluno.data_inicio || '').slice(0, 7);
  const diaInicio = Number(String(aluno.data_inicio || '').slice(8, 10));
  if (mesInicio === mesAtual && Number(aluno.dia_pagamento) < diaInicio) {
    const proximoMes = getProximoMes(mesAtual);
    const proximoVencimento = calcularVencimentoMes(aluno.dia_pagamento, proximoMes);
    const proximoLimite = proximoDiaUtilApos(proximoVencimento);
    return {
      status: 'ADIMPLENTE',
      vencimentoMes: proximoVencimento,
      limitePagamento: proximoLimite,
      diasParaVencer: null,
      pago: false,
      proporcional: true
    };
  }

  // Continua adimplente durante o dia do vencimento E até o final do próximo dia útil
  if (hoje <= limitePagamento) {
    return { status: 'ADIMPLENTE', vencimentoMes, limitePagamento, diasParaVencer, pago: false };
  }

  return { status: 'INADIMPLENTE', vencimentoMes, limitePagamento, diasParaVencer, pago: false };
}