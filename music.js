// The music of the pond. Nothing here is a recording: every instrument is computed from how the real one sounds (strings that are
// struck, plucked or bowed, a column of air, metal bars), on a second thread, once, and then played like a sampler.
// All melodies are original. A piece plays, then there is a long silence with only the pond in it, then another piece.
// Everything the player does answers in the harmony that sounds at that moment, so no action is ever out of tune.
const Music=(function(){
const SR=32000,hz=m=>440*Math.pow(2,(m-69)/12);

// ---------------------------------------------------------------- the instruments (this function runs on the second thread)
function lab(){
const SR=32000,TAU=6.283185307,hz=m=>440*Math.pow(2,(m-69)/12);
let sd=7;const rnd=()=>{sd=Math.imul(sd^sd>>>15,1|sd);sd^=sd+Math.imul(sd^sd>>>7,61|sd);return((sd^sd>>>14)>>>0)/4294967296};
const norm=(d,p)=>{let m=0;for(const v of d)m=Math.max(m,Math.abs(v));if(m)for(let i=0;i<d.length;i++)d[i]*=p/m;return d};
// one dying partial, added to d; a sine by recurrence, so thousands of them cost little
const part=(d,f,a,tau,ph,att)=>{if(f>SR*.46||a<1e-5)return;const w=TAU*f/SR,c=2*Math.cos(w),k=Math.exp(-1/(tau*SR)),n=Math.min(d.length,Math.ceil(tau*SR*8)),A=Math.max(1,att*SR);let y1=Math.sin(ph-w),y2=Math.sin(ph-2*w),e=a;for(let i=0;i<n;i++){const y=c*y1-y2;y2=y1;y1=y;d[i]+=y*e*(i<A?i/A:1);e*=k}};
const thump=(d,f,tau,a)=>{let l=0,b=0;const k=TAU*f/SR,n=Math.min(d.length,tau*SR*7|0);for(let i=0;i<n;i++){l+=k*((rnd()*2-1)-l);b+=k*(l-b);d[i]+=b*a*Math.exp(-i/(tau*SR))*Math.min(1,i/40)}};
const fade=(d,s)=>{const n=s*SR|0;for(let i=0;i<n;i++)d[d.length-1-i]*=i/n;return d};
// piano: a felt hammer strikes three strings that are not quite in tune with each other. The strings are stiff, so the upper partials
// lie a little too high; the sound dies fast at first and then slowly
const piano=m=>{const f=hz(m),d=new Float32Array(SR*(m<52?5.5:m<70?4.6:3.2)|0),B=7e-5*Math.pow(2,(m-48)/11),cut=1500+f*2.2;
for(let n=1;n<34;n++){const fn=n*f*Math.sqrt(1+B*n*n);if(fn>11000)break;const a=(.25+.75*Math.abs(Math.sin(n*Math.PI/7.6)))/Math.pow(n,.72)*Math.exp(-fn/cut),t2=7.5*Math.pow(261/f,.55)/(1+.16*n+fn/2600),p=rnd()*TAU;
for(const dt of[-.00022,.00017,.00005]){part(d,fn*(1+dt*(1+rnd()*.4)),a*.24,t2*.24,p,.0022);part(d,fn*(1+dt),a*.10,t2,p,.0022)}}
thump(d,170,.028,3.2);thump(d,900,.007,.8);return fade(norm(d,.8),.4)};
// harp: a gut string pulled aside by a fingertip, a little to one side of its middle
const harp=m=>{const f=hz(m),d=new Float32Array(SR*(m<55?4.6:m<72?3.6:2.4)|0);for(let n=1;n<30;n++){const fn=n*f*Math.sqrt(1+3e-5*n*n);if(fn>9500)break;const a=Math.abs(Math.sin(n*Math.PI*.41))/Math.pow(n,1.02)*Math.exp(-fn/4300),t=2.3*Math.pow(220/f,.5)/(1+.10*Math.pow(n,1.45));part(d,fn,a*.75,t*.45,0,.0012);part(d,fn*1.0004,a*.4,t*1.25,.4,.0012)}
thump(d,240,.02,1.6);thump(d,2400,.0035,.25);return fade(norm(d,.8),.3)};
// pizzicato: the same string of a cello, plucked over the fingerboard: warm and short
const pizz=m=>{const f=hz(m),d=new Float32Array(SR*1.3|0);for(let n=1;n<22;n++){const fn=n*f;if(fn>5000)break;const body=1+1.3*Math.exp(-Math.pow((fn-210)/90,2))+.7*Math.exp(-Math.pow((fn-480)/160,2));part(d,fn,Math.abs(Math.sin(n*.93))/Math.pow(n,1.3)*body*Math.exp(-fn/2300),.38*Math.pow(110/f,.3)/(1+.17*n),0,.002)}thump(d,150,.03,3);return fade(norm(d,.8),.2)};
// celesta: a small hammer on a steel bar over a wooden box that strengthens the lowest tone
const celesta=m=>{const f=hz(m),d=new Float32Array(SR*2.8|0);for(const[r,a,t]of[[1,1,1.25],[1.0016,.35,1.5],[2,.10,.6],[2.76,.16,.30],[4.02,.10,.22],[5.4,.07,.12],[8.93,.04,.05]])part(d,f*r,a,t*Math.pow(700/f,.35),rnd()*TAU,.0014);thump(d,1500,.004,.5);return fade(norm(d,.8),.3)};
// Sounds that last are loops of four seconds without a seam: every pitch and every tremble in them fits a whole number of times
const LEN=4,NL=SR*LEN,fit=f=>Math.round(f*LEN)/LEN;
const many=(m,o)=>{const f=hz(m),d=new Float32Array(NL),H=[];for(let n=1;n*f<Math.min(9500,SR*.45)&&n<=40;n++)H.push(o.amp(n,n*f));
for(let q=0;q<o.players;q++){const ff=fit(f*Math.pow(2,(q-(o.players-1)/2)*o.spread/1200)),fv=fit(o.vib*(1+(q%3-1)*.09)),fj=fit(1.5+q*.5),p0=rnd()*TAU,pv=rnd()*TAU,pj=rnd()*TAU,dv=ff*o.depth/fv,dj=ff*.0009/fj,ps=rnd()*TAU;
for(let i=0;i<NL;i++){const t=i/SR,v=Math.sin(TAU*fv*t+pv),th=TAU*(ff*t%1)+p0+dv*v+dj*Math.sin(TAU*fj*t+pj),s1=Math.sin(th),c2=2*Math.cos(th),am=1+o.am*v+.05*Math.sin(TAU*fj*t+ps),br=1+o.shine*v;let a=0,b=s1,y=H[0]*b,k=1;for(let n=1;n<H.length;n++){const c=c2*b-a;a=b;b=c;k*=br;y+=H[n]*c*k}d[i]+=y*am}}
if(o.air){let l=0,b=0;const k=TAU*o.airF/SR,x=SR*.25|0,z=new Float32Array(NL+x);for(let i=0;i<z.length;i++){l+=k*((rnd()*2-1)-l);b+=k*(l-b);z[i]=l-b}for(let i=0;i<x;i++){const w=i/x;z[i]=z[i]*Math.sqrt(w)+z[NL+i]*Math.sqrt(1-w)}let e=0;for(const v of d)e+=v*v;e=Math.sqrt(e/NL)*o.air;for(let i=0;i<NL;i++)d[i]+=z[i]*e*6}return norm(d,.7)};
const res=(f,c,w,g)=>g*Math.exp(-Math.pow((f-c)/w,2));
// a bow catches and lets go of the string hundreds of times a second: a saw, shaped by the wooden body
const strings=(m,players)=>many(m,{players,spread:players>1?5:0,vib:5.4,depth:players>1?.0042:.0052,am:.05,shine:.02,air:.05,airF:2600,amp:(n,f)=>1/Math.pow(n,.82)*(.36+res(f,m<58?220:290,90,.9)+res(f,m<58?480:560,160,.7)+res(f,1300,500,.55)+res(f,2700,900,.55))*Math.exp(-f/(players>1?2900:3600))});
const flute=m=>many(m,{players:1,spread:0,vib:5,depth:.0028,am:.11,shine:.05,air:.075,airF:2300,amp:(n,f)=>[0,1,.42,.20,.075,.035,.016,.008][n]||0});
const clarinet=m=>many(m,{players:1,spread:0,vib:4.5,depth:.0006,am:.03,shine:.02,air:.02,airF:1800,amp:(n,f)=>(n%2?1:.10+.03*n)/Math.pow(n,1.15)*Math.exp(-f/2600)});
const bassoon=m=>many(m,{players:1,spread:0,vib:5,depth:.0015,am:.05,shine:.02,air:.03,airF:900,amp:(n,f)=>(.12+res(f,440,130,1)+res(f,1150,260,.35))*Math.exp(-f/3000)/Math.pow(n,.25)});
// a green frog: a row of short pulses, thirty odd in a second, through two bags at the corners of its mouth
const croak=()=>{const d=new Float32Array(SR*.62|0);for(let k=0;k<17;k++){const t0=(.012+k*.0315+rnd()*.002)*SR|0,a=Math.sin(Math.PI*(k+1)/18)*(.8+.3*rnd());for(let i=0;i<SR*.026;i++){const t=i/SR,e=Math.exp(-t*170)*Math.min(1,i/14);if(t0+i<d.length)d[t0+i]+=a*e*(Math.sin(TAU*(620+k*7)*t)+.75*Math.sin(TAU*(1740+k*12)*t+1)+.3*Math.sin(TAU*2600*t))}}return norm(d,.8)};
const make={piano,harp,pizz,celesta,violin:m=>strings(m,1),cello:m=>strings(m,1),choir:m=>strings(m,5),flute,clarinet,bassoon,croak};
self.onmessage=e=>{const[inst,m]=e.data,d=make[inst](m);self.postMessage([inst,m,d],[d.buffer])}}

// which notes of an instrument are computed; the rest are the nearest one, played a little faster or slower
const ZONE={piano:[33,4],harp:[36,4],pizz:[36,5],celesta:[60,5],violin:[55,3],cello:[36,3],choir:[43,4],flute:[60,3],clarinet:[50,4],bassoon:[36,4],croak:[60,99]};
const HOLD={violin:1,cello:1,choir:1,flute:1,clarinet:1,bassoon:1};
// loudness that makes the instruments equal to the ear, and the place of each on the stage
const GAIN={piano:.50,harp:.46,pizz:.55,celesta:.26,violin:.20,cello:.30,choir:.17,flute:.22,clarinet:.24,bassoon:.30,croak:.30},SEAT={piano:-.12,harp:-.42,pizz:.35,celesta:.3,violin:-.28,cello:.34,choir:0,flute:.10,clarinet:.18,bassoon:.28,croak:0};
const zone=(inst,m)=>{const[b,s]=ZONE[inst];return b+Math.max(0,Math.round((m-b)/s))*s};

// ---------------------------------------------------------------- the pieces
// bars are divided by |, a chord to a bar; a note is its name and, after *, its length in beats; - is a rest
const PIECES={
dawn:{key:60,beat:3,bpm:88,acc:'waltz',cast:[['piano','harp'],['flute','harp','choir'],['violin','piano','cello'],['flute','harp','choir','violin']],
form:[['C|G/B|Am|Em|F|C/E|Dm7|G','E5*2 G5|D5*2 G5|C5*2 E5|B4*3|A4*2 C5|G4*2 C5|F5 E5 D5|D5*3'],
['C|G/B|Am|Em|F|C/E|G7|C','E5*2 G5|B5*2 G5|A5 G5 E5|G5*3|A5*2 F5|E5*2 C5|D5 E5 B4|C5*3'],
['Am|Em|F|C|Dm|Am/C|E7|Am|F|C/E|Dm7|G','A5*2 C6|B5*2 G5|A5 F5 C5|E5*3|F5*2 A5|E5*2 A5|G#5*2 B5|A5*3|C6*2 A5|G5*2 E5|F5 E5 D5|G5*3'],
['C|G/B|Am|Em|F|C/E|G7|C','E5*2 G5|B5*2 G5|A5 G5 E5|G5*3|A5*2 F5|E5*2 C5|D5 E5 B4|C5*3']]},
meadow:{key:67,beat:6,bpm:138,acc:'six',cast:[['harp','piano'],['violin','harp','cello'],['flute','piano','choir'],['violin','harp','choir','flute']],
form:[['G|D/F#|Em|C|G/B|Am7|D|D','B4*2 D5 G5*3|F#5*2 E5 D5*3|E5*2 F#5 G5*2 E5|E5*2 D5 C5*3|B4*2 C5 D5*2 G5|E5*2 D5 C5*3|A4*2 B4 C5*2 D5|A4*6'],
['G|D/F#|Em|C|G/B|Am7|D7|G','B4*2 D5 G5*3|A5*2 G5 F#5*3|G5*2 F#5 E5*2 B4|C5*2 D5 E5*3|D5*2 G5 B5*3|A5*2 G5 E5*3|D5*2 E5 F#5*2 A5|G5*6'],
['Em|Bm|C|G|Am|Em|A7|D','B5*3 G5*3|F#5*3 D5*3|E5*2 G5 C6*3|B5*6|C6*2 B5 A5*3|G5*2 F#5 E5*3|C#5*2 E5 A5*2 G5|F#5*6'],
['G|D/F#|Em|C|G/B|Am7|D7|G','B4*2 D5 G5*3|A5*2 G5 F#5*3|G5*2 F#5 E5*2 B4|C5*2 D5 E5*3|D5*2 G5 B5*3|A5*2 G5 E5*3|D5*2 E5 F#5*2 A5|G5*6']]},
rain:{key:62,beat:4,bpm:74,acc:'drops',cast:[['piano','piano'],['cello','piano'],['clarinet','harp','choir'],['piano','harp','cello','violin']],
form:[['Dm|Bb|F|C|Dm|Gm|A|A7','A4*2 D5 E5|F5*3 D5|C5*2 A4 C5|G4*4|F4*2 A4 D5|D5*2 Bb4 G4|A4*2 C#5 E5|A4*4'],
['Dm|Bb|F|C|Gm|A7|Dm|Dm','A4*2 D5 E5|F5*2 G5 F5|A5*3 F5|E5*2 C5 E5|D5*2 G5 Bb5|A5*2 E5 C#5|D5*4|-*4'],
['F|C/E|Gm|Dm|Bb|F/A|Gm|A7','A5*2 F5 C5|G5*3 E5|Bb5*2 A5 G5|A5*4|D5*2 F5 Bb5|A5*2 F5*2|G5 F5 E5 D5|C#5*2 E5*2'],
['Dm|Bb|F|C|Gm|A7|Dm|Dm','A4*2 D5 E5|F5*2 G5 F5|A5*3 F5|E5*2 C5 E5|D5*2 G5 Bb5|A5*2 E5 C#5|D5*4|-*4']]},
dusk:{key:62,beat:4,bpm:66,acc:'wide',cast:[['piano','piano'],['violin','harp','choir'],['cello','piano','choir'],['violin','harp','choir','flute']],
form:[['D|A/C#|Bm|F#m|G|D/F#|Em7|A','F#5*3 E5|E5*2 C#5*2|D5*3 F#5|C#5*4|B4*2 D5 G5|F#5*2 D5*2|G5*2 F#5 E5|E5*4'],
['D|A/C#|Bm|F#m|G|A7|D|D','F#5*3 A5|A5*2 E5*2|F#5*2 D5 F#5|A5*4|B5*2 A5 G5|E5*2 F#5 C#5|D5*4|-*4'],
['Bm|G|D/F#|A|Bm|Em|F#7|A7','B5*2 F#5 D5|G5*3 B5|A5*2 F#5*2|E5*4|D5*2 F#5 B5|G5*2 E5*2|F#5*2 A#4 C#5|E5*2 C#5*2'],
['D|A/C#|Bm|F#m|G|A7|D|D','F#5*3 A5|A5*2 E5*2|F#5*2 D5 F#5|A5*4|B5*2 A5 G5|E5*2 F#5 C#5|D5*4|-*4']]},
stars:{key:57,beat:3,bpm:70,acc:'waltz',cast:[['celesta','harp'],['celesta','harp','cello'],['flute','harp','choir'],['celesta','piano','choir','violin']],
form:[['Am|F|C|G|Dm|Am|E|E7','E5*2 A5|C6*2 A5|G5*2 E5|D5*3|F5*2 A5|E5*2 C5|B4 C5 D5|B4*3'],
['Am|F|C|G|Dm|E7|Am|Am','E5*2 A5|C6*2 D6|E6*2 C6|B5*3|A5 F5 D5|E5 D5 B4|A4*3|-*3'],
['F|G|Em|Am|F|C/E|Dm|E','A5*2 C6|B5*2 D6|G5*2 B5|C6*3|A5*2 F5|G5*2 E5|F5 E5 D5|E5*3'],
['Am|F|C|G|Dm|E7|Am|Am','E5*2 A5|C6*2 D6|E6*2 C6|B5*3|A5 F5 D5|E5 D5 B4|A4*3|-*3']]},
deep:{key:64,beat:4,bpm:64,acc:'wide',cast:[['cello','harp'],['cello','harp','choir'],['violin','piano','choir'],['cello','harp','choir','flute']],
form:[['Em|C|G|D|Am|Em|B|B7','E4*2 G4 B4|C5*3 B4|B4*2 D5*2|A4*4|C5*2 A4 E4|G4*2 B4*2|F#4*2 B4 A4|B4*4'],
['Em|C|G|D|Am|B7|Em|Em','E5*2 D5 B4|C5*2 G4 E4|D5*2 B4 G4|F#5*4|E5*2 C5 A4|B4*2 A4 F#4|E4*4|-*4'],
['G|D/F#|Em|C|G/B|D|Am|B7','D5*2 G5 B5|A5*3 F#5|G5*2 E5 B4|C5*4|B4*2 D5 G5|F#5*2 A5 F#5|E5*2 C5 A4|D#5*2 F#5*2'],
['Em|C|G|D|Am|B7|Em|Em','E5*2 D5 B4|C5*2 G4 E4|D5*2 B4 G4|F#5*4|E5*2 C5 A4|B4*2 A4 F#4|E4*4|-*4']]}};
const LOW={cello:-12,clarinet:-12};                                         // these sing an octave lower
const MOOD={day:['dawn','meadow'],gold:['meadow','dawn'],rain:['rain','deep'],eve:['dusk','meadow'],night:['stars','deep']};

const PC={C:0,D:2,E:4,F:5,G:7,A:9,B:11},pc=s=>(PC[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0)+12)%12;
function chord(s){const[body,bass]=s.split('/'),k=/^[A-G][#b]?/.exec(body)[0],q=body.slice(k.length),r=pc(k),t=q[0]==='m'?[0,3,7]:[0,4,7];if(q.endsWith('7'))t.push(10);return{r,b:bass?pc(bass):r,t:t.map(x=>(r+x)%12)}}
const near=(p,m)=>{let d=((p-m)%12+12)%12;if(d>6)d-=12;return m+d},above=(p,m)=>m+((p-m)%12+12)%12;
const midi=s=>{const k=/^[A-G][#b]?/.exec(s)[0];return pc(k)+12*(+s.slice(k.length)+1)};

// a piece written out as a list of notes: [second, instrument, midi, length, loudness]; the seconds stretch a little at the ends of phrases, as breath does
function score(name,turn=0){const P=PIECES[name],ev=[],bars=[];let t=0,pad=null,cl=50;const B=60/P.bpm,h=k=>{const v=Math.sin(k*12.9898+turn*7.1)*43758.5453;return v-Math.floor(v)};let n=0;
P.form.forEach((sec,si)=>{const cs=sec[0].split('|'),ms=sec[1].split('|'),cast=P.cast[(si+(turn&&si<3?turn%3:0))%P.cast.length],[lead,acc,back,second]=cast,rest=[0,.02,.03,.05][si];
cs.forEach((c,bi)=>{const C=chord(c),last=bi===cs.length-1,end=si===P.form.length-1&&bi>=cs.length-2,beat=B*(last?1.07:1)*(end?1.16:1)*(1+rest*.2),arc=.74+.26*Math.sin(Math.PI*(bi+.6)/cs.length),put=(b,i,m,l,v)=>ev.push([t+b*beat+(i==='choir'?0:(h(n++)-.5)*.018),i,m,l*beat,v*(.94+.12*h(n+99))]);
bars.push([t,C,beat*P.beat]);let b=0;for(const w of ms[bi].split(' ')){const[a,l]=w.split('*'),L=+(l||1);if(a!=='-'){const m=midi(a);put(b,lead,m+(LOW[lead]||0),L*(HOLD[lead]?1.02:1.6),arc*(b?.88:1));if(second)put(b+.01,second,m+(LOW[second]||0),L,arc*.5)}b+=L}
// the ground under the melody
const lo=above(C.b,acc==='harp'?40:36),x=C.t.map(p=>above(p,55)).sort((p,q)=>p-q),up=[lo,near(C.t[2],lo+8),above(C.r,lo+9),above(C.t[1],lo+13),above(C.t[2],lo+16)],q=arc*.40;
if(P.acc==='waltz'){put(0,acc,lo,3,q*1.15);put(1,acc,x[0],1.8,q*.62);put(1.02,acc,x[1],1.8,q*.6);put(2,acc,x[1],1.2,q*.55);put(2.02,acc,x[2],1.2,q*.55)}
else if(P.acc==='six')[0,1,2,3,2,1].forEach((k,j)=>put(j,acc,up[k],2.4,q*(j?.62:1.1)));
else if(P.acc==='drops'){put(0,acc,lo,4,q);for(let j=1;j<8;j++)if(h(si*50+bi*8+j)<.72)put(j/2,acc,x[(j*2+bi)%x.length]+(j%3?12:0),1.4,q*(.40+.25*h(j+bi)))}
else [0,1,2,3,4,3,2,1].forEach((k,j)=>put(j/2,acc,up[k],3,q*(j?.55:1.05)));
if(back==='choir'){const v=C.t.slice(0,3).map((p,k)=>near(p,pad?pad[k]:[55,60,64][k]));v.forEach((m,k)=>{while(v[k]<52)v[k]+=12;while(v[k]>71)v[k]-=12});pad=v;for(const m of v)put(0,'choir',m,P.beat*1.06,arc*.55)}
else if(back){cl=near(C.t[bi%2?2:1],cl);while(cl<48)cl+=12;while(cl>60)cl-=12;put(0,back,cl,P.beat*1.02,arc*.62)}
if(back||si===3){let m=above(C.b,36);put(0,'cello',m,P.beat*1.02,arc*.24)}
t+=beat*P.beat})});ev.sort((a,b)=>a[0]-b[0]);return{ev,bars,len:t+2.5}}

// ---------------------------------------------------------------- playing
let ac=null,dry=null,hall=null,duck=null,W=null,on=true,weak=false;const bank=new Map(),asked=new Set();
let HALL=null;
function send(q){if(!W){try{W=new Worker(URL.createObjectURL(new Blob([hallOf+';('+lab+')();const was=self.onmessage;self.onmessage=e=>{if(e.data[0]!=="hall")return was(e);const x=hallOf(e.data[1]);self.postMessage(["hall",e.data[1],x],[x.buffer])}'],{type:'text/javascript'})))}catch(e){return}
W.onmessage=e=>{const[i,z,d]=e.data;if(i==='hall'){if(!HALL||HALL.context.sampleRate!==z)return;const n=d.length/2,b=new AudioBuffer({length:n,sampleRate:z,numberOfChannels:2});b.copyToChannel(d.subarray(0,n),0);b.copyToChannel(d.subarray(n),1);HALL.buffer=b;return}const b=new AudioBuffer({length:d.length,sampleRate:SR,numberOfChannels:1});b.copyToChannel(d,0);bank.set(i+z,b)};W.onerror=()=>{W=null}}W.postMessage(q)}
function ask(inst,m){const k=inst+m;if(bank.has(k)||asked.has(k))return;asked.add(k);send([inst,m])}
const ready=ev=>{let ok=true;for(const e of ev){const z=zone(e[1],e[2]);if(!bank.has(e[1]+z)){ask(e[1],z);ok=false}}return ok};
function hallOf(R){const n=R*2.6|0,x=new Float32Array(n*2);for(let c=0;c<2;c++){const d=x.subarray(c*n,c*n+n);let l=0;for(let i=0;i<n;i++){const t=i/R;l+=(Math.random()*2-1-l)*Math.max(.05,.62-t*.35);d[i]=l*Math.exp(-t*2.5)*Math.min(1,t/.02)*.5}for(let k=0;k<9;k++){const i=(.011+.009*k+Math.random()*.006)*R|0;d[i]+=(.5-.045*k)*(k&1?-1:1)}}return x}
function init(a,out,o={}){ac=a;weak=!!o.weak;duck=a.createGain();duck.gain.value=1;const lp=a.createBiquadFilter();lp.type='highshelf';lp.frequency.value=4200;lp.gain.value=-3;duck.connect(lp);lp.connect(out);dry=duck;hall=a.createGain();hall.gain.value=weak?0:.34;if(!weak){HALL=a.createConvolver();hall.connect(HALL);HALL.connect(out);send(['hall',a.sampleRate])}now=null;next=0;hush=0}
// one note. to: where it goes: the music (it steps back while a wave runs) or straight out, for answers to the player
function play(at,inst,m,len,vol,o={}){const z=zone(inst,m),b=bank.get(inst+z);if(!b){ask(inst,z);return false}const t=Math.max(at,ac.currentTime),s=ac.createBufferSource(),v=ac.createGain(),p=ac.createStereoPanner(),g=GAIN[inst]*vol*(o.act?.40:.46)*(m<50?.78:1);s.buffer=b;s.playbackRate.value=Math.pow(2,(m-z)/12);p.pan.value=Math.max(-1,Math.min(1,(o.pan||0)+SEAT[inst]*.8));
if(HOLD[inst]){const A=Math.min(len*.45,inst==='choir'?.55:inst==='flute'||inst==='clarinet'?.07:.13),R=inst==='choir'?.5:.13;s.loop=true;v.gain.setValueAtTime(1e-4,t);v.gain.linearRampToValueAtTime(g*.86,t+A);v.gain.linearRampToValueAtTime(g,t+Math.max(A+.01,len*.55));v.gain.linearRampToValueAtTime(g*.72,t+Math.max(A+.02,len));v.gain.setTargetAtTime(0,t+Math.max(A+.02,len),R);s.start(t,Math.random()*3.5);s.stop(t+len+R*7)}
else{v.gain.setValueAtTime(g,t);const e=b.duration/s.playbackRate.value;s.start(t);if(len<e){v.gain.setTargetAtTime(0,t+len,.22);s.stop(t+Math.min(e,len+1.6))}}
s.connect(v);v.connect(p);p.connect(o.act?OUTA():dry);const w=ac.createGain();w.gain.value=(o.wet??1);p.connect(w);w.connect(o.act||!o.bus?hall:o.bus);live.add(v);s.onended=()=>{live.delete(v);p.disconnect();w.disconnect()};v._end=o.act?0:1;return true}
const live=new Set();let ACT=null;const OUTA=()=>ACT||(ACT=ac.createGain(),ACT.connect(ac._out||ac.destination),ACT);

let now=null,next=0,hush=0,want='day',turn=0,pick=0,mute=false; // now: the piece that plays; next: when another may begin
const bar=()=>{if(now&&now.t0){const t=ac.currentTime-now.t0;for(let i=now.s.bars.length-1;i>=0;i--)if(now.s.bars[i][0]<=t+.05)return now.s.bars[i][1]}return now?now.s.bars[0][1]:chord({day:'C',gold:'G',rain:'Dm',eve:'D',night:'Am'}[want]||'C')};
// chord tones of this moment, from low to high, starting at or above m
const tones=(m,n)=>{const c=bar(),o=[];for(let k=m;o.length<n;k++)if(c.t.slice(0,3).includes(((k%12)+12)%12))o.push(k);return o};
function mood(k){if(k===want&&now)return;want=k;if(now&&!MOOD[k].includes(now.name))stop(2.2);pick=0}
function stop(s=1.2){if(!ac)return;for(const v of live)if(v._end){try{v.gain.cancelScheduledValues(ac.currentTime);v.gain.setTargetAtTime(0,ac.currentTime,s/3)}catch(e){}}now=null;next=ac.currentTime+s+1.5}
function begin(name){const s=score(name,turn++);now={name,s,i:0,t0:0}}
// called several times a second; everything that sounds within the next moment is put on the clock of the sound card
function tick(ahead=.6){if(!ac||!on||mute)return;const t=ac.currentTime;if(!now){if(t<next)return;const L=MOOD[want]||MOOD.day;begin(L[pick++%L.length])}
if(!now.t0){if(!ready(now.s.ev))return;now.t0=t+.15}
const E=now.s.ev;if(E[now.i]&&now.t0+E[now.i][0]<t-1.5)while(E[now.i]&&now.t0+E[now.i][0]<t)now.i++;   // the page slept: do not play the lost minutes at once
while(now.i<E.length&&now.t0+E[now.i][0]<t+ahead){const e=E[now.i++];if(weak&&e[1]==='choir')continue;play(now.t0+e[0],e[1],e[2],e[3],e[4])}
if(t>now.t0+now.s.len){now=null;next=t+16+Math.random()*18}}
function low(k,s=.5){if(duck)duck.gain.setTargetAtTime(k,ac.currentTime,s)}

// ---------------------------------------------------------------- answers to what the player does
let heard=0;const A=(d,i,m,l,v,pan,wet)=>{if(play(ac.currentTime+d,i,m,l,v,{act:1,pan,wet}))heard++};
const does={
start(){tones(48,6).forEach((m,k)=>A(k*.055,'harp',m,2.5,.42+.03*k))},                                                      // a pond opens: a harp rolls the chord upwards
fall(p){tones(67,6).reverse().forEach((m,k)=>A(k*.036,'harp',m,.5,.30,p))},                                                 // the drop falls: a run down the strings
drop(p){const c=bar();A(.02,'pizz',above(c.b,36),1.2,.85,p);A(.03,'harp',above(c.r,48),2.6,.5,p);A(.10,'harp',above(c.t[2],55),2.2,.32,p)},
rise(k,p,n){const o=tones(60+(k%3)*2,8);A(0,'celesta',o[Math.min(7,n+1)]+12,.7,.62+.16*n,p);if(n>1)A(.01,'harp',o[Math.min(7,n+1)],.6,.22*n,p)},                              // the wave under a lily grows: one step higher each time
open(k,p){const o=tones(67,9),m=o[Math.min(8,k)];A(0,'celesta',m+12,2.6,.85,p);A(.015,'harp',m,2.8,.70,p);A(.09,'harp',o[Math.min(8,k+1)],2.4,.42,p);A(.02,'flute',m,1.15,.42,p);A(0,'choir',o[Math.min(8,k)]-12,1.7,.45,p)},
win(){const c=now?PIECES[now.name].key:{day:60,gold:67,rain:62,eve:62,night:57}[want]||60,mi=now?/m$/.test(PIECES[now.name].form[0][0].split('|')[0]):want==='rain'||want==='night';stop(.9);let k=60+c%12;if(k>65)k-=12;   // home by way of the fourth and the fifth step, always into the major
[[0,[k-7,k,k+5,k+(mi?8:9)],k+12,1.35],[1.25,[k-5,k+2,k+7,k+11],k+14,1.35],[2.6,[k-12,k,k+4,k+7],k+16,4.6]].forEach(([t,ch,top,l],j)=>{ch.forEach((m,q)=>{A(t+q*.045,'harp',m,3.4,.55);A(t,'choir',Math.max(43,m),l,.62)});A(t,'cello',ch[0]>47?ch[0]-12:ch[0],l,.7);A(t+.1,'flute',top,l*.85,.62)});
[0,4,7,12,16,19,24].forEach((s,q)=>A(2.85+q*.085,'harp',k+s,3.2,.42+.02*q));[24,28,31].forEach((m,q)=>A(3.6+q*.32,'celesta',k+m,2.6,.5));next=ac.currentTime+7.6;pick=0},
miss(){const c=bar(),m=above(c.t[1],55);A(0,'cello',m+2,.62,.55);A(.58,'cello',m,1.7,.48);A(.58,'harp',above(c.b,43),2.2,.4)},     // a sigh, not a scolding: a step down, and home
frog(p){A(0,'croak',60,1,1.9,p,.7);A(.60,'croak',58,1,1.2,p,.7);const c=bar(),m=above(c.r,43);[m,m+7,m+3].forEach((x,k)=>A(.12+k*.15,'bassoon',x,.12,.55,p))},
hint(){const o=tones(72,3);A(0,'celesta',o[0],1.2,1);A(.14,'celesta',o[2],1.8,1.1);A(.14,'harp',o[2]-12,1.8,.4)},                                         // a small question
echo(k,p){const o=tones(60+k%3*4,4);o.forEach((m,q)=>A(q*.13,'harp',m+(q>1?12:0),1.8,.44-.08*q,p));A(.02,'celesta',o[0]+24,1.6,.15,p)},   // the pond answers from farther and farther away
lift(p){A(0,'pizz',above(bar().t[2],43),.6,.5,p)},put(p){A(0,'pizz',above(bar().b,36),.9,.8,p)},
no(){const m=above(bar().r,40);A(0,'pizz',m,.12,.45);A(.13,'pizz',m-1,.12,.4)},
menu(){tones(60,4).forEach((m,k)=>A(k*.045,'harp',m,1.2,.3))},back(){tones(60,4).reverse().forEach((m,k)=>A(k*.045,'harp',m,1.2,.26))},
star(k){const o=tones(76,4);A(0,'celesta',o[Math.min(3,k)],1.8,1.2)},
note(m,p,d=0){A(d,'harp',m,2.2,.95,p);A(d,'celesta',m+12,1.6,.34,p);A(d+.01,'flute',m,.7,.3,p)}};                          // ponds with a melody: a clear, plucked tone
const FIRST=[];for(const[i,a,b]of[['harp',36,92],['celesta',70,100],['pizz',36,56],['croak',60,60],['cello',36,63],['flute',60,84],['choir',43,79],['bassoon',43,56]])for(let m=a;m<=b;m++)FIRST.push([0,i,m]);
function act(name,...a){if(!ac||!on)return false;heard=0;try{does[name](...a);return heard>0}catch(e){console.error(e);return false}}
return{init(a,out,o){a._out=out;ACT=null;init(a,out,o);ready(FIRST)},tick,mood,act,low,stop,score,PIECES,lab,
quiet(v){mute=v;if(v&&ac)stop(.8)},sounds:()=>now&&now.name,load:()=>[bank.size,asked.size],ready:()=>ready(FIRST),play,begin}})();
