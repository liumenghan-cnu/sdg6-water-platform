// =============================================================
//  SDG6「守护校园饮用水」项目式学习平台（升级版）
//  纯前端实现，数据存于浏览器 localStorage。
//  功能：8 课时 + 进度地图 + 学习支架 + 数据处理工具 + 过程性评价 + 数据导入导出
// =============================================================

const STORAGE_KEY = 'sdg6_water_platform_v2';
const NAME_KEY = 'sdg6_water_last_name';

// 分类色（固定顺序，来自 dataviz 参考调色板 light 模式）
const SERIES_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const INK = '#191919';
const MUTED_INK = '#666666';
const GRID = '#e7e7e7';
const BASELINE = '#c2c2c2';

// ---------- 数据层 ----------
function emptySurvey() {
  return { question: '', options: [], counts: [], responses: [] };
}

// 兼容旧数据：补齐缺失字段
function normalize(d) {
  d = d || {};
  if (!Array.isArray(d.submissions)) d.submissions = [];
  if (!Array.isArray(d.evaluations)) d.evaluations = [];
  if (!d.progress || typeof d.progress !== 'object') d.progress = {};
  if (!d.surveyData || !Array.isArray(d.surveyData.options)) d.surveyData = emptySurvey();
  if (d.nextId == null) d.nextId = 1;
  if (!Array.isArray(d.lessons) || !d.lessons.length) d.lessons = JSON.parse(JSON.stringify(SDG6_DEFAULT.lessons));
  d.lessons.forEach((l) => { if (!l.scaffold) l.scaffold = { steps: [], faq: [], tips: [] }; });
  return d;
}

let DB = load();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { /* 数据损坏则重建 */ }
  const seed = normalize(JSON.parse(JSON.stringify(SDG6_DEFAULT)));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  return seed;
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(DB));
}

function resetData() {
  localStorage.removeItem(STORAGE_KEY);
  DB = load();
  renderAll();
}

// ---------- 角色与状态 ----------
let role = 'student';
let teacherTab = 'tasks';
let openLessonId = null;
let editLessonId = null;
let chartType = 'bar';      // 数据工具当前图表类型
let toolDraft = null;       // 数据工具编辑中的副本

// ---------- DOM ----------
const $ = (sel) => document.querySelector(sel);

// ---------- 工具 ----------
function nowStr() {
  return new Date().toLocaleString('zh-CN', { hour12: false });
}
function dateStamp() {
  const d = new Date();
  return '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
}
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
function lessonById(id) {
  return DB.lessons.find((l) => l.id === id);
}
function subsByLesson(id) {
  return DB.submissions.filter((s) => s.lessonId === id).sort((a, b) => b.id - a.id);
}
function isDone(id) { return !!DB.progress[id]; }
function currentLessonId() {
  const l = DB.lessons.find((x) => !DB.progress[x.id]);
  return l ? l.id : null;
}
function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text; document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); alert('已复制到剪贴板'); }
  catch (e) { alert('复制失败，请手动复制：\n\n' + text); }
  document.body.removeChild(ta);
}

// ---------- 渲染入口 ----------
function renderAll() {
  renderStudent();
  renderTeacher();
}

// =============================================================
//  学生端
// =============================================================
function renderProgressMap() {
  const cur = currentLessonId();
  const doneCount = DB.lessons.filter((l) => isDone(l.id)).length;
  const map = $('#progress-map');
  map.innerHTML = `
    <h3>📌 项目进度（已完成 ${doneCount} / ${DB.lessons.length}）</h3>
    <div class="pm-track">
      ${DB.lessons.map((l) => {
        const done = isDone(l.id);
        const state = done ? 'done' : (l.id === cur ? 'current' : 'todo');
        const label = done ? '已完成' : (l.id === cur ? '进行中' : '待完成');
        return `<div class="pm-step ${state}" data-lesson="${l.id}" title="点击查看第 ${l.id} 课时">
          <div class="pm-node">${done ? '✓' : l.id}</div>
          <div class="pm-label">${escapeHtml(l.title)}</div>
          <div class="pm-state">${label}</div>
        </div>`;
      }).join('')}
    </div>
    <div class="hint" style="margin-top:10px;">提示：完成一个课时的任务后，可在对应卡片上「标记完成」。进度仅保存在本设备。</div>`;
}

function renderStudent() {
  renderProgressMap();
  const grid = $('#student-lesson-grid');
  grid.innerHTML = DB.lessons.map((l) => {
    const done = isDone(l.id);
    return `
    <div class="lesson-card ${done ? 'done' : ''}" data-lesson="${l.id}">
      ${done ? '<span class="done-badge">已完成</span>' : ''}
      <span class="num">${l.id}</span>
      <h3>${escapeHtml(l.title)}</h3>
      <p>${escapeHtml(l.goal)}</p>
      <div class="card-foot">
        <span class="tag">查看任务 →</span>
        <button class="toggle-done ${done ? 'is-done' : ''}" data-toggle-done="${l.id}">${done ? '✓ 已完成' : '标记完成'}</button>
      </div>
    </div>`;
  }).join('');
}

