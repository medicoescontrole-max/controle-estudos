// === CONFIGURAÇÃO SUPABASE ===
const SUPABASE_URL = 'https://esrvemfipyksqkfhcbgt.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVzcnZlbWZpcHlrc3FrZmhjYmd0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgxMDAwMTcsImV4cCI6MjExMzY3NjAxN30.s8IFZj6DCzMhX2ZL5_9Sfb49G4y4RdA7kULvi1eKdk0';
const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let frenteAtiva = null;
let materias = [];
let sessoes = [];
let editalPesos = [];
let cicloItens = [];
let simulados = [];
let simuladoItens = [];
let simuladoAtivoId = null;
let selecionadosHoje = new Set();
let filtroMissao = 'hoje';

let chartHoras = null;
let chartDominio = null;
let chartSimMaterias = null;
let chartSimEvolucao = null;

const DIAS_SEMANA = {
  1: 'Segunda', 2: 'Terça', 3: 'Quarta',
  4: 'Quinta', 5: 'Sexta', 6: 'Sábado', 7: 'Domingo'
};
const TEMAS = ['azul', 'roxo', 'esmeralda', 'claro'];
const TEMAS_LABEL = { azul: '🎨 Azul', roxo: '🎨 Roxo', esmeralda: '🎨 Esmeralda', claro: '🎨 Claro' };

const fmtMin = (m) => `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`;
const normKey = (s) => String(s || '').trim().toLowerCase();

function toISODate(d) {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function fmtDataBR(iso) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function getSegundaDaData(isoStr) {
  const base = isoStr ? new Date(isoStr + 'T12:00:00') : new Date();
  const dow = base.getDay() || 7;
  base.setDate(base.getDate() - dow + 1);
  return toISODate(base);
}

function getDataInicioCiclo() {
  if (!frenteAtiva) return getSegundaDaData();
  const salvo = localStorage.getItem(`ciclo_inicio_${frenteAtiva.id}`);
  return salvo ? getSegundaDaData(salvo) : getSegundaDaData();
}

function salvarDataInicioCiclo(val) {
  if (!frenteAtiva || !val) return;
  const seg = getSegundaDaData(val);
  localStorage.setItem(`ciclo_inicio_${frenteAtiva.id}`, seg);
  const input = document.getElementById('ciclo-data-inicio');
  if (input) input.value = seg;
  renderCiclo();
}

function getDataDoDiaCiclo(diaSemana) {
  const inicio = new Date(getDataInicioCiclo() + 'T12:00:00');
  inicio.setDate(inicio.getDate() + (diaSemana - 1));
  return toISODate(inicio);
}

// === PERSISTÊNCIA DO PLANO DE HOJE (por frente + data de hoje) ===
function getPlanoHojeKey() {
  return frenteAtiva ? `plano_hoje_${frenteAtiva.id}_${toISODate(new Date())}` : null;
}

function salvarPlanoHojeStorage() {
  const key = getPlanoHojeKey();
  if (!key) return;
  localStorage.setItem(key, JSON.stringify([...selecionadosHoje]));
}

function carregarPlanoHojeStorage() {
  const key = getPlanoHojeKey();
  if (!key) { selecionadosHoje = new Set(); return; }
  try {
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    selecionadosHoje = new Set(Array.isArray(arr) ? arr : []);
  } catch {
    selecionadosHoje = new Set();
  }
}

function setFiltroMissao(filtro) {
  filtroMissao = filtro;
  document.querySelectorAll('.btn-filtro-missao').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filtro === filtro);
  });
  renderCiclo();
}

// === TEMA ===
function aplicarTema(tema) {
  document.body.dataset.theme = tema;
  const btn = document.getElementById('btn-tema');
  if (btn) btn.textContent = TEMAS_LABEL[tema] || '🎨 Azul';
  localStorage.setItem('controle_estudos_tema', tema);
  if (frenteAtiva) {
    renderDashboard();
    if (simuladoAtivoId) renderAnaliseSimulado();
  }
}

function alternarTema() {
  const atual = localStorage.getItem('controle_estudos_tema') || 'azul';
  const prox = TEMAS[(TEMAS.indexOf(atual) + 1) % TEMAS.length];
  aplicarTema(prox);
}

// === MENU EXCEL ===
function toggleMenuExcel(e) {
  e.stopPropagation();
  document.getElementById('menu-excel')?.classList.toggle('hidden');
}
function fecharMenuExcel() {
  document.getElementById('menu-excel')?.classList.add('hidden');
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('.dropdown-wrap')) fecharMenuExcel();
});

// === INICIALIZAÇÃO ===
document.addEventListener('DOMContentLoaded', () => {
  aplicarTema(localStorage.getItem('controle_estudos_tema') || 'azul');
  document.getElementById('sessao-data').valueAsDate = new Date();
  const simData = document.getElementById('sim-data');
  if (simData) simData.valueAsDate = new Date();
  carregarFrentes();
});

// === LOBBY ===
async function carregarFrentes() {
  const { data } = await db.from('frentes').select('*').order('created_at');
  const grid = document.getElementById('frentes-grid');
  grid.innerHTML = (data || []).map(f => `
    <div class="frente-card" style="border-top-color:${f.cor}" onclick='entrarFrente(${JSON.stringify(f)})'>
      <h3>${f.nome}</h3>
      <small>Meta semanal: ${(f.meta_semanal_minutos / 60).toFixed(1)}h</small>
    </div>
  `).join('') || '<p style="text-align:center;color:var(--muted)">Nenhuma frente criada ainda.</p>';
}

function abrirModalFrente() { document.getElementById('modal-frente').classList.remove('hidden'); }
function fecharModalFrente() { document.getElementById('modal-frente').classList.add('hidden'); }

async function criarFrente(e) {
  e.preventDefault();
  const nome = document.getElementById('nova-frente-nome').value.trim();
  const horas = Number(document.getElementById('nova-frente-horas').value);
  const cor = document.getElementById('nova-frente-cor').value;
  await db.from('frentes').insert([{ nome, meta_semanal_minutos: horas * 60, cor }]);
  fecharModalFrente();
  carregarFrentes();
}

async function entrarFrente(frente) {
  frenteAtiva = frente;
  simuladoAtivoId = null;
  carregarPlanoHojeStorage();
  document.getElementById('frente-ativa-titulo').textContent = frente.nome;
  document.getElementById('lobby-screen').classList.add('hidden');
  document.getElementById('workspace-screen').classList.remove('hidden');
  const inputInicio = document.getElementById('ciclo-data-inicio');
  if (inputInicio) inputInicio.value = getDataInicioCiclo();
  await carregarDadosFrente();
}

function voltarLobby() {
  frenteAtiva = null;
  document.getElementById('workspace-screen').classList.add('hidden');
  document.getElementById('lobby-screen').classList.remove('hidden');
}

function trocarAba(tab) {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-content').forEach(s => s.classList.toggle('active', s.id === `tab-${tab}`));
}

// === CARREGAR DADOS ===
async function carregarDadosFrente() {
  const [resMat, resSes, resEdital, resCiclo, resSim] = await Promise.all([
    db.from('materias').select('*').eq('frente_id', frenteAtiva.id).order('bloco').order('assunto'),
    db.from('sessoes_estudo').select('*').eq('frente_id', frenteAtiva.id).order('data_estudo', { ascending: false }),
    db.from('edital_pesos').select('*').eq('frente_id', frenteAtiva.id),
    db.from('ciclo_estudos').select('*').eq('frente_id', frenteAtiva.id).order('dia_semana').order('created_at'),
    db.from('simulados').select('*').eq('frente_id', frenteAtiva.id).order('data_simulado', { ascending: false })
  ]);
  materias = resMat.data || [];
  sessoes = resSes.data || [];
  editalPesos = resEdital.data || [];
  cicloItens = resCiclo.data || [];
  simulados = resSim.data || [];

  // Carrega itens de simulados pertencentes aos simulados desta frente
  if (simulados.length) {
    const ids = simulados.map(s => s.id);
    const { data: sItens } = await db.from('simulado_itens').select('*').in('simulado_id', ids);
    simuladoItens = sItens || [];
    if (!simuladoAtivoId || !ids.includes(simuladoAtivoId)) simuladoAtivoId = simulados[0].id;
  } else {
    simuladoItens = [];
    simuladoAtivoId = null;
  }

  // Remove IDs que não existem mais no banco
  const validIds = new Set(materias.map(m => m.id));
  for (const id of [...selecionadosHoje]) {
    if (!validIds.has(id)) selecionadosHoje.delete(id);
  }
  salvarPlanoHojeStorage();

  renderEdital();
  renderMaterias();
  renderSessoes();
  renderCiclo();
  renderSimulados();
  renderDashboard();
  renderRevisoes();
}

