/* ================================================================
   FoodPulse Analytics — app.js
   Dynamic CSV Parser & Dashboard Builder
   ================================================================ */
'use strict';

// ════════════════════════════════════════════════════════════════
// ① GLOBAL CHART.JS DEFAULTS (Grafana style)
// ════════════════════════════════════════════════════════════════
Chart.defaults.color             = '#7c8db5';
Chart.defaults.font.family       = "'Inter', sans-serif";
Chart.defaults.font.size         = 11;
Chart.defaults.plugins.legend.display       = false;
Chart.defaults.plugins.tooltip.backgroundColor = '#1a2035';
Chart.defaults.plugins.tooltip.borderColor  = 'rgba(255,255,255,0.08)';
Chart.defaults.plugins.tooltip.borderWidth  = 1;
Chart.defaults.plugins.tooltip.padding      = 10;
Chart.defaults.plugins.tooltip.titleColor   = '#e8eaf0';
Chart.defaults.plugins.tooltip.bodyColor    = '#7c8db5';
Chart.defaults.scale.grid.color             = 'rgba(255,255,255,0.04)';
Chart.defaults.scale.border.color           = 'rgba(255,255,255,0.06)';

const PALETTE = ['#e23744','#f97316','#f59e0b','#22c55e','#06b6d4','#3b82f6','#8b5cf6','#ec4899','#14b8a6','#6366f1'];
const hex = (c,a) => c + Math.round(a*255).toString(16).padStart(2,'0');

// ════════════════════════════════════════════════════════════════
// ② STATE
// ════════════════════════════════════════════════════════════════
const state = {
  rawHeaders: [],
  rawData: [],
  filteredData: [],
  colTypes: {}, // { colName: 'numeric' | 'categorical' | 'string' }
  mapping: {},  // { primaryMetric: 'col', cat1: 'col', ... }
  charts: {},
  filters: {},  // { colName: 'all' | 'value' }
  tablePage: 1,
  tableSearch: '',
  filename: ''
};

const ROLES = [
  { id: 'primaryMetric', label: 'Primary Numeric (e.g. Revenue)', type: 'numeric', req: true },
  { id: 'secondaryMetric', label: 'Secondary Numeric (e.g. Orders)', type: 'numeric', req: false },
  { id: 'cat1', label: 'Main Category (e.g. Cuisine)', type: 'categorical', req: true },
  { id: 'cat2', label: 'Sub Category (e.g. City)', type: 'categorical', req: false },
  { id: 'nameCol', label: 'Item Name / ID', type: 'string', req: false }
];

// ════════════════════════════════════════════════════════════════
// ③ CSV PARSING & TYPING
// ════════════════════════════════════════════════════════════════
function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) throw new Error("File empty or only headers");
  const delim = text.includes('\t') ? '\t' : ',';
  
  // Basic split respecting quotes
  const splitLine = line => {
    const res=[]; let cur='', inQ=false;
    for(let i=0;i<line.length;i++){
      const c=line[i];
      if(c==='"') inQ=!inQ;
      else if(c===delim && !inQ) { res.push(cur); cur=''; }
      else cur+=c;
    }
    res.push(cur);
    return res.map(s=>s.trim());
  };

  const headers = splitLine(lines[0]);
  const data = [];
  
  for(let i=1; i<lines.length; i++){
    const row = splitLine(lines[i]);
    if(row.length === headers.length || row.length === headers.length-1){
      const obj = {};
      headers.forEach((h, j) => {
        let val = row[j] || '';
        // auto convert numbers
        if (val!=='' && !isNaN(val)) val = Number(val);
        obj[h] = val;
      });
      data.push(obj);
    }
  }
  return { headers, data };
}

function detectTypes() {
  state.colTypes = {};
  state.rawHeaders.forEach(h => {
    const sample = state.rawData.map(r=>r[h]).filter(v=>v!=='' && v!==null && v!==undefined);
    if(sample.length===0) { state.colTypes[h]='string'; return; }
    
    const isNum = sample.every(v => typeof v === 'number');
    if(isNum) { state.colTypes[h] = 'numeric'; return; }
    
    const unique = new Set(sample).size;
    if(unique <= Math.min(25, sample.length * 0.4)) {
      state.colTypes[h] = 'categorical';
    } else {
      state.colTypes[h] = 'string';
    }
  });
}