function renderScaffold(l) {
  const s = l.scaffold || { steps: [], faq: [], tips: [] };
  if (!s.steps.length && !s.faq.length && !s.tips.length) return '';
  return `
    <h3>💡 学习小助手</h3>
    <div class="scaffold">
      ${s.steps.length ? `<div class="scaffold-block"><h4>📋 操作步骤</h4><ol>${s.steps.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ol></div>` : ''}
      ${s.faq.length ? `<div class="scaffold-block"><h4>❓ 常见问题</h4>${s.faq.map((f) => `<div class="q">Q：${escapeHtml(f.q)}</div><div class="a">A：${escapeHtml(f.a)}</div>`).join('')}</div>` : ''}
      ${s.tips.length ? `<div class="scaffold-block"><h4>💭 思考提示</h4><ul>${s.tips.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul></div>` : ''}
    </div>`;
}

function renderResourcesList(l) {
  return `<ul class="res-list">
    ${l.resources.map((r) => `
      <li>
        ${r.url ? `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener">${escapeHtml(r.name)}</a>` : `<b>${escapeHtml(r.name)}</b> <span class="no-url-tag">（课堂资源）</span>`}
        <div class="desc">${escapeHtml(r.desc)}</div>
      </li>`).join('')}
  </ul>`;
}

function openLesson(id) {
  openLessonId = id;
  const l = lessonById(id);
  if (!l) return;
  const subs = subsByLesson(id);
  const modal = $('#lesson-modal');
  $('#modal-body').innerHTML = `
    <div class="lesson-detail">
      <span class="num-big">${l.id}</span>
      <h2>${escapeHtml(l.title)}</h2>

      <h3>🎯 学习目标</h3>
      <div class="goal-box"><p>${escapeHtml(l.goal)}</p></div>

      <h3>📝 本课任务</h3>
      <div class="task-box"><p>${escapeHtml(l.task)}</p></div>
      ${id === 5 ? `<div class="edit-actions"><button class="btn btn-primary" data-open-tool>📊 打开数据处理与可视化工具</button></div>` : ''}

      ${renderScaffold(l)}

      <h3>📚 学习资源</h3>
      ${renderResourcesList(l)}

      <h3>✍️ ${escapeHtml(l.submitLabel)}</h3>
      <form class="submit-form" id="submit-form">
        <label>你的姓名 / 小组名</label>
        <input type="text" id="submit-name" required value="${escapeHtml(localStorage.getItem(NAME_KEY) || '')}">
        <label>成果内容</label>
        <textarea id="submit-content" required placeholder="${escapeHtml(l.submitHint)}"></textarea>
        <label>成果链接（可选）</label>
        <input type="text" id="submit-link" placeholder="https://... 或 文件说明">
        <div class="edit-actions">
          <button type="submit" class="btn btn-primary">提交成果</button>
        </div>
      </form>

      <h3>🌟 成果展示墙（${subs.length}）</h3>
      ${subs.length ? subs.map((s) => `
        <div class="wall-item">
          <div class="meta"><span class="who">${escapeHtml(s.student)}</span><span class="when">${escapeHtml(s.time)}</span></div>
          <div class="content">${escapeHtml(s.content)}</div>
          ${s.link ? `<a class="link" href="${escapeHtml(s.link)}" target="_blank" rel="noopener">查看链接 →</a>` : ''}
          ${s.score ? `<div class="score">${'★'.repeat(s.score)}${'☆'.repeat(5 - s.score)} 教师评分</div>` : ''}
          ${s.comment ? `<div class="comment">教师评语：${escapeHtml(s.comment)}</div>` : ''}
        </div>`).join('') : `<div class="empty">还没有同学提交，快来成为第一个吧！</div>`}
    </div>
  `;
  modal.classList.remove('hidden');

  $('#submit-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#submit-name').value.trim();
    const content = $('#submit-content').value.trim();
    const link = $('#submit-link').value.trim();
    if (!name || !content) return;
    localStorage.setItem(NAME_KEY, name);
    DB.submissions.push({
      id: DB.nextId++, lessonId: id, student: name,
      content, link, time: nowStr(), score: null, comment: ''
    });
    save();
    openLesson(id);
  });
}

// =============================================================
//  数据处理与可视化工具（第 5 课时）
// =============================================================
function openDataTool() {
  toolDraft = JSON.parse(JSON.stringify(DB.surveyData || emptySurvey()));
  if (!Array.isArray(toolDraft.options) || !Array.isArray(toolDraft.counts)) toolDraft = emptySurvey();
  if (!toolDraft.options.length) { toolDraft.options = ['', '']; toolDraft.counts = [0, 0]; }
  if (!Array.isArray(toolDraft.responses)) toolDraft.responses = [];
  while (toolDraft.counts.length < toolDraft.options.length) toolDraft.counts.push(0);
  chartType = 'bar';
  renderDataTool();
  $('#data-tool-modal').classList.remove('hidden');
}