// === BANCO DE MATÉRIAS, FILTRO DINÂMICO & PLANO DO DIA ===
function toggleFormMateria() {
  const wrap = document.getElementById('wrap-form-materia');
  wrap.classList.toggle('hidden');
  if (!wrap.classList.contains('hidden')) document.getElementById('mat-assunto')?.focus();
}

function limparFiltrosMaterias() {
  document.getElementById('filtro-mat-busca').value = '';
  document.getElementById('filtro-mat-assunto').value = '';
  document.getElementById('filtro-mat-cobranca').value = '';
  document.getElementById('filtro-mat-status').value = '';
  renderMateriasTabela();
}

function toggleSelecionadoHoje(id, checked) {
  if (checked) selecionadosHoje.add(id);
  else selecionadosHoje.delete(id);
  salvarPlanoHojeStorage();
  renderPlanoDia();
  renderCiclo();
}

function limparPlanoDia() {
  selecionadosHoje.clear();
  salvarPlanoHojeStorage();
  renderMateriasTabela();
  renderPlanoDia();
  renderCiclo();
}

function pesoDaMateria(m) {
  const freq = Number(m.frequencia) || 0;
  if (freq > 0) return freq;
  const mapa = { 'Altíssima': 4, 'Alta': 3, 'Média': 2, 'Baixa': 1 };
  return mapa[m.cobranca] || 1;
}

function getTempoAutomaticoDoPlano(escolhidas) {
  const matMap = Object.fromEntries(materias.map(m => [m.id, m]));
  const minPorItem = calcularMinutosCiclo(cicloItens);
  const hojeStr = toISODate(new Date());

  const itensHoje = cicloItens.filter(i => getDataDoDiaCiclo(i.dia_semana) === hojeStr);
  const totalHojeMin = itensHoje.reduce((s, i) => s + (minPorItem[i.id] || 0), 0);

  const assuntosEscolhidos = new Set(escolhidas.map(m => m.assunto.toLowerCase()));
  const somaDosAssuntosNoCiclo = itensHoje
    .filter(i => assuntosEscolhidos.has(getAssuntoDoItemCiclo(i, matMap).toLowerCase()))
    .reduce((s, i) => s + (minPorItem[i.id] || 0), 0);

  if (somaDosAssuntosNoCiclo > 0) return somaDosAssuntosNoCiclo;
  if (totalHojeMin > 0) return totalHojeMin;
  return 60;
}

function calcularDistribuicaoPlanoDia() {
  const escolhidas = materias.filter(m => selecionadosHoje.has(m.id));
  if (!escolhidas.length) return { tempoTotal: 0, itens: [] };

  const tempoTotal = getTempoAutomaticoDoPlano(escolhidas);
  const regra = (document.getElementById('ciclo-regra')?.value) || 'igual';

  if (regra === 'igual') {
    const minCada = Math.round(tempoTotal / escolhidas.length);
    return { tempoTotal, itens: escolhidas.map(m => ({ ...m, minPlano: minCada })) };
  }

  const somaPesos = escolhidas.reduce((s, m) => s + pesoDaMateria(m), 0) || 1;
  return {
    tempoTotal,
    itens: escolhidas.map(m => ({
      ...m,
      minPlano: Math.round((pesoDaMateria(m) / somaPesos) * tempoTotal)
    }))
  };
}

function renderPlanoDia() {
  const box = document.getElementById('plano-dia-box');
  if (!box) return;
  if (!selecionadosHoje.size) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');

  const { tempoTotal, itens } = calcularDistribuicaoPlanoDia();
  const regraLabel = ((document.getElementById('ciclo-regra')?.value) || 'igual') === 'igual'
    ? 'divisão igual'
    : 'por peso (Pareto)';

  document.getElementById('plano-dia-resumo').textContent =
    `${itens.length} tópico(s) • ${tempoTotal} min do ciclo (${regraLabel})`;

  document.getElementById('plano-dia-lista').innerHTML = itens.map(m => `
    <div class="plano-chip">
      <span>${m.assunto} — ${m.topico}</span>
      <strong>${m.minPlano} min</strong>
      <button type="button" class="btn-danger" style="padding:1px 6px; font-size:0.72rem;" onclick="toggleSelecionadoHoje('${m.id}', false); renderMateriasTabela();">×</button>
    </div>
  `).join('');
}

function renderMaterias() {
  const assuntosUnicos = [...new Set(materias.map(m => (m.assunto || '').trim()).filter(Boolean))].sort();

  const selAssuntoSessao = document.getElementById('sessao-assunto');
  if (selAssuntoSessao) {
    const atual = selAssuntoSessao.value;
    selAssuntoSessao.innerHTML = '<option value="">Selecione a matéria...</option>' +
      assuntosUnicos.map(a => `<option value="${a}" ${a === atual ? 'selected' : ''}>${a}</option>`).join('');
    atualizarSelectTopicosSessao();
  }

  const selFiltroAssunto = document.getElementById('filtro-mat-assunto');
  if (selFiltroAssunto) {
    const atual = selFiltroAssunto.value;
    selFiltroAssunto.innerHTML = '<option value="">Todos os assuntos</option>' +
      assuntosUnicos.map(a => `<option value="${a}" ${a === atual ? 'selected' : ''}>${a}</option>`).join('');
  }

  renderMateriasTabela();
  renderPlanoDia();
}

function atualizarSelectTopicosSessao() {
  const assunto = document.getElementById('sessao-assunto')?.value || '';
  const selTopico = document.getElementById('sessao-topico');
  const selSub = document.getElementById('sessao-subtopico');
  if (!selTopico || !selSub) return;

  if (!assunto) {
    selTopico.innerHTML = '<option value="">Geral / Sem tópico</option>';
    selSub.innerHTML = '<option value="">Todos / Nenhum</option>';
    return;
  }

  const keyAss = normKey(assunto);
  const topicos = [...new Set(
    materias
      .filter(m => normKey(m.assunto) === keyAss)
      .map(m => (m.topico || '').trim())
      .filter(Boolean)
  )].sort();

  const atual = selTopico.value;
  selTopico.innerHTML = '<option value="">Geral / Sem tópico</option>' +
    topicos.map(t => `<option value="${t}" ${t === atual ? 'selected' : ''}>${t}</option>`).join('');
  atualizarSelectSubtopicosSessao();
}

function atualizarSelectSubtopicosSessao() {
  const assunto = document.getElementById('sessao-assunto')?.value || '';
  const topico = document.getElementById('sessao-topico')?.value || '';
  const selSub = document.getElementById('sessao-subtopico');
  if (!selSub) return;

  if (!assunto || !topico) {
    selSub.innerHTML = '<option value="">Todos / Nenhum</option>';
    return;
  }

  const keyAss = normKey(assunto);
  const keyTop = normKey(topico);
  const subs = [...new Set(
    materias
      .filter(m => normKey(m.assunto) === keyAss && normKey(m.topico) === keyTop)
      .map(m => (m.subtopico || '').trim())
      .filter(Boolean)
  )].sort();

  selSub.innerHTML = '<option value="">Todos / Nenhum</option>' +
    subs.map(s => `<option value="${s}">${s}</option>`).join('');
}

