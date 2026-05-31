// ─────────────────────────────────────────────────────────────────────────────
// 配电箱解谜 — 真实导线路由版
//
// 玩家看到的：一条从电源出发的导线，在各个开关节点处改变方向。
// 每个开关只决定「这段导线往哪里拐」，导线路径实时重绘。
//
// 电路物理结构（先设计正确状态，再打乱）：
//
//  16A
//   │
//  [J0: T型固定分流 8+8]
//   │8A                 8A
//  [J1: T型固定分流4+4]  [J2: T型固定分流4+4]
//   │4A    4A            │4A    4A
//  [SW1] [SW2]          [SW3] [J3: T型固定分流2+2]
//                              │2A    2A
//                             [SW4] [SW5]
//
// 5个开关，每个只有2个方向可选。
// 正确路由（唯一解）：
//   SW1(4A): 向上 → OUT_A
//   SW2(4A): 向右 → OUT_B
//   SW3(4A): 向下 → OUT_C
//   SW4(2A): 向右 → OUT_B
//   SW5(2A): 向上 → OUT_A
//
// 验算：OUT_A=4+2=6✓  OUT_B=4+2=6✓  OUT_C=4✓
// ─────────────────────────────────────────────────────────────────────────────

type RouteDir = 'A' | 'B' | 'C'

const NEEDS:  Record<RouteDir, number>  = { A:6, B:6, C:4 }
const GLABEL: Record<RouteDir, string>  = { A:'网吧总闸(6A)', B:'前台主机(6A)', C:'B区深处(4A)' }
const GCOL:   Record<RouteDir, string>  = { A:'#00ccff', B:'#ff9900', C:'#aa55ff' }

// 每个开关：两个可选方向，当前状态
interface SwNode {
  amount: number
  dir0: RouteDir   // 状态0时的目标
  dir1: RouteDir   // 状态1时的目标
  state: 0 | 1
}

export class PuzzleElectricPanel {
  active  = false
  solved  = false

  // 初始打乱状态（3个错 2个对，不能靠全翻转通关）
  // 解法：SW1→A(0), SW2→B(0), SW3→C(0), SW4→B(0), SW5→A(0)
  // 初始：SW1→B(1，错), SW2→B(0，对), SW3→A(1，错), SW4→A(1，错), SW5→A(0，对)
  // 初始反馈：A=8(过载)  B=8(过载)  C=0(完全无电) ← 引导玩家先想"C为什么没电"
  private sws: SwNode[] = [
    { amount:4, dir0:'A', dir1:'B', state:1 },  // SW1: A|B  初始→B（错）
    { amount:4, dir0:'B', dir1:'C', state:0 },  // SW2: B|C  初始→B（对）
    { amount:4, dir0:'C', dir1:'A', state:1 },  // SW3: C|A  初始→A（错，这是关键陷阱）
    { amount:2, dir0:'B', dir1:'A', state:1 },  // SW4: B|A  初始→A（错）
    { amount:2, dir0:'A', dir1:'C', state:0 },  // SW5: A|C  初始→A（对）
  ]

  private animT     = 0
  private crtT      = 0
  private overloadT: Record<RouteDir, number> = { A:0, B:0, C:0 }
  private winT      = 0
  private clickIdx  = -1
  private clickAnim = 0

  readonly W = 820
  readonly H = 530

  // ──────────────────────────────────────────────────────────────────
  // 布局坐标（所有坐标相对于面板左上角）
  // ──────────────────────────────────────────────────────────────────

  // 电源
  private SRC = { x:55, y:265 }

  // 固定 T 型分流节点
  private J0 = { x:130, y:265 }   // 16A → 8+8（上/下）
  private J1 = { x:205, y:175 }   // 8A  → 4+4（左/右）
  private J2 = { x:205, y:355 }   // 8A  → 4+4（左/右）
  private J3 = { x:290, y:400 }   // 4A  → 2+2（上/下）

  // 5 个开关节点（导线上的拐点）
  // 开关在分流树叶节点的右边，导线从叶节点水平进入开关
  private SW: Array<{x:number, y:number}> = [
    { x:380, y:120 },  // SW1(4A): J1上支路末端
    { x:380, y:230 },  // SW2(4A): J1下支路末端
    { x:380, y:315 },  // SW3(4A): J2上支路末端
    { x:380, y:400 },  // SW4(2A): J3上支路末端
    { x:380, y:448 },  // SW5(2A): J3下支路末端
  ]

