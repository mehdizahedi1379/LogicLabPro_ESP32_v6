(function (G) {
'use strict';
const { E_, lex, mkP } = G.__hdl;
const UNITS = { fs: 1e-6, ps: 1e-3, ns: 1, us: 1e3, ms: 1e6, sec: 1e9 };
const H_END = new Set(['end', 'elsif', 'else', 'when']);
function parseH(src) {
    const T = lex(src, true), h = mkP(T), { pk, nx, isO, isK, eatO, eatK, exO, exK, id } = h;
    const ents = new Map(), archs = new Map(), comps = new Set();
    const bitsOf = (s, base) => { const k = { b: 1, o: 3, x: 4 }[base]; let v = 0; for (const ch of s) v = v * Math.pow(2, k) + (/[0-9a-f]/i.test(ch) ? parseInt(ch, 16) : 0); return v % 4294967296; };
    /* ---------- expressions */
    const LOG = { and: '&', or: '|', xor: '^', xnor: '~^', nand: 'nand', nor: 'nor' };
    const ex = () => logic();
    function logic() { let l = rel(); while (pk().t === 'i' && LOG[pk().v] !== undefined) { const t = nx(); l = { k: 'b', op: LOG[t.v], a: l, b: rel(), l: t.l }; } return l; }
    function rel() {
        let l = add();
        if (pk().t === 'o' && ['=', '/=', '<', '<=', '>', '>='].includes(pk().v)) { const t = nx(); l = { k: 'b', op: t.v === '=' ? '==' : t.v === '/=' ? '!=' : t.v, a: l, b: add(), l: t.l }; }
        return l;
    }
    function add() {
        let l;
        if (isO('+') || isO('-')) { const t = nx(); const a = mul(); l = t.v === '-' ? { k: 'u', op: '-', a, l: t.l } : a; } else l = mul();
        while (isO('+') || isO('-') || isO('&')) {
            const t = nx(), r = mul();
            if (t.v === '&') l = l.k === 'c' && !l.par ? { k: 'c', p: l.p.concat([r]), l: t.l } : { k: 'c', p: [l, r], l: t.l };
            else l = { k: 'b', op: t.v, a: l, b: r, l: t.l };
        }
        return l;
    }
    function mul() { let l = pw(); while (isO('*') || isO('/') || isK('mod') || isK('rem')) { const t = nx(); l = { k: 'b', op: t.v, a: l, b: pw(), l: t.l }; } return l; }
    function pw() {
        if (isK('not')) { const t = nx(); return { k: 'u', op: '~', a: pw(), l: t.l }; }
        if (isK('abs')) { const t = nx(); return { k: 'u', op: 'abs', a: pw(), l: t.l }; }
        const a = prim(); if (isO('**')) { const t = nx(); return { k: 'b', op: '**', a, b: pw(), l: t.l }; } return a;
    }
    function prim() {
        const t = pk();
        if (t.t === 'n') { nx(); return { k: 'n', v: t.v.v, w: 0, s: true, l: t.l }; }
        if (t.t === 'c') { nx(); return { k: 'n', v: t.v === '1' || t.v === 'H' ? 1 : 0, w: 1, l: t.l }; }
        if (t.t === 's') { nx(); const s = t.v; let v = 0; for (const ch of s) v = v * 2 + (ch === '1' || ch === 'H' ? 1 : 0); return { k: 'n', v: v % 4294967296, w: s.length, str: s, l: t.l }; }
        if (t.t === 'b') { nx(); const k = { b: 1, o: 3, x: 4 }[t.v.base]; return { k: 'n', v: bitsOf(t.v.s, t.v.base), w: Math.min(32, t.v.s.length * k), l: t.l }; }
        if (isO('(')) {
            nx();
            if (isK('others')) { nx(); exO('=>'); const v = ex(); exO(')'); return { k: 'o', v, l: t.l }; }
            const e = ex(); exO(')'); return { k: 'c', p: [e], par: true, l: t.l, single: true };
        }
        if (t.t === 'i') {
            nx(); let e;
            if (t.v === 'true' || t.v === 'false') return { k: 'n', v: t.v === 'true' ? 1 : 0, w: 1, l: t.l };
            if (isO('(')) e = parens({ k: 'i', n: t.v, l: t.l }, true); else e = { k: 'i', n: t.v, l: t.l };
            while (isO('(')) e = parens(e, false);
            if (isO("'") && pk(1).t === 'i') { nx(); const a = nx().v; if (isO('(') && (a === 'image' || a === 'length')) { nx(); const x = ex(); exO(')'); e = { k: 'f', n: "'" + a, a: [x], l: t.l }; } else e = { k: 'f', n: "'" + a, a: [e], l: t.l }; }
            return e;
        }
        E_(`unexpected '${t.v}' in expression`, t.l);
    }
    function parens(base, isName) {
        const l = nx().l; const a = ex();
        if (isK('downto') || isK('to')) { const rev = nx().v === 'to'; const b = ex(); exO(')'); return { k: 's', b: base, hi: rev ? b : a, lo: rev ? a : b, rev, l }; }
        const args = [a]; while (eatO(',')) args.push(ex()); exO(')');
        return isName ? { k: 'f', n: base.n, a: args, l } : { k: 'x', b: base, i: a, l };
    }
    const unwrap = e => (e.k === 'c' && e.single) ? e.p[0] : e;
    const exU = () => { const e = ex(); return e.k === 'c' && e.single ? e.p[0] : e; };
    function timeExpr() { let e = ex(); if (pk().t === 'i' && UNITS[pk().v] !== undefined) { const u = UNITS[nx().v]; e = u === 1 ? e : { k: 'b', op: '*', a: e, b: { k: 'n', v: u, w: 0, real: 1 } }; } return e; }
    /* ---------- types */
    function range() { // (hi downto lo) | (lo to hi)
        exO('('); const a = ex(); let rev = false, hi, lo;
        if (eatK('downto')) { hi = a; lo = ex(); } else { exK('to'); rev = true; lo = a; hi = ex(); }
        exO(')'); return { hi, lo, rev };
    }
    function type() {
        const t = pk(); const n = id();
        if (n === 'std_logic' || n === 'std_ulogic' || n === 'bit') return { t: 'bit' };
        if (n === 'boolean') return { t: 'bit' };
        if (['std_logic_vector', 'std_ulogic_vector', 'bit_vector', 'unsigned', 'signed'].includes(n)) { const r = isO('(') ? range() : null; return Object.assign({ t: 'vec', s: n === 'signed' }, r || { hi: { k: 'n', v: 31, w: 0 }, lo: { k: 'n', v: 0, w: 0 } }); }
        if (n === 'integer' || n === 'natural' || n === 'positive') {
            let lo = null, hi = null; if (eatK('range')) { lo = ex(); const d = nx().v; hi = ex(); if (d === 'downto') { const q = lo; lo = hi; hi = q; } } else if (n !== 'integer') lo = { k: 'n', v: n === 'positive' ? 1 : 0, w: 0 };
            return { t: 'int', lo, hi };
        }
        return { t: 'named', n, l: t.l };
    }
    function sigDecls(kind, out) {
        const names = [id()]; while (eatO(',')) names.push(id());
        exO(':'); const ty = type(); let init = null; if (eatO(':=')) init = exU(); exO(';');
        for (const n of names) out.push({ k: kind === 'constant' ? 'param' : 'net', n, ty, init, e: init, loc: true, l: pk().l });
    }
    function portList(M) {
        exO('(');
        do {
            const names = [id()]; while (eatO(',')) names.push(id()); exO(':');
            let dir = 'input'; if (isK('in')) { nx(); } else if (isK('out') || isK('buffer')) { nx(); dir = 'output'; } else if (isK('inout')) { nx(); dir = 'inout'; }
            const ty = type(); if (eatO(':=')) exU();
            for (const n of names) M.ports.push({ n, dir, ty, l: pk().l });
        } while (eatO(';'));
        exO(')'); exO(';');
    }
    function genericList(M) {
        exO('(');
        do { const names = [id()]; while (eatO(',')) names.push(id()); exO(':'); type(); let e = null; if (eatO(':=')) e = exU(); for (const n of names) M.params.push({ n, e: e || { k: 'n', v: 0, w: 0 } }); } while (eatO(';'));
        exO(')'); exO(';');
    }
    /* ---------- declarations */
    function decl(out) {
        const t = pk();
        if (isK('signal') || isK('variable') || isK('constant') || isK('shared')) { eatK('shared'); const k = nx().v; sigDecls(k, out); return true; }
        if (isK('type')) {
            nx(); const n = id(); exK('is');
            if (eatO('(')) { const L = []; do L.push(id()); while (eatO(',')); exO(')'); exO(';'); out.push({ k: 'type', n, enum: L, l: t.l }); }
            else { exK('array'); exO('('); const a = ex(); let b; if (isK('to') || isK('downto')) { const d = nx().v; b = ex(); if (d === 'downto') b = [a, a = b][0]; } else { exO('<>'); b = null; } exO(')'); exK('of'); const el = type(); exO(';'); out.push({ k: 'type', n, arr: { a, b }, elem: el, l: t.l }); }
            return true;
        }
        if (isK('subtype')) { nx(); const n = id(); exK('is'); const ty = type(); exO(';'); out.push({ k: 'type', n, sub: ty, l: t.l }); return true; }
        if (isK('component')) { nx(); id(); eatK('is'); const M = { params: [], ports: [] }; if (eatK('generic')) genericList(M); if (eatK('port')) portList(M); exK('end'); exK('component'); if (pk().t === 'i') nx(); exO(';'); return true; }
        if (isK('function') || isK('procedure')) E_('functions/procedures are not supported', t.l);
        return false;
    }
    /* ---------- sequential statements */
    function stmts() { const s = []; while (!(pk().t === 'i' && H_END.has(pk().v)) && pk().t !== 'e') s.push(stmt()); return { k: 'blk', s }; }
    function endOf(w) { exK('end'); exK(w); if (pk().t === 'i') nx(); exO(';'); }
    function stmt() {
        const t = pk();
        if (t.t === 'i') {
            if (t.v === 'if') { nx(); return ifRest(t); }
            if (t.v === 'case') {
                nx(); const e = exU(); exK('is'); const items = [];
                while (isK('when')) { nx(); let m = null; if (isK('others')) nx(); else { m = []; do m.push(ex()); while (eatO('|')); } exO('=>'); items.push({ m, s: stmts() }); }
                endOf('case'); return { k: 'case', e, items, l: t.l };
            }
            if (t.v === 'for') { nx(); const v = id(); exK('in'); const a = ex(); const down = nx().v === 'downto'; const b = ex(); exK('loop'); const body = stmts(); endOf('loop'); return { k: 'vfor', v, a, b, down, b2: body, l: t.l }; }
            if (t.v === 'while') { nx(); const c = exU(); exK('loop'); const b = stmts(); endOf('loop'); return { k: 'while', c, b, l: t.l }; }
            if (t.v === 'loop') { nx(); const b = stmts(); endOf('loop'); return { k: 'fv', b, l: t.l }; }
            if (t.v === 'wait') {
                nx();
                if (eatK('for')) { const d = timeExpr(); exO(';'); return { k: 'wf', d, l: t.l }; }
                if (eatK('until')) { const c = exU(); if (eatK('for')) timeExpr(); exO(';'); return { k: 'wu', c, l: t.l }; }
                if (eatK('on')) { const L = [ex()]; while (eatO(',')) L.push(ex()); exO(';'); return { k: 'wo', x: L, l: t.l }; }
                exO(';'); return { k: 'wt', l: t.l };
            }
            if (t.v === 'null') { nx(); exO(';'); return { k: 'blk', s: [] }; }
            if (t.v === 'report') { nx(); const m = exU(); let sev = 'note'; if (eatK('severity')) sev = id(); exO(';'); return { k: 'sys', n: '$report', a: [m], sev, l: t.l }; }
            if (t.v === 'assert') { nx(); const c = exU(); let m = { k: 'str', v: 'Assertion violation' }, sev = 'error'; if (eatK('report')) m = exU(); if (eatK('severity')) sev = id(); exO(';'); return { k: 'if', c: { k: 'u', op: '!', a: c }, t: { k: 'sys', n: '$report', a: [m], sev, l: t.l }, e: null, l: t.l }; }
            if (t.v === 'exit' || t.v === 'next') E_(`'${t.v}' is not supported`, t.l);
        }
        const l = lvH(); const op = nx();
        if (!(op.t === 'o' && (op.v === '<=' || op.v === ':='))) E_(`expected '<=' or ':=' but found '${op.v}'`, op.l);
        const r = condExpr(); exO(';');
        return { k: 'as', l, r, nb: op.v === '<=', ln: op.l };
    }
    function ifRest(t) {
        const c = exU(); exK('then'); const a = stmts(); let e = null;
        if (isK('elsif')) { const t2 = nx(); e = ifRest(t2); return { k: 'if', c, t: a, e, l: t.l }; }
        if (eatK('else')) e = stmts();
        endOf('if'); return { k: 'if', c, t: a, e, l: t.l };
    }
    function lvH() {
        const t = pk();
        if (isO('(')) { nx(); const p = [lvH()]; while (eatO(',')) p.push(lvH()); exO(')'); return { k: 'c', p, l: t.l }; }
        const n = id(); let e = { k: 'i', n, l: t.l };
        while (isO('(')) { const l = nx().l; const a = ex(); if (isK('downto') || isK('to')) { const rev = nx().v === 'to'; const b = ex(); exO(')'); e = { k: 's', b: e, hi: rev ? b : a, lo: rev ? a : b, rev, l }; } else { exO(')'); e = { k: 'x', b: e, i: a, l }; } }
        return e;
    }
    function condExpr() { // e1 [after T] [when c1 else e2 ...]
        const a = exU(); let d = null;
        if (isK('after')) { nx(); d = timeExpr(); }
        if (eatK('when')) { const c = exU(); exK('else'); const b = condExpr(); return { k: 't', c, a, b, after: d || b.after }; }
        if (d) a.after = d;
        return a;
    }
    /* ---------- concurrent statements */
    function conc(items, M) {
        const t = pk(); let label = null;
        if (t.t === 'i' && pk(1).t === 'o' && pk(1).v === ':' ) { label = nx().v; nx(); }
        const w = pk();
        if (isK('process') || (isK('postponed') && isK('process', 1))) {
            eatK('postponed'); nx(); let sens = null;
            if (eatO('(')) { sens = []; if (isK('all')) nx(); else do sens.push(ex()); while (eatO(',')); exO(')'); }
            eatK('is'); const dd = []; while (decl(dd)) { }
            exK('begin'); const body = stmts(); exK('end'); exK('process'); if (pk().t === 'i') nx(); exO(';');
            items.push({ k: 'always', vh: true, sens, decls: dd, body, l: w.l }); return;
        }
        if (isK('with')) {
            nx(); const e = exU(); exK('select'); const l = lvH(); exO('<='); const ch = [];
            do { const v = exU(); exK('when'); let m = null; if (isK('others')) nx(); else { m = []; do m.push(ex()); while (eatO('|')); } ch.push({ v, m }); } while (eatO(','));
            exO(';');
            items.push({ k: 'always', vh: true, sens: null, comb: true, decls: [], l: w.l, body: { k: 'case', e, items: ch.map(c => ({ m: c.m, s: { k: 'as', l, r: c.v, nb: false, ln: w.l } })), l: w.l } }); return;
        }
        if (isK('for') && label) {
            nx(); const v = id(); exK('in'); const a = ex(); const down = nx().v === 'downto'; const b = ex(); exK('generate');
            const sub = []; while (!isK('end')) { while (decl(sub)) { } if (isK('begin')) nx(); if (isK('end')) break; conc(sub, M); }
            exK('end'); exK('generate'); if (pk().t === 'i') nx(); exO(';');
            items.push({ k: 'gfor', v, a, b, down, items: sub, l: w.l }); return;
        }
        if (isK('if') && label) {
            nx(); const c = exU(); exK('generate'); const sub = [];
            while (!isK('end')) { if (isK('begin')) nx(); conc(sub, M); }
            exK('end'); exK('generate'); if (pk().t === 'i') nx(); exO(';');
            items.push({ k: 'gif', c, t: sub, e: [], l: w.l }); return;
        }
        if (isK('assert')) { stmt(); return; }
        // instance?
        if (label && (isK('entity') || isK('component') || (pk().t === 'i' && (isK('port', 1) || isK('generic', 1))))) {
            eatK('component'); let m; if (eatK('entity')) { m = id(); if (eatO('.')) m = id(); if (eatO('(')) { id(); exO(')'); } } else m = id();
            const prm = [], con = [];
            if (eatK('generic')) { exK('map'); exO('('); do { if (pk().t === 'i' && isO('=>', 1)) { const n = nx().v; nx(); prm.push({ n, e: exU() }); } else prm.push({ e: exU() }); } while (eatO(',')); exO(')'); }
            if (eatK('port')) { exK('map'); exO('('); do { if (pk().t === 'i' && isO('=>', 1)) { const n = nx().v; nx(); const e = isK('open') ? (nx(), null) : exU(); con.push({ n, e }); } else con.push({ e: exU() }); } while (eatO(',')); exO(')'); }
            exO(';'); items.push({ k: 'inst', m, params: prm, name: label, conns: con, l: w.l }); return;
        }
        const l = lvH(); exO('<='); const r = condExpr(); exO(';');
        items.push({ k: 'assign', l, r, ln: w.l, after: r.after });
    }
    /* ---------- design units */
    while (pk().t !== 'e') {
        const t = pk();
        if (isK('library') || isK('use')) { while (!isO(';') && pk().t !== 'e') nx(); nx(); continue; }
        if (isK('entity')) {
            nx(); const M = { name: id(), params: [], ports: [], items: [], lang: 'h', l: t.l }; exK('is');
            if (eatK('generic')) genericList(M); if (eatK('port')) portList(M);
            exK('end'); eatK('entity'); if (pk().t === 'i') nx(); exO(';'); ents.set(M.name, M); continue;
        }
        if (isK('architecture')) {
            nx(); const an = id(); exK('of'); const en = id(); exK('is'); const items = [];
            while (decl(items)) { }
            exK('begin'); while (!isK('end')) { if (pk().t === 'e') E_("missing 'end' of architecture", t.l); conc(items, null); }
            nx(); eatK('architecture'); if (pk().t === 'i') nx(); exO(';'); archs.set(en, { an, items, l: t.l }); continue;
        }
        E_(`unexpected '${t.v}' at top level (expected entity or architecture)`, t.l);
    }
    const mods = [];
    for (const [n, M] of ents) { const a = archs.get(n); if (!a) E_(`entity '${n}' has no architecture`, M.l); M.items = a.items; mods.push(M); }
    if (!mods.length) E_('no entity found', 1);
    return mods;
}
G.__hdl.parseH = parseH;
})(typeof window !== 'undefined' ? window : globalThis);