function renderMateriasTabela() {
  const busca = (document.getElementById('filtro-mat-busca')?.value || '').trim().toLowerCase();
  const fAssunto = document.getElementById('filtro-mat-assunto')?.value || '';
  const fCobranca = document.getElementById('filtro-mat-cobranca')?.value || '';
  const fStatus = document.getElementById('filtro-mat-status')?.value || '';

  const filtradas = materias.filter(m => {
    if (fAssunto && m.assunto !== fAssunto) return false;
    if (fCobranca && m.cobranca !== fCobranca) return false;
    if (fStatus === 'concluido' && !m.concluido) return false;
    if (fStatus === 'pendente' && m.concluido) return false;
    if (busca) {
      const alvo = `${m.bloco || ''} ${m.assunto || ''} ${m.topico || ''} ${m.subtopico || ''}`.toLowerCase();
      if (!alvo.includes(busca)) return false;
    }
    return true;
  });

  const contador = document.getElementById('materias-contador');
  if (contador) contador.textContent = `(${filtradas.length} de ${materias.length})`;

  document.getElementById('tabela-materias').innerHTML = filtradas.map(m => `
    <tr>
      <td><input type="checkbox" ${selecionadosHoje.has(m.id) ? 'checked' : ''} onchange="toggleSelecionadoHoje('${m.id}', this.checked)" title="Incluir no Plano do Dia" /></td>
      <td><input type="checkbox" ${m.concluido ? 'checked' : ''} onchange="toggleConcluido('${m.id}', this.checked)" /></td>
      <td>${m.bloco || ''}</td>
      <td>${m.assunto}</td>
      <td>${m.topico}</td>
      <td>${m.subtopico || ''}</td>
      <td>${m.cobranca || ''}</td>
      <td>
        <span class="freq-cell">
          <input type="number" step="0.01" min="0" max="100" value="${m.frequencia ?? 0}" onchange="atualizarFrequencia('${m.id}', this.value)" />%
        </span>
      </td>
      <td>
        <select class="revisao-select" onchange="atualizarTipoRevisao('${m.id}', this.value)">
          <option ${m.tipo_revisao==='Semanal'?'selected':''}>Semanal</option>
          <option ${m.tipo_revisao==='Mensal'?'selected':''}>Mensal</option>
          <option ${m.tipo_revisao==='Nenhuma'?'selected':''}>Nenhuma</option>
        </select>
      </td>
      <td><button class="btn-danger" onclick="excluirMateria('${m.id}')">×</button></td>
    </tr>
  `).join('') || '<tr><td colspan="10" style="color:var(--muted); text-align:center;">Nenhuma matéria encontrada para este filtro.</td></tr>';
}

async function adicionarMateria(e) {
  e.preventDefault();
  await db.from('materias').insert([{
    frente_id: frenteAtiva.id,
    bloco: document.getElementById('mat-bloco').value.trim(),
    assunto: document.getElementById('mat-assunto').value.trim(),
    topico: document.getElementById('mat-topico').value.trim(),
    subtopico: document.getElementById('mat-subtopico').value.trim(),
    cobranca: document.getElementById('mat-cobranca').value,
    frequencia: Number(document.getElementById('mat-frequencia').value) || 0
  }]);
  e.target.reset();
  document.getElementById('wrap-form-materia').classList.add('hidden');
  carregarDadosFrente();
}

async function toggleConcluido(id, concluido) { await db.from('materias').update({ concluido }).eq('id', id); carregarDadosFrente(); }
async function atualizarFrequencia(id, frequencia) { await db.from('materias').update({ frequencia: Number(frequencia) }).eq('id', id); renderPlanoDia(); renderCiclo(); }
async function atualizarTipoRevisao(id, tipo_revisao) { await db.from('materias').update({ tipo_revisao }).eq('id', id); renderRevisoes(); }
async function excluirMateria(id) { if (confirm('Excluir este tópico?')) { await db.from('materias').delete().eq('id', id); carregarDadosFrente(); } }

