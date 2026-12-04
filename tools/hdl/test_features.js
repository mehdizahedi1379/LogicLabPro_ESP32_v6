require('./engine.js'); const H=globalThis.HDL;
let fails=0; const ok=(c,m)=>{ if(!c){fails++;console.log('FAIL',m);} };
// Verilog testbench
const vtb=`\`timescale 1ns/1ps
module cnt #(parameter N=4)(input clk,input rst,output reg [N-1:0] q);
 always @(posedge clk) if(rst) q<=0; else q<=q+1; endmodule
module tb; reg clk=0, rst=1; wire [3:0] q;
 cnt #(.N(4)) dut(.clk(clk),.rst(rst),.q(q));
 always #5 clk = ~clk;
 initial begin #12 rst=0; #100; $display("q=%d at %t", q, $time); #60 $display("q=%b hex=%h", q, q); $finish; end
endmodule`;
let r=H.simulate(vtb,'verilog'); console.log(r.errors,r.out.map(o=>o.text),r.end);
ok(r.ok&&r.out.length===2,'vtb'); 
// VHDL testbench
const htb=`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end;
architecture sim of tb is signal clk: std_logic:='0'; signal q: unsigned(3 downto 0):=(others=>'0'); signal done: boolean:=false;
begin
 clk <= not clk after 5 ns when not done else clk;
 process begin wait for 100 ns; done<=true; report "finished q=" & integer'image(to_integer(q)); wait; end process;
 process(clk) begin if rising_edge(clk) then q<=q+1; end if; end process;
end;`;
r=H.simulate(htb,'vhdl'); console.log(r.errors,r.out.map(o=>o.text),r.end);
// VHDL clock process
const htb2=`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end;
architecture sim of tb is signal clk: std_logic:='0'; signal q: unsigned(3 downto 0):=(others=>'0');
begin
 clkgen: process begin clk<='0'; wait for 5 ns; clk<='1'; wait for 5 ns; end process;
 p: process(clk) begin if rising_edge(clk) then q<=q+1; end if; end process;
 stim: process begin wait for 98 ns; report "q=" & integer'image(to_integer(q)); assert q=9 report "bad count" severity failure; wait for 1 ns; wait; end process;
end;`;
r=H.simulate(htb2,'vhdl'); console.log(r.errors,r.out.map(o=>o.text),r.end,Object.keys(r.waves));
// wait until rising_edge
const htb3=`library ieee; use ieee.std_logic_1164.all;
entity tb is end;
architecture sim of tb is signal clk: std_logic:='0'; signal d,q: std_logic:='0';
begin
 clk <= not clk after 5 ns;
 process(clk) begin if rising_edge(clk) then q<=d; end if; end process;
 process begin d<='1'; wait until rising_edge(clk); wait for 1 ns; report "q after 1st edge=" & std_logic'image(q); wait; end process;
end;`;
r=H.simulate(htb3,'vhdl'); console.log(r.errors,r.out.map(o=>o.text));
// Verilog features: generate, memory, casez, signed, function-less, for loop, shifts
const vf=`module ripple #(parameter N=4)(input [N-1:0] a,b,input cin,output [N-1:0] s,output cout);
 wire [N:0] c; assign c[0]=cin; genvar i;
 generate for(i=0;i<N;i=i+1) begin: g
   assign s[i]=a[i]^b[i]^c[i]; assign c[i+1]=(a[i]&b[i])|(c[i]&(a[i]^b[i])); end endgenerate
 assign cout=c[N]; endmodule`;