function autoMap() {
  const numCols = state.rawHeaders.filter(h=>state.colTypes[h]==='numeric');
  const catCols = state.rawHeaders.filter(h=>state.colTypes[h]==='categorical');
  const strCols = state.rawHeaders.filter(h=>state.colTypes[h]==='string');

  state.mapping.primaryMetric = numCols[0] || state.rawHeaders[0];
  state.mapping.secondaryMetric = numCols[1] || '';
  state.mapping.cat1 = catCols[0] || state.rawHeaders[1] || '';
  state.mapping.cat2 = catCols[1] || state.rawHeaders[2] || '';
  state.mapping.nameCol = strCols[0] || state.rawHeaders[0] || '';
}

// ════════════════════════════════════════════════════════════════
// ④ UPLOAD UI LOGIC
// ════════════════════════════════════════════════════════════════
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('csvInput');
const browseBtn = document.getElementById('browseBtn');

dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', e => {
  e.preventDefault(); dropZone.classList.remove('dragover');
  if(e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
});
fileInput.addEventListener('change', e => {
  if(e.target.files.length) handleFile(e.target.files[0]);
});
browseBtn.addEventListener('click', () => fileInput.click());

document.getElementById('loadDemo').addEventListener('click', () => {
  // Generate fake data
  const cities = ['Mumbai','Delhi','Bangalore','Chennai','Hyderabad'];
  const cuisines = ['Indian','Chinese','Pizza','Fast Food','Desserts'];
  const data = Array.from({length:200}, (_,i)=>({
    ID: `R${1000+i}`,
    Restaurant: `Resto ${i}`,
    City: cities[i%cities.length],
    Cuisine: cuisines[Math.floor(Math.random()*cuisines.length)],
    Orders: Math.floor(Math.random()*2000)+100,
    Revenue: Math.floor(Math.random()*100000)+5000,
    Rating: parseFloat((Math.random()*2+3).toFixed(1))
  }));
  state.rawHeaders = ['ID','Restaurant','City','Cuisine','Orders','Revenue','Rating'];
  state.rawData = data;
  state.filename = 'demo_data.csv';
  processLoadedData();
});

function handleFile(file) {
  if(!file) return;
  state.filename = file.name;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const res = parseCSV(e.target.result);
      state.rawHeaders = res.headers;
      state.rawData = res.data;
      processLoadedData();
    } catch(err) {
      alert("Error parsing CSV: " + err.message);
    }
  };
  reader.readAsText(file);
}

// ════════════════════════════════════════════════════════════════
// ⑤ MAPPER MODAL
// ════════════════════════════════════════════════════════════════
function processLoadedData() {
  detectTypes();
  autoMap();
  
  document.getElementById('mapperFilename').textContent = `${state.filename} · ${state.rawData.length} rows detected`;
  document.getElementById('mapperRowCount').textContent = `${state.rawData.length} data rows ready`;
  
  // Render Preview
  const prev = document.getElementById('mapperPreview');
  let html = '<table><thead><tr>';
  state.rawHeaders.forEach(h => html += `<th>${h}<br/><span style="font-size:8px;opacity:0.5;text-transform:uppercase">${state.colTypes[h]}</span></th>`);
  html += '</tr></thead><tbody>';
  state.rawData.slice(0,4).forEach(r => {
    html += '<tr>';
    state.rawHeaders.forEach(h => html += `<td>${r[h]}</td>`);
    html += '</tr>';
  });
  html += '</tbody></table>';
  prev.innerHTML = html;

  // Render Selects
  const grid = document.getElementById('mapperGrid');
  grid.innerHTML = '';
  ROLES.forEach(role => {
    const card = document.createElement('div');
    card.className = 'map-card';
    const req = role.req ? '<span class="map-role required">* REQUIRED</span>' : '';
    let sel = `<select class="map-select" id="map-${role.id}"><option value="">-- Ignore --</option>`;
    state.rawHeaders.forEach(h => {
      const selAttr = state.mapping[role.id] === h ? 'selected' : '';
      sel += `<option value="${h}" ${selAttr}>${h} (${state.colTypes[h]})</option>`;
    });
    sel += `</select>`;
    card.innerHTML = `<span class="map-role">${role.label}</span>${req}${sel}`;
    grid.appendChild(card);
  });

  document.getElementById('mapperModal').classList.remove('hidden');
}

