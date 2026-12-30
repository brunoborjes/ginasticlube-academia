export function formatDateBR(dateStr) {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

export function formatMoney(val) {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

export function showConfirm(title, message) {
  return new Promise((resolve) => {
    const modal = document.getElementById('confirm-modal');
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-message').textContent = message;
    modal.classList.remove('hidden');

    const btnCancel = document.getElementById('modal-cancel');
    const btnConfirm = document.getElementById('modal-confirm');

    const cleanup = (result) => {
      modal.classList.add('hidden');
      btnCancel.onclick = null;
      btnConfirm.onclick = null;
      resolve(result);
    };

    btnCancel.onclick = () => cleanup(false);
    btnConfirm.onclick = () => cleanup(true);
  });
}

export function gerarMatriculaUnica(alunosExistentes) {
  const ano = new Date().getFullYear();
  const existentes = new Set(alunosExistentes.map(a => a.matricula));
  let seq = alunosExistentes.length + 1;
  let codigo = '';
  do {
    codigo = `GC${ano}${String(seq).padStart(4, '0')}`;
    seq++;
  } while (existentes.has(codigo));
  return codigo;
}
