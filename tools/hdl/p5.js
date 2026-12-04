/* LogicLab Pro v5 — HDL examples (Verilog + VHDL), testbenches and the "HDL" unit of the guided course */
(function () {
'use strict';
const { L, W, SW, LED, CK, BI } = window.LL;
const VH = 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n\n';
/* ---------------------------------------------------------------- designs (each in Verilog and VHDL) */
const D = [
{ id: 'gates', name: 'Basic gates', sub: 'AND, OR, XOR, NAND from two inputs', how: 'Flip A and B: each output is one concurrent assignment (assign / <=). Statements run in parallel — order does not matter.',
v: `module gates (input a, b, output y_and, y_or, y_xor, y_nand);
  assign y_and  = a & b;
  assign y_or   = a | b;
  assign y_xor  = a ^ b;
  assign y_nand = ~(a & b);
endmodule
`,
h: `library ieee;
use ieee.std_logic_1164.all;

entity gates is
  port (a, b : in std_logic;
        y_and, y_or, y_xor, y_nand : out std_logic);
end entity;

architecture rtl of gates is
begin
  y_and  <= a and b;
  y_or   <= a or b;
  y_xor  <= a xor b;
  y_nand <= a nand b;
end architecture;
` },
{ id: 'fulladder', name: 'Full adder from two half adders', sub: 'Structural design: module / entity instances', how: 'The top module instantiates two half adders and an OR gate. Open the code to see named port connections (.a(a) / port map).',
v: `module half_adder (input a, b, output s, c);
  assign s = a ^ b;
  assign c = a & b;
endmodule

module full_adder (input a, b, cin, output sum, cout);
  wire s1, c1, c2;
  half_adder h1 (.a(a),  .b(b),   .s(s1),  .c(c1));
  half_adder h2 (.a(s1), .b(cin), .s(sum), .c(c2));
  assign cout = c1 | c2;
endmodule
`,
h: `library ieee;
use ieee.std_logic_1164.all;

entity half_adder is
  port (a, b : in std_logic; s, c : out std_logic);
end entity;
architecture rtl of half_adder is
begin
  s <= a xor b;
  c <= a and b;
end architecture;

library ieee;
use ieee.std_logic_1164.all;

entity full_adder is
  port (a, b, cin : in std_logic; sum, cout : out std_logic);
end entity;
architecture rtl of full_adder is
  component half_adder is
    port (a, b : in std_logic; s, c : out std_logic);
  end component;
  signal s1, c1, c2 : std_logic;
begin
  h1 : half_adder port map (a => a,  b => b,   s => s1,  c => c1);
  h2 : half_adder port map (a => s1, b => cin, s => sum, c => c2);
  cout <= c1 or c2;
end architecture;
`, top: 'full_adder' },
{ id: 'mux4', name: '4-to-1 multiplexer', sub: 'case statement / with-select', how: 'Set s1 s0 to choose which data input d0…d3 reaches y.',
v: `module mux4 (input [3:0] d, input [1:0] s, output reg y);
  always @(*) begin
    case (s)
      2'd0: y = d[0];
      2'd1: y = d[1];
      2'd2: y = d[2];
      default: y = d[3];
    endcase
  end
endmodule
`,
h: `library ieee;
use ieee.std_logic_1164.all;

entity mux4 is
  port (d : in  std_logic_vector(3 downto 0);
        s : in  std_logic_vector(1 downto 0);
        y : out std_logic);
end entity;

architecture rtl of mux4 is
begin
  with s select
    y <= d(0) when "00",
         d(1) when "01",
         d(2) when "10",
         d(3) when others;
end architecture;
` },
{ id: 'decoder', name: '3-to-8 decoder with enable', sub: 'One-hot output', how: 'With en = 1 exactly one output y0…y7 lights, selected by the 3-bit input a.',
v: `module decoder38 (input [2:0] a, input en, output [7:0] y);
  assign y = en ? (8'b1 << a) : 8'b0;
endmodule
`,
h: VH + `entity decoder38 is
  port (a  : in  std_logic_vector(2 downto 0);
        en : in  std_logic;
        y  : out std_logic_vector(7 downto 0));
end entity;

architecture rtl of decoder38 is
begin
  process (a, en)
  begin
    y <= (others => '0');
    if en = '1' then
      y(to_integer(unsigned(a))) <= '1';
    end if;
  end process;
end architecture;
`, on: ['en'] },
{ id: 'adder4', name: '4-bit ripple-carry adder', sub: 'generate loop (for … generate)', how: 'A + B + cin = {cout, s}. The carry chain is built by a generate loop of full adders.',
v: `module ripple #(parameter N = 4) (input [N-1:0] a, b, input cin, output [N-1:0] s, output cout);
  wire [N:0] c;
  assign c[0] = cin;
  genvar i;
  generate
    for (i = 0; i < N; i = i + 1) begin : stage
      assign s[i]   = a[i] ^ b[i] ^ c[i];
      assign c[i+1] = (a[i] & b[i]) | (c[i] & (a[i] ^ b[i]));
    end
  endgenerate
  assign cout = c[N];
endmodule
`,
h: `library ieee;
use ieee.std_logic_1164.all;

entity ripple is
  generic (N : integer := 4);
  port (a, b : in  std_logic_vector(N-1 downto 0);
        cin  : in  std_logic;
        s    : out std_logic_vector(N-1 downto 0);
        cout : out std_logic);
end entity;

architecture rtl of ripple is
  signal c : std_logic_vector(N downto 0);
begin
  c(0) <= cin;
  g : for i in 0 to N-1 generate
    s(i)   <= a(i) xor b(i) xor c(i);
    c(i+1) <= (a(i) and b(i)) or (c(i) and (a(i) xor b(i)));
  end generate;
  cout <= c(N);
end architecture;
` },
{ id: 'comp4', name: '4-bit magnitude comparator', sub: 'Relational operators', how: 'Compare the 4-bit numbers a and b; exactly one of gt, eq, lt is 1.',
v: `module comp4 (input [3:0] a, b, output gt, eq, lt);
  assign gt = (a > b);
  assign eq = (a == b);
  assign lt = (a < b);
endmodule
`,
h: VH + `entity comp4 is
  port (a, b : in std_logic_vector(3 downto 0);
        gt, eq, lt : out std_logic);
end entity;

architecture rtl of comp4 is
begin
  gt <= '1' when unsigned(a) >  unsigned(b) else '0';
  eq <= '1' when unsigned(a) =  unsigned(b) else '0';
  lt <= '1' when unsigned(a) <  unsigned(b) else '0';
end architecture;
` },
{ id: 'reg4', name: '4-bit register (enable + async reset)', sub: 'Clocked process', how: 'Set d, raise en, then the rising edge of clk stores d in q. Press rst to clear q at once (asynchronous).',
v: `module reg4 (input clk, rst, en, input [3:0] d, output reg [3:0] q);
  always @(posedge clk or posedge rst) begin
    if (rst)     q <= 4'b0000;
    else if (en) q <= d;
  end
endmodule
`,
h: `library ieee;
use ieee.std_logic_1164.all;

entity reg4 is
  port (clk, rst, en : in  std_logic;
        d : in  std_logic_vector(3 downto 0);
        q : out std_logic_vector(3 downto 0));
end entity;

architecture rtl of reg4 is
begin
  process (clk, rst)
  begin
    if rst = '1' then
      q <= "0000";
    elsif rising_edge(clk) then
      if en = '1' then q <= d; end if;
    end if;
  end process;
end architecture;
`, clk: 1, on: ['en'] },
{ id: 'counter4', name: '4-bit up/down counter', sub: 'Synchronous reset, enable, direction', how: 'The clock counts up (up = 1) or down. Press rst to return to 0.',
v: `module counter4 (input clk, rst, en, up, output reg [3:0] q);
  always @(posedge clk) begin
    if (rst)     q <= 0;
    else if (en) q <= up ? q + 1 : q - 1;
  end
endmodule
`,
h: VH + `entity counter4 is
  port (clk, rst, en, up : in std_logic;
        q : out std_logic_vector(3 downto 0));
end entity;

architecture rtl of counter4 is
  signal r : unsigned(3 downto 0) := (others => '0');
begin
  process (clk)
  begin
    if rising_edge(clk) then
      if rst = '1' then
        r <= (others => '0');
      elsif en = '1' then
        if up = '1' then r <= r + 1; else r <= r - 1; end if;
      end if;
    end if;
  end process;
  q <= std_logic_vector(r);
end architecture;
`, clk: 2, on: ['en', 'up'] },
{ id: 'seg7', name: 'Hex → 7-segment decoder', sub: 'Lookup table with case', how: 'Set the 4-bit value d; seg0…seg6 (a…g) light the display. Try 0–F.', seg: 'seg',
v: `module seg7 (input [3:0] d, output reg [6:0] seg);   // seg[0]=a ... seg[6]=g
  always @(*) begin
    case (d)
      4'h0: seg = 7'h3F;  4'h1: seg = 7'h06;  4'h2: seg = 7'h5B;  4'h3: seg = 7'h4F;
      4'h4: seg = 7'h66;  4'h5: seg = 7'h6D;  4'h6: seg = 7'h7D;  4'h7: seg = 7'h07;
      4'h8: seg = 7'h7F;  4'h9: seg = 7'h6F;  4'hA: seg = 7'h77;  4'hB: seg = 7'h7C;
      4'hC: seg = 7'h39;  4'hD: seg = 7'h5E;  4'hE: seg = 7'h79;  default: seg = 7'h71;
    endcase
  end
endmodule
`,
h: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity seg7 is
  port (d   : in  std_logic_vector(3 downto 0);
        seg : out std_logic_vector(6 downto 0));   -- seg(0)=a ... seg(6)=g
end entity;

architecture rtl of seg7 is
begin
  process (d)
  begin
    case to_integer(unsigned(d)) is
      when 0 => seg <= "0111111";  when 1 => seg <= "0000110";
      when 2 => seg <= "1011011";  when 3 => seg <= "1001111";
      when 4 => seg <= "1100110";  when 5 => seg <= "1101101";
      when 6 => seg <= "1111101";  when 7 => seg <= "0000111";
      when 8 => seg <= "1111111";  when 9 => seg <= "1101111";
      when 10 => seg <= "1110111"; when 11 => seg <= "1111100";
      when 12 => seg <= "0111001"; when 13 => seg <= "1011110";
      when 14 => seg <= "1111001"; when others => seg <= "1110001";
    end case;
  end process;
end architecture;
` },
{ id: 'lfsr', name: '4-bit LFSR (pseudo-random)', sub: 'Shift register with XOR feedback', how: 'Every clock the register shifts left and a new bit = q3 XOR q2 enters. It visits 15 different states before repeating.',
v: `module lfsr4 (input clk, rst, output reg [3:0] q);
  always @(posedge clk or posedge rst) begin
    if (rst) q <= 4'b0001;
    else     q <= {q[2:0], q[3] ^ q[2]};
  end
endmodule
`,
h: `library ieee;
use ieee.std_logic_1164.all;

entity lfsr4 is
  port (clk, rst : in std_logic;
        q : out std_logic_vector(3 downto 0));
end entity;

architecture rtl of lfsr4 is
  signal r : std_logic_vector(3 downto 0) := "0001";
begin
  process (clk, rst)
  begin
    if rst = '1' then
      r <= "0001";
    elsif rising_edge(clk) then
      r <= r(2 downto 0) & (r(3) xor r(2));
    end if;
  end process;
  q <= r;
end architecture;
`, clk: 4 },
{ id: 'traffic', name: 'Traffic-light state machine', sub: 'FSM with states and a timer', how: 'RED → GREEN → YELLOW → RED. A small counter makes every state last 4 clock ticks.',
v: `module traffic (input clk, rst, output red, yellow, green);
  localparam S_RED = 0, S_GREEN = 1, S_YEL = 2;
  reg [1:0] state;
  reg [1:0] t;
  always @(posedge clk or posedge rst) begin
    if (rst) begin state <= S_RED; t <= 0; end
    else if (t == 3) begin
      t <= 0;
      case (state)
        S_RED:   state <= S_GREEN;
        S_GREEN: state <= S_YEL;
        default: state <= S_RED;
      endcase
    end else t <= t + 1;
  end
  assign red    = (state == S_RED);
  assign green  = (state == S_GREEN);
  assign yellow = (state == S_YEL);
endmodule
`,
h: VH + `entity traffic is
  port (clk, rst : in std_logic;
        red, yellow, green : out std_logic);
end entity;

architecture rtl of traffic is
  type state_t is (S_RED, S_GREEN, S_YEL);
  signal state : state_t := S_RED;
  signal t : unsigned(1 downto 0) := "00";
begin
  process (clk, rst)
  begin
    if rst = '1' then
      state <= S_RED; t <= "00";
    elsif rising_edge(clk) then
      if t = 3 then
        t <= "00";
        case state is
          when S_RED   => state <= S_GREEN;
          when S_GREEN => state <= S_YEL;
          when others  => state <= S_RED;
        end case;
      else
        t <= t + 1;
      end if;
    end if;
  end process;
  red    <= '1' when state = S_RED   else '0';
  green  <= '1' when state = S_GREEN else '0';
  yellow <= '1' when state = S_YEL   else '0';
end architecture;
`, clk: 2 },
{ id: 'alu4', name: '4-bit ALU', sub: 'add, subtract, AND, OR + zero flag', how: 'op = 00 add, 01 subtract, 10 AND, 11 OR. The zero flag is 1 when the result is 0.', clk: 0,
v: `module alu4 (input [3:0] a, b, input [1:0] op, output reg [3:0] y, output zero);
  always @(*) begin
    case (op)
      2'b00: y = a + b;
      2'b01: y = a - b;
      2'b10: y = a & b;
      default: y = a | b;
    endcase
  end
  assign zero = (y == 4'b0000);
endmodule
`,
h: VH + `entity alu4 is
  port (a, b : in  std_logic_vector(3 downto 0);
        op   : in  std_logic_vector(1 downto 0);
        y    : out std_logic_vector(3 downto 0);
        zero : out std_logic);
end entity;

architecture rtl of alu4 is
  signal r : std_logic_vector(3 downto 0);
begin
  with op select
    r <= std_logic_vector(unsigned(a) + unsigned(b)) when "00",
         std_logic_vector(unsigned(a) - unsigned(b)) when "01",
         a and b when "10",
         a or b  when others;
  y    <= r;
  zero <= '1' when r = "0000" else '0';
end architecture;
` },
{ id: 'rom', name: '16 × 8 ROM lookup', sub: 'Memory array initialised in code', how: 'Address a selects one of 16 stored bytes. Edit the table in the code to store your own data.',
v: `module rom16 (input [3:0] a, output [7:0] q);
  reg [7:0] mem [0:15];
  integer i;
  initial begin
    for (i = 0; i < 16; i = i + 1) mem[i] = i * 17;   // 00 11 22 ... FF
  end
  assign q = mem[a];
endmodule
`,
h: VH + `entity rom16 is
  port (a : in  std_logic_vector(3 downto 0);
        q : out std_logic_vector(7 downto 0));
end entity;

architecture rtl of rom16 is
  type mem_t is array (0 to 15) of std_logic_vector(7 downto 0);
  signal mem : mem_t;
begin
  init : for i in 0 to 15 generate
    mem(i) <= std_logic_vector(to_unsigned(i * 17, 8));
  end generate;
  q <= mem(to_integer(unsigned(a)));
end architecture;
` }
];
const byId = {}; D.forEach(d => byId[d.id] = d);

/* ---------------------------------------------------------------- testbenches */
const T = [
{ id: 'tb_counter_v', lang: 'verilog', name: 'Counter testbench ($display + waveform)', sub: 'Clock generator, reset, self-checking', how: 'Runs in the HDL Lab: watch q count in the waveform and the $display lines below it.',
  code: `\`timescale 1ns/1ps
module counter (input clk, rst, output reg [3:0] q);
  always @(posedge clk) if (rst) q <= 0; else q <= q + 1;
endmodule

module tb;
  reg clk = 0, rst = 1;
  wire [3:0] q;
  counter dut (.clk(clk), .rst(rst), .q(q));

  always #5 clk = ~clk;              // 100 MHz clock

  initial begin
    #12 rst = 0;                      // release reset
    #100 $display("after 100 ns: q = %d", q);
    #60  $display("after 160 ns: q = %b (wrapped)", q);
    $finish;
  end
endmodule
` },
{ id: 'tb_adder_v', lang: 'verilog', name: 'Full-adder exhaustive test', sub: 'for loop over all 8 input combinations', how: 'Tries every input, prints a truth table and counts mismatches against the expected sum.',
  code: `module full_adder (input a, b, cin, output sum, cout);
  assign sum  = a ^ b ^ cin;
  assign cout = (a & b) | (cin & (a ^ b));
endmodule

module tb;
  reg a, b, cin;
  wire sum, cout;
  integer i, errors;
  full_adder dut (.a(a), .b(b), .cin(cin), .sum(sum), .cout(cout));

  initial begin
    errors = 0;
    for (i = 0; i < 8; i = i + 1) begin
      {a, b, cin} = i;
      #10;
      $display("%b + %b + %b = %b%b", a, b, cin, cout, sum);
      if ({cout, sum} !== a + b + cin) errors = errors + 1;
    end
    $display("done, %d errors", errors);
    $finish;
  end
endmodule
` },
{ id: 'tb_traffic_v', lang: 'verilog', name: 'Traffic-light FSM testbench', sub: '$monitor prints on every change', how: 'Watch red / yellow / green change over 60 ns of simulated time.',
  code: `module traffic (input clk, rst, output red, yellow, green);
  reg [1:0] state, t;
  always @(posedge clk or posedge rst)
    if (rst) begin state <= 0; t <= 0; end
    else if (t == 3) begin t <= 0; state <= (state == 2) ? 0 : state + 1; end
    else t <= t + 1;
  assign red = (state == 0);  assign green = (state == 1);  assign yellow = (state == 2);
endmodule

module tb;
  reg clk = 0, rst = 1;
  wire r, y, g;
  traffic dut (.clk(clk), .rst(rst), .red(r), .yellow(y), .green(g));
  always #1 clk = ~clk;
  initial begin
    $monitor("R=%b Y=%b G=%b", r, y, g);
    #3 rst = 0;
    #60 $finish;
  end
endmodule
` },
{ id: 'tb_counter_h', lang: 'vhdl', name: 'Counter testbench (clock process + report)', sub: 'wait for, report, waveform', how: 'Runs in the HDL Lab: a clock process toggles every 5 ns and a stimulus process reports the count.',
  code: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity tb is end entity;

architecture sim of tb is
  signal clk : std_logic := '0';
  signal rst : std_logic := '1';
  signal q   : unsigned(3 downto 0) := (others => '0');
begin
  clkgen : process
  begin
    clk <= '0'; wait for 5 ns;
    clk <= '1'; wait for 5 ns;
  end process;

  dut : process (clk)
  begin
    if rising_edge(clk) then
      if rst = '1' then q <= (others => '0'); else q <= q + 1; end if;
    end if;
  end process;

  stim : process
  begin
    wait for 12 ns;  rst <= '0';
    wait for 100 ns; report "q after 100 ns = " & integer'image(to_integer(q));
    wait for 60 ns;  report "q after 160 ns = " & integer'image(to_integer(q));
    wait;
  end process;
end architecture;
` },
{ id: 'tb_and_h', lang: 'vhdl', name: 'AND gate test with assert', sub: 'assert … report … severity', how: 'Three vectors are applied; a failed assert would print an Error line.',
  code: `library ieee;
use ieee.std_logic_1164.all;

entity tb is end entity;

architecture sim of tb is
  signal a, b, y : std_logic := '0';
begin
  y <= a and b;                      -- device under test

  process
  begin
    a <= '0'; b <= '0'; wait for 10 ns;
    assert y = '0' report "0 AND 0 failed" severity error;
    a <= '1';           wait for 10 ns;
    assert y = '0' report "1 AND 0 failed" severity error;
    b <= '1';           wait for 10 ns;
    assert y = '1' report "1 AND 1 failed" severity error;
    report "AND gate test finished";
    wait;
  end process;
end architecture;
` }
];

/* ---------------------------------------------------------------- snippets for the HDL Lab */
window.HDL_SNIPPETS = [];
D.forEach(d => { HDL_SNIPPETS.push({ name: d.name, lang: 'verilog', code: d.v }); HDL_SNIPPETS.push({ name: d.name, lang: 'vhdl', code: d.h }); });
T.forEach(t => HDL_SNIPPETS.push({ name: 'TB · ' + t.name, lang: t.lang, code: t.code }));
HDL_SNIPPETS.push({ name: 'Empty testbench skeleton', lang: 'verilog', code: '`timescale 1ns/1ps\nmodule tb;\n  reg clk = 0;\n  always #5 clk = ~clk;\n  initial begin\n    #100 $display("done");\n    $finish;\n  end\nendmodule\n' });
HDL_SNIPPETS.push({ name: 'Empty testbench skeleton', lang: 'vhdl', code: 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity tb is end entity;\n\narchitecture sim of tb is\n  signal clk : std_logic := \'0\';\nbegin\n  clk <= not clk after 5 ns;\n  process\n  begin\n    wait for 100 ns;\n    report "done";\n    wait;\n  end process;\nend architecture;\n' });

/* ---------------------------------------------------------------- canvas builder */
const COL = ['#10b981', '#f59e0b', '#06b6d4', '#f43f5e', '#a855f7', '#22c55e', '#38bdf8', '#fb923c'];
function demo(d, lang) {
    const h = L('HDL', 560, 300, 'DUT', { lang: lang === 'v' ? 'verilog' : 'vhdl', code: lang === 'v' ? d.v : d.h, top: d.top || '' });
    const nI = h.inputs.length, sx = h.x - h.w / 2 - 170, on = d.on || [];
    h.inputs.forEach((p, i) => {
        const y = h.y + (i - (nI - 1) / 2) * 50, nm = p.name;
        let s;
        if (/^(clk|clock)$/i.test(nm)) s = CK(sx, y, nm.toUpperCase(), d.clk || 2);
        else if (/^(rst|reset|clr)$/i.test(nm)) s = L('BUTTON', sx, y, nm.toUpperCase(), {}, true);
        else s = SW(sx, y, nm, on.includes(nm));
        W(s, 0, h, i);
    });
    const segPins = [], other = [];
    h.outputs.forEach((p, i) => { if (d.seg && new RegExp('^' + d.seg + '\\d$').test(p.name)) segPins.push(i); else other.push(i); });
    const ox = h.x + h.w / 2 + 170, nO = other.length + (segPins.length ? 2 : 0);
    other.forEach((i, k) => W(h, i, LED(ox, h.y + (k - (nO - 1) / 2) * 40, h.outputs[i].name, COL[k % COL.length]), 0));
    if (segPins.length) { const sg = L('SEVENSEG', ox + 20, h.y, 'HEX', { mode: 'RAW' }); segPins.forEach((i, k) => W(h, i, sg, k)); }
    return h;
}
const openCode = (code, lang) => () => { const c = state.components.find(x => x.type === 'HDL'); hdlUI.open(code, lang, c ? c.id : null); setTimeout(fitView, 60); };
window.EXAMPLES = window.EXAMPLES || [];
D.forEach(d => ['v', 'h'].forEach(l => {
    const lang = l === 'v' ? 'verilog' : 'vhdl', code = l === 'v' ? d.v : d.h;
    EXAMPLES.push({ id: `hdl_${d.id}_${l}`, grp: 'hdl', sec: l === 'v' ? 'Verilog' : 'VHDL', name: d.name, sub: d.sub, how: d.how + ' — double-click the HDL part to edit its code.', build() { demo(d, l); }, after: openCode(code, lang) });
}));
T.forEach(t => EXAMPLES.push({ id: 'hdl_' + t.id, grp: 'hdl', sec: 'Testbenches', name: t.name, sub: t.sub, how: t.how, build() { }, after() { hdlUI.open(t.code, t.lang, null); setTimeout(() => hdlUI.runTB(), 80); } }));

/* ---------------------------------------------------------------- guided HDL course */
const U = PROJECT_UNITS.length; PROJECT_UNITS.push('7 · HDL: Verilog & VHDL');
const P = (id, name, lvl, goal, steps, parts, build, after) => PROJECTS.push({ id, unit: U, name, lvl, goal, steps, parts, build, after });
const dp = (id, l) => ({ build() { demo(byId[id], l); }, after: openCode(l === 'v' ? byId[id].v : byId[id].h, l === 'v' ? 'verilog' : 'vhdl') });
const add = (id, name, lvl, goal, steps, parts, did, l) => { const x = dp(did, l); P(id, name, lvl, goal, steps, parts, x.build, x.after); };
add('hdl_hello', 'Hello, Verilog: your first module', 'Beginner', 'Describe hardware with text: a module with ports and continuous assignments.',
    ['The HDL Lab opened next to the canvas. The HDL part (DUT) on the canvas IS this code.', 'Flip switches A and B and watch the four outputs. Each “assign” line is a gate that is always active.', 'Edit the code: change y_and to  a | b  then press “↻ Apply to part”. The part updates, wires stay connected.', 'Add a new output, e.g. “output y_nor” + “assign y_nor = ~(a | b);” and Apply again — a new pin appears (reconnect it to a new LED).'], 'HDL part, 2 switches, 4 LEDs', 'gates', 'v');
add('hdl_hello_vhdl', 'Hello, VHDL: entity and architecture', 'Beginner', 'Same circuit in VHDL: the entity is the pin-out, the architecture is the behaviour.',
    ['This lesson loaded the VHDL version of the previous circuit. Compare the two descriptions line by line.', 'entity = ports (the box with pins). architecture = what is inside.', 'VHDL is case-insensitive and strongly typed: std_logic is one wire, std_logic_vector(3 downto 0) is a bus.', 'Use “Check” after every edit: errors are shown with their line number.'], 'HDL part, 2 switches, 4 LEDs', 'gates', 'h');
add('hdl_mux_p', 'Multiplexer with case', 'Beginner', 'Use a procedural block (always @* / process) with a case statement.',
    ['Switch s0, s1 select which data input is routed to y.', 'In Verilog “always @(*)” re-runs whenever an input changes; every branch of the case must assign y, otherwise a latch is inferred.', 'Challenge: make it an 8-to-1 multiplexer (3 select bits).'], 'HDL part, 6 switches, LED', 'mux4', 'v');
add('hdl_dec_p', '3-to-8 decoder in VHDL', 'Beginner', 'Index a vector with a computed number and use default assignments in a process.',
    ['Set en = 1 and change a: one output at a time lights up.', 'The process first sets all outputs to 0 (a default), then overrides one bit — a very common coding style.', 'Challenge: add an active-low enable.'], 'HDL part, 4 switches, 8 LEDs', 'decoder', 'h');
add('hdl_fa_p', 'Structural design: full adder from half adders', 'Intermediate', 'Build bigger blocks by instantiating smaller modules.',
    ['The editor shows two modules: half_adder and full_adder. The top module (full_adder) is the part on the canvas — pick another top in the HDL Lab drop-down to see the half adder alone.', 'Instances use named connections: .a(a) means “port a of the child connects to my signal a”.', 'Try all 8 input combinations and compare with the truth table of a full adder.'], 'HDL part, 3 switches, 2 LEDs', 'fulladder', 'v');
add('hdl_gen_p', 'Parameters and generate (VHDL)', 'Intermediate', 'Write one description that scales: a generic width N and a for-generate loop.',
    ['The adder has generic N = 4. Each loop iteration creates one full-adder slice that is wired into the carry chain.', 'Change “generic (N : integer := 4)” to 3 and press Apply: the ports shrink to 3 bits.', 'Add 1111 + 0001 and look at cout.'], 'HDL part, 9 switches, 5 LEDs', 'adder4', 'h');
add('hdl_reg_p', 'Clocked logic: register with async reset', 'Intermediate', 'Understand edge-triggered processes and asynchronous reset.',
    ['Set d = 1011 and en = 1. Nothing happens until the clock rises (clk runs at 1 Hz).', 'Press and hold RST: q clears immediately, without waiting for a clock edge — that is why rst is in the sensitivity list.', 'Turn en off: q keeps its value (the flip-flops remember).'], 'HDL part, clock, button, switches, 4 LEDs', 'reg4', 'h');
add('hdl_cnt_p', 'Up/down counter in Verilog', 'Intermediate', 'Use non-blocking assignments (<=) for sequential logic.',
    ['Toggle “up” to change direction, “en” to pause, press RST to return to 0.', 'Inside clocked blocks use <= : all registers update together at the clock edge.', 'Challenge: add a load input and a 4-bit data input.'], 'HDL part, clock, 3 inputs, 4 LEDs', 'counter4', 'v');
P('hdl_seg_p', 'Mix HDL with library parts: counter + decoder + display', 'Intermediate', 'Drive an HDL decoder from a built-in counter and show it on a 7-segment display.', [
    'A library COUNTER counts 0–15 at 2 Hz and feeds the HDL part “DEC” (the hex → 7-segment decoder).', 'The seven outputs go to a RAW 7-segment display. HDL parts and ordinary parts connect with the same wires.', 'Change the case table to display your own symbols (e.g. a “snake” pattern).'], 'COUNTER, HDL part, 7-segment',
    () => { const ck = CK(120, 220, 'CLK', 2), en = L('CONST', 120, 300, 'EN', { constVal: 1 }), rs = L('BUTTON', 120, 380, 'RST', {}, true), cnt = L('COUNTER', 300, 280, 'CNT', { bits: 4 }), h = L('HDL', 560, 280, 'DEC', { lang: 'verilog', code: byId.seg7.v, top: '' }), sg = L('SEVENSEG', 800, 280, 'HEX', { mode: 'RAW' });
        W(ck, 0, cnt, 0); W(en, 0, cnt, 1); W(rs, 0, cnt, 2); for (let i = 0; i < 4; i++) W(cnt, i, h, i); for (let i = 0; i < 7; i++) W(h, i, sg, i); },
    openCode(byId.seg7.v, 'verilog'));
add('hdl_fsm_p', 'Finite-state machine: traffic light', 'Advanced', 'Write a state machine with named states and a timer.',
    ['State register + next-state logic in one clocked block; outputs decoded from the state.', 'In Verilog the states are localparam constants; in VHDL use “type state_t is (…)”.', 'Change “t == 3” to 7 for slower lights, or add a pedestrian state.', 'Open the Examples list → Testbenches → “Traffic-light FSM testbench” to simulate it without any switches.'], 'HDL part, clock, button, 3 LEDs', 'traffic', 'v');
add('hdl_lfsr_p', 'LFSR: a random-number generator', 'Advanced', 'Shift and concatenate: {q[2:0], feedback}.',
    ['After RST the register holds 0001; each clock shifts left and inserts q3 XOR q2.', 'Count the states: 15 different non-zero values before it repeats (a maximal-length sequence).', 'Challenge: widen to 8 bits with taps 7,5,4,3.'], 'HDL part, clock, button, 4 LEDs', 'lfsr', 'v');
P('hdl_alu_p', 'ALU with bus inputs and hex display', 'Advanced', 'Combine HDL with BUSIN number sources and BCD display.', [
    'Two 4-bit number sources (A and B) and two op switches feed the HDL ALU. The result shows on a hex display; Z lights when the result is zero.', 'op 00 add · 01 subtract · 10 AND · 11 OR. Note how 3 − 5 wraps around to 14 (modulo 16).', 'Extend it: add XOR and a shift-left operation using op as 3 bits.'], 'BUSIN ×2, switches, HDL part, 7-segment, LED',
    () => { const a = BI(120, 180, 'A', 4, 6), b = BI(120, 330, 'B', 4, 3), o0 = SW(120, 440, 'op0'), o1 = SW(120, 500, 'op1'), h = L('HDL', 480, 330, 'ALU', { lang: 'vhdl', code: byId.alu4.h, top: '' }), hx = L('SEVENSEG', 780, 300, 'RESULT', { mode: 'BCD' }), z = LED(780, 420, 'ZERO', '#f59e0b');
        for (let i = 0; i < 4; i++) { W(a, i, h, i); W(b, i, h, 4 + i); W(h, i, hx, i); } W(o0, 0, h, 8); W(o1, 0, h, 9); W(h, 4, z, 0); },
    openCode(byId.alu4.h, 'vhdl'));
add('hdl_rom_p', 'Memory in HDL: a 16 × 8 ROM', 'Advanced', 'Declare an array, fill it at start-up and read it with an address.',
    ['The loop in the initial block (or generate in VHDL) writes 0x00, 0x11, 0x22 … 0xFF.', 'Set the address a and read the 8 data bits q0…q7.', 'Replace the loop by explicit values to store a message or a lookup table.'], 'HDL part, 4 switches, 8 LEDs', 'rom', 'v');
P('hdl_tb_p', 'Testbench: verify a design automatically', 'Advanced', 'Write code that drives a design and checks the answers — no switches needed.', [
    'The HDL Lab loaded a testbench and ran it. The waveform shows every top-level signal against time; the console shows $display output.', 'A testbench has no ports. It creates the clock (always #5 clk = ~clk), applies inputs (initial block with # delays) and checks results.', 'Change the “for” loop or the delays and press “▶ Run testbench” again.', 'VHDL equivalent: examples “Counter testbench (clock process + report)” and “AND gate test with assert”.'], 'HDL Lab only',
    () => { }, () => { hdlUI.open(T[1].code, 'verilog', null); setTimeout(() => hdlUI.runTB(), 80); });
P('hdl_cpu_p', '★ HDL capstone: a tiny CPU in Verilog', 'Advanced', 'Program counter, ROM, instruction decoder and accumulator in one module.', [
    'The module mini_cpu runs a 6-instruction program stored as a case table: LDI 5, then a SUB/JNZ loop counts the accumulator down to 0, then LDI 9, ADD 6 and HLT.', 'Watch ACC (hex display) and PC (LEDs) at 2 Hz. Press RST to run the program again. HALT lights when the CPU stops.', 'Instruction = [op(4 bits) | operand(4 bits)]: 1 LDI, 2 ADD, 3 SUB, 4 JNZ, 5 HLT.', 'Edit the ROM table to write your own program, e.g. count up to 12, then Apply.'], 'HDL part, clock, button, 7-segment, LEDs',
    () => { const ck = CK(120, 220, 'CLK', 2), rs = L('BUTTON', 120, 330, 'RST', {}, true), h = L('HDL', 480, 280, 'CPU', { lang: 'verilog', code: CPU, top: '' }), hx = L('SEVENSEG', 800, 180, 'ACC', { mode: 'BCD' }); W(ck, 0, h, 0); W(rs, 0, h, 1);
        for (let i = 0; i < 4; i++) { W(h, i, hx, i); W(h, 4 + i, LED(800, 280 + i * 44, 'PC' + i, '#06b6d4'), 0); } W(h, 8, LED(800, 480, 'HALT', '#f43f5e'), 0); },
    () => { const c = state.components.find(x => x.type === 'HDL'); hdlUI.open(CPU, 'verilog', c ? c.id : null); setTimeout(fitView, 60); });
var CPU = `module mini_cpu (input clk, rst, output [3:0] acc_o, output [3:0] pc_o, output halted);
  reg [3:0] pc, acc;
  reg [7:0] instr;
  reg halt;
  wire [3:0] op  = instr[7:4];
  wire [3:0] imm = instr[3:0];

  always @(*) begin                 // program ROM: {op, operand}
    case (pc)
      4'd0: instr = 8'h15;          // LDI 5
      4'd1: instr = 8'h31;          // SUB 1
      4'd2: instr = 8'h41;          // JNZ 1
      4'd3: instr = 8'h19;          // LDI 9
      4'd4: instr = 8'h26;          // ADD 6
      default: instr = 8'h50;       // HLT
    endcase
  end

  always @(posedge clk or posedge rst) begin
    if (rst) begin pc <= 0; acc <= 0; halt <= 0; end
    else if (!halt) begin
      pc <= pc + 1;
      case (op)
        4'd1: acc <= imm;
        4'd2: acc <= acc + imm;
        4'd3: acc <= acc - imm;
        4'd4: if (acc != 0) pc <= imm;
        4'd5: begin halt <= 1; pc <= pc; end
      endcase
    end
  end
  assign acc_o = acc;
  assign pc_o = pc;
  assign halted = halt;
endmodule
`;
HDL_SNIPPETS.push({ name: 'Tiny CPU (capstone)', lang: 'verilog', code: CPU });

/* ---------------------------------------------------------------- list rendering + loader hooks */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const _rl = window.renderLists;
window.renderLists = function () {
    _rl();
    const ex = document.getElementById('examples-list'); if (!ex) return;
    const sec = (name, cls) => { const L2 = EXAMPLES.filter(e => e.grp === 'hdl' && e.sec === name); return `<div class="border-t border-slate-800 pt-3"><h3 class="text-[11px] font-bold ${cls} uppercase tracking-wider mb-2">HDL · ${name} <span class="text-slate-600">(${L2.length})</span></h3><div class="space-y-1.5">${L2.map(e => `<button onclick="loadPresetCircuit('${e.id}')" class="w-full text-left p-2 rounded-lg bg-slate-950/60 hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2"><div class="min-w-0"><div class="font-medium text-slate-200">${esc(e.name)}</div><div class="text-[10px] text-slate-400">${esc(e.sub)}</div></div><span class="text-emerald-400 font-mono text-[10px] shrink-0">Load →</span></button>`).join('')}</div></div>`; };
    ex.insertAdjacentHTML('beforeend', sec('Verilog', 'text-sky-400') + sec('VHDL', 'text-violet-400') + sec('Testbenches', 'text-emerald-400'));
};
const _lcd = window.loadCircuitDef;
window.loadCircuitDef = function (def, prefix, kind) { _lcd(def, prefix, kind); if (def && def.after) { try { def.after(); } catch (e) { console.error(e); } } };
window.HDL_COUNTS = { examples: D.length * 2 + T.length, projects: 15 };
})();
