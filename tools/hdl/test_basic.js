require('./engine.js'); const H=globalThis.HDL;
let fails=0; const ok=(c,m)=>{ if(!c){fails++;console.log('FAIL',m);} };
function run(src,lang,top,ins,outsExpect,label){
  const c=H.compile(src,lang); if(!c.ok){console.log('COMPILE FAIL',label,c.errors);fails++;return null;}
  let inst; try{inst=H.build(c,top);}catch(e){console.log('BUILD FAIL',label,e.message,e.line);fails++;return null;}
  return inst;
}
// 1. Verilog half adder, full adder via hierarchy
const va=`module ha(input a,b,output s,c); assign s=a^b; assign c=a&b; endmodule
module fa(input a,b,cin,output s,cout); wire s1,c1,c2; ha h1(.a(a),.b(b),.s(s1),.c(c1)); ha h2(.a(s1),.b(cin),.s(s),.c(c2)); assign cout=c1|c2; endmodule`;
let i=run(va,'verilog','fa'); 
if(i) for(let v=0;v<8;v++){const a=v&1,b=v>>1&1,c=v>>2&1; const o=i.eval([a,b,c],0); const t=a+b+c; ok(o[0]===(t&1)&&o[1]===(t>>1),'fa '+v+' '+o);}
// 2. Verilog counter with async reset
const vc=`module cnt(input clk, input rst, input en, output reg [3:0] q);
 always @(posedge clk or posedge rst) begin if(rst) q<=0; else if(en) q<=q+1; end endmodule`;
i=run(vc,'verilog','cnt');
if(i){ const rd=o=>o[0]+2*o[1]+4*o[2]+8*o[3]; i.eval([0,1,1],0); let o=i.eval([0,0,1],1); ok(rd(o)===0,'rst');
 for(let k=1;k<=18;k++){ i.eval([1,0,1],k*2); o=i.eval([0,0,1],k*2+1); ok(rd(o)===k%16,'cnt '+k+' '+rd(o)); } }
// 3. VHDL counter
const hc=`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is port(clk,rst,en: in std_logic; q: out std_logic_vector(3 downto 0)); end entity;
architecture a of cnt is signal r: unsigned(3 downto 0) := (others=>'0'); begin
 process(clk,rst) begin
  if rst='1' then r <= (others=>'0');
  elsif rising_edge(clk) then if en='1' then r <= r + 1; end if; end if;
 end process;
 q <= std_logic_vector(r);
end architecture;`;
i=run(hc,'vhdl','cnt');
if(i){ const rd=o=>o[0]+2*o[1]+4*o[2]+8*o[3]; i.eval([0,1,1],0); let o=i.eval([0,0,1],1); ok(rd(o)===0,'vrst');
 for(let k=1;k<=18;k++){ i.eval([1,0,1],k*2); o=i.eval([0,0,1],k*2+1); ok(rd(o)===k%16,'vcnt '+k+' '+rd(o)); } }
// 4. VHDL mux with when/else + with select + case + FSM enum
const hm=`library ieee; use ieee.std_logic_1164.all;
entity m is port(a,b,c,d: in std_logic; s: in std_logic_vector(1 downto 0); y,z: out std_logic); end;
architecture x of m is begin
 y <= a when s="00" else b when s="01" else c when s="10" else d;
 with s select z <= a when "00", b when "01", c when "10", d when others;
end;`;
i=run(hm,'vhdl','m');
if(i) for(let v=0;v<64;v++){const bits=[v&1,v>>1&1,v>>2&1,v>>3&1,v>>4&1,v>>5&1]; const sel=bits[4]+2*bits[5]; const o=i.eval(bits,0); ok(o[0]===bits[sel]&&o[1]===bits[sel],'mux '+v);}
console.log(fails?('FAILS '+fails):'ALL OK');