function optionRow(i, text, count) {
  return `<div class="dt-option-row" data-opt="${i}">
    <span class="opt-swatch" style="background:${SERIES_COLORS[i % 8]}"></span>
    <input type="text" class="opt-text" value="${escapeHtml(text)}" placeholder="选项 ${i + 1}">
    <input type="number" min="0" class="opt-count" value="${count}">
    <button type="button" class="btn btn-ghost btn-sm" data-opt-plus="${i}">＋1</button>
    <button type="button" class="btn btn-danger btn-sm" data-opt-del="${i}">删除</button>
  </div>`;
}

function renderDataTool() {
  const d = toolDraft;
  const total = d.counts.reduce((a, b) => a + (Number(b) || 0), 0);
  $('#data-tool-body').innerHTML = `
    <div class="dt-head"><h2>📊 数据处理与可视化工具</h2></div>

    <div class="dt-section">
      <h4>① 调查问题</h4>
      <div class="dt-question"><input type="text" id="dt-question" placeholder="例如：你每天在学校喝几次水？" value="${escapeHtml(d.question)}"></div>
    </div>

    <div class="dt-section">
      <h4>② 设置选项（2~8 个）</h4>
      <div id="dt-options">${d.options.map((o, i) => optionRow(i, o, d.counts[i] || 0)).join('')}</div>
      <button class="btn btn-outline btn-sm" data-dt-add-option>＋ 添加选项</button>
    </div>

    <div class="dt-section">
      <h4>③ 录入 / 导入数据</h4>
      <p class="hint">方式一：在每个选项后填写人数，或点击「＋1」逐条记录；方式二：在下方粘贴逐条答案（每行一个答案，如 A / B / 选项文字）后点「导入」。</p>
      <div class="dt-import">
        <textarea id="dt-import-text" placeholder="每行一个答案，例如：&#10;A&#10;B&#10;A&#10;2~3次"></textarea>
        <div class="edit-actions"><button class="btn btn-ghost btn-sm" data-dt-import>导入逐条数据</button></div>
      </div>
    </div>

    <div class="dt-section">
      <h4>④ 统计结果</h4>
      <table class="dt-table">
        <thead><tr><th>选项</th><th>人数</th><th>占比</th></tr></thead>
        <tbody>
          ${d.options.map((o, i) => `<tr><td>${escapeHtml(o) || '（未命名）'}</td><td class="num">${d.counts[i] || 0}</td><td class="num">${total ? ((d.counts[i] || 0) / total * 100).toFixed(1) + '%' : '—'}</td></tr>`).join('')}
          <tr><th>合计</th><th class="num">${total}</th><th class="num">${total ? '100%' : '—'}</th></tr>
        </tbody>
      </table>
      <div class="dt-total">共 ${total} 份数据</div>
    </div>

    <div class="dt-section">
      <h4>⑤ 图表</h4>
      <div class="chart-switch">
        <button class="btn btn-ghost ${chartType === 'bar' ? 'active' : ''}" data-dt-chart="bar">柱状图</button>
        <button class="btn btn-ghost ${chartType === 'pie' ? 'active' : ''}" data-dt-chart="pie">饼图</button>
      </div>
      <div class="chart-wrap"><canvas id="dt-canvas" width="600" height="360"></canvas></div>
    </div>

    <div class="dt-section">
      <h4>⑥ 图表阅读提示（先自己想一想，再写结论）</h4>
      <ul class="dt-analyze">
        <li>· 哪个选项人数最多？最少的呢？相差多少？</li>
        <li>· 换成饼图看，哪个选项占比最大？大约占几成？</li>
        <li>· 结合你观察到的校园现象，猜一猜为什么会出现这个结果？</li>
        <li>· 根据这些数据，你想提出什么建议？</li>
      </ul>
    </div>

    <div class="dt-actions">
      <button class="btn btn-primary" data-dt-save>💾 保存</button>
      <button class="btn btn-outline" data-dt-copy>📋 复制统计结果</button>
      <button class="btn btn-outline" data-dt-download>⬇ 导出统计结果(JSON)</button>
      <button class="btn btn-ghost" data-close>关闭</button>
    </div>
    <div class="dt-save-hint">提示：数据保存在本浏览器本地，不代表多人在线同步；请先「保存」再关闭，未保存的修改会丢失；建议导出备份。</div>
  `;
  drawChart();
}

// ---------- 图表绘制 ----------
function drawChart() {
  const canvas = document.getElementById('dt-canvas');
  if (!canvas || !toolDraft) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const W = 600, H = 360;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = W + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (chartType === 'pie') drawPie(ctx, W, H);
  else drawBar(ctx, W, H);
}