document.getElementById('mapperCancel').addEventListener('click', () => {
  document.getElementById('mapperModal').classList.add('hidden');
  state.rawData = [];
});

document.getElementById('buildDashboard').addEventListener('click', () => {
  // Save mapping
  ROLES.forEach(r => {
    state.mapping[r.id] = document.getElementById(`map-${r.id}`).value;
  });
  if(!state.mapping.primaryMetric) return alert("Primary Metric is required!");
  
  document.getElementById('mapperModal').classList.add('hidden');
  document.getElementById('uploadScreen').classList.add('hidden');
  document.getElementById('dashboardScreen').classList.remove('hidden');
  
  initDashboard();
});

// ════════════════════════════════════════════════════════════════
// ⑥ DASHBOARD BUILDER
// ════════════════════════════════════════════════════════════════
function initDashboard() {
  document.getElementById('sidebarFilename').textContent = state.filename;
  document.getElementById('infoRows').textContent = state.rawData.length.toLocaleString();
  document.getElementById('infoCols').textContent = state.rawHeaders.length;
  document.getElementById('infoTime').textContent = new Date().toLocaleTimeString();
  
  state.filteredData = [...state.rawData];
  buildFilters();
  refreshAll();
  
  // Setup clock
  setInterval(()=>{
    document.getElementById('topbarClock').textContent = new Date().toLocaleTimeString('en-IN',{hour12:false});
  },1000);
}

function buildFilters() {
  const bar = document.getElementById('filterBar');
  bar.innerHTML = '';
  state.filters = {};
  
  const addFilter = (col) => {
    if(!col) return;
    const vals = [...new Set(state.rawData.map(r=>r[col]))].filter(Boolean).sort();
    if(vals.length > 50) return; // Too many for a select
    
    state.filters[col] = 'all';
    
    const w = document.createElement('div');
    w.className = 'filter-item';
    const sel = document.createElement('select');
    sel.className = 'filter-select';
    sel.innerHTML = `<option value="all">${col}</option>` + vals.map(v=>`<option value="${v}">${v}</option>`).join('');
    
    sel.addEventListener('change', e => {
      state.filters[col] = e.target.value;
      applyFilters();
    });
    
    w.appendChild(sel);
    if(bar.children.length>0){
      const div = document.createElement('div'); div.className='filter-divider';
      bar.appendChild(div);
    }
    bar.appendChild(w);
  };

  addFilter(state.mapping.cat1);
  addFilter(state.mapping.cat2);
}

function applyFilters() {
  state.filteredData = state.rawData.filter(r => {
    for(let col in state.filters) {
      if(state.filters[col]!=='all' && String(r[col]) !== String(state.filters[col])) return false;
    }
    if(state.tableSearch) {
      const txt = state.tableSearch.toLowerCase();
      const match = Object.values(r).some(v=>String(v).toLowerCase().includes(txt));
      if(!match) return false;
    }
    return true;
  });
  
  document.getElementById('dataBadgeText').textContent = `${state.filteredData.length} rows`;
  refreshAll();
}

// ════════════════════════════════════════════════════════════════
// ⑦ CHART RENDERERS
// ════════════════════════════════════════════════════════════════
function refreshAll() {
  renderKPIs();
  renderOverviewCharts();
  renderChartsPage();
  renderDistribution();
  renderTable();
}