  // 三个输出端（右侧）
  private OUT: Record<RouteDir, {x:number, y:number}> = {
    A: { x:700, y:120 },
    B: { x:700, y:285 },
    C: { x:700, y:450 },
  }

  // 路由导线汇聚 x（开关右侧水平出发后，转向这个 x 再上下到输出端）
  private MERGE_X = 570

  constructor(private onSolved: () => void) {}

  open()  { this.active = true }
  close() { if (!this.solved) this.active = false }
  reset() {
    const init: (0|1)[] = [1, 0, 1, 1, 0]
    this.sws.forEach((sw,i) => sw.state = init[i])
    this.overloadT = {A:0,B:0,C:0}
  }

  calcFlow(): Record<RouteDir, number> {
    const r: Record<RouteDir,number> = {A:0,B:0,C:0}
    for (const sw of this.sws) r[sw.state===0 ? sw.dir0 : sw.dir1] += sw.amount
    return r
  }

  // ── 点击 ──────────────────────────────────────────────────────────
  handleClick(mx:number, my:number, W:number, H:number): boolean {
    if (!this.active) return false
    const px=(W-this.W)/2, py=(H-this.H)/2
    const lx=mx-px, ly=my-py

    if (this.inRect(lx,ly,this.W-52,8,44,26)) { this.close(); return true }
    if (this.inRect(lx,ly,this.W/2-60,this.H-48,120,30)) { this.reset(); this.playClick(); return true }
    if (this.winT>0) return true

    for (let i=0;i<5;i++) {
      const {x,y}=this.SW[i]
      if ((lx-x)**2 + (ly-y)**2 < 28**2) {
        this.sws[i].state = this.sws[i].state===0 ? 1 : 0
        this.clickIdx=i; this.clickAnim=1
        this.playClick()
        this.checkResult()
        return true
      }
    }
    return true
  }

  private checkResult() {
    const f = this.calcFlow()
    for (const d of ['A','B','C'] as RouteDir[]) {
      if (f[d]>NEEDS[d]+0.01) { this.overloadT[d]=1.0; this.playOverload() }
    }
    if (f.A===6 && f.B===6 && f.C===4) { this.winT=3.0; this.playWin() }
  }

  // ── 更新 ──────────────────────────────────────────────────────────
  update(dt:number) {
    if (!this.active) return
    this.animT += dt; this.crtT += dt
    for (const d of ['A','B','C'] as RouteDir[]) {
      if (this.overloadT[d]>0) this.overloadT[d]-=dt
    }
    if (this.clickAnim>0) this.clickAnim=Math.max(0,this.clickAnim-dt*7)
    if (this.winT>0) {
      this.winT-=dt
      if (this.winT<=0 && !this.solved) { this.solved=true; this.active=false; this.onSolved() }
    }
  }

  // ── 渲染 ──────────────────────────────────────────────────────────
  render(ctx:CanvasRenderingContext2D, W:number, H:number) {
    if (!this.active) return
    const px=(W-this.W)/2, py=(H-this.H)/2
    ctx.save(); ctx.translate(px,py)
    const flow=this.calcFlow()

    this.drawBg(ctx)
    this.drawFixedTree(ctx)
    this.drawActiveWires(ctx, flow)
    this.drawGhostWires(ctx)
    this.drawSwitchNodes(ctx)
    this.drawOutputs(ctx, flow)
    this.drawUI(ctx)

    if (this.winT>0) {
      const a=this.winT>2?(3-this.winT):this.winT>0.4?0.9:this.winT/0.4*0.9
      ctx.fillStyle=`rgba(255,255,240,${Math.min(a,0.92)})`
      ctx.fillRect(0,0,this.W,this.H)
    }
    ctx.restore()
  }