function niceMax(v) {
  if (v <= 5) return 5;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

function topRoundRect(ctx, x, y, w, h, r) {
  if (h <= 0 || w <= 0) return;
  r = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const chars = String(text).split('');
  let line = '';
  const lines = [];
  for (const ch of chars) {
    if (ctx.measureText(line + ch).width > maxWidth) { lines.push(line); line = ch; }
    else line += ch;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 2);
  shown.forEach((ln, i) => ctx.fillText(ln, cx, y + i * lineHeight));
  if (lines.length > 2) ctx.fillText(shown[1].slice(0, -1) + '…', cx, y + 2 * lineHeight);
}

function inkOnColor(hex) {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#0b0b0b' : '#ffffff';
}

function drawBar(ctx, W, H) {
  const d = toolDraft;
  const opts = d.options;
  const counts = opts.map((o, i) => Number(d.counts[i]) || 0);
  const total = counts.reduce((a, b) => a + b, 0);
  const padL = 56, padR = 20, padT = 26, padB = 64;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const yMax = niceMax(Math.max(1, ...counts));

  ctx.fillStyle = INK; ctx.font = '600 14px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(d.question || '统计结果', W / 2, 18);

  const ticks = 5;
  for (let i = 0; i <= ticks; i++) {
    const v = yMax * i / ticks;
    const y = padT + plotH - plotH * i / ticks;
    ctx.strokeStyle = GRID; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
    ctx.fillStyle = MUTED_INK; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(v)), padL - 8, y + 4);
  }
  ctx.strokeStyle = BASELINE; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(padL, padT + plotH); ctx.lineTo(W - padR, padT + plotH); ctx.stroke();

  if (total === 0) {
    ctx.fillStyle = MUTED_INK; ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('暂无数据，请先录入', padL + plotW / 2, padT + plotH / 2);
    return;
  }

  const n = opts.length;
  const slot = plotW / n;
  const barW = Math.min(24, slot * 0.5);
  opts.forEach((o, i) => {
    const v = counts[i];
    const h = v / yMax * plotH;
    const x = padL + slot * i + (slot - barW) / 2;
    const y = padT + plotH - h;
    ctx.fillStyle = SERIES_COLORS[i % 8];
    topRoundRect(ctx, x, y, barW, h, 4);
    ctx.fill();
    if (v > 0) {
      ctx.fillStyle = INK; ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(v), padL + slot * i + slot / 2, y - 6);
    }
    ctx.fillStyle = MUTED_INK; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
    wrapText(ctx, o || '选项' + (i + 1), padL + slot * i + slot / 2, padT + plotH + 16, slot - 8, 15);
  });

  ctx.fillStyle = MUTED_INK; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('共 ' + total + ' 份数据', W - padR, H - 8);
}

function drawPie(ctx, W, H) {
  const d = toolDraft;
  const opts = d.options;
  const counts = opts.map((o, i) => Number(d.counts[i]) || 0);
  const total = counts.reduce((a, b) => a + b, 0);

  ctx.fillStyle = INK; ctx.font = '600 14px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(d.question || '统计结果', W / 2, 18);

  const cx = W * 0.37, cy = H * 0.55, R = Math.min(W * 0.28, H * 0.42);
  if (total === 0) {
    ctx.fillStyle = MUTED_INK; ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('暂无数据，请先录入', cx, cy);
  } else {
    let angle = -Math.PI / 2;
    opts.forEach((o, i) => {
      const v = counts[i];
      if (v <= 0) return;
      const sweep = v / total * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, angle, angle + sweep);
      ctx.closePath();
      ctx.fillStyle = SERIES_COLORS[i % 8];
      ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      const mid = angle + sweep / 2;
      if (v / total >= 0.05) {
        ctx.fillStyle = inkOnColor(SERIES_COLORS[i % 8]);
        ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText((v / total * 100).toFixed(0) + '%', cx + Math.cos(mid) * R * 0.62, cy + Math.sin(mid) * R * 0.62 + 4);
      }
      angle += sweep;
    });
  }

  const lx = W * 0.66, ly0 = 60;
  ctx.textAlign = 'left';
  opts.forEach((o, i) => {
    const y = ly0 + i * 26;
    ctx.fillStyle = SERIES_COLORS[i % 8];
    ctx.fillRect(lx, y - 9, 12, 12);
    ctx.fillStyle = INK; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText((o || '选项' + (i + 1)) + '（' + (counts[i] || 0) + '）', lx + 18, y);
  });
  ctx.fillStyle = MUTED_INK; ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('共 ' + total + ' 份数据', lx, ly0 + opts.length * 26 + 14);
}

// ---------- 数据工具操作 ----------
function importToolData() {
  const text = $('#dt-import-text').value;
  const lines = text.split(/\n/).map((s) => s.trim()).filter(Boolean);
  let imported = 0;
  lines.forEach((line) => {
    let idx = -1;
    const letter = line.replace(/[.、)\s]/g, '').toUpperCase();
    if (/^[A-H]$/.test(letter)) idx = letter.charCodeAt(0) - 65;
    else idx = toolDraft.options.findIndex((o) => o === line);
    if (idx >= 0 && idx < toolDraft.options.length) {
      toolDraft.counts[idx] = (toolDraft.counts[idx] || 0) + 1;
      toolDraft.responses.push(line);
      imported++;
    }
  });
  renderDataTool();
  alert('已导入 ' + imported + ' 条数据（无法匹配的行已忽略）。');
}