function getSum(data, col) { return data.reduce((sum, r)=>sum+(Number(r[col])||0), 0); }
function getAvg(data, col) { return data.length ? getSum(data,col)/data.length : 0; }
function getGrouped(data, grpCol, valCol, agg='sum') {
  const map = {};
  data.forEach(r => {
    const k = r[grpCol] || 'Unknown';
    if(!map[k]) map[k] = [];
    map[k].push(Number(r[valCol])||0);
  });
  const res = Object.keys(map).map(k => {
    const arr = map[k];
    const val = agg==='sum' ? arr.reduce((a,b)=>a+b,0) : arr.reduce((a,b)=>a+b,0)/arr.length;
    return { label: k, value: val };
  });
  return res.sort((a,b)=>b.value - a.value);
}

function fmt(v) {
  if(Math.abs(v)>=1e6) return (v/1e6).toFixed(2)+'M';
  if(Math.abs(v)>=1e3) return (v/1e3).toFixed(1)+'K';
  return Number.isInteger(v)?v:v.toFixed(2);
}

function renderKPIs() {
  const row = document.getElementById('kpiRow');
  row.innerHTML = '';
  
  const m1 = state.mapping.primaryMetric;
  const m2 = state.mapping.secondaryMetric;
  const numCols = state.rawHeaders.filter(h=>state.colTypes[h]==='numeric');
  
  const addKpi = (label, val, cIdx) => {
    const col = PALETTE[cIdx%PALETTE.length];
    const div = document.createElement('div');
    div.className = 'kpi-tile';
    div.style.setProperty('--ac', col);
    div.innerHTML = `
      <div class="kpi-title">${label}</div>
      <div class="kpi-primary">${fmt(val)}</div>
      <div class="kpi-chart-wrap"><canvas id="kpi-c-${cIdx}"></canvas></div>
    `;
    row.appendChild(div);
    
    // Sparkline
    const ctx = document.getElementById(`kpi-c-${cIdx}`).getContext('2d');
    const g = ctx.createLinearGradient(0,0,0,30);
    g.addColorStop(0, hex(col,0.3)); g.addColorStop(1, 'transparent');
    new Chart(ctx,{
      type:'line',
      data:{labels:Array(10).fill(''),datasets:[{data:Array.from({length:10},()=>Math.random()*10),borderColor:col,backgroundColor:g,fill:true,borderWidth:1.5,pointRadius:0,tension:0.3}]},
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{enabled:false}},scales:{x:{display:false},y:{display:false}}}
    });
  };

  addKpi(`Total ${m1}`, getSum(state.filteredData, m1), 0);
  if(m2) addKpi(`Total ${m2}`, getSum(state.filteredData, m2), 1);
  addKpi(`Avg ${m1}`, getAvg(state.filteredData, m1), 2);
  
  const m3 = numCols.find(c=>c!==m1 && c!==m2);
  if(m3) addKpi(`Total ${m3}`, getSum(state.filteredData, m3), 3);
  addKpi('Row Count', state.filteredData.length, 4);
}

function updateChart(id, type, labels, datasets, opts={}) {
  const canvas = document.getElementById(id);
  if(!canvas) return;
  if(state.charts[id]) state.charts[id].destroy();
  state.charts[id] = new Chart(canvas, {
    type, data: { labels, datasets },
    options: { responsive:true, maintainAspectRatio:false, ...opts }
  });
}