  // ── 背景 ─────────────────────────────────────────────────────────
  private drawBg(ctx:CanvasRenderingContext2D) {
    ctx.fillStyle='rgba(0,0,0,0.6)'; ctx.fillRect(5,5,this.W,this.H)
    ctx.fillStyle='#131520'; ctx.fillRect(0,0,this.W,this.H)
    ctx.strokeStyle='#2e3348'; ctx.lineWidth=2; ctx.strokeRect(0,0,this.W,this.H)
    ctx.fillStyle='#c8a95a'; ctx.font='bold 13px monospace'; ctx.textAlign='center'
    ctx.fillText('配电箱', this.W/2, 30)
    ctx.fillStyle='rgba(80,100,140,0.3)'; ctx.fillRect(60,38,this.W-120,1)
  }

  // ── 左侧固定分流树 ────────────────────────────────────────────────
  private drawFixedTree(ctx:CanvasRenderingContext2D) {
    ctx.setLineDash([])
    const {SRC,J0,J1,J2,J3,SW}=this

    // 辅助：画一段带电量标注的导线
    const wire = (x1:number,y1:number,x2:number,y2:number,amp:number,active=true) => {
      const col = amp>=8?'#337aaa':amp>=4?'#226688':'#1a4466'
      const lw  = amp>=8?3.5:amp>=4?2.5:1.8
      ctx.save()
      if (!active) { ctx.globalAlpha=0.35; ctx.setLineDash([5,4]) }
      ctx.strokeStyle=col; ctx.lineWidth=lw
      ctx.shadowColor=col; ctx.shadowBlur=active?5:0
      ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke()
      ctx.shadowBlur=0; ctx.restore()
      if (active) {
        const mx=(x1+x2)/2, my=(y1+y2)/2
        ctx.save()
        ctx.fillStyle='rgba(0,12,28,0.8)'; ctx.fillRect(mx-14,my-9,28,14)
        ctx.fillStyle=amp>=8?'#66aadd':amp>=4?'#4488bb':'#3377aa'
        ctx.font='bold 9px monospace'; ctx.textAlign='center'; ctx.textBaseline='middle'
        ctx.fillText(`${amp}A`,mx,my)
        ctx.restore()
      }
    }

    const junc = (x:number,y:number,amp:number) => {
      const col=amp>=16?'#ffaa44':amp>=8?'#3388cc':'#2266aa'
      ctx.fillStyle=col; ctx.shadowColor=col; ctx.shadowBlur=10
      ctx.beginPath(); ctx.arc(x,y,6,0,Math.PI*2); ctx.fill(); ctx.shadowBlur=0
      ctx.fillStyle='rgba(0,10,25,0.85)'; ctx.fillRect(x-16,y-22,32,14)
      ctx.fillStyle='#ffdd88'; ctx.font='bold 9px monospace'
      ctx.textAlign='center'; ctx.textBaseline='middle'
      ctx.fillText(`${amp}A`,x,y-15); ctx.textBaseline='alphabetic'
    }

    // 源线 16A
    ctx.strokeStyle='#ff9944'; ctx.lineWidth=4; ctx.shadowColor='#ff9944'; ctx.shadowBlur=8
    ctx.beginPath(); ctx.moveTo(SRC.x,SRC.y); ctx.lineTo(J0.x,J0.y); ctx.stroke()
    ctx.shadowBlur=0

    // 源标签
    ctx.fillStyle='rgba(10,14,24,0.9)'; ctx.strokeStyle='#ff9944'; ctx.lineWidth=2
    ctx.fillRect(6,SRC.y-24,50,46); ctx.strokeRect(6,SRC.y-24,50,46)
    ctx.fillStyle='#ff9944'; ctx.font='bold 14px monospace'; ctx.textAlign='center'
    ctx.fillText('16A',31,SRC.y+5)
    ctx.fillStyle='rgba(200,150,60,0.6)'; ctx.font='9px monospace'; ctx.fillText('电源',31,SRC.y+19)

    // J0 → J1(上8A), J2(下8A)
    ctx.strokeStyle='#3388cc'; ctx.lineWidth=3; ctx.shadowColor='#3388cc'; ctx.shadowBlur=5
    ctx.beginPath()
    ctx.moveTo(J0.x,J0.y); ctx.lineTo(J0.x,J1.y); ctx.lineTo(J1.x,J1.y)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(J0.x,J0.y); ctx.lineTo(J0.x,J2.y); ctx.lineTo(J2.x,J2.y)
    ctx.stroke(); ctx.shadowBlur=0
    // 中间电量标注
    this.midLabel(ctx, J0.x-18, (J0.y+J1.y)/2, '8A', '#5599cc')
    this.midLabel(ctx, J0.x-18, (J0.y+J2.y)/2, '8A', '#5599cc')

    // J1 → SW1上, SW2下 (各4A)
    wire(J1.x,J1.y, J1.x,SW[0].y, 4)
    wire(J1.x,SW[0].y, SW[0].x-26, SW[0].y, 4)
    wire(J1.x,J1.y, J1.x,SW[1].y, 4)
    wire(J1.x,SW[1].y, SW[1].x-26, SW[1].y, 4)

    // J2 → SW3上, J3下 (各4A)
    wire(J2.x,J2.y, J2.x,SW[2].y, 4)
    wire(J2.x,SW[2].y, SW[2].x-26, SW[2].y, 4)
    wire(J2.x,J2.y, J3.x,J2.y, 4)
    wire(J3.x,J2.y, J3.x,J3.y, 4)

    // J3 → SW4上, SW5下 (各2A)
    wire(J3.x,J3.y, J3.x,SW[3].y, 2)
    wire(J3.x,SW[3].y, SW[3].x-26, SW[3].y, 2)
    wire(J3.x,J3.y, J3.x,SW[4].y, 2)
    wire(J3.x,SW[4].y, SW[4].x-26, SW[4].y, 2)

    junc(J0.x,J0.y,16); junc(J1.x,J1.y,8); junc(J2.x,J2.y,8); junc(J3.x,J3.y,4)
  }

