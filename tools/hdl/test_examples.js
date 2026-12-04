require('./engine.js'); const H=globalThis.HDL;
globalThis.window=globalThis; const noop=()=>({});
window.LL={L:noop,W:noop,SW:noop,LED:noop,CK:noop,BI:noop}; window.PROJECTS=[]; window.PROJECT_UNITS=['a']; window.EXAMPLES=[]; window.renderLists=()=>{};
window.loadCircuitDef=()=>{}; window.state={components:[]}; window.fitView=()=>{}; window.hdlUI={};
require('./p5.js');
let fails=0; const ok=(c,m)=>{ if(!c){fails++;console.log('FAIL',m);} };
const S=window.HDL_SNIPPETS; console.log('snippets',S.length,'examples',EXAMPLES.length,'projects',PROJECTS.length);
const bits=(v,n)=>Array.from({length:n},(_,k)=>v>>k&1); const rv=o=>o.reduce((s,x,k)=>s+x*(1<<k),0);
const inst={};
for(const s of S){ if(/^TB ·|skeleton/.test(s.name)) continue; const c=H.compile(s.code,s.lang); if(!c.ok){console.log('COMPILE',s.name,s.lang,c.errors);fails++;continue;}
  try{ const top=s.name.startsWith('Basic')?'gates':undefined; const i=H.build(c,s.name.includes('Full adder')?'full_adder':undefined); inst[s.name+s.lang]=i; }catch(e){console.log('BUILD',s.name,s.lang,e.message,e.line);fails++;} }
for(const lang of ['verilog','vhdl']){
 const g=n=>inst[n+lang];
 let i=g('Basic gates'); for(let v=0;v<4;v++){const a=v&1,b=v>>1; const o=i.eval([a,b],0); ok(o[0]===(a&b)&&o[1]===(a|b)&&o[2]===(a^b)&&o[3]===(1-(a&b)),'gates '+lang+v);}
 i=g('Full adder from two half adders'); for(let v=0;v<8;v++){const t=(v&1)+(v>>1&1)+(v>>2&1); const o=i.eval(bits(v,3),0); ok(o[0]===(t&1)&&o[1]===t>>1,'fa '+lang+v);}
 i=g('4-to-1 multiplexer'); for(let v=0;v<64;v++){const b=bits(v,6); const o=i.eval(b,0); ok(o[0]===b[b[4]+2*b[5]],'mux '+lang+v);}
 i=g('3-to-8 decoder with enable'); for(let v=0;v<16;v++){const a=v&7,en=v>>3; const o=i.eval([...bits(a,3),en],0); ok(rv(o)===(en?1<<a:0),'dec '+lang+v+' '+rv(o));}
 i=g('4-bit ripple-carry adder'); for(let a=0;a<16;a++)for(let b=0;b<16;b++)for(let c=0;c<2;c++){const o=i.eval([...bits(a,4),...bits(b,4),c],0); ok(rv(o)===a+b+c,'add '+lang+a+'+'+b+'+'+c+'='+rv(o));}
 i=g('4-bit magnitude comparator'); for(let a=0;a<16;a++)for(let b=0;b<16;b++){const o=i.eval([...bits(a,4),...bits(b,4)],0); ok(o[0]===+(a>b)&&o[1]===+(a===b)&&o[2]===+(a<b),'cmp '+lang+a+b);}
 i=g('4-bit ALU'); for(let a=0;a<16;a+=3)for(let b=0;b<16;b+=5)for(let op=0;op<4;op++){const o=i.eval([...bits(a,4),...bits(b,4),...bits(op,2)],0); const e=[(a+b)&15,(a-b)&15,a&b,a|b][op]; ok(rv(o.slice(0,4))===e&&o[4]===+(e===0),'alu '+lang+a+','+b+','+op+' got '+rv(o.slice(0,4))+' z'+o[4]);}
 i=g('Hex → 7-segment decoder'); const seg=[0x3F,6,0x5B,0x4F,0x66,0x6D,0x7D,7,0x7F,0x6F,0x77,0x7C,0x39,0x5E,0x79,0x71]; for(let d=0;d<16;d++){const o=i.eval(bits(d,4),0); ok(rv(o)===seg[d],'seg '+lang+d+' '+rv(o));}
 i=g('16 × 8 ROM lookup'); for(let a=0;a<16;a++){const o=i.eval(bits(a,4),0); ok(rv(o)===a*17,'rom '+lang+a+' '+rv(o));}
 // clocked
 i=g('4-bit register (enable + async reset)'); // clk,rst,en,d0..3
 i.eval([0,1,1,0,0,0,0],0); i.eval([0,0,1,1,0,1,1],1); i.eval([1,0,1,1,0,1,1],2); let o=i.eval([0,0,1,1,0,1,1],3); ok(rv(o)===0b1101,'reg '+lang+rv(o)); o=i.eval([0,1,1,1,0,1,1],4); ok(rv(o)===0,'reg rst');
 i=g('4-bit up/down counter'); let t=0; const clk=(en,up)=>{ i.eval([1,0,en,up],t++); return rv(i.eval([0,0,en,up],t++)); };
 i.eval([0,1,1,1],t++); i.eval([1,1,1,1],t++); i.eval([0,0,1,1],t++);
 let seq=[];for(let k=0;k<4;k++)seq.push(clk(1,1)); for(let k=0;k<2;k++)seq.push(clk(1,0)); ok(seq.join()==='1,2,3,4,3,2','cnt '+lang+seq);
 i=g('4-bit LFSR (pseudo-random)'); t=0; i.eval([0,1],t++); i.eval([0,0],t++); const seen=new Set(); for(let k=0;k<20;k++){ i.eval([1,0],t++); o=i.eval([0,0],t++); seen.add(rv(o)); } ok(seen.size===15&&!seen.has(0),'lfsr '+lang+seen.size);
 i=g('Traffic-light state machine'); t=0; i.eval([0,1],t++); i.eval([0,0],t++); let outs=[]; for(let k=0;k<14;k++){ i.eval([1,0],t++); o=i.eval([0,0],t++); outs.push(o.join('')); }
 console.log(lang,'traffic',outs.join(' '));
}
// CPU
const cpu=S.find(s=>s.name==='Tiny CPU (capstone)'); const ci=H.build(H.compile(cpu.code,'verilog')); let t=0; ci.eval([0,1],t++); ci.eval([0,0],t++); const tr=[]; for(let k=0;k<14;k++){ ci.eval([1,0],t++); const o=ci.eval([0,0],t++); tr.push(rv(o.slice(0,4))+'/'+rv(o.slice(4,8))+(o[8]?'H':'')); } console.log('cpu',tr.join(' '));
// testbenches
for(const s of S.filter(s=>/^TB ·/.test(s.name))){ const r=H.simulate(s.code,s.lang,{maxNs:300}); console.log('--',s.name,r.ok?'ok':JSON.stringify(r.errors),r.out.slice(0,12).map(x=>x.text).join(' | '),Object.keys(r.waves).length+' waves'); if(!r.ok) fails++; }
console.log(fails?('FAILS '+fails):'ALL OK');