function copyToolStats() {
  const d = toolDraft;
  const total = d.counts.reduce((a, b) => a + (Number(b) || 0), 0);
  const lines = ['调查问题：' + (d.question || '（未填写）'), '共 ' + total + ' 份数据'];
  d.options.forEach((o, i) => {
    lines.push((o || '选项' + (i + 1)) + '：' + (d.counts[i] || 0) + ' 人（' + (total ? ((d.counts[i] || 0) / total * 100).toFixed(1) : '0.0') + '%）');
  });
  const text = lines.join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => alert('已复制到剪贴板')).catch(() => fallbackCopy(text));
  } else fallbackCopy(text);
}

function downloadToolStats() {
  const d = toolDraft;
  const total = d.counts.reduce((a, b) => a + (Number(b) || 0), 0);
  downloadJSON({ question: d.question, options: d.options, counts: d.counts, total, exportedAt: nowStr() }, '统计结果-' + dateStamp() + '.json');
}

// =============================================================
//  教师端
// =============================================================
function renderTeacher() {
  if (role !== 'teacher') return;
  document.querySelectorAll('.teacher-tabs .tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === teacherTab);
  });
  const panel = $('#teacher-panel');
  if (teacherTab === 'tasks') renderTasks(panel);
  else if (teacherTab === 'resources') renderResources(panel);
  else if (teacherTab === 'submissions') renderSubmissions(panel);
  else if (teacherTab === 'eval') renderEval(panel);
  else if (teacherTab === 'data') renderBackup(panel);
}

function renderTasks(panel) {
  panel.innerHTML = `
    <div class="panel-head">管理 8 个课时的任务说明（学生端将实时看到修改）</div>
    ${DB.lessons.map((l) => `
      <div class="task-edit-card">
        <div class="info">
          <h4>第 ${l.id} 课时 · ${escapeHtml(l.title)}</h4>
          <p>${escapeHtml(l.submitLabel)}</p>
        </div>
        <button class="btn btn-ghost" data-edit="${l.id}">编辑</button>
      </div>`).join('')}
  `;
}