  private midLabel(ctx:CanvasRenderingContext2D,x:number,y:number,txt:string,col:string) {
    ctx.fillStyle='rgba(0,10,25,0.8)'; ctx.fillRect(x-2,y-9,28,14)
    ctx.fillStyle=col; ctx.font='bold 9px monospace'; ctx.textAlign='center'; ctx.textBaseline='middle'
    ctx.fillText(txt,x+12,y); ctx.textBaseline='alphabetic'
  }

  // ── 激活路径（实线，从开关出发到目标）──────────────────────────
  private drawActiveWires(ctx:CanvasRenderingContext2D, flow:Record<RouteDir,number>) {
    const MX = this.MERGE_X

    for (let i=0;i<5;i++) {
      const sw = this.sws[i]
      const dir = sw.state===0 ? sw.dir0 : sw.dir1
      const {x,y}=this.SW[i]
      const outY = this.OUT[dir].y
      const col  = this.winT>0?'#ffffff':GCOL[dir]
      const lw   = sw.amount===4?2.5:1.8

      ctx.save()
      ctx.strokeStyle=col; ctx.lineWidth=lw
      ctx.shadowColor=col; ctx.shadowBlur=10; ctx.setLineDash([])
      ctx.beginPath()
      ctx.moveTo(x+26, y)         // 开关右侧出口
      ctx.lineTo(MX,   y)         // 水平走到汇流 x
      ctx.lineTo(MX,   outY)      // 垂直走到目标 y
      ctx.lineTo(this.OUT[dir].x-8, outY)  // 水平进入目标
      ctx.stroke()
      ctx.shadowBlur=0; ctx.restore()

      // 电量标注（在 MX 右侧）
      ctx.fillStyle='rgba(0,10,24,0.82)'; ctx.fillRect(MX+5,y-9,28,14)
      ctx.fillStyle=col; ctx.font='bold 9px monospace'; ctx.textAlign='left'
      ctx.textBaseline='middle'; ctx.fillText(`${sw.amount}A`,MX+8,y); ctx.textBaseline='alphabetic'
    }
  }

  // ── 虚影路径（暗虚线，提示另一个方向存在）───────────────────────
  private drawGhostWires(ctx:CanvasRenderingContext2D) {
    const MX = this.MERGE_X + 18   // 稍微偏右，避免与激活路径重叠

    for (let i=0;i<5;i++) {
      const sw  = this.sws[i]
      const alt = sw.state===0 ? sw.dir1 : sw.dir0
      const {x,y}=this.SW[i]
      const altY=this.OUT[alt].y
      const col =GCOL[alt]

      ctx.save()
      ctx.strokeStyle=col; ctx.lineWidth=1.2; ctx.globalAlpha=0.15; ctx.setLineDash([4,7])
      ctx.beginPath()
      ctx.moveTo(x+26, y)
      ctx.lineTo(MX,   y)
      ctx.lineTo(MX,   altY)
      ctx.lineTo(this.OUT[alt].x-8, altY)
      ctx.stroke()
      ctx.setLineDash([]); ctx.restore()
    }
  }