function renderOverviewCharts() {
  const { primaryMetric, secondaryMetric, cat1, cat2, nameCol } = state.mapping;
  const d = state.filteredData;

  // 1. Trend (Bar if < 50 items, else line)
  if(primaryMetric) {
    document.getElementById('mainChartSub').textContent = `Metric: ${primaryMetric}`;
    const sorted = [...d].sort((a,b)=>b[primaryMetric]-a[primaryMetric]).slice(0,50);
    const labels = sorted.map(r=>nameCol ? r[nameCol] : 'Row');
    const vals = sorted.map(r=>r[primaryMetric]);
    
    const ctx = document.getElementById('c-mainTrend').getContext('2d');
    const g = ctx.createLinearGradient(0,0,0,250); g.addColorStop(0,hex(PALETTE[0],0.2)); g.addColorStop(1,'transparent');
    updateChart('c-mainTrend', sorted.length<20?'bar':'line', labels, [{
      data: vals, borderColor: PALETTE[0], backgroundColor: sorted.length<20?PALETTE[0]:g, fill:true, tension:0.4, borderWidth:2, borderRadius:4
    }], { scales:{x:{grid:{display:false},ticks:{display:sorted.length<20}},y:{ticks:{callback:fmt}}} });
  }

  // 2. Donut 1 (cat1)
  if(cat1 && primaryMetric) {
    document.getElementById('donut1Title').textContent = `${cat1} Mix`;
    document.getElementById('donut1Sub').textContent = `Sum of ${primaryMetric}`;
    const grp = getGrouped(d, cat1, primaryMetric).slice(0,8);
    updateChart('c-donut1', 'doughnut', grp.map(g=>g.label), [{
      data: grp.map(g=>g.value), backgroundColor: PALETTE.map(c=>hex(c,0.8)), borderColor:'#1a2035', borderWidth:3
    }], { cutout:'75%' });
    
    document.getElementById('donut1Val').textContent = fmt(grp.reduce((a,b)=>a+b.value,0));
    const leg = document.getElementById('legend-donut1'); leg.innerHTML='';
    const tot = grp.reduce((a,b)=>a+b.value,0);
    grp.forEach((g,i)=>{
      leg.innerHTML+=`<div class="legend-row"><div class="legend-label"><div class="legend-swatch" style="background:${PALETTE[i]}"></div>${g.label}</div><span class="legend-pct">${((g.value/tot)*100).toFixed(1)}%</span></div>`;
    });
  }

  // 3. Bar 1 (Top 10)
  if(nameCol && primaryMetric) {
    const top = [...d].sort((a,b)=>b[primaryMetric]-a[primaryMetric]).slice(0,10);
    updateChart('c-bar1', 'bar', top.map(r=>r[nameCol]), [{
      data: top.map(r=>r[primaryMetric]), backgroundColor: PALETTE.slice(0,10).map(c=>hex(c,0.6)), borderColor: PALETTE.slice(0,10), borderWidth:1.5, borderRadius:4
    }], { indexAxis:'y', scales:{x:{ticks:{callback:fmt}},y:{grid:{display:false}}} });
  }

  // 4. Bar 2 (cat2)
  if(cat2 && primaryMetric) {
    document.getElementById('bar2Title').textContent = `${cat2} Breakdown`;
    const grp = getGrouped(d, cat2, primaryMetric).slice(0,12);
    updateChart('c-bar2', 'bar', grp.map(g=>g.label), [{
      data: grp.map(g=>g.value), backgroundColor: PALETTE[4]+'88', borderColor: PALETTE[4], borderWidth:1, borderRadius:4
    }], { scales:{x:{grid:{display:false}},y:{ticks:{callback:fmt}}} });
  }

  // 5. Scatter
  if(primaryMetric && secondaryMetric) {
    document.getElementById('scatter1Title').textContent = `${primaryMetric} vs ${secondaryMetric}`;
    const pts = d.map(r=>({x:r[primaryMetric], y:r[secondaryMetric], r:5}));
    updateChart('c-scatter1', 'bubble', [], [{
      data: pts, backgroundColor: hex(PALETTE[6],0.5), borderColor: PALETTE[6]
    }], { scales:{x:{title:{display:true,text:primaryMetric,color:'#424d6b'}},y:{title:{display:true,text:secondaryMetric,color:'#424d6b'}}} });
  }

  // 6. Donut 2
  if(cat2 && secondaryMetric) {
    document.getElementById('donut2Title').textContent = cat2;
    const grp = getGrouped(d, cat2, secondaryMetric).slice(0,6);
    updateChart('c-donut2', 'doughnut', grp.map(g=>g.label), [{
      data: grp.map(g=>g.value), backgroundColor: PALETTE.slice(2).map(c=>hex(c,0.8)), borderColor:'#1a2035', borderWidth:2
    }], { cutout:'70%' });
    document.getElementById('donut2Val').textContent = fmt(grp.reduce((a,b)=>a+b.value,0));
  }

  // 7. Hist
  if(primaryMetric) {
    const vals = d.map(r=>Number(r[primaryMetric])).filter(v=>!isNaN(v));
    if(vals.length) {
      const min=Math.min(...vals), max=Math.max(...vals);
      const bins=10, step=(max-min)/bins;
      const hist=Array(bins).fill(0);
      vals.forEach(v=>{ const i=Math.min(bins-1, Math.floor((v-min)/step)); hist[i]++; });
      const labels = hist.map((_,i)=>fmt(min+i*step)+'-'+fmt(min+(i+1)*step));
      updateChart('c-hist1', 'bar', labels, [{
        data: hist, backgroundColor: PALETTE[1]+'88', borderColor: PALETTE[1], borderWidth:1, borderRadius:2, borderSkipped:false
      }], { scales:{x:{grid:{display:false},ticks:{maxRotation:45,minRotation:45}}} });
    }
  }
}