function renderResources(panel) {
  panel.innerHTML = `
    <div class="panel-head">为每个课时添加 / 编辑 / 删除学习资源（链接为空的资源可在「编辑」中补充）</div>
    ${DB.lessons.map((l) => `
      <div class="res-block">
        <h4>第 ${l.id} 课时 · ${escapeHtml(l.title)}</h4>
        ${l.resources.map((r, i) => `
          <div class="res-item">
            <div class="txt">
              <b>${escapeHtml(r.name)}</b>
              <div class="desc">${escapeHtml(r.desc)}</div>
              ${!r.url ? '<span class="no-url">（未填链接）</span>' : ''}
            </div>
            ${r.url ? `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener">链接</a>` : ''}
            <button class="btn btn-ghost btn-sm" data-edit-res="${l.id}:${i}">编辑</button>
            <button class="btn btn-danger btn-sm" data-del-res="${l.id}:${i}">删除</button>
          </div>`).join('')}
        <form class="res-form" data-add-res="${l.id}">
          <input type="text" placeholder="资源名称" required>
          <input type="text" placeholder="链接（可选）">
          <input type="text" placeholder="说明（可选）">
          <button type="submit" class="btn btn-primary">＋ 添加</button>
        </form>
      </div>`).join('')}
  `;
}

function renderSubmissions(panel) {
  const total = DB.submissions.length;
  const graded = DB.submissions.filter((s) => s.score != null).length;
  panel.innerHTML = `
    <div class="panel-head">汇集全部学生的项目成果，进行评分与点评</div>
    <div class="stat-cards">
      <div class="stat-card"><div class="n">${total}</div><div class="l">成果总数</div></div>
      <div class="stat-card"><div class="n">${graded}</div><div class="l">已评分</div></div>
      <div class="stat-card"><div class="n">${DB.lessons.length}</div><div class="l">课时数</div></div>
    </div>
    ${total ? '' : `<div class="empty">暂无学生成果，请切换「学生端」提交。</div>`}
    ${DB.lessons.map((l) => {
      const subs = subsByLesson(l.id);
      if (!subs.length) return '';
      return `
        <div class="sub-group">
          <h4>第 ${l.id} 课时 · ${escapeHtml(l.title)}（${subs.length} 份）</h4>
          ${subs.map((s) => `
            <div class="sub-card" data-sub="${s.id}">
              <div class="meta">
                <span class="who">${escapeHtml(s.student)}</span>
                <span class="when">${escapeHtml(s.time)}</span>
              </div>
              <div class="content">${escapeHtml(s.content)}</div>
              ${s.link ? `<a class="link" href="${escapeHtml(s.link)}" target="_blank" rel="noopener">查看链接 →</a>` : ''}
              <div class="sub-eval">
                <label>评分</label>
                <select data-score="${s.id}">
                  <option value="" ${s.score == null ? 'selected' : ''}>未评</option>
                  ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${s.score === n ? 'selected' : ''}>${'★'.repeat(n)}</option>`).join('')}
                </select>
                <textarea data-comment="${s.id}" placeholder="写评语…">${escapeHtml(s.comment || '')}</textarea>
                <button class="btn btn-primary" data-save-eval="${s.id}">保存</button>
                <button class="btn btn-danger" data-del-sub="${s.id}">删除</button>
              </div>
            </div>`).join('')}
        </div>`;
    }).join('')}
  `;
}

function renderEval(panel) {
  panel.innerHTML = `
    <div class="panel-head">按 6 个维度记录对学生的过程性评价</div>
    ${EVAL_DIMENSIONS.map((dim) => {
      const items = DB.evaluations.filter((e) => e.dimensionId === dim.id);
      return `
      <div class="eval-dim">
        <div class="dim-head">
          <h4>🏅 ${dim.name}</h4>
          <span class="dim-hint">建议对应第 ${dim.lessonId} 课时 · ${dim.hint}</span>
        </div>
        ${items.map((e) => `
          <div class="eval-item">
            <span class="who">${escapeHtml(e.student)}</span>
            <span class="level ${e.level === '待提高' ? 'lv-wait' : e.level === '优秀' ? 'lv-good' : ''}">${e.level}</span>
            <span class="fb">${escapeHtml(e.feedback || '')}</span>
            <span class="when">${escapeHtml(e.time)}</span>
            <button class="btn btn-danger btn-sm" data-del-eval="${e.id}">删除</button>
          </div>`).join('')}
        <form class="eval-form" data-eval-dim="${dim.id}">
          <input type="text" placeholder="学生 / 小组名" required>
          <select>${EVAL_LEVELS.map((lv) => `<option>${lv}</option>`).join('')}</select>
          <textarea placeholder="反馈（可选）"></textarea>
          <button type="submit" class="btn btn-primary btn-sm">＋ 添加</button>
        </form>
      </div>`;
    }).join('')}
  `;
}

function renderBackup(panel) {
  const total = DB.submissions.length;
  const evals = DB.evaluations.length;
  panel.innerHTML = `
    <div class="panel-head">导出 / 导入学生成果与教师评价（便于跨设备汇总）</div>
    <div class="backup-card">
      <h4>⬇ 导出数据</h4>
      <p>将本平台的课程内容、学生成果（${total} 份）、过程性评价（${evals} 条）、进度与数据处理结果打包为一个 JSON 文件下载。</p>
      <div class="backup-actions"><button class="btn btn-primary" data-export>导出 JSON 文件</button></div>
    </div>
    <div class="backup-card">
      <h4>⬆ 导入数据</h4>
      <p>选择之前导出的 JSON 文件，将其中的学生成果与教师评价合并到当前设备（按编号去重，不覆盖本机已有的课程编辑）。</p>
      <div class="backup-actions"><button class="btn btn-outline" data-import>选择文件导入</button></div>
      <div id="import-result"></div>
    </div>
    <div class="data-note">⚠️ 说明：本平台数据保存在浏览器本地存储（localStorage），仅限当前设备使用，<b>不代表多人在线实时同步</b>。如需汇总多台设备的数据，请使用上面的「导出 / 导入」功能。</div>
  `;
}

function exportData() {
  downloadJSON({
    app: 'sdg6-water-platform',
    version: 2,
    exportedAt: nowStr(),
    lessons: DB.lessons,
    submissions: DB.submissions,
    evaluations: DB.evaluations,
    progress: DB.progress,
    surveyData: DB.surveyData,
    nextId: DB.nextId
  }, '守护校园饮用水-项目数据-' + dateStamp() + '.json');
}

function importData(data) {
  if (!data || !Array.isArray(data.submissions)) { alert('导入失败：文件格式不正确。'); return; }
  const ids = new Set(DB.submissions.map((s) => s.id));
  let addSub = 0;
  (data.submissions || []).forEach((s) => { if (!ids.has(s.id)) { DB.submissions.push(s); ids.add(s.id); addSub++; } });
  const eids = new Set(DB.evaluations.map((e) => e.id));
  let addEval = 0;
  (data.evaluations || []).forEach((ev) => { if (!eids.has(ev.id)) { DB.evaluations.push(ev); eids.add(ev.id); addEval++; } });
  if (data.progress) DB.progress = { ...DB.progress, ...data.progress };
  if (data.surveyData && data.surveyData.options) DB.surveyData = data.surveyData;
  if (data.nextId) DB.nextId = Math.max(DB.nextId, data.nextId);
  save();
  renderAll();
  const el = $('#import-result');
  if (el) el.innerHTML = `<div class="import-summary">✅ 导入完成：新增学生成果 ${addSub} 份、过程性评价 ${addEval} 条（重复项已跳过）。</div>`;
}

// ---------- 教师端：编辑任务 ----------
function openEdit(id) {
  editLessonId = id;
  const l = lessonById(id);
  if (!l) return;
  $('#edit-body').innerHTML = `
    <div class="lesson-detail">
      <h2>编辑第 ${l.id} 课时</h2>
      <form class="edit-form" id="edit-form">
        <label>课时标题</label>
        <input type="text" id="edit-title" value="${escapeHtml(l.title)}">
        <label>学习目标</label>
        <textarea id="edit-goal">${escapeHtml(l.goal)}</textarea>
        <label>本课任务</label>
        <textarea id="edit-task">${escapeHtml(l.task)}</textarea>
        <label>提交说明标题</label>
        <input type="text" id="edit-submitLabel" value="${escapeHtml(l.submitLabel)}">
        <label>提交提示</label>
        <textarea id="edit-submitHint">${escapeHtml(l.submitHint)}</textarea>
        <div class="edit-actions">
          <button type="submit" class="btn btn-primary">保存</button>
          <button type="button" class="btn btn-ghost" data-close>取消</button>
        </div>
      </form>
    </div>
  `;
  $('#edit-modal').classList.remove('hidden');

  $('#edit-form').addEventListener('submit', (e) => {
    e.preventDefault();
    l.title = $('#edit-title').value.trim();
    l.goal = $('#edit-goal').value.trim();
    l.task = $('#edit-task').value.trim();
    l.submitLabel = $('#edit-submitLabel').value.trim();
    l.submitHint = $('#edit-submitHint').value.trim();
    save();
    $('#edit-modal').classList.add('hidden');
    renderAll();
  });
}

// =============================================================
//  事件委托
// =============================================================
document.addEventListener('click', (e) => {
  // 关闭所在模态框
  if (e.target.closest('[data-close]')) {
    const modal = e.target.closest('.modal');
    if (modal) modal.classList.add('hidden');
    return;
  }
  // 标记完成 / 取消完成（学生端）
  const toggle = e.target.closest('[data-toggle-done]');
  if (toggle) {
    const id = Number(toggle.dataset.toggleDone);
    if (DB.progress[id]) delete DB.progress[id]; else DB.progress[id] = true;
    save(); renderStudent(); return;
  }
  // 打开数据处理工具
  if (e.target.closest('[data-open-tool]')) { openDataTool(); return; }
  // 学生端：打开课时
  const card = e.target.closest('[data-lesson]');
  if (card) { openLesson(Number(card.dataset.lesson)); return; }
  // 教师端：编辑任务
  const edit = e.target.closest('[data-edit]');
  if (edit) { openEdit(Number(edit.dataset.edit)); return; }
  // 教师端：删除资源
  const delRes = e.target.closest('[data-del-res]');
  if (delRes) {
    const [lid, idx] = delRes.dataset.delRes.split(':').map(Number);
    lessonById(lid).resources.splice(idx, 1);
    save(); renderTeacher(); return;
  }
  // 教师端：编辑资源
  const editRes = e.target.closest('[data-edit-res]');
  if (editRes) {
    const [lid, idx] = editRes.dataset.editRes.split(':').map(Number);
    const r = lessonById(lid).resources[idx];
    const name = prompt('资源名称：', r.name);
    if (name === null) return;
    const url = prompt('资源链接（留空表示课堂资源，不生成虚假链接）：', r.url || '');
    if (url === null) return;
    const desc = prompt('资源说明：', r.desc || '');
    if (desc === null) return;
    r.name = name.trim() || r.name;
    r.url = url.trim();
    r.desc = desc.trim();
    save(); renderTeacher(); return;
  }
  // 教师端：删除成果
  const delSub = e.target.closest('[data-del-sub]');
  if (delSub) {
    if (!confirm('确定删除这条学生成果吗？')) return;
    DB.submissions = DB.submissions.filter((s) => s.id !== Number(delSub.dataset.delSub));
    save(); renderTeacher(); return;
  }
  // 教师端：保存成果评价
  const saveEval = e.target.closest('[data-save-eval]');
  if (saveEval) {
    const id = Number(saveEval.dataset.saveEval);
    const sub = DB.submissions.find((s) => s.id === id);
    if (sub) {
      const sc = $(`[data-score="${id}"]`).value;
      sub.score = sc === '' ? null : Number(sc);
      sub.comment = $(`[data-comment="${id}"]`).value.trim();
      save(); renderTeacher();
    }
    return;
  }
  // 教师端：删除过程性评价
  const delEval = e.target.closest('[data-del-eval]');
  if (delEval) {
    if (!confirm('确定删除这条过程性评价吗？')) return;
    DB.evaluations = DB.evaluations.filter((x) => x.id !== Number(delEval.dataset.delEval));
    save(); renderTeacher(); return;
  }
  // 教师端：导出 / 导入
  if (e.target.closest('[data-export]')) { exportData(); return; }
  if (e.target.closest('[data-import]')) { $('#import-file').click(); return; }

  // ---- 数据处理工具按钮 ----
  if (e.target.closest('[data-dt-add-option]')) {
    if (toolDraft.options.length >= 8) { alert('最多支持 8 个选项。'); return; }
    toolDraft.options.push('');
    toolDraft.counts.push(0);
    renderDataTool(); return;
  }
  const optPlus = e.target.closest('[data-opt-plus]');
  if (optPlus) {
    const i = Number(optPlus.dataset.optPlus);
    toolDraft.counts[i] = (toolDraft.counts[i] || 0) + 1;
    renderDataTool(); return;
  }
  const optDel = e.target.closest('[data-opt-del]');
  if (optDel) {
    const i = Number(optDel.dataset.optDel);
    if (toolDraft.options.length <= 2) { alert('至少保留 2 个选项。'); return; }
    toolDraft.options.splice(i, 1);
    toolDraft.counts.splice(i, 1);
    renderDataTool(); return;
  }
  const dtChart = e.target.closest('[data-dt-chart]');
  if (dtChart) { chartType = dtChart.dataset.dtChart; renderDataTool(); return; }
  if (e.target.closest('[data-dt-import]')) { importToolData(); return; }
  if (e.target.closest('[data-dt-save]')) {
    DB.surveyData = JSON.parse(JSON.stringify(toolDraft));
    save();
    alert('已保存到本浏览器。');
    return;
  }
  if (e.target.closest('[data-dt-copy]')) { copyToolStats(); return; }
  if (e.target.closest('[data-dt-download]')) { downloadToolStats(); return; }
});

// 数据工具：输入实时同步 + 重绘（避免重渲染丢失焦点）
document.addEventListener('input', (e) => {
  if (!toolDraft) return;
  if (e.target.id === 'dt-question') { toolDraft.question = e.target.value; drawChart(); return; }
  const row = e.target.closest('[data-opt]');
  if (!row) return;
  const i = Number(row.dataset.opt);
  if (e.target.classList.contains('opt-text')) { toolDraft.options[i] = e.target.value; drawChart(); }
  else if (e.target.classList.contains('opt-count')) {
    const v = parseInt(e.target.value, 10);
    toolDraft.counts[i] = isNaN(v) ? 0 : v;
    drawChart();
  }
});

// 表单提交：添加资源 / 添加过程性评价
document.addEventListener('submit', (e) => {
  const addRes = e.target.closest('[data-add-res]');
  if (addRes) {
    e.preventDefault();
    const lid = Number(addRes.dataset.addRes);
    const inputs = addRes.querySelectorAll('input');
    const name = inputs[0].value.trim();
    const url = inputs[1].value.trim();
    const desc = inputs[2].value.trim();
    if (!name) return;
    lessonById(lid).resources.push({ name, url, desc });
    save(); renderTeacher();
    return;
  }
  const evalForm = e.target.closest('[data-eval-dim]');
  if (evalForm) {
    e.preventDefault();
    const dimId = evalForm.dataset.evalDim;
    const inputs = evalForm.querySelectorAll('input, select, textarea');
    const student = inputs[0].value.trim();
    const level = inputs[1].value;
    const feedback = inputs[2].value.trim();
    if (!student) return;
    DB.evaluations.push({ id: DB.nextId++, dimensionId: dimId, student, level, feedback, time: nowStr() });
    save(); renderTeacher();
  }
});

// ---------- 导入文件读取 ----------
$('#import-file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try { importData(JSON.parse(reader.result)); }
    catch (err) { alert('导入失败：文件不是有效的 JSON。'); }
    e.target.value = '';
  };
  reader.readAsText(file);
});

// ---------- 角色切换 ----------
$('#btn-student').addEventListener('click', () => switchRole('student'));
$('#btn-teacher').addEventListener('click', () => switchRole('teacher'));

function switchRole(r) {
  role = r;
  $('#btn-student').classList.toggle('active', r === 'student');
  $('#btn-teacher').classList.toggle('active', r === 'teacher');
  $('#view-student').classList.toggle('hidden', r !== 'student');
  $('#view-teacher').classList.toggle('hidden', r !== 'teacher');
  if (r === 'teacher') renderTeacher();
  else renderStudent();
}

// ---------- 教师端 tab 切换 ----------
document.querySelectorAll('.teacher-tabs .tab').forEach((b) => {
  b.addEventListener('click', () => {
    teacherTab = b.dataset.tab;
    renderTeacher();
  });
});

// ---------- 恢复默认数据 ----------
$('#btn-reset').addEventListener('click', () => {
  if (confirm('将清空所有修改与提交记录，恢复为默认 8 课时内容。确定吗？')) resetData();
});

// ---------- 启动 ----------
renderAll();