  // ── 开关节点 ─────────────────────────────────────────────────────
  private drawSwitchNodes(ctx:CanvasRenderingContext2D) {
    for (let i=0;i<5;i++) {
      const sw  = this.sws[i]
      const dir = sw.state===0 ? sw.dir0 : sw.dir1
      const alt = sw.state===0 ? sw.dir1 : sw.dir0
      const {x,y}=this.SW[i]
      const col  = this.winT>0?'#ffffff':GCOL[dir]
      const isC  = this.clickIdx===i && this.clickAnim>0
      const sc   = isC ? 1+0.1*this.clickAnim : 1

      ctx.save(); ctx.translate(x,y); ctx.scale(sc,sc)

      // 外发光
      ctx.shadowColor=col; ctx.shadowBlur=16
      ctx.fillStyle='#181e2e'; ctx.strokeStyle=col; ctx.lineWidth=2.5
      ctx.beginPath(); ctx.arc(0,0,22,0,Math.PI*2); ctx.fill(); ctx.stroke()
      ctx.shadowBlur=0

      // 电量（上方弧外）
      ctx.fillStyle='rgba(0,8,22,0.85)'; ctx.fillRect(-14,-36,28,13)
      ctx.fillStyle=sw.amount===4?'#5599cc':'#447799'
      ctx.font='bold 9px monospace'; ctx.textAlign='center'; ctx.textBaseline='middle'
      ctx.fillText(`${sw.amount}A`,0,-30); ctx.textBaseline='alphabetic'

      // 当前方向（大字母，亮色）
      ctx.fillStyle=col; ctx.font='bold 16px monospace'
      ctx.textAlign='center'; ctx.textBaseline='middle'
      ctx.fillText(dir,0,1)

      // 另一选项（小字母，暗色，下方）
      ctx.fillStyle=GCOL[alt]; ctx.globalAlpha=0.35; ctx.font='10px monospace'
      ctx.fillText(alt,0,14); ctx.globalAlpha=1

      // 分隔线
      ctx.strokeStyle='rgba(100,120,160,0.25)'; ctx.lineWidth=0.5
      ctx.beginPath(); ctx.moveTo(-14,7); ctx.lineTo(14,7); ctx.stroke()

      ctx.restore()
    }
  }

  // ── 右侧输出端 ───────────────────────────────────────────────────
  private drawOutputs(ctx:CanvasRenderingContext2D, flow:Record<RouteDir,number>) {
    for (const d of ['A','B','C'] as RouteDir[]) {
      const {x,y}=this.OUT[d]
      const cur=flow[d], need=NEEDS[d]
      const exact=Math.abs(cur-need)<0.01
      const over=cur>need+0.01
      const flash=this.overloadT[d]>0 && Math.sin(this.animT*18)>0
      const win=this.winT>0
      const col=win?'#ffffff':exact?'#00dd66':(over||flash)?'#ff3322':GCOL[d]

      ctx.save(); ctx.translate(x,y)
      ctx.fillStyle='rgba(10,14,24,0.92)'; ctx.strokeStyle=col; ctx.lineWidth=2.5
      ctx.fillRect(-8,-38,116,76); ctx.strokeRect(-8,-38,116,76)

      // 指示灯
      if (win||exact) { ctx.shadowColor='#00dd66'; ctx.shadowBlur=16 }
      else if (over||flash) { ctx.shadowColor='#ff3322'; ctx.shadowBlur=12 }
      ctx.fillStyle=(win||exact)?'#00dd66':(over||flash)?'#ff3322':'#1a2038'
      ctx.beginPath(); ctx.arc(8,0,8,0,Math.PI*2); ctx.fill(); ctx.shadowBlur=0

      // 当前电流数值
      ctx.fillStyle=col; ctx.font=`bold 20px monospace`
      ctx.textAlign='left'; ctx.textBaseline='middle'; ctx.fillText(`${cur}A`,24,0)

      // 需求标注
      ctx.fillStyle='rgba(110,130,160,0.7)'; ctx.font='9px monospace'
      ctx.fillText(`需 ${need}A`,24,16); ctx.fillText(GLABEL[d].split('(')[0],24,-17)

      ctx.restore()

      // 目标字母标记（输出端左侧）
      ctx.fillStyle=GCOL[d]; ctx.font='bold 22px monospace'
      ctx.textAlign='right'; ctx.textBaseline='middle'
      ctx.fillText(d,x-14,y); ctx.textBaseline='alphabetic'
    }
  }