function renderChartsPage() {
  const { primaryMetric, secondaryMetric, cat1, cat2 } = state.mapping;
  const d = state.filteredData;
  if(!d.length || !cat1 || !primaryMetric) return;

  // Stacked
  if(cat1 && cat2) {
    const labels = [...new Set(d.map(r=>r[cat1]))].slice(0,8);
    const subcats = [...new Set(d.map(r=>r[cat2]))].slice(0,5);
    const datasets = subcats.map((sc,i) => {
      const data = labels.map(l => {
        return d.filter(r=>r[cat1]===l && r[cat2]===sc).reduce((s,r)=>s+(Number(r[primaryMetric])||0),0);
      });
      return { label:sc, data, backgroundColor: hex(PALETTE[i],0.7), stack:'s' };
    });
    updateChart('c-stacked1','bar',labels,datasets,{plugins:{legend:{display:true,labels:{color:'#7c8db5'}}},scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true}}});
  }

  // Polar Area
  const grp = getGrouped(d, cat1, primaryMetric).slice(0,7);
  updateChart('c-polar1','polarArea',grp.map(g=>g.label),[{data:grp.map(g=>g.value),backgroundColor:PALETTE.map(c=>hex(c,0.6)),borderColor:PALETTE}]);

  // Pie
  updateChart('c-pie1','pie',grp.map(g=>g.label),[{data:grp.map(g=>g.value),backgroundColor:PALETTE.map(c=>hex(c,0.8)),borderColor:'#1a2035'}]);
  
  // Radar
  if(secondaryMetric) {
    const grp2 = getGrouped(d, cat1, secondaryMetric).slice(0,7);
    updateChart('c-radar1','radar',grp.map(g=>g.label),[
      {label:primaryMetric, data:grp.map(g=>g.value), borderColor:PALETTE[0], backgroundColor:hex(PALETTE[0],0.2)},
      {label:secondaryMetric, data:grp2.map(g=>g.value), borderColor:PALETTE[2], backgroundColor:hex(PALETTE[2],0.2)}
    ],{plugins:{legend:{display:true,labels:{color:'#7c8db5'}}},scales:{r:{grid:{color:'rgba(255,255,255,0.1)'},ticks:{display:false}}}});
  }
}

function renderDistribution() {
  const grid = document.getElementById('distGrid');
  grid.innerHTML = '';
  const numCols = state.rawHeaders.filter(h=>state.colTypes[h]==='numeric');
  
  numCols.forEach((col, idx) => {
    const div = document.createElement('div');
    div.className = 'panel';
    div.innerHTML = `<div class="panel-head"><h3 class="panel-title">${col}</h3></div><div class="chart-body"><canvas id="dist-c-${idx}"></canvas></div>`;
    grid.appendChild(div);
    
    const vals = state.filteredData.map(r=>Number(r[col])).filter(v=>!isNaN(v));
    if(vals.length) {
      const min=Math.min(...vals), max=Math.max(...vals);
      const bins=15, step=(max-min)/bins;
      const hist=Array(bins).fill(0);
      vals.forEach(v=>{ const i=Math.min(bins-1, Math.floor((v-min)/step)); hist[i]++; });
      const labels = hist.map((_,i)=>fmt(min+i*step));
      const color = PALETTE[idx%PALETTE.length];
      
      updateChart(`dist-c-${idx}`, 'bar', labels, [{
        data: hist, backgroundColor: hex(color,0.7), borderColor: color, borderWidth:1, borderRadius:2
      }], { scales:{x:{grid:{display:false}},y:{display:false}} });
    }
  });
}