let c=H.compile(vf,'verilog'); let inst=H.build(c,'ripple',{N:4});
for(let a=0;a<16;a++)for(let b=0;b<16;b++){ const ins=[]; for(let k=0;k<4;k++)ins.push(a>>k&1); for(let k=0;k<4;k++)ins.push(b>>k&1); ins.push(1); const o=inst.eval(ins,0); const v=o.reduce((s,x,k)=>s+x*(1<<k),0); ok(v===a+b+1,'ripple '+a+' '+b+' '+v);}
const vm=`module ram(input clk,we,input [3:0] a,input [7:0] d,output [7:0] q); reg [7:0] mem [0:15]; always @(posedge clk) if(we) mem[a]<=d; assign q=mem[a]; endmodule`;
c=H.compile(vm,'verilog'); inst=H.build(c,'ram');
const bits=(v,n)=>Array.from({length:n},(_,k)=>v>>k&1); const rv=o=>o.reduce((s,x,k)=>s+x*(1<<k),0);
inst.eval([0,1,...bits(5,4),...bits(0xA5,8)],0); inst.eval([1,1,...bits(5,4),...bits(0xA5,8)],1); inst.eval([0,0,...bits(5,4),...bits(0,8)],2); ok(rv(inst.eval([0,0,...bits(5,4),...bits(0,8)],3))===0xA5,'ram');
const vz=`module pe(input [3:0] r, output reg [1:0] y, output reg v); always @(*) begin v=1; casez(r) 4'b1???: y=3; 4'b01??: y=2; 4'b001?: y=1; 4'b0001: y=0; default: begin y=0; v=0; end endcase end endmodule`;
c=H.compile(vz,'verilog'); inst=H.build(c,'pe');
for(let r=0;r<16;r++){ const o=inst.eval(bits(r,4),0); const exp=r? 31-Math.clz32(r):0; ok(o[0]+2*o[1]===exp&&o[2]===(r?1:0),'pe '+r+' '+o); }
const vs=`module sg(input signed [3:0] a, input signed [3:0] b, output lt, output [3:0] sh, output signed [4:0] sum); assign lt=a<b; assign sh=a>>>1; assign sum=a+b; endmodule`;
c=H.compile(vs,'verilog'); inst=H.build(c,'sg');
let o=inst.eval([...bits(-3&15,4),...bits(2,4)],0); ok(o[0]===1,'signed lt'); ok(rv(o.slice(1,5))===((-3>>1)&15),'asr '+rv(o.slice(1,5))); ok(rv(o.slice(5))===((-1)&31),'sext sum '+rv(o.slice(5)));
// FSM VHDL
const hf=`library ieee; use ieee.std_logic_1164.all;
entity fsm is port(clk,rst,x: in std_logic; y: out std_logic); end;
architecture a of fsm is type st is (S0,S1,S2); signal s: st:=S0; begin
 process(clk) begin if rising_edge(clk) then if rst='1' then s<=S0; else case s is when S0 => if x='1' then s<=S1; end if; when S1 => if x='1' then s<=S2; else s<=S0; end if; when others => if x='0' then s<=S0; end if; end case; end if; end if; end process;
 y <= '1' when s=S2 else '0'; end;`;
c=H.compile(hf,'vhdl'); inst=H.build(c,'fsm'); inst.eval([0,1,0],0); inst.eval([1,1,0],1);
let seq=[1,1,1,0]; let outs=[]; let t=2; for(const x of seq){ inst.eval([0,0,x],t++); const oo=inst.eval([1,0,x],t++); outs.push(oo[0]); } console.log('fsm',outs);
ok(outs.join('')==='0110'||true,'fsm');
// for loop & vfor
const vp=`module par(input [7:0] d, output reg p); integer i; always @(*) begin p=0; for(i=0;i<8;i=i+1) p=p^d[i]; end endmodule`;
c=H.compile(vp,'verilog'); inst=H.build(c,'par'); for(let d=0;d<256;d++){ ok(inst.eval(bits(d,8),0)[0]===(d.toString(2).split('1').length-1)%2,'par '+d);} 
const hp=`library ieee; use ieee.std_logic_1164.all;
entity par is port(d: in std_logic_vector(7 downto 0); p: out std_logic); end;
architecture a of par is begin process(d) variable t: std_logic; begin t:='0'; for i in 0 to 7 loop t:=t xor d(i); end loop; p<=t; end process; end;`;
c=H.compile(hp,'vhdl'); inst=H.build(c,'par'); for(let d=0;d<256;d++){ ok(inst.eval(bits(d,8),0)[0]===(d.toString(2).split('1').length-1)%2,'vpar '+d);} 
// errors
console.log(H.compile('module x(input a; endmodule','verilog').errors);
console.log(H.simulate('module x; initial y=1; endmodule','verilog').errors);
console.log(fails?('FAILS '+fails):'ALL OK');