  // ── UI ──────────────────────────────────────────────────────────
  private drawUI(ctx:CanvasRenderingContext2D) {
    const W=this.W,H=this.H
    ctx.fillStyle='#3a1515'; ctx.strokeStyle='#884444'; ctx.lineWidth=1.5
    ctx.fillRect(W-52,8,44,26); ctx.strokeRect(W-52,8,44,26)
    ctx.fillStyle='#ff8888'; ctx.font='bold 12px monospace'; ctx.textAlign='center'
    ctx.fillText('✕ 关',W-30,25)

    ctx.fillStyle='rgba(24,30,50,0.85)'; ctx.strokeStyle='#334466'; ctx.lineWidth=1.5
    ctx.fillRect(W/2-60,H-46,120,30); ctx.strokeRect(W/2-60,H-46,120,30)
    ctx.fillStyle='#6688aa'; ctx.font='bold 11px monospace'; ctx.textAlign='center'
    ctx.fillText('↺  重置',W/2,H-27)

    // 说明
    ctx.fillStyle='rgba(90,110,150,0.55)'; ctx.font='10px monospace'; ctx.textAlign='left'
    ctx.fillText('点击开关切换导线方向 · 亮线=当前路径 · 虚线=另一选项',60,H-12)
  }

  // ── 音效 ─────────────────────────────────────────────────────────
  private playClick() {
    try {
      const ac=new AudioContext(); const o=ac.createOscillator(); const g=ac.createGain()
      o.connect(g); g.connect(ac.destination); o.type='square'; o.frequency.value=460
      g.gain.setValueAtTime(0.09,ac.currentTime)
      g.gain.exponentialRampToValueAtTime(0.001,ac.currentTime+0.08)
      o.start(); o.stop(ac.currentTime+0.08)
    } catch{}
  }

  private playOverload() {
    try {
      const ac=new AudioContext()
      ;[90,120].forEach((f,i)=>{
        const o=ac.createOscillator(); const g=ac.createGain()
        o.connect(g); g.connect(ac.destination); o.type='sawtooth'; o.frequency.value=f
        const t=ac.currentTime+i*0.1
        g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(0.16,t+0.02)
        g.gain.exponentialRampToValueAtTime(0.001,t+0.18)
        o.start(t); o.stop(t+0.2)
      })
    } catch{}
  }

  private playWin() {
    try {
      const ac=new AudioContext()
      const buf=ac.createBuffer(1,ac.sampleRate*0.4,ac.sampleRate)
      const d=buf.getChannelData(0)
      for (let i=0;i<d.length;i++) {
        const t=i/ac.sampleRate
        d[i]=Math.exp(-t*12)*Math.sin(2*Math.PI*55*t)*0.9+(Math.random()-0.5)*Math.exp(-t*25)*0.1
      }
      const s=ac.createBufferSource(); s.buffer=buf
      const g=ac.createGain(); g.gain.value=0.65
      s.connect(g); g.connect(ac.destination); s.start()
      setTimeout(()=>{
        try{
          const ac2=new AudioContext()
          ;[523,659,784,1047].forEach((f,i)=>{
            const o=ac2.createOscillator(); const gn=ac2.createGain()
            o.connect(gn); gn.connect(ac2.destination); o.type='sine'; o.frequency.value=f
            const t0=ac2.currentTime+i*0.09
            gn.gain.setValueAtTime(0,t0); gn.gain.linearRampToValueAtTime(0.25,t0+0.02)
            gn.gain.exponentialRampToValueAtTime(0.001,t0+0.32)
            o.start(t0); o.stop(t0+0.35)
          })
        } catch{}
      },300)
    } catch{}
  }

  private inRect(x:number,y:number,rx:number,ry:number,rw:number,rh:number) {
    return x>=rx&&x<=rx+rw&&y>=ry&&y<=ry+rh
  }
}