// ════════════════════════════════════════════════════════════════
// ⑧ TABLE RENDERER
// ════════════════════════════════════════════════════════════════
function renderTable() {
  document.getElementById('tblCount').textContent = state.filteredData.length;
  
  const head = document.getElementById('tblHead');
  head.innerHTML = '<tr>' + state.rawHeaders.map(h => `<th class="${state.colTypes[h]==='numeric'?'num':''}">${h}</th>`).join('') + '</tr>';
  
  const body = document.getElementById('tblBody');
  body.innerHTML = '';
  
  const pageSize = 50;
  const start = (state.tablePage - 1) * pageSize;
  const pageData = state.filteredData.slice(start, start + pageSize);
  
  pageData.forEach(r => {
    const tr = document.createElement('tr');
    state.rawHeaders.forEach(h => {
      const td = document.createElement('td');
      if(state.colTypes[h]==='numeric') td.className = 'num';
      td.textContent = (state.colTypes[h]==='numeric' && typeof r[h]==='number') ? r[h].toLocaleString() : r[h];
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
  
  renderPagination(state.filteredData.length, pageSize);
}

function renderPagination(total, pageSize) {
  const pages = Math.ceil(total / pageSize);
  const wrap = document.getElementById('tblPagination');
  wrap.innerHTML = `<span>Page ${state.tablePage} of ${pages} (${total} items)</span>`;
  
  const btns = document.createElement('div');
  btns.className = 'page-btns';
  
  const p = document.createElement('button'); p.className='page-btn'; p.textContent='Prev'; p.disabled = state.tablePage===1;
  p.onclick = () => { state.tablePage--; renderTable(); };
  
  const n = document.createElement('button'); n.className='page-btn'; n.textContent='Next'; n.disabled = state.tablePage===pages;
  n.onclick = () => { state.tablePage++; renderTable(); };
  
  btns.appendChild(p); btns.appendChild(n);
  wrap.appendChild(btns);
}

document.getElementById('tableSearch').addEventListener('input', e => {
  state.tableSearch = e.target.value;
  state.tablePage = 1;
  applyFilters();
});

// ════════════════════════════════════════════════════════════════
// ⑨ APP SHELL EVENTS
// ════════════════════════════════════════════════════════════════
document.querySelectorAll('.nav-link').forEach(n => {
  n.addEventListener('click', () => {
    document.querySelectorAll('.nav-link').forEach(x=>x.classList.remove('active'));
    document.querySelectorAll('.page').forEach(x=>x.classList.remove('active'));
    n.classList.add('active');
    document.getElementById('page-'+n.dataset.page).classList.add('active');
    document.getElementById('breadcrumbPage').textContent = n.querySelector('span').textContent;
  });
});

document.getElementById('reuploadBtn').addEventListener('click', () => {
  document.getElementById('dashboardScreen').classList.add('hidden');
  document.getElementById('uploadScreen').classList.remove('hidden');
  fileInput.value = '';
});

// Export CSV
document.getElementById('exportCsvBtn').addEventListener('click', exportData);
document.getElementById('exportDashBtn').addEventListener('click', exportData);

function exportData() {
  if(!state.filteredData.length) return;
  const lines = [state.rawHeaders.join(',')];
  state.filteredData.forEach(r => {
    lines.push(state.rawHeaders.map(h => `"${r[h]}"`).join(','));
  });
  const blob = new Blob([lines.join('\n')], {type:'text/csv'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `export_${state.filename}`;
  a.click();
}
