/* LogicLab Pro v5 — HDL (Verilog / VHDL) integration: HDL Module part, HDL Lab sidebar, testbench viewer, canvas→HDL export */
(function () {
'use strict';
const HDL = window.HDL, $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEFAULTS = {
    verilog: 'module my_gate (\n  input  a,\n  input  b,\n  output y\n);\n  assign y = a & b;   // try ^ | ~& ...\nendmodule\n',
    vhdl: 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity my_gate is\n  port (a, b : in  std_logic;\n        y    : out std_logic);\nend entity;\n\narchitecture rtl of my_gate is\nbegin\n  y <= a and b;   -- try xor, or, nand ...\nend architecture;\n'
};
window.HDL_DEFAULTS = DEFAULTS;
const cache = new Map();
function getComp(lang, code) { const k = lang + '\n' + code; let c = cache.get(k); if (!c) { c = HDL.compile(code, lang); cache.set(k, c); if (cache.size > 60) cache.delete(cache.keys().next().value); } return c; }
const errText = e => e.msg ? (e.line ? `line ${e.line}: ${e.msg}` : e.msg) : String(e.message || e) + (e.line ? ` (line ${e.line})` : '');

/* ------------------------------------------------------------- HDL part */
function instOf(comp) {
    const o = comp.options, key = o.lang + '|' + (o.top || '') + '|' + o.code + '|' + JSON.stringify(o.params || {});
    if (comp._hdl && comp._hdl.key === key) return comp._hdl.inst;
    let inst = null; comp._err = null;
    const c = getComp(o.lang, o.code);
    if (!c.ok) comp._err = errText(c.errors[0]);
    else { try { const top = o.top && c.mods.has(o.top) ? o.top : c.tops[c.tops.length - 1]; inst = HDL.build(c, top, o.params); comp._tops = c.tops; comp._top = top; } catch (e) { comp._err = errText(e); } }
    comp._hdl = { key, inst }; return inst;
}
const _gdo = window.getDefaultOptions, _glp = window.getDefaultLabelPrefix, _bcg = window.buildComponentGeometry, _ecl = window.evaluateComponentLogic;
window.getDefaultOptions = t => t === 'HDL' ? { lang: 'verilog', code: DEFAULTS.verilog, top: '' } : _gdo(t);
window.getDefaultLabelPrefix = t => t === 'HDL' ? 'HDL' : _glp(t);
window.buildComponentGeometry = function (comp) {
    if (comp.type !== 'HDL') return _bcg(comp);
    const inst = instOf(comp);
    let ins = inst ? inst.ins.map(p => p.name) : (comp.inputs || []).map(p => p.name), outs = inst ? inst.outs.map(p => p.name) : (comp.outputs || []).map(p => p.name);
    if (!ins.length && !outs.length) { ins = ['in']; outs = ['out']; }
    const sp = 18, Y = (n) => Array.from({ length: n }, (_, i) => -(n - 1) * sp / 2 + i * sp);
    const L = Math.max(0, ...ins.map(s => s.length)), R = Math.max(0, ...outs.map(s => s.length));
    const w = Math.max(124, Math.round(40 + (L + R) * 6.2 + 54)), h = Math.max(64, Math.max(ins.length, outs.length) * sp + 30);
    const yi = Y(ins.length), yo = Y(outs.length);
    comp.w = w; comp.h = h;
    comp.inputs = ins.map((name, i) => ({ name, dx: -w / 2, dy: yi[i] })); comp.outputs = outs.map((name, i) => ({ name, dx: w / 2, dy: yo[i] }));
    const oi = comp.inputValues || [], oo = comp.outputValues || [];
    comp.inputValues = comp.inputs.map((_, i) => oi[i] || 0); comp.outputValues = comp.outputs.map((_, i) => oo[i] || 0);
    state.wires = state.wires.filter(wr => !(wr.fromCompId === comp.id && wr.fromPinIdx >= comp.outputs.length) && !(wr.toCompId === comp.id && wr.toPinIdx >= comp.inputs.length));
};
window.evaluateComponentLogic = function (comp, step) {
    if (comp.type !== 'HDL') return _ecl(comp, step);
    const h = instOf(comp); if (!h) return comp.outputs.map(() => 0);
    try { return h.eval(comp.inputValues, window.SIM ? window.SIM.t : 0); } catch (e) { comp._err = errText(e); return comp.outputs.map(() => 0); }
};
const _dci = window.drawComponentInternals;
window.drawComponentInternals = function (comp) {
    if (comp.type !== 'HDL') return _dci(comp);
    const o = comp.options, h = comp._hdl && comp._hdl.inst;
    const L = Math.max(0, ...comp.inputs.map(p => p.name.length)), R = Math.max(0, ...comp.outputs.map(p => p.name.length));
    const x0 = comp.x - comp.w / 2 + 12 + L * 6.2, x1 = comp.x + comp.w / 2 - 12 - R * 6.2, cx = (x0 + x1) / 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const name = (comp._top || (h && h.top) || o.lang);
    let fs = 11; ctx.font = `bold ${fs}px "JetBrains Mono", monospace`; ctx.fillStyle = comp._err ? '#fb7185' : '#e2e8f0';
    while (ctx.measureText(name).width > x1 - x0 && fs > 7) { fs -= 0.5; ctx.font = `bold ${fs}px "JetBrains Mono", monospace`; }
    ctx.fillText(name, cx, comp.y - 6);
    ctx.font = '700 8.5px "JetBrains Mono", monospace'; ctx.fillStyle = comp._err ? '#f43f5e' : (o.lang === 'vhdl' ? '#a78bfa' : '#38bdf8');
    ctx.fillText(comp._err ? '⚠ ERROR' : (o.lang === 'vhdl' ? 'VHDL' : 'VERILOG'), cx, comp.y + 8);
    ctx.textBaseline = 'alphabetic';
};
const _ei = window.extraInspector;
window.extraInspector = function (comp, opt, sel, tog) {
    if (comp.type !== 'HDL') return _ei(comp, opt, sel, tog);
    instOf(comp);
    let h = `<div class="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 space-y-2"><div class="text-[11px] text-slate-400">Language: <span class="font-mono ${opt.lang === 'vhdl' ? 'text-violet-300' : 'text-sky-300'}">${opt.lang === 'vhdl' ? 'VHDL' : 'Verilog'}</span> · ${comp.inputs.length} in / ${comp.outputs.length} out</div>`;
    if (comp._err) h += `<div class="text-[11px] text-rose-400 font-mono break-words">⚠ ${esc(comp._err)}</div>`;
    h += `<button onclick="hdlUI.edit('${comp.id}')" class="w-full py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs">✎ Edit code in HDL Lab</button></div>`;
    if (comp._tops && comp._tops.length > 1) h += sel('top', 'Top module', comp._tops.map(t => ({ val: t, text: t })));
    return h;
};
/* library entry */
SIDEBAR_CATEGORIES.push({ id: 'hdl', title: 'HDL (Verilog / VHDL)', badgeColor: 'text-violet-400 bg-violet-500/10 border-violet-500/20', items: [{ type: 'HDL', name: 'HDL Module', sub: 'Your Verilog / VHDL code as a part' }] });

/* ------------------------------------------------------------- HDL Lab sidebar */
const S = { lang: 'verilog', link: null, cmp: null, timer: 0, waves: null };
const aside = document.createElement('aside');
aside.id = 'sidebar-hdl';
aside.className = 'hidden w-[30rem] max-w-[94vw] bg-slate-900/95 border-r border-slate-800 flex flex-col shrink-0 z-20';
aside.innerHTML = `
<div class="p-2.5 border-b border-slate-800 bg-slate-950/50 flex items-center justify-between gap-2">
  <span class="text-xs font-bold uppercase tracking-wider text-violet-400">HDL Lab</span>
  <div class="flex items-center gap-1 text-[11px]">
    <button id="hdl-l-verilog" onclick="hdlUI.setLang('verilog')" class="px-2 py-0.5 rounded-md border">Verilog</button>
    <button id="hdl-l-vhdl" onclick="hdlUI.setLang('vhdl')" class="px-2 py-0.5 rounded-md border">VHDL</button>
    <button onclick="closeAllSidebars()" class="ml-1 text-slate-400 hover:text-white text-sm">✕</button>
  </div>
</div>
<div class="p-2 border-b border-slate-800 flex flex-wrap gap-1.5 items-center text-[11px]">
  <select id="hdl-snip" onchange="hdlUI.snippet(this.value)" class="bg-slate-950 border border-slate-700 rounded-md px-1.5 py-1 text-slate-200 max-w-[11rem]"><option value="">Snippets…</option></select>
  <select id="hdl-top" class="bg-slate-950 border border-slate-700 rounded-md px-1.5 py-1 text-slate-200 max-w-[8rem]" title="Top module"></select>
  <span id="hdl-link" class="text-slate-500 truncate flex-1 min-w-0 text-right"></span>
</div>
<div class="flex-1 min-h-[9rem] flex overflow-hidden bg-slate-950 border-b border-slate-800 relative">
  <div id="hdl-gutter" class="py-2 pl-2 pr-1.5 text-right font-mono text-[11px] leading-[1.4rem] text-slate-600 select-none overflow-hidden whitespace-pre bg-slate-950"></div>
  <textarea id="hdl-src" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" class="flex-1 bg-transparent text-slate-100 font-mono text-[12px] leading-[1.4rem] py-2 pr-2 outline-none resize-none whitespace-pre overflow-auto"></textarea>
</div>
<div class="p-2 grid grid-cols-3 gap-1.5 text-[11px] border-b border-slate-800">
  <button onclick="hdlUI.check()" class="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-medium">✓ Check</button>
  <button onclick="hdlUI.place()" class="py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold">＋ Place on canvas</button>
  <button id="hdl-apply" onclick="hdlUI.apply()" class="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-medium">↻ Apply to part</button>
  <button onclick="hdlUI.runTB()" class="py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">▶ Run testbench</button>
  <label class="flex items-center gap-1 text-slate-400 col-span-1">for <input id="hdl-ns" value="1000" class="w-14 bg-slate-950 border border-slate-700 rounded px-1 py-1 text-slate-200 font-mono"> ns</label>
  <button onclick="hdlUI.exportCanvas()" class="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-medium" title="Replace the editor text with HDL generated from the canvas circuit">⇥ Canvas → HDL</button>
</div>
<div id="hdl-wave-box" class="hidden border-b border-slate-800 bg-slate-950"><canvas id="hdl-wave" class="w-full block"></canvas></div>
<div id="hdl-console" class="h-32 overflow-y-auto p-2 font-mono text-[11px] leading-snug bg-slate-950/80 text-slate-300 whitespace-pre-wrap"></div>`;
const proj = $('sidebar-projects'); proj.parentNode.insertBefore(aside, proj);
/* pill button */
const insp = $('island-btn-ai'); const sep = document.createElement('div'); sep.className = 'w-px h-4 bg-slate-700';
const pb = document.createElement('button'); pb.id = 'island-btn-hdl'; pb.setAttribute('onclick', "toggleSidebar('hdl')");
const PB_IDLE = 'px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all text-slate-300 hover:text-white hover:bg-slate-800';
pb.className = PB_IDLE; pb.innerHTML = '⌨ HDL'; insp.parentNode.insertBefore(pb, insp); insp.parentNode.insertBefore(sep, insp);
const _cas = window.closeAllSidebars, _ts = window.toggleSidebar;
window.closeAllSidebars = function () { _cas(); aside.classList.add('hidden'); pb.className = PB_IDLE; };
window.toggleSidebar = function (n) {
    if (n !== 'hdl') return _ts(n);
    const was = state.activeSidebar === 'hdl'; closeAllSidebars(); if (was) return;
    state.activeSidebar = 'hdl'; aside.classList.remove('hidden'); pb.className = 'px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all bg-violet-600 text-white shadow';
    sync(); setTimeout(resizeCanvas, 30);
};
const ta = $('hdl-src'), gut = $('hdl-gutter'), con = $('hdl-console');
function log(msg, cls) { const d = document.createElement('div'); d.className = cls || ''; d.textContent = msg; con.appendChild(d); con.scrollTop = con.scrollHeight; }
function clearLog() { con.innerHTML = ''; }
function lines(errLines) { const n = ta.value.split('\n').length; gut.innerHTML = Array.from({ length: n }, (_, i) => errLines && errLines.has(i + 1) ? `<span class="text-rose-400 font-bold">${i + 1}</span>` : (i + 1)).join('\n'); gut.scrollTop = ta.scrollTop; }
function langBtns() { for (const l of ['verilog', 'vhdl']) { const b = $('hdl-l-' + l); b.className = 'px-2 py-0.5 rounded-md border ' + (S.lang === l ? 'bg-violet-600 border-violet-400 text-white' : 'border-slate-700 text-slate-300 hover:bg-slate-800'); } }
function linkUI() { const c = state.components.find(x => x.id === S.link); $('hdl-link').textContent = c ? 'linked: ' + c.label : 'not linked'; $('hdl-apply').classList.toggle('opacity-40', !c); }
function snippets() { const sel = $('hdl-snip'); const L = (window.HDL_SNIPPETS || []).filter(s => s.lang === S.lang); sel.innerHTML = '<option value="">Snippets…</option>' + L.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join(''); }
function sync() { langBtns(); linkUI(); snippets(); lines(); }
ta.addEventListener('scroll', () => { gut.scrollTop = ta.scrollTop; });
ta.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } e.stopPropagation(); });
ta.addEventListener('keyup', e => e.stopPropagation());
ta.addEventListener('input', () => { lines(); clearTimeout(S.timer); S.timer = setTimeout(() => check(true), 600); });
function fillTops(c) { const t = $('hdl-top'), cur = t.value; t.innerHTML = c && c.ok ? c.tops.map(n => `<option>${esc(n)}</option>`).join('') : ''; if (c && c.ok && c.tops.includes(cur)) t.value = cur; }
function check(quiet) {
    const c = HDL.compile(ta.value, S.lang); S.cmp = c; fillTops(c);
    const errs = new Set(); let msg = null;
    if (!c.ok) { c.errors.forEach(e => { if (e.line) errs.add(e.line); }); msg = errText(c.errors[0]); }
    else { try { HDL.build(c, $('hdl-top').value || undefined); } catch (e) { msg = errText(e); if (e.line) errs.add(e.line); } }
    lines(errs);
    if (!quiet || msg || con.dataset.err) { clearLog(); con.dataset.err = msg ? '1' : ''; }
    if (msg) log('✗ ' + msg, 'text-rose-400');
    else if (!quiet) { const m = [...c.mods.values()].map(M => `${M.name}(${M.ports.map(p => (p.dir === 'input' ? 'in ' : p.dir === 'output' ? 'out ' : 'io ') + p.n).join(', ')})`); log('✓ OK — ' + m.join(' · '), 'text-emerald-400'); }
    return !msg;
}
function setText(code, lang) { S.lang = lang; ta.value = code; langBtns(); snippets(); lines(); check(true); }
const ui = window.hdlUI = {
    setLang(l) { if (l === S.lang) return; const def = ta.value.trim() === '' || ta.value === DEFAULTS[S.lang]; S.lang = l; if (def) ta.value = DEFAULTS[l]; langBtns(); snippets(); lines(); check(true); },
    snippet(i) { if (i === '') return; const s = (window.HDL_SNIPPETS || []).filter(x => x.lang === S.lang)[+i]; if (s) setText(s.code, s.lang); $('hdl-snip').value = ''; },
    check() { check(false); },
    place() {
        if (!check(true)) { check(false); showToast('Fix the errors first'); return; }
        const r = canvas.getBoundingClientRect(), p = screenToWorld(r.width * 0.45, r.height * 0.45);
        const c = createComponent('HDL', p.x, p.y, null, { lang: S.lang, code: ta.value, top: $('hdl-top').value || '' });
        state.selectedCompId = c.id; S.link = c.id; linkUI(); showToast('Placed ' + c.label);
    },
    apply() {
        const c = state.components.find(x => x.id === S.link); if (!c) { showToast('Select an HDL part (double-click it) first'); return; }
        if (!check(true)) { check(false); showToast('Fix the errors first'); return; }
        c.options.lang = S.lang; c.options.code = ta.value; c.options.top = $('hdl-top').value || '';
        buildComponentGeometry(c); evaluateCircuit(); if (state.activeSidebar === 'inspector') renderInspectorPanel(); showToast('Updated ' + c.label);
    },
    edit(id) {
        const c = typeof id === 'string' ? state.components.find(x => x.id === id) : id; if (!c || c.type !== 'HDL') return;
        S.link = c.id; state.selectedCompId = c.id; if (state.activeSidebar !== 'hdl') toggleSidebar('hdl');
        setText(c.options.code, c.options.lang); if (c.options.top) $('hdl-top').value = c.options.top; linkUI();
    },
    open(code, lang, link) { S.link = link || null; if (state.activeSidebar !== 'hdl') toggleSidebar('hdl'); setText(code, lang); linkUI(); },
    runTB(auto) {
        clearLog(); con.dataset.err = '';
        const ns = Math.max(10, Math.min(1e6, +$('hdl-ns').value || 1000));
        const r = HDL.simulate(ta.value, S.lang, { maxNs: ns, top: $('hdl-top').value && S.cmp && S.cmp.ok && S.cmp.mods.get($('hdl-top').value) && S.cmp.mods.get($('hdl-top').value).ports.length === 0 ? $('hdl-top').value : undefined });
        if (!r.ok) { const errs = new Set(); r.errors.forEach(e => { if (e.line) errs.add(e.line); log('✗ ' + errText(e), 'text-rose-400'); }); lines(errs); $('hdl-wave-box').classList.add('hidden'); return; }
        lines(); log(`▶ simulated ${r.top} up to ${Math.round(r.end)} ns`, 'text-emerald-400');
        for (const o of r.out) log(`[${Math.round(o.t)} ns] ${o.text}`, /^(Failure|Error)/.test(o.text) ? 'text-rose-400' : 'text-slate-200');
        for (const w of r.warns) log('! ' + w, 'text-amber-400');
        if (!r.out.length) log('(no $display / report output — see the waveform above)', 'text-slate-500');
        S.waves = { w: r.waves, end: Math.max(r.end, 1) }; drawWaves();
    },
    exportCanvas() { const t = exportHDL(S.lang); setText(t, S.lang); clearLog(); log('⇥ Generated ' + (S.lang === 'vhdl' ? 'VHDL' : 'Verilog') + ' from the canvas circuit (unsupported parts are listed as comments).', 'text-sky-300'); }
};
window.addEventListener('resize', () => { if (S.waves) drawWaves(); });
/* waveform viewer */
function drawWaves() {
    const box = $('hdl-wave-box'), cv = $('hdl-wave'); if (!S.waves) return; box.classList.remove('hidden');
    const names = Object.keys(S.waves.w).slice(0, 16), rowH = 24, nameW = 78, W = cv.clientWidth || 460, H = names.length * rowH + 22;
    const dpr = window.devicePixelRatio || 1; cv.style.height = H + 'px'; cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const T = S.waves.end, X = t => nameW + (W - nameW - 8) * Math.min(1, t / T);
    g.font = '10px "JetBrains Mono", monospace'; g.textBaseline = 'middle';
    const step = (() => { const raw = T / 6, p = Math.pow(10, Math.floor(Math.log10(raw))); return [1, 2, 5, 10].map(m => m * p).find(v => v >= raw) || raw; })();
    g.strokeStyle = '#1e293b'; g.fillStyle = '#64748b'; g.textAlign = 'center';
    for (let t = 0; t <= T; t += step) { g.beginPath(); g.moveTo(X(t), 14); g.lineTo(X(t), H); g.stroke(); g.fillText(HDLfmt(t), X(t), 7); }
    names.forEach((n, k) => {
        const w = S.waves.w[n], y0 = 18 + k * rowH, hi = y0 + 3, lo = y0 + rowH - 6;
        g.fillStyle = '#94a3b8'; g.textAlign = 'left'; g.fillText(n.length > 11 ? n.slice(0, 10) + '…' : n, 4, y0 + rowH / 2 - 1);
        g.strokeStyle = w.w === 1 ? '#34d399' : '#38bdf8'; g.lineWidth = 1.4; g.beginPath();
        if (w.w === 1) {
            let prev = null; w.t.forEach((t, i) => { const y = w.v[i] ? hi : lo; if (prev === null) g.moveTo(X(t), y); else { g.lineTo(X(t), prev); g.lineTo(X(t), y); } prev = y; }); if (prev !== null) g.lineTo(X(T), prev); g.stroke();
        } else {
            g.fillStyle = '#7dd3fc'; g.textAlign = 'center';
            w.t.forEach((t, i) => {
                const t2 = i + 1 < w.t.length ? w.t[i + 1] : T, xa = X(t), xb = X(t2); g.beginPath(); g.moveTo(xa, (hi + lo) / 2); g.lineTo(xa + 3, hi); g.lineTo(xb - 3, hi); g.lineTo(xb, (hi + lo) / 2); g.lineTo(xb - 3, lo); g.lineTo(xa + 3, lo); g.closePath(); g.stroke();
                const txt = w.v[i].toString(16).toUpperCase(); if (xb - xa > txt.length * 7 + 8) g.fillText(txt, (xa + xb) / 2, (hi + lo) / 2);
            });
        }
    });
}
const HDLfmt = t => t >= 1e6 ? +(t / 1e6).toPrecision(3) + ' ms' : t >= 1e3 ? +(t / 1e3).toPrecision(3) + ' µs' : +t.toPrecision(3) + ' ns';
/* open the editor by double-clicking an HDL part */
canvas.addEventListener('dblclick', e => { const r = canvas.getBoundingClientRect(), p = screenToWorld(e.clientX - r.left, e.clientY - r.top), c = getComponentAt(p.x, p.y); if (c && c.type === 'HDL') ui.edit(c); });