function baixarModeloExcel() {
  const ws = XLSX.utils.json_to_sheet([{
    Bloco: 'B1', Assunto: 'Português', Tópico: 'Interpretação de Textos',
    Subtópico: 'Compreensão', Cobrança: '', 'Frequência (%)': 31.50
  }]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Materias');
  XLSX.writeFile(wb, 'modelo_materias.xlsx');
}

function exportarTodasMaterias() {
  const rows = materias.map(m => ({
    Bloco: m.bloco || '', Assunto: m.assunto, Tópico: m.topico, Subtópico: m.subtopico || '',
    Cobrança: m.cobranca || '', 'Frequência (%)': m.frequencia ?? 0,
    Concluído: m.concluido ? 'Sim' : 'Não', Revisão: m.tipo_revisao || 'Semanal'
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Materias');
  XLSX.writeFile(wb, `materias_${frenteAtiva.nome.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`);
}

function calcularCobrancaAuto(frequencia) {
  if (frequencia >= 10) return 'Altíssima';
  if (frequencia >= 5) return 'Alta';
  if (frequencia >= 2) return 'Média';
  return 'Baixa';
}

function importarExcel(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (evt) => {
    const wb = XLSX.read(evt.target.result, { type: 'binary' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
    const existentesMap = new Map(
      materias.map(m => [`${normKey(m.bloco)}|${normKey(m.assunto)}|${normKey(m.topico)}|${normKey(m.subtopico)}`, m])
    );

    const paraInserir = [];
    const paraAtualizar = [];
    let ignorados = 0;

    for (const r of rows) {
      const bloco = String(r.Bloco || r.bloco || '').trim();
      const assunto = String(r.Assunto || r.assunto || '').trim();
      const topico = String(r.Tópico || r.Topico || r.topico || '').trim();
      const subtopico = String(r.Subtópico || r.Subtopico || r.subtopico || '').trim();
      if (!assunto || !topico) continue;

      const rawFreq = r['Frequência (%)'] ?? r.Frequencia ?? r.frequencia ?? 0;
      const freq = Number(String(rawFreq).replace('%', '').replace(',', '.')) || 0;
      const cobrancaManual = String(r.Cobrança || r.Cobranca || r.cobranca || '').trim();
      const cobranca = cobrancaManual || (freq > 0 ? calcularCobrancaAuto(freq) : 'Média');

      const chave = `${normKey(bloco)}|${normKey(assunto)}|${normKey(topico)}|${normKey(subtopico)}`;
      const existente = existentesMap.get(chave);

      if (!existente) {
        paraInserir.push({ frente_id: frenteAtiva.id, bloco, assunto, topico, subtopico, cobranca, frequencia: freq });
      } else {
        const freqMudou = Math.abs((Number(existente.frequencia) || 0) - freq) > 0.001;
        const cobMudou = normKey(existente.cobranca) !== normKey(cobranca);
        if (freqMudou || cobMudou) paraAtualizar.push({ id: existente.id, frequencia: freq, cobranca });
        else ignorados++;
      }
    }

    if (!paraInserir.length && !paraAtualizar.length) {
      alert(`Nenhuma novidade encontrada. (${ignorados} registro(s) já estavam iguais no banco.)`);
      e.target.value = '';
      return;
    }

    const ok = confirm(
      `Validação concluída:\n• ${paraInserir.length} novo(s) para inserir\n• ${paraAtualizar.length} existente(s) para atualizar (% ou cobrança)\n• ${ignorados} idêntico(s) ignorado(s)\n\nDeseja aplicar essas alterações?`
    );
    if (ok) {
      if (paraInserir.length) await db.from('materias').insert(paraInserir);
      for (const u of paraAtualizar) {
        await db.from('materias').update({ frequencia: u.frequencia, cobranca: u.cobranca }).eq('id', u.id);
      }
      carregarDadosFrente();
    }
    e.target.value = '';
  };
  reader.readAsBinaryString(file);
}

// === CICLO SEMANAL ===
function getAssuntoDoItemCiclo(item, matMap) {
  if (item.assunto) return item.assunto;
  const m = matMap[item.materia_id];
  return m ? m.assunto : 'Assunto removido';
}

function calcularMinutosCiclo(itens) {
  const metaSemMin = frenteAtiva.meta_semanal_minutos || 840;
  if (!itens.length) return {};
  const regra = (document.getElementById('ciclo-regra')?.value) || 'pareto';

  if (regra === 'igual') {
    const minCada = Math.round(metaSemMin / itens.length);
    return Object.fromEntries(itens.map(i => [i.id, minCada]));
  }

  const matMap = Object.fromEntries(materias.map(m => [m.id, m]));
  const editalMap = Object.fromEntries(editalPesos.map(e => [e.assunto.toLowerCase(), Number(e.pontos_prova)]));

  const pesos = itens.map(i => {
    const assunto = getAssuntoDoItemCiclo(i, matMap);
    const ponto = editalMap[assunto.toLowerCase()] || 1;
    return { id: i.id, peso: ponto > 0 ? ponto : 1 };
  });
  const somaPesos = pesos.reduce((s, p) => s + p.peso, 0) || 1;
  return Object.fromEntries(pesos.map(p => [p.id, Math.round((p.peso / somaPesos) * metaSemMin)]));
}

async function salvarItemCiclo(e) {
  e.preventDefault();
  const assuntoLivre = document.getElementById('ciclo-assunto-livre').value.trim();
  const assuntoSel = document.getElementById('ciclo-assunto').value.trim();
  const assunto = assuntoLivre || assuntoSel;
  if (!assunto) { alert('Selecione um assunto ou digite um assunto livre (ex: Redação, Revisão).'); return; }
  const { error } = await db.from('ciclo_estudos').insert([{
    frente_id: frenteAtiva.id,
    dia_semana: Number(document.getElementById('ciclo-dia').value),
    assunto,
    materia_id: null,
    tipo: document.getElementById('ciclo-tipo').value,
    questoes_meta: Number(document.getElementById('ciclo-questoes').value) || 0
  }]);
  if (error) { alert('Erro ao salvar no ciclo: ' + error.message); return; }
  document.getElementById('ciclo-assunto-livre').value = '';
  carregarDadosFrente();
}

async function excluirItemCiclo(id) { await db.from('ciclo_estudos').delete().eq('id', id); carregarDadosFrente(); }

function irParaBancoDoAssunto(assunto) {
  trocarAba('materias');
  const sel = document.getElementById('filtro-mat-assunto');
  if (sel) sel.value = assunto;
  renderMateriasTabela();
}

function renderCiclo() {
  const assuntosUnicos = [...new Set(materias.map(m => m.assunto.trim()).filter(Boolean))].sort();
  const selAssunto = document.getElementById('ciclo-assunto');
  if (selAssunto) {
    const valAtual = selAssunto.value;
    selAssunto.innerHTML = '<option value="">Selecione o assunto...</option>' +
      assuntosUnicos.map(a => `<option value="${a}" ${a === valAtual ? 'selected' : ''}>${a}</option>`).join('');
  }

  const inputInicio = document.getElementById('ciclo-data-inicio');
  const inicioCiclo = getDataInicioCiclo();
  if (inputInicio) inputInicio.value = inicioCiclo;
  const fimCiclo = getDataDoDiaCiclo(7);

  const matMap = Object.fromEntries(materias.map(m => [m.id, m]));
  const minPorItem = calcularMinutosCiclo(cicloItens);
  const hojeStr = toISODate(new Date());

  const minFeitosPorDataAssunto = {};
  sessoes.forEach(s => {
    const ass = (matMap[s.materia_id]?.assunto || s.assunto || '').toLowerCase();
    if (!ass) return;
    const key = `${s.data_estudo}|${ass}`;
    minFeitosPorDataAssunto[key] = (minFeitosPorDataAssunto[key] || 0) + (Number(s.minutos_aplicados) || 0);
  });

  const metaSemMin = frenteAtiva.meta_semanal_minutos || 840;
  document.getElementById('ciclo-resumo').textContent =
    `Semana: ${fmtDataBR(inicioCiclo)} a ${fmtDataBR(fimCiclo)} • ${cicloItens.length} blocos • Meta: ${(metaSemMin / 60).toFixed(1)}h`;

  const grid = document.getElementById('ciclo-grid');
  grid.innerHTML = [1, 2, 3, 4, 5, 6, 7].map(dia => {
    const dataDia = getDataDoDiaCiclo(dia);
    const isHoje = dataDia === hojeStr;
    const itensDia = cicloItens.filter(i => i.dia_semana === dia);
    const totalDiaMin = itensDia.reduce((s, i) => s + (minPorItem[i.id] || 0), 0);

    const cardsHtml = itensDia.map(item => {
      const assunto = getAssuntoDoItemCiclo(item, matMap);
      const metaMin = minPorItem[item.id] || 0;
      const feitoMin = minFeitosPorDataAssunto[`${dataDia}|${assunto.toLowerCase()}`] || 0;
      const faltamMin = Math.max(0, metaMin - feitoMin);
      const pct = metaMin > 0 ? Math.min(100, Math.round((feitoMin / metaMin) * 100)) : 0;

      const concluido = feitoMin >= metaMin && metaMin > 0;
      const parcial = !concluido && feitoMin > 0;
      const atrasado = !concluido && dataDia < hojeStr;

      const statusClass = concluido ? 'feito' : (atrasado ? 'atrasado' : (parcial ? 'parcial' : ''));
      const statusTxt = concluido ? '✓ Concluído' : (atrasado ? '⚠ Atrasado' : (parcial ? '◐ Em andamento' : '○ Pendente'));
      const tempoInfo = concluido
        ? `${feitoMin}m / ${metaMin}m`
        : (feitoMin > 0 ? `${feitoMin}m / ${metaMin}m (faltam ${faltamMin}m)` : `⏱ ${metaMin}m`);

      return `
        <div class="ciclo-item-card ${statusClass}">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:4px;">
            <strong style="font-size:0.88rem;">${assunto}</strong>
            <button class="btn-danger" style="padding:1px 6px; font-size:0.75rem;" onclick="excluirItemCiclo('${item.id}')">×</button>
          </div>
          <div style="font-size:0.76rem; color:var(--muted); margin:2px 0;">${item.tipo} • 🎯 ${item.questoes_meta || 0}q</div>
          <div style="font-size:0.75rem; color:var(--muted); display:flex; justify-content:space-between; gap:4px; margin-top:4px; flex-wrap:wrap;">
            <span>${tempoInfo}</span>
            <span>${statusTxt}</span>
          </div>
          <div class="progress-mini"><div class="progress-mini-bar" style="width:${pct}%"></div></div>
          ${!concluido && assuntosUnicos.some(a => a.toLowerCase() === assunto.toLowerCase())
            ? `<button class="btn btn-ghost" style="width:100%; margin-top:6px; padding:4px; font-size:0.75rem;" onclick="irParaBancoDoAssunto('${assunto.replace(/'/g, "\\'")}')">📚 Ver tópicos</button>`
            : ''}
        </div>
      `;
    }).join('') || '<p style="font-size:0.8rem; color:var(--muted);">Livre / Sem bloco</p>';

    return `
      <div class="ciclo-dia-col ${isHoje ? 'is-hoje' : ''}">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; border-bottom:1px solid var(--border); padding-bottom:4px;">
          <strong style="font-size:0.88rem;">${DIAS_SEMANA[dia]} ${fmtDataBR(dataDia)} ${isHoje ? '• Hoje' : ''}</strong>
          <small style="color:var(--muted);">${fmtMin(totalDiaMin)}</small>
        </div>
        ${cardsHtml}
      </div>
    `;
  }).join('');

  // Missão de Hoje no Dashboard
  const hojeDiaSem = new Date().getDay() || 7;
  document.getElementById('missao-hoje-titulo').textContent = `${DIAS_SEMANA[hojeDiaSem]} (${fmtDataBR(hojeStr)})`;

  const enriquecidos = cicloItens.map(i => {
    const dataDia = getDataDoDiaCiclo(i.dia_semana);
    const assunto = getAssuntoDoItemCiclo(i, matMap);
    const metaMin = minPorItem[i.id] || 0;
    const feitoMin = minFeitosPorDataAssunto[`${dataDia}|${assunto.toLowerCase()}`] || 0;
    return { ...i, dataDia, assunto, metaMin, feitoMin, faltamMin: Math.max(0, metaMin - feitoMin), concluido: feitoMin >= metaMin && metaMin > 0 };
  });

  const atrasados = enriquecidos.filter(i => i.dataDia < hojeStr && !i.concluido);
  const doDia = enriquecidos.filter(i => i.dataDia === hojeStr);
  const futuros = enriquecidos.filter(i => i.dataDia > hojeStr);
  const metaHojeMin = doDia.reduce((s, i) => s + i.metaMin, 0);
  document.getElementById('missao-hoje-meta').textContent = `Meta do dia: ${fmtMin(metaHojeMin)}`;

  const countAtr = document.getElementById('count-atrasados');
  if (countAtr) countAtr.textContent = atrasados.length ? `(${atrasados.length})` : '';

  const renderLinhaMissao = (item, tagTipo) => {
    const statusClass = item.concluido ? 'feito' : (tagTipo === 'atrasado' ? 'atrasado' : (item.feitoMin > 0 ? 'parcial' : ''));
    const badge = item.concluido
      ? '<span style="color:var(--success); font-weight:700;">✓ CONCLUÍDO</span>'
      : (tagTipo === 'atrasado'
          ? `<span style="color:var(--warning); font-weight:700;">⚠ ATRASADO (${fmtDataBR(item.dataDia)})</span>`
          : (tagTipo === 'futuro'
              ? `<span style="color:var(--muted); font-weight:700;">🗓 FUTURO (${DIAS_SEMANA[item.dia_semana].slice(0,3)} ${fmtDataBR(item.dataDia)})</span>`
              : '<span style="color:var(--primary); font-weight:700;">○ HOJE</span>'));
    const temNoBanco = assuntosUnicos.some(a => a.toLowerCase() === item.assunto.toLowerCase());

    return `
      <div class="ciclo-item-card ${statusClass}" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          <div style="font-size:0.75rem;">${badge}</div>
          <div style="font-size:0.9rem; font-weight:600;">${item.assunto}</div>
          <small style="color:var(--muted);">⏱ ${item.feitoMin}m / ${item.metaMin}m${!item.concluido ? ` (faltam ${item.faltamMin}m)` : ''} • 🎯 ${item.questoes_meta || 0}q • ${item.tipo}</small>
        </div>
        ${!item.concluido && temNoBanco ? `<button class="btn btn-primary" style="padding:6px 12px; font-size:0.82rem;" onclick="irParaBancoDoAssunto('${item.assunto.replace(/'/g, "\\'")}')">📚 Escolher tópico</button>` : ''}
      </div>
    `;
  };

  let htmlMissao = '';
  if (filtroMissao === 'hoje') {
    htmlMissao = doDia.length
      ? doDia.map(i => renderLinhaMissao(i, 'hoje')).join('')
      : '<p style="margin:0; color:var(--muted); font-size:0.9rem;">Nenhuma matéria agendada para hoje.</p>';
  } else if (filtroMissao === 'atrasados') {
    htmlMissao = atrasados.length
      ? atrasados.map(i => renderLinhaMissao(i, 'atrasado')).join('')
      : '<p style="margin:0; color:var(--success); font-size:0.9rem;">✓ Nenhum item atrasado neste ciclo!</p>';
  } else {
    if (atrasados.length) {
      htmlMissao += `<div style="margin-bottom:6px;"><small style="font-weight:700; color:var(--warning);">ATRASADOS</small></div>` +
        atrasados.map(i => renderLinhaMissao(i, 'atrasado')).join('');
    }
    if (doDia.length) {
      htmlMissao += `<div style="margin:8px 0 6px;"><small style="font-weight:700; color:var(--primary);">HOJE (${DIAS_SEMANA[hojeDiaSem].toUpperCase()})</small></div>` +
        doDia.map(i => renderLinhaMissao(i, 'hoje')).join('');
    }
    if (futuros.length) {
      htmlMissao += `<div style="margin:8px 0 6px;"><small style="font-weight:700; color:var(--muted);">PRÓXIMOS DIAS</small></div>` +
        futuros.map(i => renderLinhaMissao(i, 'futuro')).join('');
    }
    if (!htmlMissao) {
      htmlMissao = '<p style="margin:0; color:var(--muted); font-size:0.9rem;">Nenhum bloco cadastrado no ciclo semanal.</p>';
    }
  }

  const plano = calcularDistribuicaoPlanoDia();
  if (plano.itens.length && (filtroMissao === 'hoje' || filtroMissao === 'todos')) {
    htmlMissao += `
      <div class="plano-dia-box" style="margin-top:12px; margin-bottom:0;">
        <div class="plano-dia-header">
          <div>
            <strong>🎯 Meu Plano de Hoje</strong>
            <small style="color:var(--muted); margin-left:6px;">${plano.itens.length} tópico(s) • ${plano.tempoTotal} min do ciclo</small>
          </div>
          <button type="button" class="btn btn-ghost" style="padding:4px 10px; font-size:0.78rem;" onclick="limparPlanoDia()">Limpar</button>
        </div>
        <div class="plano-dia-lista">
          ${plano.itens.map(m => `
            <div class="plano-chip">
              <span>${m.assunto} — ${m.topico}</span>
              <strong>${m.minPlano} min</strong>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  document.getElementById('missao-hoje-lista').innerHTML = htmlMissao;
}

// === SIMULADOS ===
function toggleFormSimulado() {
  const wrap = document.getElementById('wrap-form-simulado');
  wrap.classList.toggle('hidden');
  if (!wrap.classList.contains('hidden')) {
    document.getElementById('sim-data').valueAsDate = new Date();
    montarLinhasFormSimulado();
  }
}

function montarLinhasFormSimulado() {
  const base = editalPesos.length
    ? editalPesos.map(e => ({ assunto: e.assunto, qtd: e.questoes_prova || 10, val: e.valor_questao || 1 }))
    : [...new Set(materias.map(m => m.assunto.trim()).filter(Boolean))].sort().map(a => ({ assunto: a, qtd: 10, val: 1 }));

  document.getElementById('sim-form-itens').innerHTML = base.map((b, idx) => `
    <tr class="sim-form-row" data-assunto="${b.assunto.replace(/"/g, '&quot;')}">
      <td><strong>${b.assunto}</strong></td>
      <td><input type="number" min="0" value="${b.qtd}" class="sim-qtd" oninput="atualizarPreviewSimulado()" /></td>
      <td><input type="number" step="0.1" min="0" value="${b.val}" class="sim-val" oninput="atualizarPreviewSimulado()" /></td>
      <td><input type="number" min="0" value="0" class="sim-acertos" oninput="atualizarPreviewSimulado()" /></td>
      <td class="sim-pts" id="sim-pts-${idx}">0.0</td>
      <td class="sim-pct" id="sim-pct-${idx}">0%</td>
    </tr>
  `).join('') || '<tr><td colspan="6" style="color:var(--muted); text-align:center;">Cadastre matérias na aba Estrutura da Prova ou Banco de Matérias primeiro.</td></tr>';
  atualizarPreviewSimulado();
}

function atualizarPreviewSimulado() {
  const rows = document.querySelectorAll('.sim-form-row');
  let totPts = 0, totMax = 0;
  rows.forEach((tr, idx) => {
    const qtd = Number(tr.querySelector('.sim-qtd').value) || 0;
    const val = Number(tr.querySelector('.sim-val').value) || 0;
    const acertos = Math.min(qtd, Number(tr.querySelector('.sim-acertos').value) || 0);
    const pts = acertos * val;
    const max = qtd * val;
    const pct = qtd > 0 ? (acertos / qtd) * 100 : 0;
    totPts += pts;
    totMax += max;

    const elPts = document.getElementById(`sim-pts-${idx}`);
    const elPct = document.getElementById(`sim-pct-${idx}`);
    if (elPts) elPts.textContent = pts.toFixed(1);
    if (elPct) {
      elPct.textContent = `${pct.toFixed(0)}%`;
      elPct.className = 'sim-pct ' + (pct < 50 ? 'pct-critico' : (pct < 70 ? 'pct-alerta' : 'pct-bom'));
    }
  });
  const pctGeral = totMax > 0 ? (totPts / totMax) * 100 : 0;
  document.getElementById('sim-form-total').textContent =
    `Total: ${totPts.toFixed(1)} / ${totMax.toFixed(1)} pts (${pctGeral.toFixed(1)}%)`;
}

async function salvarSimulado(e) {
  e.preventDefault();
  const rows = [...document.querySelectorAll('.sim-form-row')];
  if (!rows.length) return;

  const itens = rows.map(tr => {
    const qtd = Number(tr.querySelector('.sim-qtd').value) || 0;
    const val = Number(tr.querySelector('.sim-val').value) || 0;
    const acertos = Math.min(qtd, Number(tr.querySelector('.sim-acertos').value) || 0);
    return { assunto: tr.dataset.assunto, questoes_total: qtd, valor_questao: val, acertos };
  }).filter(i => i.questoes_total > 0);

  const pontuacao_objetiva = +itens.reduce((s, i) => s + i.acertos * i.valor_questao, 0).toFixed(2);
  const pontuacao_maxima = +itens.reduce((s, i) => s + i.questoes_total * i.valor_questao, 0).toFixed(2);
  const tem_redacao = document.getElementById('sim-tem-redacao').checked;

  const { data: simCriado, error } = await db.from('simulados').insert([{
    frente_id: frenteAtiva.id,
    nome: document.getElementById('sim-nome').value.trim(),
    data_simulado: document.getElementById('sim-data').value,
    minutos_total: Number(document.getElementById('sim-minutos').value) || 0,
    tem_redacao,
    nota_redacao: tem_redacao ? (Number(document.getElementById('sim-nota-redacao').value) || 0) : 0,
    nota_redacao_max: tem_redacao ? (Number(document.getElementById('sim-nota-redacao-max').value) || 100) : 100,
    pontuacao_objetiva,
    pontuacao_maxima
  }]).select().single();

  if (error) { alert('Erro ao salvar simulado: ' + error.message); return; }

  const payloadItens = itens.map(i => ({ ...i, simulado_id: simCriado.id }));
  const { error: errItens } = await db.from('simulado_itens').insert(payloadItens);
  if (errItens) { alert('Erro ao salvar matérias do simulado: ' + errItens.message); return; }

  simuladoAtivoId = simCriado.id;
  e.target.reset();
  document.getElementById('sim-redacao-fields').classList.add('hidden');
  document.getElementById('wrap-form-simulado').classList.add('hidden');
  await carregarDadosFrente();
}

async function excluirSimulado(id, e) {
  if (e) e.stopPropagation();
  if (!confirm('Excluir este simulado permanentemente?')) return;
  const { error } = await db.from('simulados').delete().eq('id', id);
  if (error) { alert('Erro ao excluir simulado: ' + error.message); return; }
  if (simuladoAtivoId === id) simuladoAtivoId = null;
  await carregarDadosFrente();
}

function selecionarSimulado(id) {
  simuladoAtivoId = id;
  renderSimulados();
}

function renderSimulados() {
  const tbody = document.getElementById('tabela-simulados-historico');
  if (!tbody) return;

  tbody.innerHTML = simulados.map(s => {
    const pct = s.pontuacao_maxima > 0 ? (Number(s.pontuacao_objetiva) / Number(s.pontuacao_maxima)) * 100 : 0;
    const pctClass = pct < 50 ? 'pct-critico' : (pct < 70 ? 'pct-alerta' : 'pct-bom');
    const redTxt = s.tem_redacao ? `${Number(s.nota_redacao).toFixed(1)}/${Number(s.nota_redacao_max).toFixed(0)}` : '-';
    const ativoClass = s.id === simuladoAtivoId ? 'sim-linha-ativa' : '';
    return `
      <tr class="${ativoClass}" style="cursor:pointer;" onclick="selecionarSimulado('${s.id}')">
        <td>${fmtDataBR(s.data_simulado)}</td>
        <td><strong>${s.nome}</strong></td>
        <td>${Number(s.pontuacao_objetiva).toFixed(1)} / ${Number(s.pontuacao_maxima).toFixed(1)}</td>
        <td class="${pctClass}">${pct.toFixed(1)}%</td>
        <td>${redTxt}</td>
        <td>${s.minutos_total ? fmtMin(s.minutos_total) : '-'}</td>
        <td><button class="btn-danger" title="Excluir simulado" onclick="excluirSimulado('${s.id}', event)">×</button></td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="7" style="color:var(--muted); text-align:center;">Nenhum simulado lançado ainda. Clique em <strong>+ Novo Simulado</strong>.</td></tr>';

  const analiseBox = document.getElementById('simulado-analise-box');
  if (!simuladoAtivoId || !simulados.length) {
    analiseBox.classList.add('hidden');
    return;
  }
  analiseBox.classList.remove('hidden');
  renderAnaliseSimulado();
}

function renderAnaliseSimulado() {
  const sim = simulados.find(s => s.id === simuladoAtivoId);
  if (!sim) return;
  const itens = simuladoItens.filter(i => i.simulado_id === sim.id);

  document.getElementById('sim-analise-titulo').textContent =
    `Desempenho: ${sim.nome} (${fmtDataBR(sim.data_simulado)})`;

  const labels = itens.map(i => i.assunto);
  const pcts = itens.map(i => i.questoes_total > 0 ? +((i.acertos / i.questoes_total) * 100).toFixed(1) : 0);
  const cores = pcts.map(p => p < 50 ? '#ef4444' : (p < 70 ? '#f59e0b' : '#10b981'));

  const cs = getComputedStyle(document.body);
  const textColor = cs.getPropertyValue('--muted').trim() || '#94a3b8';
  const gridColor = cs.getPropertyValue('--border').trim() || '#263348';
  const primaryColor = cs.getPropertyValue('--primary').trim() || '#3b82f6';

  if (chartSimMaterias) chartSimMaterias.destroy();
  chartSimMaterias = new Chart(document.getElementById('chart-simulado-materias'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{ label: '% de Acerto', data: pcts, backgroundColor: cores, borderRadius: 6 }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: textColor }, grid: { color: gridColor } },
        y: { beginAtZero: true, max: 100, ticks: { color: textColor }, grid: { color: gridColor } }
      }
    }
  });

  // Pontos de atenção (< 70%)
  const ruins = itens.map(i => {
    const pct = i.questoes_total > 0 ? (i.acertos / i.questoes_total) * 100 : 0;
    const perdidos = (i.questoes_total - i.acertos) * Number(i.valor_questao);
    return { ...i, pct, perdidos };
  }).filter(i => i.pct < 70).sort((a, b) => a.pct - b.pct);

  document.getElementById('sim-pontos-atencao').innerHTML = ruins.length
    ? ruins.map(r => `
        <div class="atencao-item ${r.pct >= 50 ? 'amarelo' : ''}">
          <div>
            <strong>${r.assunto}</strong>
            <div style="font-size:0.78rem; color:var(--muted);">${r.acertos}/${r.questoes_total} acertos • ${r.perdidos.toFixed(1)} pts perdidos</div>
          </div>
          <span class="${r.pct < 50 ? 'pct-critico' : 'pct-alerta'}">${r.pct.toFixed(1)}%</span>
        </div>
      `).join('')
    : '<p style="color:var(--success); margin:0;">🎉 Excelente! Nenhuma matéria abaixo de 70% neste simulado.</p>';

  // Evolução cronológica
  const cron = [...simulados].sort((a, b) => a.data_simulado.localeCompare(b.data_simulado));
  if (chartSimEvolucao) chartSimEvolucao.destroy();
  chartSimEvolucao = new Chart(document.getElementById('chart-simulado-evolucao'), {
    type: 'line',
    data: {
      labels: cron.map(s => `${fmtDataBR(s.data_simulado)} (${s.nome})`),
      datasets: [{
        label: 'Nota Objetiva (%)',
        data: cron.map(s => s.pontuacao_maxima > 0 ? +((Number(s.pontuacao_objetiva) / Number(s.pontuacao_maxima)) * 100).toFixed(1) : 0),
        borderColor: primaryColor,
        backgroundColor: primaryColor,
        tension: 0.25,
        fill: false
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { labels: { color: textColor } } },
      scales: {
        x: { ticks: { color: textColor }, grid: { color: gridColor } },
        y: { beginAtZero: true, max: 100, ticks: { color: textColor }, grid: { color: gridColor } }
      }
    }
  });
}

// === ESTRUTURA DA PROVA (PARETO 80/20) ===
async function salvarEditalPeso(e) {
  e.preventDefault();
  const assunto = document.getElementById('edital-assunto').value.trim();
  const questoes_prova = Number(document.getElementById('edital-questoes').value) || 0;
  const valor_questao = Number(document.getElementById('edital-valor').value) || 1;
  const pontos_prova = +(questoes_prova * valor_questao).toFixed(2);

  const { error } = await db.from('edital_pesos').upsert(
    { frente_id: frenteAtiva.id, assunto, questoes_prova, valor_questao, pontos_prova },
    { onConflict: 'frente_id,assunto' }
  );
  if (error) { alert('Erro ao salvar: ' + error.message); return; }
  e.target.reset();
  carregarDadosFrente();
}

async function excluirEditalPeso(id) {
  if (confirm('Remover esta matéria da estrutura da prova?')) {
    await db.from('edital_pesos').delete().eq('id', id);
    carregarDadosFrente();
  }
}

function renderEdital() {
  const assuntosUnicos = [...new Set(materias.map(m => m.assunto.trim()).filter(Boolean))].sort();
  const selEdital = document.getElementById('edital-assunto');
  const valorAtual = selEdital.value;
  selEdital.innerHTML = `<option value="">Selecione a matéria...</option>` +
    assuntosUnicos.map(a => `<option value="${a}" ${a === valorAtual ? 'selected' : ''}>${a}</option>`).join('');

  const ordenados = [...editalPesos].sort((a, b) => b.pontos_prova - a.pontos_prova);
  const totalPontos = ordenados.reduce((s, i) => s + Number(i.pontos_prova), 0) || 1;
  const metaSemMin = frenteAtiva.meta_semanal_minutos || 840;
  let acumulado = 0;

  document.getElementById('tabela-edital').innerHTML = ordenados.map(item => {
    const pct = (Number(item.pontos_prova) / totalPontos) * 100;
    const isPareto = acumulado < 80;
    acumulado += pct;
    const metaMatMin = (pct / 100) * metaSemMin;
    return `<tr>
      <td><strong>${item.assunto}</strong></td>
      <td>${item.questoes_prova}</td>
      <td>${item.valor_questao ?? 1}</td>
      <td>${Number(item.pontos_prova).toFixed(1)}</td>
      <td><strong>${pct.toFixed(1)}%</strong></td>
      <td>${acumulado.toFixed(1)}%</td>
      <td>${isPareto ? '🔥 PARETO 80/20' : 'Secundária'}</td>
      <td>${fmtMin(metaMatMin)}</td>
      <td><button class="btn-danger" onclick="excluirEditalPeso('${item.id}')">×</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="9" style="color:var(--muted)">Nenhuma matéria cadastrada na estrutura da prova.</td></tr>';
}

// === SESSÕES ===
async function salvarSessao(e) {
  e.preventDefault();
  const assunto = document.getElementById('sessao-assunto').value.trim();
  const topico = document.getElementById('sessao-topico').value.trim();
  const subtopico = document.getElementById('sessao-subtopico').value.trim();

  if (!assunto) { alert('Selecione pelo menos a matéria.'); return; }

  let materiaId = null;
  if (topico) {
    const keyAss = normKey(assunto);
    const keyTop = normKey(topico);
    const keySub = normKey(subtopico);
    const match = materias.find(m =>
      normKey(m.assunto) === keyAss &&
      normKey(m.topico) === keyTop &&
      (subtopico ? normKey(m.subtopico) === keySub : true)
    );
    materiaId = match ? match.id : null;
  }

  const payload = {
    frente_id: frenteAtiva.id,
    assunto,
    materia_id: materiaId,
    data_estudo: document.getElementById('sessao-data').value,
    tipo: document.getElementById('sessao-tipo').value,
    minutos_aplicados: Number(document.getElementById('sessao-minutos').value),
    questoes_resolvidas: Number(document.getElementById('sessao-resolvidas').value) || 0,
    questoes_corretas: Number(document.getElementById('sessao-corretas').value) || 0,
    observacao: document.getElementById('sessao-obs').value.trim()
  };

  const { error } = await db.from('sessoes_estudo').insert([payload]);
  if (error) { alert('Erro ao salvar sessão: ' + error.message); return; }

  e.target.reset();
  document.getElementById('sessao-data').valueAsDate = new Date();
  atualizarSelectTopicosSessao();
  carregarDadosFrente();
}

async function excluirSessao(id) {
  if (!confirm('Excluir este registro de sessão?')) return;
  const { error } = await db.from('sessoes_estudo').delete().eq('id', id);
  if (error) { alert('Erro ao excluir sessão: ' + error.message); return; }
  carregarDadosFrente();
}

function renderSessoes() {
  const matMap = Object.fromEntries(materias.map(m => [m.id, m]));
  document.getElementById('tabela-sessoes').innerHTML = sessoes.slice(0, 30).map(s => {
    const m = matMap[s.materia_id];
    const label = m
      ? `${m.assunto} — ${m.topico}${m.subtopico ? ` (${m.subtopico})` : ''}`
      : (s.assunto ? `${s.assunto} (Geral)` : '-');
    const pct = s.questoes_resolvidas > 0 ? Math.round((s.questoes_corretas / s.questoes_resolvidas) * 100) + '%' : '-';
    return `<tr>
      <td>${s.data_estudo}</td>
      <td>${label}</td>
      <td>${s.tipo}</td>
      <td>${fmtMin(s.minutos_aplicados)}</td>
      <td>${s.questoes_corretas}/${s.questoes_resolvidas}</td>
      <td>${pct}</td>
      <td><button class="btn-danger" title="Excluir sessão" onclick="excluirSessao('${s.id}')">×</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="7" style="color:var(--muted); text-align:center;">Nenhuma sessão registrada ainda.</td></tr>';
}

// === DASHBOARD & GRÁFICOS ===
function renderDashboard() {
  const totalMin = sessoes.reduce((a, s) => a + s.minutos_aplicados, 0);
  const diasUnicos = new Set(sessoes.map(s => s.data_estudo)).size;
  const mediaDia = diasUnicos ? totalMin / diasUnicos : 0;
  const concluidos = materias.filter(m => m.concluido).length;
  const pctEdital = materias.length ? Math.round((concluidos / materias.length) * 100) : 0;
  const totalQ = sessoes.reduce((a, s) => a + s.questoes_resolvidas, 0);
  const totalC = sessoes.reduce((a, s) => a + s.questoes_corretas, 0);
  const pctAcerto = totalQ ? Math.round((totalC / totalQ) * 100) : 0;

  // Média dos Simulados
  const simsValidos = simulados.filter(s => Number(s.pontuacao_maxima) > 0);
  const mediaSim = simsValidos.length
    ? simsValidos.reduce((acc, s) => acc + (Number(s.pontuacao_objetiva) / Number(s.pontuacao_maxima)) * 100, 0) / simsValidos.length
    : null;
  document.getElementById('kpi-simulado').textContent = mediaSim !== null ? `${mediaSim.toFixed(1)}%` : '-';
  document.getElementById('kpi-simulado-sub').textContent =
    simsValidos.length === 1 ? '1 simulado' : `${simsValidos.length} simulados`;

  const hojeStr = toISODate(new Date());
  const minHoje = sessoes.filter(s => s.data_estudo === hojeStr).reduce((a, s) => a + s.minutos_aplicados, 0);

  const agora = new Date();
  const diaSem = agora.getDay() || 7;
  const inicioSemStr = getSegundaDaData();
  const minSemana = sessoes.filter(s => s.data_estudo >= inicioSemStr).reduce((a, s) => a + s.minutos_aplicados, 0);
  const metaSem = frenteAtiva.meta_semanal_minutos || 840;
  const faltante = Math.max(0, metaSem - minSemana);
  const diasRestantes = Math.max(1, 7 - diaSem + 1);

  document.getElementById('kpi-media').textContent = fmtMin(mediaDia);
  document.getElementById('kpi-dias').textContent = diasUnicos;
  document.getElementById('kpi-edital').textContent = `${pctEdital}%`;
  document.getElementById('kpi-edital-sub').textContent = `${concluidos}/${materias.length} tópicos`;
  document.getElementById('kpi-questoes').textContent = totalQ;
  document.getElementById('kpi-acerto').textContent = `${pctAcerto}% acerto`;
  document.getElementById('kpi-hoje').textContent = fmtMin(minHoje);
  document.getElementById('kpi-semana').textContent = `${(minSemana / 60).toFixed(1)}h / ${(metaSem / 60).toFixed(0)}h`;
  document.getElementById('kpi-ritmo').textContent = faltante > 0 ? `Ritmo: ${Math.ceil(faltante / diasRestantes)}m/dia` : 'Meta batida!';

  const porAssunto = {};
  materias.forEach(m => { if (!porAssunto[m.assunto]) porAssunto[m.assunto] = { min: 0, q: 0, c: 0 }; });
  const matMap = Object.fromEntries(materias.map(m => [m.id, m]));
  sessoes.forEach(s => {
    const ass = matMap[s.materia_id]?.assunto || s.assunto;
    if (ass && porAssunto[ass]) {
      porAssunto[ass].min += s.minutos_aplicados;
      porAssunto[ass].q += s.questoes_resolvidas;
      porAssunto[ass].c += s.questoes_corretas;
    }
  });

  const labels = Object.keys(porAssunto);
  const horasData = labels.map(l => +(porAssunto[l].min / 60).toFixed(2));
  const editalMap = Object.fromEntries(editalPesos.map(e => [e.assunto.toLowerCase(), Number(e.pontos_prova)]));
  const totalPontosProva = editalPesos.reduce((s, e) => s + Number(e.pontos_prova), 0) || 1;
  const cobrancaPct = labels.map(l => +(((editalMap[l.toLowerCase()] || 0) / totalPontosProva) * 100).toFixed(1));
  const dominioPct = labels.map((l, i) => {
    const taxaAcerto = porAssunto[l].q ? (porAssunto[l].c / porAssunto[l].q) : 0;
    return +(cobrancaPct[i] * taxaAcerto).toFixed(1);
  });
  const metaSemHoras = metaSem / 60;
  const metaHorasData = labels.map((l, i) => +((cobrancaPct[i] / 100) * metaSemHoras).toFixed(2));

  const cs = getComputedStyle(document.body);
  const textColor = cs.getPropertyValue('--muted').trim() || '#94a3b8';
  const gridColor = cs.getPropertyValue('--border').trim() || '#263348';
  const primaryColor = cs.getPropertyValue('--primary').trim() || '#3b82f6';
  const successColor = cs.getPropertyValue('--success').trim() || '#10b981';
  const chartOpts = {
    responsive: true,
    plugins: { legend: { labels: { color: textColor } } },
    scales: {
      x: { ticks: { color: textColor }, grid: { color: gridColor } },
      y: { beginAtZero: true, ticks: { color: textColor }, grid: { color: gridColor } }
    }
  };

  if (chartHoras) chartHoras.destroy();
  chartHoras = new Chart(document.getElementById('chart-horas'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Meta Proporcional (h)', data: metaHorasData, backgroundColor: '#64748b' },
        { label: 'Horas Aplicadas (h)', data: horasData, backgroundColor: primaryColor }
      ]
    },
    options: chartOpts
  });

  if (chartDominio) chartDominio.destroy();
  chartDominio = new Chart(document.getElementById('chart-dominio'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Peso na Prova (%)', data: cobrancaPct, backgroundColor: '#64748b' },
        { label: 'Meu Nível de Acerto (%)', data: dominioPct, backgroundColor: successColor }
      ]
    },
    options: chartOpts
  });
}

// === REVISÕES ===
function calcularRevisoes() {
  const hoje = new Date();
  const minAcerto = frenteAtiva.meta_acerto_minimo || 70;
  return materias.map(m => {
    const ses = sessoes.filter(s => s.materia_id === m.id);
    const totalQ = ses.reduce((a, s) => a + s.questoes_resolvidas, 0);
    const totalC = ses.reduce((a, s) => a + s.questoes_corretas, 0);
    const acerto = totalQ ? Math.round((totalC / totalQ) * 100) : null;
    const ultimaData = ses.length ? new Date(ses[0].data_estudo) : null;
    const dias = ultimaData ? Math.floor((hoje - ultimaData) / 86400000) : null;

    let motivo = null;
    if (acerto !== null && acerto < minAcerto) motivo = 'critica';
    else if (m.tipo_revisao === 'Semanal' && (dias === null || dias >= 7)) motivo = 'semanal';
    else if (m.tipo_revisao === 'Mensal' && dias !== null && dias >= 30) motivo = 'mensal';
    return { ...m, acerto, dias, motivo };
  }).filter(r => r.motivo);
}

function renderRevisoes() {
  const lista = calcularRevisoes();
  const badge = document.getElementById('badge-revisao');
  badge.textContent = lista.length;
  badge.classList.toggle('hidden', lista.length === 0);

  const filtro = document.getElementById('filtro-revisao').value;
  const filtrada = filtro === 'todas' ? lista : lista.filter(r => r.motivo === filtro);
  document.getElementById('tabela-revisoes').innerHTML = filtrada.map(r => `
    <tr>
      <td>${r.bloco || '-'}</td>
      <td>${r.assunto}</td>
      <td>${r.topico}</td>
      <td>${r.motivo.toUpperCase()}</td>
      <td>${r.acerto !== null ? r.acerto + '%' : '-'}</td>
      <td>${r.dias !== null ? r.dias + ' dias' : 'Nunca estudado'}</td>
    </tr>
  `).join('');
}

function exportarRelatorioRevisao() {
  const rows = calcularRevisoes().map(r => ({
    Bloco: r.bloco || '', Assunto: r.assunto, Tópico: r.topico,
    Tipo_Revisao: r.motivo.toUpperCase(), Acerto: r.acerto !== null ? r.acerto + '%' : '-',
    Dias_Sem_Estudo: r.dias !== null ? r.dias : 'Nunca'
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Revisoes');
  XLSX.writeFile(wb, `revisoes_${frenteAtiva.nome}.xlsx`);
}

// === CONFIGURAR / EXCLUIR FRENTE ===
function abrirModalConfig() {
  if (!frenteAtiva) return;
  document.getElementById('cfg-nome').value = frenteAtiva.nome;
  document.getElementById('cfg-horas').value = +(frenteAtiva.meta_semanal_minutos / 60).toFixed(1);
  document.getElementById('cfg-cor').value = frenteAtiva.cor || '#2563eb';
  document.getElementById('modal-config').classList.remove('hidden');
}
function fecharModalConfig() { document.getElementById('modal-config').classList.add('hidden'); }

async function salvarConfigFrente(e) {
  e.preventDefault();
  const nome = document.getElementById('cfg-nome').value.trim();
  const horas = Number(document.getElementById('cfg-horas').value);
  const cor = document.getElementById('cfg-cor').value;
  const meta_semanal_minutos = Math.round(horas * 60);

  const { error } = await db.from('frentes').update({ nome, meta_semanal_minutos, cor }).eq('id', frenteAtiva.id);
  if (error) { alert('Erro ao salvar configurações: ' + error.message); return; }

  frenteAtiva.nome = nome;
  frenteAtiva.meta_semanal_minutos = meta_semanal_minutos;
  frenteAtiva.cor = cor;
  document.getElementById('frente-ativa-titulo').textContent = nome;
  fecharModalConfig();
  carregarFrentes();
  renderEdital();
  renderCiclo();
  renderDashboard();
}

function exportarBackupCompletoFrente() {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{
    ID: frenteAtiva.id, Nome: frenteAtiva.nome,
    Meta_Semanal_Horas: +(frenteAtiva.meta_semanal_minutos / 60).toFixed(2),
    Cor: frenteAtiva.cor, Exportado_Em: new Date().toLocaleString('pt-BR')
  }]), 'Frente');

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(materias.map(m => ({
    Bloco: m.bloco || '', Assunto: m.assunto, Tópico: m.topico, Subtópico: m.subtopico || '',
    Concluído: m.concluido ? 'Sim' : 'Não', Cobrança: m.cobranca || '', 'Frequência (%)': m.frequencia ?? 0, Revisão: m.tipo_revisao || 'Nenhuma'
  }))), 'Materias');

  const matMap = Object.fromEntries(materias.map(m => [m.id, `${m.assunto} — ${m.topico}`]));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sessoes.map(s => ({
    Data: s.data_estudo, Matéria_Tópico: matMap[s.materia_id] || s.assunto || s.materia_id, Tipo: s.tipo,
    Minutos: s.minutos_aplicados, Questões_Resolvidas: s.questoes_resolvidas, Questões_Corretas: s.questoes_corretas, Observação: s.observacao || ''
  }))), 'Sessoes_Estudo');

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(editalPesos.map(e => ({
    Matéria: e.assunto, Questões_Prova: e.questoes_prova, Valor_Questão: e.valor_questao ?? 1, Pontos: e.pontos_prova
  }))), 'Estrutura_Prova');

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cicloItens.map(c => ({
    Dia: DIAS_SEMANA[c.dia_semana] || c.dia_semana, Assunto: c.assunto || (matMap[c.materia_id] || c.materia_id),
    Tipo: c.tipo, Meta_Questões: c.questoes_meta || 0
  }))), 'Ciclo_Semanal');

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(simulados.map(s => ({
    Data: s.data_simulado, Nome: s.nome, Pontuação_Objetiva: s.pontuacao_objetiva,
    Pontuação_Máxima: s.pontuacao_maxima, Teve_Redação: s.tem_redacao ? 'Sim' : 'Não',
    Nota_Redação: s.nota_redacao, Tempo_Min: s.minutos_total
  }))), 'Simulados');

  const nomeArquivo = `BACKUP_${frenteAtiva.nome.replace(/[^a-zA-Z0-9_-]/g, '_')}_${toISODate(new Date())}.xlsx`;
  XLSX.writeFile(wb, nomeArquivo);
}

async function exportarEExcluirFrente() {
  exportarBackupCompletoFrente();
  const confirmacao = prompt(
    `O backup completo em Excel (.xlsx) foi baixado!\n\n` +
    `Para confirmar a exclusão definitiva de "${frenteAtiva.nome}", digite o nome exato da frente:`
  );
  if (confirmacao === null || confirmacao.trim() !== frenteAtiva.nome) {
    alert('Exclusão cancelada.');
    return;
  }
  await db.from('simulados').delete().eq('frente_id', frenteAtiva.id);
  await db.from('ciclo_estudos').delete().eq('frente_id', frenteAtiva.id);
  await db.from('sessoes_estudo').delete().eq('frente_id', frenteAtiva.id);
  await db.from('edital_pesos').delete().eq('frente_id', frenteAtiva.id);
  await db.from('materias').delete().eq('frente_id', frenteAtiva.id);
  const { error } = await db.from('frentes').delete().eq('id', frenteAtiva.id);
  if (error) { alert('Erro ao excluir frente: ' + error.message); return; }

  alert(`A frente "${frenteAtiva.nome}" foi excluída com sucesso.`);
  fecharModalConfig();
  voltarLobby();
  carregarFrentes();
}