/* ------------------------------------------------------------- canvas → HDL */
function exportHDL(lang) {
    const V = lang !== 'vhdl', cs = state.components, notes = [];
    const clean = (s, i) => { let t = String(s).replace(/[^A-Za-z0-9_]/g, '_'); if (!/^[A-Za-z]/.test(t)) t = 'n' + t; return t.replace(/__+/g, '_').replace(/_$/, '') || 'n' + i; };
    const used = new Set(), nm = new Map();
    cs.forEach((c, i) => { let b = clean(c.label, i).toLowerCase(), n = b, k = 2; while (used.has(n) || ['in', 'out', 'and', 'or', 'not', 'xor', 'end', 'begin', 'wire', 'reg', 'input', 'output', 'module', 'entity', 'signal', 'port'].includes(n)) n = b + '_' + k++; used.add(n); nm.set(c.id, n); });
    const drv = new Map(); state.wires.forEach(w => drv.set(w.toCompId + ':' + w.toPinIdx, { c: w.fromCompId, p: w.fromPinIdx }));
    const sigOf = c => (p) => { const d = drv.get(c.id + ':' + p); if (!d) return V ? "1'b0" : "'0'"; const sc = cs.find(x => x.id === d.c); return sc ? out(sc, d.p) : (V ? "1'b0" : "'0'"); };
    const out = (c, p) => { const n = nm.get(c.id); return c.outputs.length > 1 || ['HADD', 'FADD', 'DFF', 'JKFF', 'TFF'].includes(c.type) ? n + '_' + c.outputs[p].name.replace(/[^A-Za-z0-9]/g, 'n') : n; };
    const ports = [], decl = [], body = [], seqs = [];
    const dsig = n => decl.push(V ? `  wire ${n};` : `  signal ${n} : std_logic;`);
    const gate = (t, ops) => {
        const o = { AND: ['&', 'and', false], NAND: ['&', 'and', true], OR: ['|', 'or', false], NOR: ['|', 'or', true], XOR: ['^', 'xor', false], XNOR: ['^', 'xor', true] }[t];
        if (V) { const e = ops.join(' ' + o[0] + ' '); return o[2] ? `~(${e})` : e; } const e = ops.join(' ' + o[1] + ' '); return o[2] ? `not (${e})` : e;
    };
    const NOT = e => V ? `~${e}` : `not ${e}`;
    for (const c of cs) {
        const n = nm.get(c.id), g = sigOf(c), t = c.type, ins = c.inputs.map((_, i) => g(i));
        if (['SWITCH', 'BUTTON', 'CLOCK', 'CONST', 'GPIO_IN'].includes(t)) {
            if (t === 'CONST') { dsig(n); body.push(V ? `  assign ${n} = 1'b${c.options.constVal ? 1 : 0};` : `  ${n} <= '${c.options.constVal ? 1 : 0}';`); } else ports.push([n, 'in']);
        } else if (['LED', 'GPIO_OUT'].includes(t)) { ports.push([n, 'out']); body.push(V ? `  assign ${n} = ${ins[0]};` : `  ${n} <= ${ins[0]};`); }
        else if (['AND', 'NAND', 'OR', 'NOR', 'XOR', 'XNOR'].includes(t)) { const m = c.options.invertInputsMask | 0; dsig(n); body.push(V ? `  assign ${n} = ${gate(t, ins.map((s, i) => (m >> i) & 1 ? NOT(s) : s))};` : `  ${n} <= ${gate(t, ins.map((s, i) => (m >> i) & 1 ? NOT(s) : s))};`); }
        else if (t === 'NOT') { dsig(n); body.push(V ? `  assign ${n} = ~${ins[0]};` : `  ${n} <= not ${ins[0]};`); }
        else if (t === 'BUFFER') { dsig(n); body.push(V ? `  assign ${n} = ${ins[0]};` : `  ${n} <= ${ins[0]};`); }
        else if (t === 'HADD') { const s = out(c, 0), co = out(c, 1); dsig(s); dsig(co); body.push(V ? `  assign ${s} = ${ins[0]} ^ ${ins[1]};\n  assign ${co} = ${ins[0]} & ${ins[1]};` : `  ${s} <= ${ins[0]} xor ${ins[1]};\n  ${co} <= ${ins[0]} and ${ins[1]};`); }
        else if (t === 'FADD') { const s = out(c, 0), co = out(c, 1); dsig(s); dsig(co); body.push(V ? `  assign ${s} = ${ins[0]} ^ ${ins[1]} ^ ${ins[2]};\n  assign ${co} = (${ins[0]} & ${ins[1]}) | (${ins[2]} & (${ins[0]} ^ ${ins[1]}));` : `  ${s} <= ${ins[0]} xor ${ins[1]} xor ${ins[2]};\n  ${co} <= (${ins[0]} and ${ins[1]}) or (${ins[2]} and (${ins[0]} xor ${ins[1]}));`); }
        else if (t === 'MUX') { const ch = c.options.channels || 4, sb = Math.log2(ch); dsig(n); const sel = Array.from({ length: sb }, (_, i) => ins[ch + i]).reverse();
            if (V) body.push(`  assign ${n} = ${Array.from({ length: ch }, (_, i) => `({${sel.join(', ')}} == ${i}) ? ${ins[i]} : `).join('')}1'b0;`);
            else body.push(`  ${n} <= ${Array.from({ length: ch }, (_, i) => `${ins[i]} when (${sel.map((s, k) => `${s} = '${(i >> (sb - 1 - k)) & 1}'`).join(' and ')}) else `).join('')}'0';`); }
        else if (['DFF', 'TFF', 'JKFF'].includes(t) && !c.options.asyncSR) {
            const q = out(c, 0), qn = c.outputs.length > 1 ? out(c, 1) : null, edge = c.options.edge === 'FALLING' ? (V ? 'negedge' : 'falling_edge') : (V ? 'posedge' : 'rising_edge');
            if (V) decl.push(`  reg ${q} = 1'b0;`); else decl.push(`  signal ${q} : std_logic := '0';`);
            if (qn) { dsig(qn); body.push(V ? `  assign ${qn} = ~${q};` : `  ${qn} <= not ${q};`); }
            let clk, upd;
            if (t === 'DFF') { clk = ins[1]; upd = V ? `${q} <= ${ins[0]};` : `${q} <= ${ins[0]};`; }
            else if (t === 'TFF') { clk = ins[1]; upd = V ? `if (${ins[0]}) ${q} <= ~${q};` : `if ${ins[0]} = '1' then ${q} <= not ${q}; end if;`; }
            else { clk = ins[1]; upd = V ? `${q} <= (${ins[0]} & ~${q}) | (~${ins[2]} & ${q});` : `${q} <= (${ins[0]} and not ${q}) or (not ${ins[2]} and ${q});`; }
            seqs.push(V ? `  always @(${edge} ${clk}) begin\n    ${upd}\n  end` : `  process(${clk}) begin\n    if ${edge}(${clk}) then ${upd.replace(/\n/g, ' ')} end if;\n  end process;`);
        }
        else if (t === 'HDL') notes.push(`${c.label}: HDL module "${c._top || c.options.top || ''}" — add its source to the project and instantiate it`);
        else notes.push(`${c.label} (${t}) is not exported yet`);
    }
    const mod = 'logiclab_circuit', P = ports;
    let s;
    if (V) s = `// Generated by LogicLab Pro\nmodule ${mod} (\n${P.map(([n, d], i) => `  ${d === 'in' ? 'input ' : 'output'} ${n}${i < P.length - 1 ? ',' : ''}`).join('\n') || '  '}\n);\n${decl.join('\n')}\n${body.join('\n')}\n${seqs.join('\n')}\nendmodule\n`;
    else s = `-- Generated by LogicLab Pro\nlibrary ieee;\nuse ieee.std_logic_1164.all;\n\nentity ${mod} is\n  port (\n${P.map(([n, d], i) => `    ${n} : ${d} std_logic${i < P.length - 1 ? ';' : ''}`).join('\n')}\n  );\nend entity;\n\narchitecture rtl of ${mod} is\n${decl.join('\n')}\nbegin\n${body.join('\n')}\n${seqs.join('\n')}\nend architecture;\n`;
    if (notes.length) s += (V ? '// ' : '-- ') + 'Not exported:\n' + notes.map(x => (V ? '//  - ' : '--  - ') + x).join('\n') + '\n';
    return s;
}
setText(DEFAULTS.verilog, 'verilog'); lines();
})();
