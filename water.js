// The pond you see. index.html owns the game and the wave; this file only draws them.
//
// Lengths are in cells of the wave grid: 1 cell is about 2.5 cm, the pond is about 3 m across. z points up, the still water is z = 0.
// Every frame:  1 shadow  everything that stands or floats, seen from the sun
//               2 surface the game's wave + wind ripples + the fine ring trains of drops: height and slope
//               3 light   a mesh of sun rays bent by that surface and landed on the bed; where rays crowd, the bed is bright (caustics)
//               4 middle  fish and water plants, between the surface and the bed
//               5 mirror  the standing things upside down, for the reflection in the tilted view
//               6 picture the water, the land and the sky, then the plants, stones, flowers and animals as real geometry
// The bed and the lawn are painted once per pond.
//
// Three grades of the same pond, so that it runs on any computer: tier 0 is light, 1 is middle, 2 is everything. index.html starts light,
// measures, and builds a richer pond in the background only if this machine has the strength for it (see "how strong is this computer").
const SKIN=[]; // the frog's skin, coarse and fine
function Water(canvas,tier=2,smooth=true){
const gl=canvas.getContext('webgl2',{antialias:smooth,alpha:false,powerPreference:'high-performance'});if(!gl)return null;
const FL=gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float');gl.getExtension('OES_texture_float_linear');if(!FL)return null;
const N=120,small=tier<2;
const Q=[{bed:1024,sh:1024,srf:256,ca:512,ray:196,mid:256,grass:9000,vis:192,sky:[512,128],tile:512},{bed:1024,sh:1024,srf:384,ca:768,ray:280,mid:512,grass:26000,vis:384,sky:[768,192],tile:512},{bed:2048,sh:2048,srf:512,ca:1024,ray:560,mid:1024,grass:60000,vis:512,sky:[1024,256],tile:1024}][tier];
const SW=tier>1?48:28,SH=tier>1?24:14; // a stone, round and down
const PW=tier>1?8:tier?6:4,PH=tier>1?18:tier?13:8,PA=tier?72:40; // a petal: squares across and along
const trash=[];let live=true; // everything that must be given back when a pond of another grade takes over

// ---------------------------------------------------------------- shaders: shared
const COM=`#version 300 es
#define TIER ${tier}
precision highp float;precision highp int;precision highp sampler2DShadow;
const float N=120.,DZ=9.;
uniform float uT,uFin,uNight,uCloudy,uSeed,uMist;uniform vec3 uL,uSC,uAmb;
uniform vec3 uCP,uRt,uUp,uFw;uniform vec4 uPj;uniform vec2 uNF;uniform int uPass;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.1;a*=.5;}return s;}
vec4 proj(vec3 p){vec3 r=p-uCP;float w=dot(r,uFw);return vec4(dot(r,uRt)*uPj.x+uPj.z*w,dot(r,uUp)*uPj.y+uPj.w*w,(w*(uNF.y+uNF.x)-2.*uNF.x*uNF.y)/(uNF.y-uNF.x),w);}
vec3 shc(vec3 p){vec2 q=(p.xy-uL.xy/uL.z*p.z-60.)/82.;return vec3(q*.5+.5,(14.-p.z)/16.);}
`;
// the meadow: a tile of real blades and clover seen from above, laid twice at an angle so that no repeat shows
const LAWN=`
uniform sampler2D uLawn;
vec2 gX=vec2(.09,0.),gY=vec2(0.,.09); // how much ground one pixel covers: set before any branching, or the sharpness is lost
vec3 lawn(vec2 s){const mat2 tu=mat2(.8,.6,-.6,.8);vec3 a=textureGrad(uLawn,s/20.,gX/20.,gY/20.).rgb,b=textureGrad(uLawn,tu*s/27.+.37,tu*gX/27.,tu*gY/27.).rgb;vec3 c=mix(a,b,smoothstep(.42,.58,noise(s*.11+uSeed)));c*=c;float k=fbm(s*.045+uSeed*3.);
c*=mix(.62,1.32,k)*(.85+.3*noise(s*.31+3.));c=mix(c,dot(c,vec3(.3,.6,.1))*vec3(1.42,1.38,.46),smoothstep(.56,.80,fbm(s*.13+40.))*.5);return mix(c,c*vec3(.62,.92,.80),smoothstep(.50,.72,fbm(s*.07+11.))*.6);}
`;
const TILEV=`#version 300 es
precision highp float;uniform vec4 uTile;out vec2 vU;out vec3 vC;flat out float vK;
float hu(int k,int j){uint n=uint(k)*7919U+uint(j)*104729U;n=(n<<13U)^n;n=n*(n*n*15731U+789221U)+1376312589U;return float(n&0x7fffffffU)/2147483647.;}
void main(){int k=gl_InstanceID/4,o=gl_InstanceID%4;vec2 p=vec2(hu(k,1),hu(k,2))*20.,c0=p;float an=hu(k,3)*6.2832,se=hu(k,4),se2=hu(k,5);vec2 d=vec2(cos(an),sin(an)),e=vec2(-d.y,d.x);float sd=float(gl_VertexID&1)*2.-1.,z;vK=0.;
if(se2>uTile.y){vK=1.;vec2 q=vec2(sd,float(gl_VertexID>>1)*2.-1.);if(gl_VertexID>3)q=vec2(sd,1.);vU=q;float sz=.20+.16*se;p+=(d*q.x+e*q.y)*sz;z=.35+.3*se;vC=mix(vec3(.022,.066,.018),vec3(.040,.105,.030),se)*(.6+.5*hu(k,6));}
else{float u=float(gl_VertexID>>1)/3.,l=.7+1.5*se,w=(.045+.05*hu(k,7))*pow(1.-u*.96,.7);p+=d*l*(u*.55+.45*u*u)+e*(sd*w+.30*(hu(k,8)-.5)*u*u*l);z=u*(.45+.5*se2);vU=vec2(sd,u);
vec3 tip=mix(vec3(.045,.098,.020),vec3(.080,.125,.030),hu(k,9));if(hu(k,10)>.93)tip=vec3(.17,.14,.06);vC=mix(vec3(.004,.011,.003),tip,smoothstep(-.05,.9,u)*(.45+.55*z/.95));vC*=1.+.25*sd*(hu(k,11)-.3);}
p+=20.*vec2(float(o&1)*(c0.x<10.?1.:-1.),float(o>>1)*(c0.y<10.?1.:-1.));gl_Position=vec4(p/10.-1.,.9-z*.9,1.);}`;
const TILEF=`#version 300 es
precision highp float;in vec2 vU;in vec3 vC;flat in float vK;out vec4 o;void main(){vec3 c=vC;if(vK>.5){float r=length(vU),a=atan(vU.y,vU.x);if(r>.42+.55*pow(abs(cos(a*1.5)),.45))discard;c*=.65+.5*r;c+=vec3(.02,.03,.015)*smoothstep(.10,.0,abs(r-.55))*.8;}o=vec4(sqrt(c),1.);}`;
// light and sky, for everything that is shaded
const LIT=`
uniform sampler2DShadow uSh;uniform sampler2D uVis,uSky;
// the crown of a tree that stands outside the picture: moving leaf shade with round spots of sun in it
float dapple(vec2 q){float m=smoothstep(.5,.68,fbm(q*.017+uSeed*3.7+3.));if(m<=0.)return 1.;vec2 w=vec2(sin(uT*.5+q.y*.05),cos(uT*.41+q.x*.06))*.7;
vec2 q1=mat2(.84,.54,-.54,.84)*q,q2=mat2(.36,.93,-.93,.36)*q;float a=noise(q1*.15+w*.3+uSeed+1.3*noise(q2*.09))*.45+noise(q2*.33+w*.7+9.)*.33+noise(q1*.74+w+21.)*.22;return 1.-m*.70*smoothstep(.64,.38,a);}
float shade(vec2 q,vec2 g){return dapple(q)*(1.-uCloudy*.55*smoothstep(.45,.7,fbm(g*.02+uT*.012)));}
// leaves and clouds come from a small picture painted once a frame; the shadow map holds what stands in the pond
float sunVis(vec3 p){vec3 c=shc(p);if(any(lessThan(c.xy,vec2(0.)))||any(greaterThan(c.xy,vec2(1.))))return mix(shade((c.xy*2.-1.)*82.+60.,p.xy),1.,uCloudy*.82);float d=textureLod(uVis,c.xy,0.).r;
#if TIER==0
return mix(d*textureLod(uSh,c+vec3(0.,0.,-.012),0.),1.,uCloudy*.72);
#else
float e=.7/2048.,s=0.;s+=textureLod(uSh,c+vec3(-e,-e,-.012),0.);s+=textureLod(uSh,c+vec3(e,-e,-.012),0.);s+=textureLod(uSh,c+vec3(-e,e,-.012),0.);s+=textureLod(uSh,c+vec3(e,e,-.012),0.);return mix(d*s*.25,.72+.28*s*.25,uCloudy*.82);
#endif
}
// a row of round crowns of different height along the horizon
float crowns(float az,float z,float M,float s,float lo,float hi){float x=az/6.28319*M,h=0.;for(int k=0;k<2;k++){float i=floor(x+float(k)*.5),f=x+float(k)*.5-i-.5,id=mod(i,M)+float(k)*777.+s;float g=noise(vec2(cos(az),sin(az))*4.+s),r=hash(vec2(id,s));
float c=sqrt(max(1.-f*f*3.2,0.));h=max(h,mix(lo,hi,g*g*1.6*(.55+.45*r))*(.35+.65*c));}return h+(noise(vec2(az*M*1.7,z*170.))-.5)*.0055+(noise(vec2(az*M*4.3,z*430.))-.5)*.0022;}
vec3 mistCol(vec3 d){float sd=max(dot(normalize(vec3(d.xy,.0)+1e-5),normalize(vec3(uL.xy,.0))),0.);
return mix(mix(vec3(.5,.62,.72),mix(vec3(.3,.23,.3),vec3(1.05,.52,.24),pow(sd,3.)),uFin),vec3(.018,.028,.056),uNight);}
uniform float uDirect;
vec3 stars(vec3 d){float z=max(d.z,0.);vec2 q=d.xy/(1.+z)*95.,ce=floor(q);float ma=hash(ce+9.),st=step(.965,hash(ce))*smoothstep(.10+.22*ma*ma,0.,length(fract(q)-.5-(vec2(hash(ce+1.),hash(ce+2.))-.5)*.5))*(.12+ma*ma*ma)*(.7+.3*sin(uT*2.+hash(ce+3.)*20.));return vec3(.9,.95,1.)*st*smoothstep(.02,.2,z);}
vec3 moon(vec3 d){return vec3(1.6,1.7,1.8)*smoothstep(.9993,.9997,dot(d,uL));}
vec3 sky(vec3 d){vec3 c=textureLod(uSky,vec2(atan(d.y,d.x)/6.2831853,sqrt(max(d.z,0.))),0.).rgb;if(uNight>.5)c+=stars(d)*smoothstep(.02,.06,d.z)+moon(d);return c;}
vec3 skyAt(vec3 d){float z=max(d.z,0.);vec3 c;float sd=max(dot(d,uL),0.);
if(uNight>.5){c=mix(vec3(.022,.036,.075),vec3(.004,.008,.024),pow(z,.5));if(uDirect>.5)c+=stars(d);
vec2 mw=d.xy/(z+.25);float bd=dot(mw,vec2(.6,.8))-.2;c+=vec3(.10,.11,.17)*exp(-bd*bd*6.)*fbm(mw*3.)*smoothstep(.02,.3,z);
float mk=floor(uT/6.5),mp=fract(uT/6.5)/.13;if(uDirect>.5&&mp<1.){vec2 fa=vec2(60.)-uCP.xy;vec2 ap=vec2(mod(atan(d.y,d.x)-atan(fa.y,fa.x)+3.1416,6.2832)-3.1416,asin(z));
vec2 m0=vec2((hash(vec2(mk,1.7))-.5)*.9,.14+hash(vec2(mk,4.2))*.22),mv=normalize(vec2(hash(vec2(mk,8.1))-.5,-.45)),hd=m0+mv*mp*.22,ab=mv*.1*min(mp*3.,1.)+1e-5,tl=hd-ab;
float hh=clamp(dot(ap-tl,ab)/dot(ab,ab),0.,1.);c+=vec3(.85,.92,1.)*smoothstep(.0024,0.,length(ap-tl-ab*hh))*hh*hh*sin(mp*3.1416)*1.8;}
if(uDirect>.5)c+=moon(d);c+=vec3(.2,.27,.42)*pow(sd,60.)*.5;}
else{c=mix(mix(vec3(.62,.75,.86),vec3(.13,.3,.66),pow(z,.45)),mix(mistCol(d)*1.15,vec3(.10,.13,.32),pow(z,.38)),uFin);
vec2 p=d.xy/(z+.16)*1.1+vec2(uT*.006,uT*.003);float cl=fbm(p*1.4+fbm(p*2.3)*.7),cv=smoothstep(.46,.72,cl),li=clamp((cl-fbm((p+normalize(uL.xy)*.12)*1.4+fbm(p*2.3)*.7))*4.+.6,0.,1.2);
vec3 cc=mix(mix(vec3(.62,.66,.74),vec3(1.05,1.03,1.),li),mix(vec3(.3,.22,.34),vec3(1.35,.62,.34),li),uFin);c=mix(c,cc,cv*(.35+.5*uCloudy+.35*uFin)*smoothstep(.0,.16,z));
c+=uSC*(pow(sd,400.)*.6+pow(sd,14.)*.05*(1.+3.*uFin));if(uDirect>.5&&sd>.99985)c+=uSC*18.;}
// two rows of far trees; they also stand in the water as reflections
vec2 a=normalize(d.xy+1e-6);float az=atan(a.y,a.x)+3.14159,h2=d.z<.16?crowns(az,d.z,230.,11.,.022,.060):0.,h1=d.z<.16?crowns(az,d.z,128.,3.+floor(uSeed*7.),.006,.085):0.;vec3 mi=mistCol(d);
vec3 tc=mix(vec3(.028,.05,.018),vec3(.02,.018,.02),uFin)*(.45+1.1*(noise(vec2(az*150.,z*170.))*.6+noise(vec2(az*390.+z*90.,z*420.))*.4))*(.7+6.*z)*mix(1.,.16,uNight);
c=mix(c,mix(tc*1.3,mi,.55+.45*smoothstep(.03,0.,d.z)),smoothstep(h2+.001,h2-.004,d.z));c=mix(c,mix(tc,mi,.25+.75*smoothstep(.035,.0,d.z)),smoothstep(h1+.001,h1-.003,d.z));return c;}
vec3 fog(vec3 c,vec3 p){float d=length(p-uCP),k=(1.-exp(-max(d-110.,0.)*.0016*uMist))*step(.001,uMist);return mix(c,mistCol(p-uCP),k);}
vec3 tone(vec3 c){c*=mix(.62,mix(.8,2.7,uNight),max(uFin,uNight));c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
`;
// ---------------------------------------------------------------- the splash of a drop, in cells and seconds of impact time
// Photographs of drop impacts: a bowl opens and throws up a thin crown whose rim draws threads and sheds beads; the bowl closes
// into a jet that pinches a drop off its tip; the jet falls back, the drop lands.
const SPL=`
uniform vec4 uDrop;
float bump(float t,float a,float b){float u=clamp((t-a)/(b-a),0.,1.);return sin(3.14159*u);}
float splRc(float td){return 1.5+2.9*sqrt(min(td/.34,1.));}
const float SS=.5; // how big the crown and the jet are
float splN0(float d,float td){float Rc=splRc(td),q=d/(Rc*.82),lip=(d-Rc)/.62;
float z=-2.5*bump(td,0.,.5)*exp(-q*q*q)+.5*bump(td,0.,.48)*exp(-lip*lip);
z+=1.15*bump(td,.3,.98)*exp(-d*d/2.2)-.35*bump(td,.36,1.05)*exp(-(d-3.)*(d-3.)/1.6);
z-=1.1*bump(td,.9,1.32)*exp(-d*d/2.4)-.5*bump(td,1.12,1.6)*exp(-d*d/3.)+.7*bump(td,1.33,1.55)*exp(-d*d/1.4);
float r0=Rc+5.5*td,e=(d-r0+1.5)/(2.+2.5*td);z+=.10*smoothstep(.04,.3,td)*cos((d-r0)*2.5)*exp(-e*e)*smoothstep(Rc*.6,Rc*1.1,d)/(1.+td);
float e2=(d-5.*(td-.55))/1.7;z+=.08*smoothstep(.6,.8,td)*cos((d-5.*(td-.55))*2.5)*exp(-e2*e2);return z;}
float splNear(float d,float td){return SS*splN0(d/SS,td);}
float splMix(float h,vec2 s){if(uDrop.w<.5||uDrop.z<0.)return h;float d=length(s-uDrop.xy);if(d>16.)return h;return mix(h,splNear(d,uDrop.z)*min(uDrop.w,1.),(1.-smoothstep(5.,12.,d))*(1.-smoothstep(1.02,1.5,uDrop.z)));}
`;
const SKYT=COM+LIT+`in vec2 v;out vec4 o;void main(){float a=v.x*6.2831853,z=v.y*v.y,c=sqrt(max(1.-z*z,0.));o=vec4(min(skyAt(vec3(cos(a)*c,sin(a)*c,z)),vec3(8.)),1.);}`;
const SKYV=COM+LIT+`uniform vec2 uRes;out vec4 o;void main(){vec2 nd=gl_FragCoord.xy/uRes*2.-1.;vec3 col=skyAt(normalize(uFw+uRt*(nd.x-uPj.z)/uPj.x+uUp*(nd.y-uPj.w)/uPj.y));if(uNight>.5)col=mix(col,vec3(dot(col,vec3(.25,.6,.15)))*vec3(.70,.90,1.22),.78);o=vec4(tone(col),1.);}`;
const VIS=COM+LIT+`in vec2 v;out vec4 o;void main(){vec2 q=(v*2.-1.)*82.+60.;o=vec4(shade(q,q));}`;
const FAR=`#version 300 es
void main(){gl_Position=vec4(vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.,1.,1.);}`;
const FSQ=`#version 300 es
out vec2 v;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));v=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;

// ---------------------------------------------------------------- the bed and the lawn, painted once
const BED=COM+LAWN+`in vec2 v;layout(location=0) out vec4 o;layout(location=1) out vec4 o2;uniform sampler2D uMap;uniform vec4 uDom;
float seg(vec2 p,vec2 a,vec2 b){vec2 d=b-a;return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));}
// stones of one size on a jittered grid: height over the bed, and three random numbers of the stone
vec4 stones(vec2 p,float dens){p+=vec2(noise(p*.31+5.),noise(p*.31+23.))*1.1;vec2 i=floor(p),f=p-i;vec4 b=vec4(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),c=i+g;float r0=hash(c+4.9);if(hash(c+13.1)>dens)continue;
vec2 h=vec2(hash(c+1.7),hash(c+8.3)),q=f-g-.5-(h-.5)*.55;float sz=.17+.38*r0*r0+.06*h.y,a=h.x*6.28,n=atan(q.y,q.x);q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;q.y*=1.15+.5*h.y;
float d=length(q)/sz*(1.+.07*sin(n*3.+a)+.05*sin(n*5.+a*3.)),k=sqrt(max(1.-d*d,0.));k=min(k,.72+.1*h.y);if(k*sz>b.x)b=vec4(k*sz,h,r0);}return b;}
vec3 stoneCol(vec3 r,vec2 s){vec3 c=mix(vec3(.23,.21,.18),vec3(.42,.37,.29),r.x);c=mix(c,vec3(.36,.22,.15),step(.82,r.y));c=mix(c,vec3(.40,.375,.32),step(.9,r.z));c=mix(c,vec3(.10,.10,.10),step(.86,r.x)*.8);
return c*(.75+.5*noise(s*6.+r.xy*30.))*(.9+.2*sin(dot(s,vec2(3.,5.))+r.x*9.));}
vec4 bed(vec2 s){vec4 m=texture(uMap,(s+20.)/160.);float dep=m.r,sh=m.g;vec3 c;float h=0.;
if(sh>-1.2){float shoal=smoothstep(.75,.25,dep);
c=mix(vec3(.40,.33,.21),vec3(.30,.24,.15),fbm(s*.35+uSeed))*(.8+.4*noise(s*9.));h=.10*sin(s.x*1.3+s.y*.5+4.*fbm(s*.22))+.25*fbm(s*.5);
c=mix(c,vec3(.115,.10,.055),smoothstep(.38,.8,fbm(s*.075+uSeed*5.))*.5*(1.-shoal*.8));                       // silt lies in the quiet places
float gm=smoothstep(.38,.6,fbm(s*.085+uSeed*9.+4.))*.8+shoal*.7;vec4 a=stones(s*1.9,.85*clamp(gm,0.,1.));if(a.x>0.){c=stoneCol(a.yzw,s);h+=a.x*.5;}
a=stones(s*.75+3.3,.75*clamp(gm*1.1-.1,0.,1.));if(a.x>.02){c=stoneCol(a.wyz,s*.7);h+=a.x*1.4;}else c*=1.-.35*smoothstep(.0,.0,a.x);
a=stones(s*.26+7.7,.42*clamp(gm*1.2,0.,1.));if(a.x>.02){c=stoneCol(a.zwy,s*.5)*.9;h+=a.x*4.2;}
c=mix(c,vec3(.075,.11,.028),smoothstep(.5,.72,fbm(s*.19+uSeed*2.+20.))*.36*(.6+.6*noise(s*3.)));             // algae
for(int k=0;k<2;k++){vec2 q=s*(.16+.06*float(k))+float(k)*11.+uSeed,i=floor(q),f=fract(q)-.5-(vec2(hash(i+2.),hash(i+5.))-.5)*.6;if(hash(i+7.7)<.72)continue;float an=hash(i+3.)*6.28;f=mat2(cos(an),-sin(an),sin(an),cos(an))*f/(.16+.06*float(k));f*=1.5; // sunken leaves
float w=.42*sqrt(max(1.-f.x*f.x,0.))*(1.-.35*f.x),e=w-abs(f.y);if(e>0.&&abs(f.x)<1.){c=mix(vec3(.17,.085,.03),vec3(.30,.17,.06),hash(i+9.))*(.75+.4*smoothstep(.02,.09,abs(f.y)))*(.8+.3*noise(s*4.));h+=.35;}}
float mud=smoothstep(7.,1.,sh+(noise(s*.5)-.5)*4.)*smoothstep(.40,.58,fbm(s*.062+uSeed*4.+60.));c=mix(c,vec3(.085,.062,.034)*(.6+.8*fbm(s*1.7)),mud*.85);   // in places the bank is silt, not gravel
c*=mix(1.,.55,smoothstep(1.6,0.,sh));}
else{float d=-sh;c=mix(vec3(.16,.115,.065),vec3(.10,.075,.045),fbm(s*.8))*(.7+.6*noise(s*5.));h=.5*fbm(s*1.1);vec4 a=stones(s*1.1+2.,.45*smoothstep(7.,1.5,d));if(a.x>.03){c=stoneCol(a.yzw,s);h+=a.x*.9;}
vec3 gr=lawn(s);
float g=smoothstep(1.4,3.6,d+(fbm(s*.4)-.5)*4.+(fbm(s*.075+uSeed*3.)-.47)*15.);c=mix(c,gr,g);h=mix(h,.12*noise(s*2.),g);c*=mix(.40,1.,smoothstep(.2,3.,d+(noise(s*.9)-.5)*1.6));}   // the wet band
return vec4(c,h);}
void main(){vec2 s=uDom.xy+v*uDom.zw;vec4 b=bed(s);float e=.06;vec4 b1=bed(s+vec2(e,0.)),b2=bed(s-vec2(e,0.)),b3=bed(s+vec2(0.,e)),b4=bed(s-vec2(0.,e));float hx=clamp(b1.w-b2.w,-.16,.16),hy=clamp(b3.w-b4.w,-.16,.16);vec3 hc=b1.rgb+b2.rgb+b3.rgb+b4.rgb;
vec3 n=normalize(vec3(-hx,-hy,2.*e*1.6));float ao=clamp(.55+.55*b.w,.4,1.);o=vec4(pow((hc*.5+b.rgb)/3.,vec3(1./2.2)),1.);o2=vec4(n*.5+.5,ao);}`;

// ---------------------------------------------------------------- the surface: height and slope
const SRF=COM+SPL+`in vec2 v;out vec4 o;uniform sampler2D uH,uMap;uniform vec4 uE[12],uPad[6],uStr[6];uniform float uWave;
float Hb(vec2 s){vec2 u=s-.5,i=floor(u),f=u-i,f2=f*f,f3=f2*f;vec2 w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w2=(1.+3.*f+3.*f2-3.*f3)/6.,w3=f3/6.;
vec2 g0=w0+w1,g1=w2+w3,p0=(i+.5-1.+w1/g0)/N,p1=(i+.5+1.+w3/g1)/N;
return g0.y*(g0.x*texture(uH,p0).r+g1.x*texture(uH,vec2(p1.x,p0.y)).r)+g1.y*(g0.x*texture(uH,vec2(p0.x,p1.y)).r+g1.x*texture(uH,p1).r);}
const float G=392.,SG=4.67;
// what one small drop leaves: a train of rings, each length running at its own speed (w^2 = g k + s k^3), the finest first and first to die
float train(float r,float t,float amp){if(t<=0.||r>9.+52.*t)return 0.;float h=0.,k=.6;for(int j=0;j<6;j++){float w=sqrt(G*k+SG*k*k*k),cg=(G+3.*SG*k*k)/(2.*w),e=(r-cg*t)/(1.3+1.7/k+cg*t*.13);h+=cos(k*r-w*t)*exp(-e*e-.05*k*k*t-.75*t)*(.6+.4/k);k*=1.32;}
return h*amp*.98/sqrt(1.+r*.42);}
// the game's grid cannot carry ripples of two or three cells smoothly (they come out square): the eye gets them averaged away, the rules keep them
float Hs(vec2 s){const float a=.8;return .25*(Hb(s+vec2(a,a))+Hb(s+vec2(-a,a))+Hb(s+vec2(a,-a))+Hb(s-vec2(a,a)));}
uniform float uRain;
// drizzle: in every square of the pond a small drop falls now and then and leaves one quick, short-lived ring
float drizzle(vec2 s){float h=0.;for(int l=0;l<2;l++){float fl=float(l);vec2 p=s/7.5+fl*vec2(.47,.61),i=floor(p),f=fract(p);float T=uT/3.1+hash(i+fl*17.3),k=mod(floor(T),97.),t=fract(T)*3.1;if(t>.55)continue;
vec2 c=.36+.28*vec2(hash(i*1.3+k*.71+fl),hash(i*1.7+k*.37+5.));float d=length(f-c)*7.5-t*5.5;h+=.24*cos(d*3.1)*exp(-d*d*1.1)*exp(-t*3.4)*smoothstep(.55,.35,t);}return h*uRain;}
float high(vec2 s){float h=Hs(s)*uWave;if(uRain>.01)h+=drizzle(s);for(int i=0;i<12;i++){if(uE[i].w<=0.)continue;float r=length(s-uE[i].xy);h+=train(r,uE[i].z,uE[i].w);}h=splMix(h,s);
for(int i=0;i<6;i++){if(uPad[i].z<=0.)continue;float d=length(s-uPad[i].xy)-uPad[i].z;h+=.11*exp(-max(d,0.)/.55);}            // water climbs a little at a leaf's rim
for(int i=0;i<6;i++){vec2 q=s-uStr[i].xy;if(uStr[i].w<=0.||dot(q,q)>9.)continue;float a=uStr[i].z;q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;for(int k=0;k<3;k++){vec2 f=vec2(1.25-1.25*float(k),.95+.35*float(k==1))*.62;vec2 g=vec2(q.x-f.x,abs(q.y)-f.y);h-=.055*exp(-dot(g,g)/.06);}} // the feet of a pond skater dent the skin of the water
return h;}
void main(){vec2 s=v*N;float e=.235;vec4 m=texture(uMap,(s+20.)/160.);float h=high(s);vec2 g=vec2(high(s+vec2(e,0.))-high(s-vec2(e,0.)),high(s+vec2(0.,e))-high(s-vec2(0.,e)))/(2.*e);
g*=min(1.,.62/(length(g)+1e-4));
float gust=smoothstep(.42,.78,fbm(s*.035+vec2(uT*.09,uT*.05)+uSeed)),am=(.35+1.*gust)*smoothstep(-.5,9.,m.g);vec2 w=s+2.6*vec2(noise(s*.13+uT*.11),noise(s*.13+5.-uT*.1));
float k=.5;for(int j=0;j<15;j++){float a=.62+(hash(vec2(j,3.))-.5)*2.3,ph=hash(vec2(j,7.))*6.28;vec2 d=vec2(cos(a),sin(a));float om=sqrt(G*k+SG*k*k*k)*.55,A=.030*(j<4?.75:1.)*am;g+=d*A*cos(dot(d,w)*k-om*uT+ph);h+=A/k*sin(dot(d,w)*k-om*uT+ph);k*=1.165;}
o=vec4(h,g,gust);}`;

// ---------------------------------------------------------------- sun rays through that surface onto the bed
const RAYV=COM+`uniform sampler2D uSrf,uMap;uniform int uGr;uniform float uEta;uniform vec4 uPt;out vec2 vo,vn;out float vd;
// slopes read between texels as a smooth curve: with straight lines the bright rings turn into little stairs
vec4 smooth4(vec2 p){float z=float(textureSize(uSrf,0).x);vec2 u=p*z-.5,i=floor(u),f=u-i,f2=f*f,f3=f2*f,w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,g0=w0+w1,g1=1.-g0,a=(i-.5+w1/g0)/z,b=(i+1.5+w3/g1)/z;
return g0.y*(g0.x*textureLod(uSrf,a,0.)+g1.x*textureLod(uSrf,vec2(b.x,a.y),0.))+g1.y*(g0.x*textureLod(uSrf,vec2(a.x,b.y),0.)+g1.x*textureLod(uSrf,b,0.));}
void main(){ivec2 g=ivec2(gl_VertexID%(uGr+1),gl_VertexID/(uGr+1));vec2 s=uPt.xy+vec2(g)/float(uGr)*uPt.z;
vec4 w=uPt.w>.5?smooth4(s/N):textureLod(uSrf,s/N,0.);vec3 n=normalize(vec3(-w.yz,1.)),r=refract(-uL,n,uEta);vec2 k=r.xy/max(-r.z,.2);float d=textureLod(uMap,(s+20.)/160.,0.).r*DZ+w.x;for(int i=0;i<3;i++)d=mix(d,textureLod(uMap,(s+k*d+20.)/160.,0.).r*DZ+w.x,.7);
vo=s;vn=s+k*d;vd=d;gl_Position=vec4(vn/N*2.-1.,0.,1.);}`;
const RAYF=COM+LIT+`in vec2 vo,vn;in float vd;out vec4 o;uniform vec4 uMask,uHole;uniform sampler2D uMid;
void main(){if(uHole.z>0.&&all(greaterThan(vo,uHole.xy))&&all(lessThan(vo,uHole.xy+uHole.z)))discard;float a=abs(determinant(mat2(dFdx(vo),dFdy(vo)))),b=abs(determinant(mat2(dFdx(vn),dFdy(vn))));float I=min(a/max(b,1e-7),7.);I=I<1.?.36+.64*I:I;I=mix(I,1.,max(uCloudy*.6,uNight*.2));
float v=sunVis(vec3(vo+vec2(.13,.05),.02));if(TIER>0)v=(v+sunVis(vec3(vo-vec2(.13,.05),.02)))*.5;vec2 mq=mix(vo,vn,.45);if(all(greaterThan(mq,vec2(0.)))&&all(lessThan(mq,vec2(N))))v*=1.-.8*texture(uMid,mq/N).a;o=uMask*mix(I*v,1.,.27*(1.-v))*.25;}   // the water itself scatters some light into every shadow`;

// ---------------------------------------------------------------- the picture
const PIC=dr=>COM+(dr?'#define DROP\n':'')+LAWN+LIT+SPL+`out vec4 o;uniform sampler2D uSrf,uMap,uBed,uBedN,uCau,uMid,uRef;uniform vec2 uRes;uniform vec3 uKa,uBody;uniform float uMirror;uniform vec4 uStone;uniform vec4 uGlow[6];uniform vec3 uHint;
vec4 srf(vec2 s){return textureLod(uSrf,s/N,0.);}
#ifdef DROP
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float ellI(vec3 ro,vec3 rd,vec3 c,vec3 a,float s,float r,out vec3 nn){float k=1./s-1.;vec3 q=ro-c,mo=q+a*dot(q,a)*k,md=rd+a*dot(rd,a)*k;
float A=dot(md,md),B=dot(mo,md),D=B*B-A*(dot(mo,mo)-r*r);nn=vec3(0.,0.,1.);if(D<0.)return -1.;float t=(-B-sqrt(D))/A;if(t<0.)return -1.;vec3 e=mo+md*t;nn=normalize(e+a*dot(e,a)*k);return t;}
// a lump of clear water: the world bent through it and turned upside down, under the sky mirrored on its skin
vec3 wglass(vec3 n,vec3 rd,vec3 bg){float F=.02+.98*pow(1.-clamp(dot(n,-rd),0.,1.),5.);vec3 T=refract(rd,n,.75),n2=normalize(n-2.*dot(n,T)*T),T2=refract(T,-n2,1.333);
if(dot(T2,T2)<.1)T2=reflect(T,-n2);vec3 R=reflect(rd,n);R.z=abs(R.z)+.02;vec3 inn=mix(bg*mix(.5,.95,smoothstep(.9,.2,abs(n.z))),sky(normalize(vec3(T2.xy,abs(T2.z)+.03)))*.95,smoothstep(-.34,.06,T2.z)),Hv=normalize(uL-rd);
return mix(inn,sky(normalize(R)),clamp(F,0.,.9))+uSC*(pow(max(dot(normalize(R),uL),0.),240.)*3.+pow(max(dot(T2,uL),0.),40.)*.5+pow(max(dot(n,Hv),0.),90.)*.8);}
float splCrownH(float td){return td<.42?3.1*sin(3.14159*pow(td/.42,.8)):0.;}
float splLean(float z){return z*.16+z*z*.1;}
vec2 splJet(float td){float tj=td-.26;if(tj<=0.||tj>=.68)return vec2(0.);return vec2(6.4*sin(3.14159*pow(tj/.68,.9)),.3+.16*(1.-tj/.68));}
vec2 splQ(vec3 p,vec2 c,float td){vec2 q=p.xy-c;float rho=length(q),hc=splCrownH(td),dc=1e3,dj=1e3;
if(hc>.08){float an=atan(q.y,q.x),Rc=splRc(td),hw=hc*(.9+.09*sin(an*3.+1.)+.06*sin(an*7.+4.)),sl=.16+.2*clamp(p.z,0.,hw);
float w=.045+.05*(1.-td/.42)+.3*exp(-max(p.z-.35,0.)*4.)+.018*sin(p.z*7.-td*30.)*smoothstep(.3,.8,p.z/hw);
float wall=(abs(rho-Rc-splLean(p.z))-w)/sqrt(1.+sl*sl);wall=max(wall,p.z-hw);wall=max(wall,-.8-p.z);
float Rr=Rc+splLean(hw),rim=length(vec2(rho-Rr,p.z-hw))-.13;dc=smin(wall,rim,.16);
float seg=6.28319/13.,id=floor(an/seg),r1=hash(vec2(id,3.)),r2=hash(vec2(id,8.)),ac=(id+.5+(r1-.5)*.5)*seg;
vec2 ra=vec2(cos(ac),sin(ac));vec3 b0=vec3(ra*Rr,hw),lv=vec3(ra*.55,1.)*hc*(.1+.5*r2*r2)*smoothstep(.04,.16,td),pa=vec3(q,p.z)-b0;
float u=clamp(dot(pa,lv)/max(dot(lv,lv),1e-4),0.,1.),th=length(pa-lv*u)-mix(.15,.07,u),be=length(pa-lv)-(.13+.1*r1);dc=smin(dc,smin(th,be,.1),.16);}
vec2 J=splJet(td);if(J.x>.25){float hj=J.x,z=p.z,zs=splN0(0.,td),r=J.y+.07*sin(z*1.9+td*9.+.6)*smoothstep(.6,2.,z)+.95*exp(-max(z-zs,-.15)*1.7)*clamp((hj-.5)/4.,0.,1.);
dj=max((rho-r)*.75,z-hj);float tip=length(vec3(q,(z-hj+.1)*.92))-(td<.6?J.y*1.5:J.y*1.15);dj=smin(dj,tip,.35);dj=max(dj,zs-.5-z);}
return vec2(dc,dj);}
vec2 splD2(vec3 p,vec2 c,float td){return SS*splQ(vec3(p.xy-c,p.z)/SS,vec2(0.),td);}
float splD(vec3 p,vec2 c,float td){vec2 d=splD2(p,c,td);return min(d.x,d.y);}
#endif
// the sun is a disc, not a point: its light lines are a few millimetres soft. Read as a smooth curve one mip down, they also lose the beads of the ray mesh
vec3 softCau(vec2 p){
#if TIER==0
return textureLod(uCau,p,1.).rgb;
#else
float lo=1.,z=float(textureSize(uCau,int(lo)).x);vec2 u=p*z-.5,i=floor(u),f=u-i,f2=f*f,f3=f2*f,w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,g0=w0+w1,g1=1.-g0,a=(i-.5+w1/g0)/z,b=(i+1.5+w3/g1)/z;
return g0.y*(g0.x*textureLod(uCau,a,lo).rgb+g1.x*textureLod(uCau,vec2(b.x,a.y),lo).rgb)+g1.y*(g0.x*textureLod(uCau,vec2(a.x,b.y),lo).rgb+g1.x*textureLod(uCau,b,lo).rgb);
#endif
}
#if TIER>0
// a pond skater stands in six dimples, and each bends the light away: six round spots on the bed, thin bright rims about them, hardly any insect between
uniform vec4 uStr[6];
float feet(vec2 q,float dn){float l=1.,b=.26+.012*dn,z=1./(.09+.006*dn);for(int i=0;i<6;i++){vec2 e=q-uStr[i].xy;if(uStr[i].w<=0.||dot(e,e)>6.)continue;float a=uStr[i].z;e=mat2(cos(a),-sin(a),sin(a),cos(a))*e;e.y=abs(e.y);
for(int k=0;k<3;k++){float d=length(e-vec2(1.25-1.25*float(k),.95+.35*float(k==1))*.62)-b;l*=1.-.7*smoothstep(.5,-.5,d*z*.5)+.22*exp(-(d*z-1.6)*(d*z-1.6)*1.5);}
l*=1.-.35*exp(-e.y*e.y*60.)*smoothstep(1.,.7,abs(e.x));}return l;}
#endif
vec3 bedLit(vec2 q,float dn,vec3 L2){vec2 b=(q+4.)/128.;vec3 al=pow(textureGrad(uBed,b,gX/128.,gY/128.).rgb,vec3(2.2));vec4 nr=textureGrad(uBedN,b,gX/128.,gY/128.);vec3 n=normalize(nr.xyz*2.-1.);
vec3 ca=softCau(clamp(q/N,0.,1.))*4.;ca/=1.+max(ca-1.8,0.)*.16;
#if TIER>0
ca*=feet(q+L2.xy/L2.z*dn,dn);
// fish and weed hang half way down and stand in the light too: a soft shadow lies on the bed beside them
{vec2 h=(q+L2.xy/L2.z*dn*.55)/N;float e=(.25+dn*.018)/N,a=0.;for(int i=0;i<4;i++)a+=textureLod(uMid,clamp(h+vec2(i<2?e:-e,(i&1)==0?e:-e),0.,1.),0.).a;ca*=1.-.62*a*.25;}
#endif
float fl=pow(1.-uL.z,5.);return al*(uSC*ca*max(dot(n,L2),0.)*(uL.z/L2.z)*1.35*(1.-fl)*exp(-uKa*dn/L2.z)+uAmb*nr.a*exp(-uKa*dn*1.2));}
uniform float uKeep;uniform sampler2D uLand;
void main(){vec2 nd=gl_FragCoord.xy/uRes*2.-1.;vec3 ro=uCP,rd=normalize(uFw+uRt*(nd.x-uPj.z)/uPj.x+uUp*(nd.y-uPj.w)/uPj.y);vec3 col;float tHit=2900.;vec2 g0=(ro-rd*ro.z/min(rd.z,-2e-3)).xy;gX=dFdx(g0);gY=dFdy(g0);
#ifdef DROP
if(rd.z>-1e-3)col=sky(rd);
#else
if(rd.z>-1e-3)discard;
#endif
else{float t=-ro.z/rd.z;vec2 s=(ro+rd*t).xy;vec4 m=textureLod(uMap,(s+20.)/160.,0.);
if(m.g>0.){
#ifdef DROP
float near=uDrop.w>.5&&length(s-uDrop.xy)<18.?1.:0.;
#else
const float near=0.;
#endif
int it=near>.5?5:TIER>0?2:1;vec4 w=srf(s);for(int j=0;j<it;j++){float h=near>.5?splMix(w.x,s):w.x;t=(h-ro.z)/rd.z;s=(ro+rd*t).xy;w=srf(s);}
if(near>.5){float e=.12,d=length(s-uDrop.xy);vec2 g2=vec2(splMix(srf(s+vec2(e,0.)).x,s+vec2(e,0.))-splMix(srf(s-vec2(e,0.)).x,s-vec2(e,0.)),splMix(srf(s+vec2(0.,e)).x,s+vec2(0.,e))-splMix(srf(s-vec2(0.,e)).x,s-vec2(0.,e)))/(2.*e);w.yz=mix(w.yz,g2,1.-smoothstep(12.,16.,d));}
m=textureLod(uMap,(s+20.)/160.,0.);tHit=t;
vec2 fi=vec2(noise(s*3.1+vec2(uT*1.3,0.))-noise(s*3.1+vec2(uT*1.3+.4,0.)),noise(s*3.1+vec2(7.,uT*1.2))-noise(s*3.1+vec2(7.,uT*1.2+.4)))*(.02+.07*w.a)*(1.-near*.8);
vec3 n=normalize(vec3(-w.yz-fi,1.)),T=refract(rd,normalize(vec3(n.xy*mix(1.,.42,max(near,uMirror*.85)),n.z)),.75),L2=-refract(-uL,vec3(0.,0.,1.),.75);
// down to the bed along the bent ray
float d=max(m.r*DZ+w.x,.05);vec2 k=T.xy/max(-T.z,.12),q=s;for(int i=0;i<(TIER>0?4:2);i++){q=s+k*d;d=mix(d,max(textureLod(uMap,(q+20.)/160.,0.).r*DZ+w.x,.05),.75);}
float up=d/max(-T.z,.12);vec3 bd=bedLit(q,d,L2);col=bd*exp(-uKa*up);
vec3 li=softCau(clamp((s+k*d*.5)/N,0.,1.))*4.,sc=uBody*(uSC*uL.z*1.4*(.45+.55*min(li,vec3(2.)))+uAmb*1.3);col+=sc*(1.-exp(-uKa*(up+d*1.2)*.8));
// the foot of a stone goes on under the water
float rk=min(m.b,length(s-uStone.xy)-uStone.z);if(rk<6.){vec2 e=s+k*1.2;float ru=noise(e*.55+3.)*2.2+noise(e*1.7)*.9-1.5,rq=rk+dot(w.yz,vec2(3.,2.))+ru,g=smoothstep(3.3,1.9,rq);col*=1.-.34*smoothstep(6.,1.8,rk+ru*.4);
vec3 fo=mix(vec3(.085,.088,.058),vec3(.026,.042,.022),smoothstep(-.6,2.4,rq))*(.45+.55*fbm(e*1.3)+.40*noise(mat2(.8,.6,-.6,.8)*e*3.1)*noise(e*6.3));col=mix(col,(fo+vec3(0.,.008,.002))*(uSC*uL.z*.55*(.4+.6*li)+uAmb*.9)*vec3(.72,.92,.76),g*.92);}
// fish and plants on the way down
float dm=d*.45;vec2 qm=s+k*dm;vec4 mi=textureLod(uMid,clamp(qm/N,0.,1.),0.);if(mi.a>.01){vec3 mc=pow(mi.rgb/max(mi.a,.01),vec3(2.2));vec3 cm=mc*(uSC*uL.z*1.3*(.35+.65*textureLod(uCau,clamp((qm+uL.xy*-.1)/N,0.,1.),0.).rgb*4.)*.75*exp(-uKa*dm*1.3)+uAmb)*exp(-uKa*dm*1.1)+sc*(1.-exp(-uKa*dm*1.8));col=mix(col,cm,mi.a);}
// the sky in the water: 2% straight down, all of it at a glancing look
float cs=max(dot(n,-rd),.13),F=.02+.98*pow(1.-cs,5.);vec3 R=reflect(rd,n);float dn=smoothstep(.10,-.40,R.z)*near;R.z=abs(R.z);R=normalize(R);vec3 rf=mix(min(sky(R),vec3(1.15)),col*.8,dn);   // the sun's own disc is left to the ripples: it breaks into sparks
if(uMirror>.5){vec2 ds=vec2(dot(n.xy,uRt.xy),-dot(n.xy,normalize(uFw.xy+1e-4)))*vec2(.10,.16);vec2 ru=gl_FragCoord.xy/uRes+ds*smoothstep(0.,2.5,m.g);vec4 rr=(textureLod(uRef,ru,0.)*2.+textureLod(uRef,ru+vec2(0.,.006),0.)+textureLod(uRef,ru-vec2(0.,.006),0.)+textureLod(uRef,ru+vec2(0.,.013),0.)+textureLod(uRef,ru-vec2(0.,.013),0.))/6.;vec3 rl=rr.rgb/max(rr.a,.01);rl=rl*rl*4.;rl/=1.+uNight*3.*max(max(rl.r,rl.g)-.05,0.);rf=mix(rf,rl,rr.a*(uDrop.w>.5&&uDrop.z<1.6?mix(.12,1.,smoothstep(3.,8.,length(s-uDrop.xy))):1.));}
#ifdef DROP
if(near>.5&&uDrop.z>0.&&uDrop.z<1.){float tt=.25,hit=0.;vec3 q0=vec3(s,ro.z+rd.z*t);for(int i=0;i<20;i++){vec3 e=q0+R*tt;if(e.z>8.||tt>12.)break;float dd=splD(e,uDrop.xy,uDrop.z);if(dd<.03){hit=1.;break;}tt+=max(dd,.05);}
if(hit>.5)rf=mix(rf,mix(col,sky(normalize(vec3(-R.xy,.5))),.45)*.8,.85);}
#endif
float vs=sunVis(vec3(s,.05));vec2 w2=w.yz;float sl=dot(-w2,normalize(uL.xy));col*=1.+clamp(sl*1.4,-.30,.45)*(1.-near*.6)*(1.-.7*uFin);// at night the bed gives almost no light back, so a still pond is a mirror: sky, stars, dark reeds
float nb=uDrop.w>.5?smoothstep(18.,8.,length(s-uDrop.xy)):0.,nm=uNight*uMirror*(1.-nb);col*=1.-(.28+.42*(1.-nb))*uNight*uMirror;col=mix(col,rf,min(F*(1.+1.6*nm)+.10*nm,1.));vec2 sg=vec2(dot(s,uRt.xy)*2.6,dot(s,vec2(-uRt.y,uRt.x))*4.6);float pa=smoothstep(.42,.75,noise(s*.55+vec2(uT*.35,-uT*.25)));
vec2 mg=vec2(noise(s*6.+uT*2.1)-noise(s*6.3-uT*1.7+9.),noise(s*6.+31.-uT*1.9)-noise(s*6.3+uT*2.3+47.))*mix(.10,.06,uFin);float few=mix(smoothstep(.52,.80,noise(s*1.7+vec2(uT*.7,-uT*.5))),1.,uFin);vec3 Rg=reflect(rd,normalize(n+vec3(mg,0.)));Rg.z=abs(Rg.z);col+=uSC*F*min(pow(max(dot(Rg,uL),0.),2600.)*20.*(1.+uNight*14.),14.)*few*(1.-dn)*vs*(1.-uMirror);
// close to the water every spark is a small facet of its own: a short stroke along the crest that flares when it tilts to the sun, a few of them dazzling
if(TIER>0&&uMirror>.5)for(int j=0;j<2;j++){vec2 g=sg*(j==0?1.:.55)+float(j)*37.,i=floor(g),h=vec2(hash(i+3.1),hash(i+7.7)),f=g-i-.5-(h-.5)*.4;f.y+=f.x*(h.y-.5)*1.5+(f.x*f.x-.05)*(h.x-.5)*3.;float z=hash(i+11.3),e=length(f/(vec2(.44,.17)*(.35+.65*z)));
vec2 fs=(vec2(hash(i+19.),hash(i+23.))-.5)*.26+.035*sin(uT*(2.+3.*h)+h.yx*40.);vec3 q=reflect(rd,normalize(n+vec3(fs,0.)));col+=uSC*F*pow(max(dot(q,uL),0.),420.)*smoothstep(1.,.35,e)*(.4+1.6*pa)*(2.5+34.*pow(z,5.))*(1.+uNight*8.)*(1.-dn)*vs;}
col+=uNight*uMirror*vec3(.10,.15,.25)*((uDrop.w>.5?.10+.42*(1.-smoothstep(.8,1.4,uDrop.z))*smoothstep(16.,9.,length(s-uDrop.xy)):.10)*smoothstep(.25,.62,noise(s*.9+vec2(uT*.3,7.))+.25*(noise(s*4.1-uT*.5)-.5))*pow(1.-exp(-max(sl-.5*dot(-textureLod(uSrf,(s+uL.xy*1.6)/N,0.).yz-textureLod(uSrf,(s-uL.xy*1.6)/N,0.).yz,normalize(uL.xy))-.008,0.)*6.),2.2)*(1.-dn)*(uDrop.w>.5?smoothstep(.6,3.2,length(s-uDrop.xy)):1.)+.10*pow(max(dot(R,uL),0.),60.))*vs;
for(int i=0;i<6;i++){if(uGlow[i].w<=0.)continue;vec2 e=s-uGlow[i].xy;float g=exp(-dot(e,e)/70.);col+=vec3(1.,.42,.10)*uGlow[i].w*(g*.10+.55*F*exp(-pow(length((s+R.xy/max(R.z,.08)*1.4)-uGlow[i].xy)/2.6,2.)*1.));}
// wet ground under a finger of water is already darker and greener than dry; an overcast sky lies on the ripples as silver
col*=mix(vec3(1.),vec3(.66,.76,.64),smoothstep(.05,.9,m.g)*(1.-smoothstep(3.,9.,m.g)));
col+=uCloudy*vec3(.62,.68,.74)*(.028+.10*clamp(dot(w.yz+fi*2.,vec2(.6,.8))*5.+.25,0.,1.));
// the thin bright line where the water climbs the bank
float ed=smoothstep(.34,.12,m.g)*smoothstep(-.02,.08,m.g);col+=ed*(uAmb*.22+uSC*.10*vs)*(1.-.65*uCloudy)*.8*smoothstep(.56,.84,noise(s*1.7+uSeed*9.)+.5*(noise(s*5.3+uT*.4)-.5));
tHit=t;}
else{if(uKeep>.5&&m.g<-4.){o=vec4(texelFetch(uLand,ivec2(gl_FragCoord.xy),0).rgb,1.);return;}
tHit=t;vec2 b=(s+4.)/128.;vec3 al=vec3(0.),n=vec3(0.,0.,1.);float ao=1.;if(all(greaterThan(b,vec2(0.)))&&all(lessThan(b,vec2(1.)))){al=pow(textureGrad(uBed,b,gX/128.,gY/128.).rgb,vec3(2.2));vec4 nr=textureGrad(uBedN,b,gX/128.,gY/128.);n=normalize(nr.xyz*2.-1.);ao=nr.a;}
// from above the painted bed is sharp enough; the finer meadow is worked out only beyond it and when the eye comes down
vec2 be=min(b,1.-b);float gm=max(smoothstep(-6.,-8.,m.g)*smoothstep(0.,.25,uMist),smoothstep(.03,.005,min(be.x,be.y)));if(gm>0.)al=mix(al,lawn(s),gm);n=normalize(mix(n,vec3(0.,0.,1.),gm));ao=mix(ao,.85,gm);
float fr=smoothstep(140.,500.,t)*uMist;al=mix(al,vec3(.085,.12,.03)*(.6+.8*fbm(s*.05)),fr);
col=al*(uSC*max(dot(n,uL),0.)*sunVis(vec3(s,.1))+uAmb*ao);
for(int i=0;i<6;i++)if(uGlow[i].w>0.){vec2 e=s-uGlow[i].xy;col+=al*vec3(1.,.5,.15)*uGlow[i].w*3.*exp(-dot(e,e)/150.);}}
col=fog(col,ro+rd*t);}
#ifdef DROP
if(uDrop.w>.5){vec2 c=uDrop.xy;float td=uDrop.z,th;vec3 nn;
if(td<0.){vec3 pc=vec3(c,max(srf(c).x,0.)-td*26.+.6);th=ellI(ro,rd,pc,vec3(0.,0.,1.),.95,.62,nn);if(th>0.&&th<tHit){tHit=th;col=wglass(nn,rd,col);}}
else{vec3 bg=col;float Rb=SS*max(splRc(td)+splLean(splCrownH(td))+1.6,2.2),ztop=SS*(max(splCrownH(td)*1.7,splJet(td).x+1.)+.5);vec2 oc=ro.xy-c;float a2=dot(rd.xy,rd.xy)+1e-7,b2=dot(oc,rd.xy),dd=b2*b2-a2*(dot(oc,oc)-Rb*Rb);
if(td<1.&&dd>0.){float t=max((-b2-sqrt(dd))/a2,0.),t1=min((-b2+sqrt(dd))/a2,tHit);if(rd.z<0.)t=max(t,(ztop-ro.z)/rd.z);vec3 tr=vec3(1.),add=vec3(0.);
for(int i=0;i<120;i++){if(t>t1)break;vec3 q=ro+rd*t;if(q.z>ztop){if(rd.z>=0.)break;t+=max((ztop-q.z)/rd.z,.02);continue;}vec2 d2=splD2(q,c,td);float d=min(d2.x,d2.y);
if(d<.006){vec2 e=vec2(.016,0.);vec3 n=normalize(vec3(splD(q+e.xyy,c,td)-splD(q-e.xyy,c,td),splD(q+e.yxy,c,td)-splD(q-e.yxy,c,td),splD(q+e.yyx,c,td)-splD(q-e.yyx,c,td)));
if(d2.y<d2.x){add+=tr*mix(bg,wglass(n,rd,bg),smoothstep(-.1,1.1,(q.z-splNear(0.,td))/SS));tr=vec3(0.);tHit=t;break;}
float nv=clamp(dot(n,-rd),0.,1.),F=.03+.97*pow(1.-nv,4.);vec3 R=reflect(rd,n);R.z=abs(R.z)+.02;R=normalize(R);
vec3 sk=sky(R);add+=tr*(mix(sk,vec3(dot(sk,vec3(.3,.59,.11))),.35)*F*.75+uSC*pow(max(dot(R,uL),0.),mix(180.,40.,uNight))*(1.6+uNight*2.4)+uNight*vec3(.05,.075,.12)*F);tr*=(1.-F*.75)*mix(vec3(.5,.62,.6),vec3(.93,.97,.97),smoothstep(0.,.6,nv));
for(int j=0;j<10;j++){t+=.06;if(splD2(ro+rd*t,c,td).x>.03)break;}continue;}
t+=max(d*.8,.006);}
col=col*tr+add;}
for(int k=0;k<9;k++){float fk=float(k),a=fk*.698+hash(vec2(fk,3.))*.25,t0=.07+.2*hash(vec2(fk,9.)),tt=td-t0;if(tt<0.||tt>.9)continue;
vec2 dir=vec2(cos(a),sin(a));float h0=splCrownH(t0),R0=splRc(t0)+splLean(h0)+.2*h0,z0=h0*1.3,vh=2.6+3.6*hash(vec2(fk,7.)),vz=4.+5.*hash(vec2(fk,11.)),z=z0+vz*tt-15.*tt*tt;if(z<-.3)continue;
vec3 pc=vec3(c+dir*(R0+vh*tt)*SS,z*SS),vel=normalize(vec3(dir*vh,vz-30.*tt));float rr=SS*(.07+.12*pow(hash(vec2(fk,5.)),2.)),st=1.+.9*exp(-tt*9.);
th=ellI(ro,rd,pc,vel,st,rr,nn);if(th>0.&&th<tHit){tHit=th;col=wglass(nn,rd,bg);}}
float tp=td-.6;if(tp>0.){float z=6.9+1.9*tp-15.*tp*tp;if(z>-.6){th=ellI(ro,rd,vec3(c,z*SS),vec3(0.,0.,1.),1.+.3*sin(tp*22.)*exp(-tp*4.),.58*SS,nn);if(th>0.&&th<tHit){tHit=th;col=wglass(nn,rd,bg);}}}}}
if(rd.z>-1e-3&&tHit>2899.)discard;
#endif
if(uNight>.5)col=mix(col,vec3(dot(col,vec3(.25,.6,.15)))*vec3(.70,.90,1.22),.78);o=vec4(tone(col),1.);float w=tHit*dot(rd,uFw);gl_FragDepth=clamp(((uNF.y+uNF.x)-2.*uNF.x*uNF.y/w)/(uNF.y-uNF.x)*.5+.5,0.,1.);}`;

// ---------------------------------------------------------------- things with a body
const VTX=COM+`uniform sampler2D uSrf;out vec3 vP,vN,vC;out vec4 vM;out vec2 vU;flat out float vK;
void put(vec3 p){vP=p;if(uPass==1){vec3 c=shc(p);gl_Position=vec4(c.xy*2.-1.,c.z*2.-1.,1.);return;}if(uPass==3){gl_Position=vec4(p.xy/N*2.-1.,-p.z*.05,1.);return;}
if(uPass==2)p.z=-p.z;gl_Position=proj(p);}
vec4 sf(vec2 s){return textureLod(uSrf,clamp(s/N,0.,1.),0.);}
`; // vM: translucency, gloss, occlusion, glow
const MSH=COM+LIT+`in vec3 vP,vN,vC;in vec4 vM;in vec2 vU;flat in float vK;out vec4 o;
float tri(vec3 p,vec3 n,float f){vec3 w=pow(abs(n),vec3(3.));w/=w.x+w.y+w.z;return noise(p.yz*f)*w.x+noise(p.xz*f+7.)*w.y+noise(p.xy*f+13.)*w.z;}
float rib(float x,float w){float f=abs(fract(x)-.5);return smoothstep(w,0.,f);}
void main(){vec3 al=vC,N3=normalize(vN);float cov=1.,pw=max(length(dFdx(vU)),length(dFdy(vU)))+1e-5;
#if TIER>0
vec2 px=dFdx(vP.xy),py=dFdy(vP.xy),ux=dFdx(vU),uy=dFdy(vU);float fwx=fwidth(vU.x);   // taken before any branch: some drivers refuse or crawl otherwise
#endif
float tr=vM.x,gl=vM.y,ao=vM.z;
if(vK==1.){float r=length(vU),a=atan(vU.y,vU.x);float nt=abs(a);if(r>.12&&nt<.13+.05*r||r>1.)discard;                    // a lily leaf: its slit, its veins
float ve=rib(a*3.5+.5,.10/(r+.12)*.5)*smoothstep(.08,.3,r)*(1.-smoothstep(.75,1.,r)),mo=fbm(vP.xy*1.3+vC.r*50.);al*=.72+.55*mo;al=mix(al,al*1.55+vec3(.02,.03,0.),ve*.55);al=mix(al,vec3(.11,.055,.03),smoothstep(.955,1.,r)*.55);vec2 bq=mat2(.8,.6,-.6,.8)*vP.xy*1.35+vC.g*90.;bq+=.9*vec2(noise(bq*1.7),noise(bq*1.7+5.));float sp=noise(bq)*.7+noise(bq*2.7+3.)*.3;if(sp>.86&&r>.38&&r<.97)discard;al=mix(al,vec3(.115,.085,.028),smoothstep(.71,.80,sp)*.55);al=mix(al,vec3(.045,.028,.012),smoothstep(.82,.85,sp)*.8);al=mix(al,al*vec3(1.35,1.18,.7),smoothstep(.5,.75,fbm(vP.xy*.55+vC.r*70.))*.5);   // brown specks of age, a yellower side
float fk=rib(a*7.+.5+.35*sin(r*9.),.05/(r+.1))*smoothstep(.45,.75,r)*(1.-smoothstep(.85,1.,r));al*=1.+.35*fk;
N3=normalize(N3+vec3(noise(vU*9.)-.5,noise(vU*9.+4.)-.5,0.)*.07);gl*=.4;al*=1.-.25*uNight;
#if TIER>0
if(uMist>.02){float dt=px.x*py.y-px.y*py.x;   // the leaf is quilted between its veins, and waxy: at a low angle it takes the sky
if(abs(dt)>1e-8){vec2 tl=vec2(-sin(a),cos(a)),tw=normalize(vec2(dot(ux,tl)*py.y-dot(uy,tl)*px.y,dot(uy,tl)*px.x-dot(ux,tl)*py.x)*sign(dt)+1e-6);N3=normalize(N3+vec3(tw,0.)*sin(6.28319*(a*3.5+.5))*.12*uMist*smoothstep(.08,.35,r)*smoothstep(1.,.8,r));}gl=mix(gl,.07+.11*noise(vP.xy*.9+vC.r*40.),uMist);
vec2 bc=vP.xy*1.15,bi=floor(bc);float bh=noise(bi*3.7+.5),bk=noise(bi*5.3+9.5);vec2 bd=bc-bi-.5-.5*(vec2(noise(bi*2.3+4.5),noise(bi*4.1+7.5))-.5);float br=.06+.13*bk*bk,bl=length(bd)/br;   // a few beads of water that will not wet it
if(bh>.68&&bl<1.&&r<.9){float bz=sqrt(1.-bl*bl);N3=normalize(vec3(bd/br*.95,bz+.12));al=al*(.62+.75*smoothstep(.2,-.9,dot(bd/br,normalize(uL.xy+1e-4))))+.004;gl=mix(gl,2.6,uMist);}}
#endif
}
else if(vK==2.){vec3 q3=vP+vC.r*60.;float n1=tri(q3,N3,1.1)*.5+tri(q3,N3,2.6)*.3+tri(q3,N3,6.)*.2,n2=tri(q3,N3,9.);al*=.45+1.1*n1;al*=.8+.4*n2;al=mix(al,vec3(.33,.32,.25),smoothstep(.66,.74,tri(q3,N3,1.7))*.45);float mo=fbm(vP.xy*.5+vP.z*.4+8.);
#if TIER>0
float cl=smoothstep(.075,.018,max(length(px),length(py)));if(cl>.01){const mat3 M=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6);vec3 r3=M*q3+.35*vec3(noise(q3.yz*9.),noise(q3.zx*9.+4.),noise(q3.xy*9.+8.))*.4,m3=M*N3;float g1=tri(r3,m3,23.),g2=tri(r3.yzx+3.,m3.yzx,47.);mo+=(g1-.5)*.28*cl;al*=1.+cl*((g1-.5)*.7+(g2-.5)*.7);al*=1.-cl*.55*smoothstep(.72,.84,tri(r3+9.,m3,15.));
N3=normalize(N3+cl*.26*vec3(noise(r3.yz*13.+r3.x*9.)-.5,noise(r3.xz*13.+r3.y*9.)-.5,noise(r3.xy*13.+r3.z*9.)-.5));} // up close: grains, pits, a rough skin
#endif
al=mix(al,vec3(.05,.075,.018),smoothstep(.45,.7,mo)*smoothstep(.1,.8,N3.z)*.8); // stone, lichen, moss
float wet=smoothstep(1.25,.75,vP.z+n2*.5);al*=mix(1.,.45,wet)*(1.-.42*uNight);gl=mix(.05,.7,wet);al+=vec3(.10,.12,.11)*smoothstep(.09,.03,abs(vP.z-.10+n2*.05))*(1.-smoothstep(.3,.6,abs(normalize(vN).z)))*step(uNight,.5);N3=normalize(N3+(vec3(tri(q3,N3,2.2),tri(q3+9.,N3,2.2),tri(q3+21.,N3,2.2))-.5)*.8+(vec3(n2,tri(q3+5.,N3,8.),tri(q3+3.,N3,8.))-.5)*.45);}
else if(vK>=3.&&vK<7.){vec2 q=vU;float r=length(q);if(vK==3.){float a=atan(q.y,q.x);cov=(mix(.62+.36*pow(abs(cos(a*1.5)),.6),.86,smoothstep(.2,.7,pw))-r)/pw+.5;al*=.8+.45*(1.-r);N3=normalize(vec3(-q*.7,1.));}   // duckweed
else if(vK==4.){float w=.42*sqrt(max(1.-q.x*q.x,0.))*(1.-.3*q.x);cov=(w-abs(q.y))/pw+.5;al*=.8+.4*smoothstep(.0,.08,abs(q.y));N3=normalize(vec3(0.,q.y*1.2,1.));}                      // a fallen leaf
else if(vK==5.){float a=atan(q.y,q.x),far=smoothstep(.10,.45,pw),pe=pow(abs(cos(a*4.)),.5);cov=(mix(.55+.42*pe,.80,far)-r)/pw+.5;   // a flower of the meadow: petals up close, one soft dab from afar
vec3 pt=al*(.52+.42*smoothstep(.2,.95,r))*(.74+.26*pe),ey=mix(vec3(.30,.16,.02),vec3(.42,.27,.04),smoothstep(.28,.05,r));al=mix(mix(ey,pt,smoothstep(.26,.32,r)),al*.74,far);}
else{float a=atan(q.y,q.x);cov=(mix(.24+.76*pow(abs(cos(a*2.5)),9.),.42,smoothstep(.15,.5,pw))-r)/pw+.5;al*=.6+.4*r;}
if(cov<${smooth?'.12':'.5'})discard;cov=min(cov,1.);}
else if(vK==10.){vec3 l=vC;float ay=abs(l.y),leg=smoothstep(.80,.98,ay+.10*max(l.x-.6,0.)),dn=noise(l.xy*3.1+vU.x*17.)*.6+noise(l.yx*7.+4.)*.4,br=smoothstep(.35,.95,vU.x),aw=vM.w;   // from photographs of water frogs: some green, some olive brown
al=mix(mix(vec3(.030,.054,.015),vec3(.064,.094,.024),dn),mix(vec3(.050,.044,.018),vec3(.082,.074,.028),dn),.15+br*.65);al=mix(al,vec3(.066,.062,.024),smoothstep(.40,.85,ay)*.6*(1.-leg));
{vec2 sq=vec2(l.x*2.05+vU.x*9.,l.y*2.15+.5),si=floor(sq);float sd=9.;for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 c=si+vec2(i,j);float h=hash(c+3.1);if(h<.34)continue;vec2 e=sq-c-.5-.36*(vec2(hash(c+7.7),hash(c+1.9))-.5);e.x*=.8;sd=min(sd,length(e)-(.17+.20*fract(h*9.)));}sd+=.09*(noise(l.xy*9.)-.5);float on=(1.-leg)*smoothstep(1.35,1.0,l.x)*smoothstep(.24,.55,l.z);
al=mix(al,al*1.7+vec3(.012,.014,.0),smoothstep(.11,.03,sd)*on*.7);al=mix(al,vec3(.013,.016,.007),smoothstep(.03,-.03,sd)*on*.93);}                                 // round dark spots, each with a paler rim
al=mix(al,vec3(.016,.020,.008),smoothstep(.15,.45,sin(l.x*8.5+l.y*sign(l.y)*4.+2.*noise(l.xy*3.)))*leg*.8);
al=mix(al,vec3(.17,.21,.075),smoothstep(.06,.025,abs(l.y+.02*sin(l.x*5.)))*smoothstep(-1.65,-1.3,l.x)*smoothstep(1.6,1.2,l.x)*.85);   // the pale line down the back
float fo=.50-.06*l.x;al=mix(al,vec3(.115,.098,.038),smoothstep(.075,.025,abs(ay-fo))*smoothstep(-1.3,-.9,l.x)*smoothstep(.85,.6,l.x)*.8);     // the two folds
al=mix(al,vec3(.30,.29,.21),smoothstep(.40,.12,l.z)*(1.-leg)*.85);al=mix(al,vec3(.085,.10,.034),leg*smoothstep(.30,.10,l.z)*.6);
float mo=.44+.05*smoothstep(1.6,.7,l.x);if(l.x>.62&&leg<.5){al=mix(al,vec3(.17,.17,.095),smoothstep(.10,.03,abs(l.z-mo+.065))*.55*smoothstep(.62,.8,l.x));al=mix(al,vec3(.008,.010,.005),smoothstep(.024,.008,abs(l.z-mo))*smoothstep(.62,.75,l.x)*.9);   // the lip and the line of the mouth
al=mix(al,vec3(.005),smoothstep(.045,.02,length(vec3(l.x-1.62,ay-.12,(l.z-.70)*1.)))*.9);}                                                              // nostrils
float ty=length(vec2(l.x-.63,l.z-.79))*1.3,te=smoothstep(.40,.46,ay)*smoothstep(.70,.64,ay)*smoothstep(.75,.6,abs(vN.z));al=mix(al,vec3(.075,.050,.020),smoothstep(.155,.135,ty)*te*.9);al=mix(al,vec3(.14,.11,.045),smoothstep(.028,.008,abs(ty-.15))*te*.7);   // the ear drum
vec2 gq=(abs(vN.z)>.55?l.xy:l.xz+vec2(l.y*.4,3.))*30.;float gr=noise(gq);vec3 gn=vec3(noise(gq+vec2(.35,0.))-gr,noise(gq+vec2(0.,.35))-gr,0.);al*=.86+.28*gr;
N3=normalize(N3+(vec3(noise(l.xy*7.+l.z*5.),noise(l.yx*7.+l.z*5.+5.),.5)-.5)*.22-gn*.75);gl=gl*(.22+.75*smoothstep(.45,.75,gr));
vec3 ey=vec3(l.x-1.0,ay-.56,l.z-1.10);float er=length(ey*vec3(1.,1.15,1.)),lid=mix(.25,-.13,aw);if(er<.25&&ay>.40){float gz=ey.z-lid;if(aw>.02&&gz>0.){vec3 en=normalize(ey);N3=normalize(vN);float pu=length(ey.xz*vec2(.55,1.5)+vec2(0.,-.10));
al=mix(vec3(.40,.29,.06),vec3(.11,.068,.014),smoothstep(.07,.21,er*.9+.05*noise(vec2(atan(ey.z,ey.x)*9.,er*20.))));al=mix(al,vec3(.55,.42,.10),smoothstep(.018,.0,abs(pu-.085)));if(pu<.075)al=vec3(.0015);gl=1.6;}   // a gold ring, a black pupil lying flat
al=mix(al,vec3(.010,.012,.005),smoothstep(.022,.004,abs(gz)));}}
else if(vK==11.){float ve=smoothstep(.16,.0,abs(fract(vU.x*(4.5+1.5*vU.y)+.5)-.5))*smoothstep(1.,.75,vU.y);al*=1.-.07*ve;al*=.93+.10*noise(vU*vec2(9.,3.)+vP.xy*.4);}   // a petal: fine veins from root to tip
#if TIER>0
else if(vK==0.&&uMist>.02){float fw=fwx,kn=smoothstep(.35,.06,fw)*uMist,sv=vC.g*700.;if(kn>.01){float mr=smoothstep(.20,.03,abs(vU.x));   // a blade up close: a keel down the middle, fibres along it, a dry tip
al*=1.+kn*(.30*noise(vec2(vU.x*7.+sv,vU.y*5.))-.15+.16*sin(vU.x*22.)*smoothstep(.12,.03,fw)-.22*mr);al=mix(al,vec3(.20,.15,.07),kn*.6*smoothstep(.86,1.,vU.y+.12*noise(vec2(sv,vU.y*9.))));}}
#endif
else if(vK==12.&&vU.y>.758&&vU.y<.947){vec2 q=vec2(asin(clamp(vU.x,-1.,1.))*5.+vC.r*400.,vU.y*150.);al*=.62+.55*noise(q*vec2(1.6,1.))+.35*noise(q*vec2(4.,2.3));al+=vec3(.05,.035,.018)*pow(abs(vU.x),3.);gl=.03;}   // a cattail: brown velvet, paler at the rim
else if(vK==7.){if(vM.w<0.&&fract(vU.y*9.)<.5)al*=.7;}
if(uPass==1){o=vec4(1.);return;}if(uPass==2&&vP.z<-.02)discard;
if(uPass==3){o=vec4(pow(al*(.55+.7*max(N3.z,0.)),vec3(1./2.2)),1.)*.9;return;}
vec3 V=normalize(uCP-vP);if(dot(N3,V)<0.&&vK!=2.)N3=-N3;float nl=dot(N3,uL),vis=sunVis(vP+vec3(0.,0.,.06)+uL*.12);if(vK==11.)vis=.22+.78*vis;
if(vK==9.){vec3 R=reflect(-V,N3);R.z=abs(R.z);float F=.04+.96*pow(1.-max(dot(N3,V),0.),4.);vec3 c=mix(vec3(.10,.14,.12)*(uSC+uAmb),sky(normalize(R)),clamp(F+.12,0.,1.))+uSC*pow(max(dot(R,uL),0.),90.)*5.;o=vec4(uPass==2?sqrt(min(c,4.)*.25):tone(fog(c,vP)),1.);return;}
vec3 c=al*(uSC*vis*(max(nl,0.)+tr*max(-nl,0.)*vec3(.95,1.1,.45)+tr*.12)+uAmb*(.55+.45*N3.z)*ao+uSC*.045*ao);
vec3 Hh=normalize(uL+V);float F=.03+.5*pow(1.-max(dot(N3,V),0.),5.);c+=gl*(uSC*vis*pow(max(dot(N3,Hh),0.),70.)*.55+uAmb*F*.8);if(uNight>.5)c=mix(c,vec3(dot(c,vec3(.25,.6,.15)))*vec3(.70,.90,1.22),.78);if(vK!=10.)c+=al*max(vM.w,0.)*vec3(1.5,.95,.5);
#if TIER>0
if((vK==1.||vK==10.)&&uMist>.02){vec3 R=reflect(-V,normalize(mix(N3,normalize(vN),vK==1.?.75:.1)));R.z=abs(R.z);float f2=1.-max(dot(N3,V),0.);c=mix(c,sky(normalize(R))*(vK==1.?1.:.8),uMist*(vK==1.?.05+.40*f2*f2*f2:(.03+.40*f2*f2*f2)*ao)*(1.-.5*uNight));}   // wax and wet skin hold the sky
#endif

o=vec4(uPass==2?sqrt(min(c,4.)*.25):tone(fog(c,vP)),uPass==0?cov:1.);}`;   // the mirror keeps light itself, not screen colours
// a blade: reed leaf, reed stem, cattail, grass; underwater ribbon
const BLADE=VTX+`uniform float uGrow;uniform vec2 uRes;layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;
void main(){int i=gl_VertexID>>1;float sd=float(gl_VertexID&1)*2.-1.,kd=a1.w,u=kd<.5?float(i)/3.:kd==2.?(i==0?0.:i==1?.757:i==2?.763:i==3?.779:i==4?.926:i==5?.942:i==6?.948:1.):float(min(i,6))/6.,h=a0.z*(kd<.5?uGrow:1.),se=a1.z;vec2 dr=vec2(cos(a1.x),sin(a1.x)),pr=vec2(-dr.y,dr.x);
float wi=sin(uT*(1.1+.5*se)+a0.x*.11+a0.y*.07+se*6.)*.5+sin(uT*.43+a0.x*.05)*.5;vec2 wv=kd>.5&&kd<3.5?sf(a0.xy).yz:vec2(0.);float le=a1.y;
vec2 bn=dr*le*h*u*u*(kd>.5&&kd<1.5?1.-.22*u*u:1.)+pr*h*u*u*(kd==2.||kd>3.5?0.:(fract(se*17.3)-.5)*(kd<.5?.34:.62)*(kd<.5?1.:u))+vec2(.8,.5)*wi*h*(kd>3.5?.12:.035)*u*u-wv*h*.35*u;float z=h*(u-.32*le*le*u*u);vec3 p=vec3(a0.xy+bn,z+(kd>3.5?-8.:kd>.5?-.6:-.05));
float w=a0.w*(kd==2.?(i==3||i==4?2.9:i==2||i==5?1.9:i==7?.4:.7):kd==4.?(.35+.65*sin(3.1*min(u+.12,1.))):pow(1.-u*.98,.7)*(.7+u));float soft=0.;if(kd<.5&&uPass==0){float dc=max(dot(vec3(a0.xy,0.)-uCP,uFw),1.),pxw=2.*dc/(uPj.y*uRes.y),kp=mix(1.,.42,smoothstep(70.,210.,dc)*step(.001,uMist)),go=smoothstep(kp,kp-.06,fract(se*91.7));w*=go*inversesqrt(kp);soft=smoothstep(.5,1.6,pxw/max(a0.w,.01));w=max(w,.42*pxw*go*(1.-u*.6));}
vec3 T=normalize(vec3(dr*le*2.*u*h+1e-4,h*(1.-.64*le*le*u))),S=vec3(pr,0.);p+=S*w*sd;
vec3 n=normalize(cross(S,T));if(n.z<0.)n=-n;vN=normalize(n+S*sd*(kd==2.?1.5:.55)+vec3(0.,0.,kd<.5?1.7+3.*soft:.35));
if(kd<.5)vC=mix(vec3(.010,.026,.006),mix(vec3(.060,.112,.024),vec3(.17,.145,.06),step(.95,se)),smoothstep(-.1,1.,u))*mix(.75+.5*se,1.,soft*.7);else if(kd<1.5)vC=mix(vec3(.022,.048,.013),mix(mix(vec3(.070,.140,.034),vec3(.120,.185,.046),fract(se*5.7)),vec3(.25,.205,.085),step(.90,se)*(.35+.65*u)+step(se,.90)*.45*smoothstep(.80,1.,u)*fract(se*9.1)),.15+.85*u)*(.72+.5*fract(se*3.1));
else if(kd<2.5)vC=i>1&&i<6?mix(vec3(.066,.034,.016),vec3(.105,.058,.026),se):mix(vec3(.05,.08,.02),vec3(.2,.2,.07),u);else vC=mix(vec3(.02,.045,.012),vec3(.075,.12,.03),u)*(.7+.6*se);
vM=vec4(kd==2.?.1:.75,kd>.5?.35:.12,mix(kd<.5?.6:.35,1.,u),0.);vU=vec2(sd,u);vK=kd==2.?12.:0.;put(p);}`;
// a lily leaf that lies on the wave: rings of a disc, bent by the water under it
const PADV=VTX+`layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;
void main(){ivec2 g=ivec2(gl_VertexID%${PA+1},gl_VertexID/${PA+1});float a=float(g.x)/${PA}.*6.28319,r=float(g.y)/7.;vec2 l=vec2(cos(a),sin(a))*r;
float R=a0.z*(1.+.035*sin(a*3.+a0.w)+.02*sin(a*7.+a0.w*3.)),cu=smoothstep(.72,1.,r);float ro=a0.w;vec2 e=vec2(l.x*cos(ro)-l.y*sin(ro),l.x*sin(ro)+l.y*cos(ro))*R;vec4 w=sf(a0.xy),w2=sf(a0.xy+e*.6);
float z=mix(w.x,w2.x,.5)+clamp(dot(w.yz,e),-1.,1.)*.45+.10+a1.x*.02+cu*cu*(.16+.10*sin(a*5.+a0.w*2.));z=max(z,sf(a0.xy+e).x+.10);   // a leaf lies on the water and bends with it
vec3 n=normalize(vec3(-w.yz*.6-e/R*cu*.35,1.));vC=mix(vec3(.013,.046,.014),vec3(.030,.070,.019),a1.y)*mix(1.,1.18,a1.z);if(a1.y>.86)vC=vec3(.17,.15,.035);
vN=n;vM=vec4(.12,.16,1.,a1.z*.06);if(a1.x<.5){float k=mix(.42,1.,smoothstep(.08,.62,r));vC*=k;vM.z=k;}vU=l;vK=1.;put(vec3(a0.xy+e,z));}`;
// a petal: a cupped blade that turns on its root, so a bud really opens
const PETAL=VTX+`uniform vec2 uPG;layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;uniform vec4 uLil[6];uniform vec2 uLs[6];
void main(){int PW=int(uPG.x+.5),PH=int(uPG.y+.5);int i=int(a0.x+.5);vec4 L=uLil[i];float wh=a0.y,az=a0.z,se=a0.w,op=clamp(L.z*1.6-wh*.16-fract(se*13.7)*.12,0.,1.)+max(L.z-1.,0.)*(1.2-.2*wh);ivec2 g=ivec2(gl_VertexID%(PW+1),gl_VertexID/(PW+1));float x=float(g.x)/float(PW)*2.-1.,u=1.-pow(1.-float(g.y)/float(PH),1.7);
float nd=uLs[i].x,o1=smoothstep(0.,1.,min(op,1.)),len=mix(nd*.42,nd*1.02,min(op,1.1))*(1.-.15*wh)*(.94+.12*se),an=mix(.10+.05*wh,1.42-.33*wh,o1)+(se-.5)*.10,cv=mix(-.35,.30,o1);if(wh>2.5){len=nd*mix(.30,.42,fract(se*7.))*(.35+.65*o1);an=mix(.0,.80,sqrt(se))*(.25+.75*o1);cv=mix(.05,.28,o1);}
vec2 d=vec2(cos(az),sin(az)),s2=vec2(-d.y,d.x);float th=an-cv*u*1.1,rr=0.,zz=0.;for(int k=0;k<6;k++){float uu=u*(float(k)+.5)/6.,t2=an-cv*uu*2.;rr+=sin(t2);zz+=cos(t2);}rr*=u*len/6.;zz*=u*len/6.;
float w=len*(wh>2.5?.075:.25)*pow(max(sin(3.14159*pow(u*.975+.022,.74)),0.),wh>2.5?.6:.88)*(wh>2.5?.8:mix(.8,1.,o1)),cup=.32*x*x*w;vec3 T=vec3(d*sin(an-cv*u*2.),cos(an-cv*u*2.)),S=vec3(s2,0.),Nn=normalize(cross(S,T));if(Nn.z<0.)Nn=-Nn;
vec4 wv=sf(L.xy);vec3 p=vec3(L.xy+d*((wh>2.5?.01+.22*se:.12)+rr),wv.x+.28+zz+.05*wh)+S*x*w+Nn*cup;p.xy-=clamp(wv.yz,-.5,.5)*(p.z-wv.x)*.8;p.z=max(p.z,wv.x+.22);vN=normalize(Nn-S*x*.55);
vec3 tip=mix(vec3(.86,.36,.50),vec3(.93,.84,.78),step(.55,fract(uLs[i].y*.37))),ba=vec3(.93,.88,.76);if(fract(uLs[i].y*.37)>.8){tip=vec3(.92,.72,.22);ba=vec3(.93,.84,.5);}vC=mix(ba,tip,smoothstep(.15,1.,u)*(1.-.22*wh));vC*=(1.-.05*rib2(x)-.10*x*x)*.60*mix(.50,1.,smoothstep(0.,.62,u))*(1.-.05*wh);if(o1<.5)vC=mix(vC,vec3(.16,.22,.06),(1.-smoothstep(.02,.4,o1))*step(wh,.5)*.8);if(wh>2.5)vC=mix(vec3(.42,.19,.02),vec3(.62,.42,.06),u);
vM=vec4(.8,.12,mix(.45,1.,u)*(1.-.1*wh),L.w*(wh>1.5?.34:.12)*(.25+.75*uFin));vU=vec2(x,u);vK=wh>2.5?0.:11.;put(p);}`.replace('void main(){int PW=','float rib2(float x){return smoothstep(.25,.0,abs(fract(x*2.5)-.5));}\nvoid main(){int PW=');
// a stone: a sphere pushed in and out by noise
const STONEV=VTX+`const int SW=${SW},SH=${SH};layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;
float n3(vec3 p){return mix(noise(p.xy+floor(p.z)*17.),noise(p.xy+(floor(p.z)+1.)*17.),smoothstep(0.,1.,fract(p.z)));}
vec3 sh(vec2 q){float a=q.x*6.28319,b=q.y*3.14159;vec3 d=vec3(cos(a)*sin(b),sin(a)*sin(b),cos(b));float k=n3(d*1.4+a1.x*9.)*.7+n3(d*3.1+a1.x*5.)*.3;float r=.87+.26*k;for(int j=0;j<4;j++){float f=float(j)*2.4+a1.x*40.;r=min(r,(.74+.16*hash(vec2(a1.x*9.,j)))/max(.2,dot(d,normalize(vec3(cos(f),sin(f),.25+.5*hash(vec2(j,a1.x)))))));}return d*r*vec3(1.,1.,a1.z);}
void main(){ivec2 g=ivec2(gl_VertexID%(SW+1),gl_VertexID/(SW+1));vec2 u=vec2(g)/vec2(SW,SH);u.y=clamp(u.y,.004,.996);vec3 p=sh(u),n=normalize(cross(sh(u+vec2(0.,.01))-p,sh(u+vec2(.01,0.))-p));if(dot(n,p)<0.)n=-n;if(g.y==0||g.y==SH)p=sh(vec2(0.,g.y==0?0.:1.)); // the poles close to a point
float se=a1.x;vC=mix(vec3(.13,.128,.122),vec3(.31,.27,.215),fract(se*7.3));vC*=mix(vec3(1.),fract(se*3.7)<.5?vec3(.90,1.,1.10):vec3(1.10,.96,.82),fract(se*11.9));vN=normalize(n/vec3(1.,1.,a1.z));vM=vec4(0.,.1,clamp(.35+p.z,.3,1.),0.);vU=vec2(0.);vK=2.;put(vec3(a0.xy,a0.w)+p*a0.z);}`;
// small flat things: duckweed, fallen leaves, daisies, pollen
const FLAT=VTX+`layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;
void main(){vec2 q=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;float a=a1.x;vec2 e=vec2(q.x*cos(a)-q.y*sin(a),q.x*sin(a)+q.y*cos(a))*a0.w;float se=a1.y,k=a1.z;vec3 p=vec3(a0.xy+e,a0.z);vec3 n=vec3(0.,0.,1.);if(k==5.){vec3 c=a0.xyz,V=normalize(uCP-c);float t=se*39.;c.xy+=vec2(.8,.5)*.05*a0.z*sin(uT*1.2+a0.x*.11+a0.y*.07);n=normalize(vec3(.42*cos(t),.42*sin(t),1.)+V*(1.-V.z)*1.1);vec3 x=normalize(cross(vec3(-sin(a),cos(a),.01),n)),y=cross(n,x);p=c+(x*q.x+y*q.y)*a0.w;}else if(a0.z<0.){vec4 w=sf(a0.xy);p.z=w.x+dot(w.yz,e)+.06;n=normalize(vec3(-w.yz,1.));}
if(k==3.)vC=mix(vec3(.036,.088,.016),vec3(.088,.142,.028),se);else if(k==4.)vC=mix(vec3(.30,.13,.03),vec3(.42,.32,.06),se);else if(k==5.)vC=(se<.4?vec3(.40,.41,.35):se<.75?vec3(.19,.155,.33):vec3(.40,.29,.035))*(.72+.45*fract(se*53.));else vC=mix(vec3(.62,.58,.38),vec3(.75,.72,.55),se)*(.62-.25*uNight);vN=n;vM=vec4(.3,k==5.?.04:.3,1.,0.);vU=q;vK=k;put(p);if(k==5.&&uPass==0){vec4 f=proj(p+normalize(uCP-p)*2.2);gl_Position.z=f.z/f.w*gl_Position.w;}}`;
// ellipsoids: frogs, insects, a leaping fish, drops in the air
const ELL=VTX+`layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;layout(location=2) in vec4 a2;
void main(){ivec2 g=ivec2(gl_VertexID%15,gl_VertexID/15);float a=float(g.x)/14.*6.28319,b=clamp(float(g.y)/9.,.002,.998)*3.14159;vec3 d=vec3(cos(b),cos(a)*sin(b),sin(a)*sin(b)),r=vec3(a0.w,a1.xy);vec3 p=d*r,n=normalize(d/r);
float cy=cos(a1.z),sy=sin(a1.z),cp=cos(a1.w),sp=sin(a1.w);p=vec3(p.x*cp-p.z*sp,p.y,p.x*sp+p.z*cp);n=vec3(n.x*cp-n.z*sp,n.y,n.x*sp+n.z*cp);p=vec3(p.x*cy-p.y*sy,p.x*sy+p.y*cy,p.z);n=vec3(n.x*cy-n.y*sy,n.x*sy+n.y*cy,n.z);
vC=a2.rgb;vN=n;vM=vec4(a2.w==8.?.6:.1,a2.w==9.?1.:.7,.6+.4*n.z,0.);vU=d.xy;vK=a2.w;put(a0.xyz+p);}`;
// a frog: one smooth body, see frogMesh; a0: place and heading, a1: size, breath, head up, awake
const FROG=VTX+`layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;layout(location=2) in vec3 aP;layout(location=3) in vec3 aN;
void main(){vec3 p=aP,n=aN;float b=smoothstep(1.,.2,abs(p.y))*smoothstep(1.1,.2,abs(p.x+.1)),ju=max(a1.z-1.,0.),ay=abs(p.y);if(ju<=0.){p+=n*a1.y*b;p+=n*(.022+.05*a1.w)*(.5+.5*sin(uT*(4.+7.*a1.w)+a0.x))*smoothstep(.55,.2,length(vec3(p.x-1.05,p.y*.8,(p.z-.32)*1.3)));} // the sides breathe, the throat flutters
else{float lg=smoothstep(.62,1.05,ay)*step(p.x,.35)+smoothstep(.75,1.05,ay)*step(.35,p.x)*.6,bk=.55+1.25*clamp((ay-.6)/1.2,0.,1.);p.x-=ju*lg*(1.15+bk);p.y*=1.-ju*lg*.42;p.z+=ju*lg*(.42-p.z*.35);p.xz=mat2(cos(a1.y),sin(a1.y),-sin(a1.y),cos(a1.y))*p.xz;n.xz=mat2(cos(a1.y),sin(a1.y),-sin(a1.y),cos(a1.y))*n.xz;} // in the air: legs straight back, the nose along the flight
float up=(ju>0.?0.:a1.z)*smoothstep(-1.2,1.4,p.x)*smoothstep(1.1,.6,abs(p.y));p.z+=up*.45;p*=a1.x;float c=cos(a0.w),s=sin(a0.w);
vN=normalize(vec3(n.x*c-n.y*s,n.x*s+n.y*c,n.z));vC=aP;vM=vec4(.10,.42,clamp(.45+.5*n.z+aP.z*.25,.25,1.),a1.w);vU=vec2(fract(a0.x*.37),0.);vK=10.;put(a0.xyz+vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z));}`;
// wings of a dragonfly: clear skin, dark veins, a dark mark near the tip; a0: root and heading, a1: length, width, lift
const WINGV=COM+`layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;out vec2 vU;out vec3 vP;
void main(){float u=float(gl_VertexID>>1),v=float(gl_VertexID&1)*2.-1.;vU=vec2(u,v);vec2 d=vec2(cos(a0.w),sin(a0.w)),e=vec2(-d.y,d.x);vP=a0.xyz+vec3(d*u*a1.x+e*v*a1.y,u*a1.z);gl_Position=proj(vP);}`;
const WINGF=COM+`in vec2 vU;in vec3 vP;out vec4 o;void main(){float u=vU.x,w=.92*pow(max(sin(3.1416*pow(u*.93+.05,.8)),0.),.45),y=vU.y/max(w,.05);if(abs(y)>1.)discard;
float ve=max(smoothstep(.80,.97,abs(y)),max(smoothstep(.10,.0,abs(y-.45+u*.2)),smoothstep(.10,.0,abs(y+.15+u*.25))));ve=max(ve,smoothstep(.16,.0,abs(fract(u*13.+y*1.3)-.5))*.45);float st=step(.80,u)*step(u,.89)*step(.45,abs(y))*step(0.,y);
float gl=.5+.5*sin(u*7.+y*3.+vP.x);vec3 li=(uSC*.22+uAmb*.45);vec3 c=mix(vec3(.75,.85,.9)*li*(.5+.6*gl),vec3(.02,.018,.012),max(ve*.8,st));float a=mix(.20+.12*gl,.80,max(ve*.75,st));o=vec4(pow(min(c*.8,1.),vec3(1./2.2))*a,a);}`;
// fish, seen from above, bending as they swim
const FISHV=COM+`layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;out vec2 vU;out float vB,vS;
void main(){vec2 q=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;vU=q*vec2(1.15,.42);vB=a1.x;vS=a1.y;float a=a0.z;vec2 e=vU*a0.w;gl_Position=vec4((a0.xy+vec2(e.x*cos(a)-e.y*sin(a),e.x*sin(a)+e.y*cos(a)))/N*2.-1.,0.,1.);}`;
const FISHF=COM+`in vec2 vU;in float vB,vS;out vec4 o;
void main(){vec2 p=vU;p.y-=.075*sin(vB+p.x*3.1)*(.25+.55*(1.-p.x)*(1.-p.x)*.5);float x=p.x,y=abs(p.y),bw=.155*pow(max(0.,(1.-x)*(x+.78)*1.02),.62)*(1.+.18*x);float al=0.;vec3 c=vec3(0.);float fw=fwidth(vU.x);
if(fw>.045){float b2=max(bw*1.15,fw*.75);al=smoothstep(b2+fw*.8,b2-fw*.8,y)*smoothstep(-1.08,-.80,x)*smoothstep(1.05,.85,x);c=mix(vec3(.018,.022,.012),vec3(.16,.15,.09),smoothstep(.3,1.,y/b2)*.6);al*=.92;if(al<.01)discard;o=vec4(pow(c,vec3(1./2.2))*al,al);return;}   // too small for scales: a dark back and a paler side
float bo=smoothstep(.008,-.008,y-bw)*step(-.77,x);
float tl=step(x,-.66)*step(-1.1,x)*smoothstep(.012,-.012,y-(.018+(-.66-x)*.42))*smoothstep(-.01,.02,x+1.08-y*.55);
vec2 f=vec2(x-.30,y-.13);float pf=smoothstep(.01,-.01,length(vec2(f.x*.75+f.y*.75,(f.y-f.x)*.42)*vec2(1.,2.6)+vec2(.04,0.))-.085);vec2 f2=vec2(x+.22,y-.10);pf=max(pf,smoothstep(.01,-.01,length(vec2(f2.x*.7+f2.y*.7,(f2.y-f2.x)*1.3))-.05));
vec3 bk=mix(vec3(.05,.055,.028),vec3(.30,.10,.03),step(.8,vS)),sd=mix(vec3(.15,.145,.075),vec3(.72,.33,.12),step(.8,vS));float sc=.5+.5*sin(x*62.+cos(y*70.)*1.6);c=mix(bk,sd,smoothstep(.15,.95,y/max(bw,.01)))*(.8+.35*mix(.5,sc,smoothstep(1.6,.5,fw*62.))*smoothstep(.72,.5,x));float sp=noise(vec2(x,p.y)*vec2(7.,9.)+vS*57.);c=vS>.8?mix(c,vec3(.80,.74,.62),smoothstep(.58,.68,sp)*.85):c*(.70+.55*sp);c*=1.-.45*smoothstep(.012,0.,y)*step(x,.45);
if(length(vec2(x-.80,y-.068))<.02)c=vec3(.005);float fin=max(tl*.62,pf*.55);al=max(bo*.96,fin);c=mix(mix(vec3(.11,.09,.05),vec3(.5,.18,.06),step(.8,vS)),c,bo);if(al<.01)discard;o=vec4(pow(c,vec3(1./2.2))*al,al);}`;
// soft lights: fireflies, lanterns, the glow of an open lily
const GLOWV=COM+`layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;out vec2 vU;out vec3 vC;
void main(){vec2 q=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;vU=q;vC=a1.rgb;vec4 c=proj(a0.xyz);gl_Position=c+vec4(q*a0.w*uPj.xy,0.,0.);}`;
const GLOWF=COM+`in vec2 vU;in vec3 vC;out vec4 o;void main(){float r=dot(vU,vU);if(r>1.)discard;o=vec4(vC*(exp(-r*30.)*1.6+exp(-r*5.)*.35*(1.-r)),0.);}`;

// ---------------------------------------------------------------- plumbing
let bad=0,unsure=[];
const KHR=gl.getExtension('KHR_parallel_shader_compile'),jobs=[];
const sh=(t,src)=>{const s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);return s};
// a program is only ordered here; the driver builds it on its own threads while the page stays alive, and `done` picks it up
function prog(vs,fs){const p=gl.createProgram(),a=sh(gl.VERTEX_SHADER,vs),b=sh(gl.FRAGMENT_SHADER,fs);gl.attachShader(p,a);gl.attachShader(p,b);gl.linkProgram(p);trash.push(()=>gl.deleteProgram(p));const o={p,a,b,vs,fs,u:null};jobs.push(o);return o}
function done(o){if(o.u)return;const{p}=o,u=[];let tu=0;
if(!gl.getProgramParameter(p,gl.LINK_STATUS)&&!gl.isContextLost()){o.bad=true;if(o!==P.drop)bad++;for(const[s,src]of[[o.a,o.vs],[o.b,o.fs]])if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const l=gl.getShaderInfoLog(s)||'',n=+(l.match(/0:(\d+)/)||[0,1])[1];console.error(l.slice(0,600)+'\n>> '+(src.split('\n')[n-1]||'').slice(0,260))}console.error(gl.getProgramInfoLog(p))}
gl.useProgram(p);for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS)||0;i<n;i++){const a=gl.getActiveUniform(p,i),l=gl.getUniformLocation(p,a.name),q={n:a.name.replace('[0]',''),l,t:a.type,s:a.size};if(a.type===gl.SAMPLER_2D||a.type===gl.SAMPLER_2D_SHADOW){q.unit=tu++;gl.uniform1i(l,q.unit)}u.push(q)}
gl.deleteShader(o.a);gl.deleteShader(o.b);o.u=u;o.vs=o.fs=0}
// true once every ordered program is built. Without the extension one is finished per call, so the page still breathes between them
function built(){while(jobs.length){const o=jobs[0];if(KHR){if(!gl.getProgramParameter(o.p,KHR.COMPLETION_STATUS_KHR))return false;done(o);jobs.shift()}else{done(o);jobs.shift();return!jobs.length}}return true}
const G={},TX={}; // every uniform by name, every texture by the name of its sampler
function use(P){done(P);gl.useProgram(P.p);for(const o of P.u){if(o.unit!=null){gl.activeTexture(gl.TEXTURE0+o.unit);gl.bindTexture(gl.TEXTURE_2D,TX[o.n]||(o.t===gl.SAMPLER_2D_SHADOW?blankSh:blank));continue}const v=G[o.n];if(v==null)continue;
if(o.t===gl.FLOAT)gl.uniform1fv(o.l,v.length?v:[v]);else if(o.t===gl.INT)gl.uniform1i(o.l,v);else if(o.t===gl.FLOAT_VEC2)gl.uniform2fv(o.l,v);else if(o.t===gl.FLOAT_VEC3)gl.uniform3fv(o.l,v);else gl.uniform4fv(o.l,v)}}
function tex(w,h,f,min,mag,levels){const t=gl.createTexture();trash.push(()=>gl.deleteTexture(t));gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,levels||1,f,w,h);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,min||gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,mag||gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return t}
function fbo(cols,depth){const f=gl.createFramebuffer();trash.push(()=>gl.deleteFramebuffer(f));gl.bindFramebuffer(gl.FRAMEBUFFER,f);cols.forEach((c,i)=>gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,c,0));if(depth)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
if(cols.length)gl.drawBuffers(cols.map((_,i)=>gl.COLOR_ATTACHMENT0+i));else{gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE)}if(unsure)unsure.push(f);return f}
// asking whether a target is good makes the page wait for the graphics card, so it is asked once the shaders are built and the card is idle
function sound(){for(const f of unsure){gl.bindFramebuffer(gl.FRAMEBUFFER,f);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE&&!gl.isContextLost()){bad++;console.error('framebuffer')}}unsure=null}
const blank=tex(1,1,gl.RGBA8);
// a shadow sampler accepts only a depth texture that compares, or the whole draw is dropped: this one stands in while the shadow map itself is written
const dim=()=>{gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)};
const blankSh=tex(1,1,gl.DEPTH_COMPONENT24,gl.NEAREST,gl.NEAREST);dim();
const P={bed:prog(FSQ,BED),srf:prog(FSQ,SRF),ray:prog(RAYV,RAYF),pic:prog(FSQ,PIC(0)),skyt:prog(FSQ,SKYT),skyv:prog(FAR,SKYV),vis:prog(FSQ,VIS),blade:prog(BLADE,MSH),pad:prog(PADV,MSH),petal:prog(PETAL,MSH),stone:prog(STONEV,MSH),flat:prog(FLAT,MSH),ell:prog(ELL,MSH),fish:prog(FISHV,FISHF),glow:prog(GLOWV,GLOWF),frog:prog(FROG,MSH),wing:prog(WINGV,WINGF),tile:prog(TILEV,TILEF)};
const lv=Math.floor(Math.log2(Q.bed))+1;
TX.uH=tex(N,N,gl.R16F);TX.uMap=tex(160,160,gl.RGBA16F);TX.uBed=tex(Q.bed,Q.bed,gl.RGBA8,gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR,lv);TX.uBedN=tex(Q.bed,Q.bed,gl.RGBA8,gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR,lv);
TX.uSrf=tex(Q.srf,Q.srf,gl.RGBA16F);TX.uCau=tex(Q.ca,Q.ca,gl.RGBA16F,gl.LINEAR_MIPMAP_NEAREST,gl.LINEAR,3);TX.uMid=tex(Q.mid,Q.mid,gl.RGBA8);
TX.uVis=tex(Q.vis,Q.vis,gl.R8);TX.uSky=tex(Q.sky[0],Q.sky[1],gl.RGBA16F);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
TX.uSh=tex(Q.sh,Q.sh,gl.DEPTH_COMPONENT24,gl.LINEAR,gl.LINEAR);gl.bindTexture(gl.TEXTURE_2D,TX.uSh);dim();
const F={bed:fbo([TX.uBed,TX.uBedN]),srf:fbo([TX.uSrf]),ca:fbo([TX.uCau]),mid:fbo([TX.uMid]),sh:fbo([],TX.uSh),vis:fbo([TX.uVis]),sky:fbo([TX.uSky])};let refF=null,refS=0,refD=null;
function mirror(w,h){const k=w+'x'+h;if(refS===k)return;refS=k;if(refF){gl.deleteTexture(TX.uRef);gl.deleteTexture(refD);gl.deleteFramebuffer(refF)}TX.uRef=tex(w,h,gl.RGBA8);const d=refD=tex(w,h,gl.DEPTH_COMPONENT24,gl.NEAREST,gl.NEAREST);refF=fbo([TX.uRef],d)}
const empty=gl.createVertexArray();
// a buffer of instances: k attributes of four numbers each
// w, h: the instance is a sheet of w by h squares whose corners are shared, so each corner is worked out once, not six times
function sheet(w,h,step){const a=[];for(let x0=0;x0<w;x0+=step)for(let y=0;y<h;y++)for(let x=x0;x<Math.min(w,x0+step);x++){const p=y*(w+1)+x,q=p+w+1;a.push(p,p+1,q+1,p,q+1,q)}const b=gl.createBuffer(),big=(w+1)*(h+1)>65535;trash.push(()=>gl.deleteBuffer(b));gl.bindVertexArray(null);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,big?new Uint32Array(a):new Uint16Array(a),gl.STATIC_DRAW);return{b,n:a.length,t:big?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT}}
function inst(k,w,h){const b=gl.createBuffer(),va=gl.createVertexArray(),e=w?sheet(w,h,w):null;trash.push(()=>{gl.deleteBuffer(b);gl.deleteVertexArray(va)});gl.bindVertexArray(va);if(e)gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,e.b);gl.bindBuffer(gl.ARRAY_BUFFER,b);for(let i=0;i<k;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,k*16,i*16);gl.vertexAttribDivisor(i,1)}
return{n:0,set(a,dyn){this.n=a.length/(k*4);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,a instanceof Float32Array?a:new Float32Array(a),dyn?gl.DYNAMIC_DRAW:gl.STATIC_DRAW)},draw(mode,cnt,n){n=n==null?this.n:n;if(!n)return;gl.bindVertexArray(va);if(e)gl.drawElementsInstanced(gl.TRIANGLES,e.n,e.t,0,n);else gl.drawArraysInstanced(mode,0,cnt,n)}}}
function mesh(w){const e=sheet(w,w,14),va=gl.createVertexArray();trash.push(()=>gl.deleteVertexArray(va));gl.bindVertexArray(va);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,e.b);gl.bindVertexArray(null);return()=>{gl.bindVertexArray(va);gl.drawElements(gl.TRIANGLES,e.n,e.t,0)}}
const rayAll=mesh(Q.ray),RN=small?130:220,rayNear=mesh(RN);
const I={reed:inst(2),grass:inst(2),weed:inst(2),pad:inst(2,PA,7),petal:inst(2,PW,PH),petalS:inst(2,4,8),stone:inst(2,SW,SH),mine:inst(2,SW,SH),duck:inst(2),flat:inst(2),lawn:inst(2),rim:inst(2),rimF:inst(2),ell:inst(3,14,9),fish:inst(2),glow:inst(2),wing:inst(2)};
// the meadow tile, once and for all ponds
function tile(){const z=Q.tile,lvl=Math.log2(z)+1;TX.uLawn=tex(z,z,gl.RGBA8,gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR,lvl);for(const w of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,w,gl.REPEAT);const an=gl.getExtension('EXT_texture_filter_anisotropic');if(an)gl.texParameterf(gl.TEXTURE_2D,an.TEXTURE_MAX_ANISOTROPY_EXT,4);
const d=tex(z,z,gl.DEPTH_COMPONENT24,gl.NEAREST,gl.NEAREST),f=fbo([TX.uLawn],d),tp=P.tile;gl.viewport(0,0,z,z);gl.clearColor(.07,.11,.055,1);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
G.uTile=[0,.93,0,0];use(tp);gl.bindVertexArray(empty);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,8,15000*4);gl.bindTexture(gl.TEXTURE_2D,TX.uLawn);gl.generateMipmap(gl.TEXTURE_2D);gl.deleteTexture(d);gl.deleteFramebuffer(f)}
// a sitting water frog as one skin: limbs, trunk and head are tapering capsules melted together, and the skin is drawn where their sum is zero
function*frogMesh(){const H=small?.1:.08,o=[-2.0,-2.55,-.12],n=[Math.ceil(3.95/H),Math.ceil(5.1/H),Math.ceil(1.75/H)],mn=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25};
const cap=(x,y,z,a,b,ra,rb)=>{const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy+(z-a[2])*dz)/(dx*dx+dy*dy+dz*dz)));const X=x-a[0]-dx*t,Y=y-a[1]-dy*t,Z=z-a[2]-dz*t;return Math.sqrt(X*X+Y*Y+Z*Z)-ra-(rb-ra)*t};
const toes=[[.42,1.62],[.60,1.86],[.48,2.14],[.16,2.34]],fing=[[1.46,.78],[1.54,1.04],[1.38,1.30]];
const f=(x,y,z)=>{y=Math.abs(y);const q=(z-.58)*1.22+.58,by=y*.98;let d=cap(x,by,q,[-1.4,0,.42],[-.35,0,.66],.36,.76);d=mn(d,cap(x,by,q,[-.35,0,.66],[.85,0,.64],.76,.60),.2);d=mn(d,cap(x,by,q,[.85,0,.64],[1.52,0,.50],.60,.27),.25);
d=mn(d,Math.sqrt((x-1)*(x-1)+(y-.52)*(y-.52)*1.1025+(z-1.05)*(z-1.05))-.25,.12);if(y>.2){let l=cap(x,y,z,[-1.15,.38,.42],[.12,1.24,.44],.30,.24);l=mn(l,cap(x,y,z,[.14,1.34,.36],[-1.18,1.26,.24],.19,.12),.05);d=mn(d,l,.10);
d=mn(d,cap(x,y,z,[-1.2,1.28,.15],[-.2,1.80,.09],.12,.10),.07);for(const t of toes)d=mn(d,cap(x,y,z,[-.22,1.80,.08],[t[0],t[1],.05],.085,.06),.05);
let a=cap(x,y,z,[.62,.58,.48],[.52,1.12,.34],.21,.15);a=mn(a,cap(x,y,z,[.52,1.12,.32],[1.08,1.04,.10],.14,.10),.07);d=mn(d,a,.12);for(const t of fing)d=mn(d,cap(x,y,z,[1.08,1.04,.08],[t[0],t[1],.05],.08,.055),.05)}return d};
const [X,Y,Z]=n,S=new Float32Array(X*Y*Z),id=(i,j,k)=>(k*Y+j)*X+i;
// blocks of 4x4x4 nodes that lie well inside or well outside take one reading; only those near the skin are worked out in full
for(let c=0;c<Z;c+=4)for(let b=0;b<Y;b+=4){yield;for(let a=0;a<X;a+=4){const m=f(o[0]+(a+1.5)*H,o[1]+(b+1.5)*H,o[2]+(c+1.5)*H),far=Math.abs(m)>5*H;for(let k=c;k<Math.min(Z,c+4);k++)for(let j=b;j<Math.min(Y,b+4);j++)for(let i=a;i<Math.min(X,a+4);i++)S[id(i,j,k)]=far?m:f(o[0]+i*H,o[1]+j*H,o[2]+k*H)}}
const V=[],ix=new Int32Array(X*Y*Z).fill(-1),T=[];for(let k=0;k<Z-1;k++)for(let j=0;j<Y-1;j++){if(!(j&7))yield;for(let i=0;i<X-1;i++){let c=0,x=0,y=0,z=0,neg=0;const v=[];for(let q=0;q<8;q++){v[q]=S[id(i+(q&1),j+(q>>1&1),k+(q>>2))];if(v[q]<0)neg++}if(!neg||neg===8)continue;
for(const[a,b]of[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]]){if(v[a]<0===v[b]<0)continue;const t=v[a]/(v[a]-v[b]);x+=(a&1)+((b&1)-(a&1))*t;y+=(a>>1&1)+((b>>1&1)-(a>>1&1))*t;z+=(a>>2)+((b>>2)-(a>>2))*t;c++}
const px=o[0]+(i+x/c)*H,py=o[1]+(j+y/c)*H,pz=o[2]+(k+z/c)*H,e=.03,g=[f(px+e,py,pz)-f(px-e,py,pz),f(px,py+e,pz)-f(px,py-e,pz),f(px,py,pz+e)-f(px,py,pz-e)],l=Math.hypot(...g)||1;ix[id(i,j,k)]=V.length/6;V.push(px,py,pz,g[0]/l,g[1]/l,g[2]/l)}}yield;
for(let k=1;k<Z-1;k++)for(let j=1;j<Y-1;j++)for(let i=1;i<X-1;i++){const s0=S[id(i,j,k)]<0;for(const[a,b,c]of[[[1,0,0],[0,1,0],[0,0,1]],[[0,1,0],[0,0,1],[1,0,0]],[[0,0,1],[1,0,0],[0,1,0]]]){if(s0===S[id(i+a[0],j+a[1],k+a[2])]<0)continue;
const w=(m,q)=>ix[id(i-b[0]*m-c[0]*q,j-b[1]*m-c[1]*q,k-b[2]*m-c[2]*q)],A=w(0,0),B=w(1,0),C=w(1,1),D=w(0,1);if(A<0||B<0||C<0||D<0)continue;T.push(A,B,C,A,C,D)}}
return[new Float32Array(V),new Uint16Array(T)]}
const FR=(()=>{let tn=0,job=null;const va=gl.createVertexArray(),vb=gl.createBuffer(),ib=gl.createBuffer(),sb=gl.createBuffer();gl.bindVertexArray(va);gl.bindBuffer(gl.ARRAY_BUFFER,vb);for(const i of[2,3]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,(i-2)*12)}
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bindBuffer(gl.ARRAY_BUFFER,sb);for(const i of[0,1]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,i*16);gl.vertexAttribDivisor(i,1)}gl.bindVertexArray(null);
return{n:0,
// the skin is worked out a few milliseconds per frame while the shaders are being built, and kept for the next grade; true when it is there
make(){if(tn)return true;const k=small?1:0;if(!SKIN[k]){job=job||frogMesh();const t0=performance.now();let q;do q=job.next();while(!q.done&&performance.now()-t0<4);if(q.done)SKIN[k]=q.value;return false}const[v,t]=SKIN[k];gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,v,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,t,gl.STATIC_DRAW);tn=t.length;return true},set(a){this.n=a.length/8;if(this.n){gl.bindBuffer(gl.ARRAY_BUFFER,sb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(a),gl.DYNAMIC_DRAW)}},draw(){if(!this.n)return;use(P.frog);gl.bindVertexArray(va);gl.drawElementsInstanced(gl.TRIANGLES,tn,gl.UNSIGNED_SHORT,0,this.n)}}})();

// ---------------------------------------------------------------- one pond
const rnd=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const h2=(x,y)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296},vn=(x,y)=>{const i=Math.floor(x),j=Math.floor(y);let f=x-i,g=y-j;f=f*f*(3-2*f);g=g*g*(3-2*g);return(h2(i,j)*(1-f)+h2(i+1,j)*f)*(1-g)+(h2(i,j+1)*(1-f)+h2(i+1,j+1)*f)*g},fb=(x,y)=>vn(x,y)*.55+vn(x*2.1+5,y*2.1+3)*.3+vn(x*4.3+9,y*4.3+7)*.15;
let L=null,edge=[],need=4,mood=null,seed=0,shoreAt=()=>0,isOpen=()=>true,veil=()=>0,part=()=>{};const HU=new Float32Array(N*N);
function level(lvl,o){L=lvl;need=o.need;mood=o.mood;seed=o.seed;const R=rnd(seed*977+13),[cx,cy,rx,ry]=L.pond,m=Math.min(rx,ry),sd=seed*3.1;
G.uSeed=(seed*.618)%1*7+1;
shoreAt=(x,y)=>{let r=(1-Math.sqrt(((x-cx)/rx)**2+((y-cy)/ry)**2))*m;for(const[a,b,c]of L.lands||[])r=Math.min(r,Math.hypot(x-a-.5,y-b-.5)-c);return r+.9+(fb(x*.09+sd,y*.09)-.5)*4.2+(vn(x*.5+sd,y*.5)-.5)*.9};
const rock2=(x,y)=>{let d=99;for(const a of L.rocks||[])d=Math.min(d,Math.hypot(x-a[0]-.5,y-a[1]-.5)-a[2]);for(const a of L.walls||[]){const dx=a[2]-a[0],dy=a[3]-a[1],t=Math.max(0,Math.min(1,((x-.5-a[0])*dx+(y-.5-a[1])*dy)/(dx*dx+dy*dy||1)));d=Math.min(d,Math.hypot(x-.5-a[0]-dx*t,y-.5-a[1]-dy*t)-a[4])}return d};const mp=new Float32Array(160*160*4),bare=!(L.rocks||[]).length&&!(L.walls||[]).length;for(let j=0;j<160;j++)for(let i=0;i<160;i++){const x=i-19.5,y=j-19.5,s=shoreAt(x,y),k=(j*160+i)*4;mp[k+1]=s;mp[k+2]=bare?20:Math.min(rock2(x,y),20);if(s<=0){mp[k]=.02;continue} // on land the depth is always the same
const e=((x-cx)/rx)**2+((y-cy)/ry)**2;let d=Math.min(1,Math.max(0,(1-e)*L.base));for(const[a,b,c,w]of L.bars||[])d-=c*Math.exp(-((x-a)**2+(y-b)**2)/w);
d=Math.min(2,Math.max(.1,d));const u=Math.min(1,Math.max(0,s/11));d=Math.min(d,.02+d*u*u*(3-2*u)+.06*Math.min(1,Math.max(0,s)))+(fb(x*.07+9,y*.07+sd)-.5)*.22*u;mp[k]=Math.max(.015,d)}
gl.bindTexture(gl.TEXTURE_2D,TX.uMap);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,160,160,gl.RGBA,gl.FLOAT,mp);
// the shore is asked about for every blade of grass: from here on it is read off the map just made, not worked out again
{const far=shoreAt;shoreAt=(x,y)=>{const a=x+19.5,b=y+19.5,i=Math.floor(a),j=Math.floor(b);if(i<0||j<0||i>158||j>158)return far(x,y);const u=a-i,v=b-j,k=(j*160+i)*4+1;return(mp[k]*(1-u)+mp[k+4]*u)*(1-v)+(mp[k+640]*(1-u)+mp[k+644]*u)*v}}
// the wave model has no water inside stones; give those cells their neighbours' height, so the surface meets a stone level, as it does
edge=[];const blk=o.blk,known=new Uint8Array(N*N);for(let i=0;i<N*N;i++)known[i]=blk[i]?0:1;for(let r=0;r<4;r++){const add=[];for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x;if(known[i])continue;const a=[];if(x&&known[i-1])a.push(i-1);if(x<N-1&&known[i+1])a.push(i+1);if(y&&known[i-N])a.push(i-N);if(y<N-1&&known[i+N])a.push(i+N);if(a.length)add.push([i,a])}for(const a of add){known[a[0]]=1;edge.push(a)}}
const myL=L;bedPaint=()=>{if(L!==myL)return;gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.bindFramebuffer(gl.FRAMEBUFFER,F.bed);gl.viewport(0,0,Q.bed,Q.bed);G.uDom=[-4,-4,128,128];use(P.bed);gl.bindVertexArray(empty);gl.drawArrays(gl.TRIANGLES,0,3);for(const t of[TX.uBed,TX.uBedN]){gl.bindTexture(gl.TEXTURE_2D,t);gl.generateMipmap(gl.TEXTURE_2D)}skyRow=-1};if(on)bedPaint();
const lil=L.lilies.map(p=>[p[0]+.5,p[1]+.5]),qs=(L.quiet||[]).map(p=>[p[0]+.5,p[1]+.5]),wallD=(x,y)=>{let d=99;for(const a of L.walls||[]){const dx=a[2]-a[0],dy=a[3]-a[1],t=Math.max(0,Math.min(1,((x-.5-a[0])*dx+(y-.5-a[1])*dy)/(dx*dx+dy*dy||1)));d=Math.min(d,Math.hypot(x-.5-a[0]-dx*t,y-.5-a[1]-dy*t)-a[4])}return d},rockD=(x,y)=>{let d=99;for(const a of L.rocks||[])d=Math.min(d,Math.hypot(x-a[0]-.5,y-a[1]-.5)-a[2]);return d};
const clear=(x,y,r)=>wallD(x,y)>r&&rockD(x,y)>r;isOpen=clear;
// reeds stand in clumps with gaps between; where the bank is bare the pond is open to the wind
const reed=[];if(L.reeds)for(let k=0;k<(small?2600:5200);k++){const a=R()*6.283,q=R(),x=cx+Math.cos(a)*(rx+2-q*13),y=cy+Math.sin(a)*(ry+2-q*13),s=shoreAt(x,y);if(s<-.8||s>10.5||!clear(x,y,.5))continue;if(lil.concat(qs).some(p=>Math.hypot(p[0]-x,p[1]-y)<6.4))continue;
const c=fb(x*.055+sd*2,y*.055+7),de=Math.max(.05,Math.min(1,(c-.36)*4.4))*(1-s/12);if(R()>de)continue;const h=(5+7*R())*(.55+.6*Math.min(1,de+.2)),b=2+Math.floor(R()*3),a0=R()*6.28;if(R()<.06)reed.push(x,y,h*1.15,.09,a0,.12,R(),2);for(let j=0;j<b;j++)reed.push(x+(R()-.5)*.5,y+(R()-.5)*.5,h*(.6+.5*R()),.13+.10*R(),a0+j*2.2+R()*.9,.35+.55*R(),R(),1)}
I.reed.set(reed);const reed2=Float32Array.from(reed);let was='';
// a drop that fell among the reeds: for the replay the nearest stems bow down out of the way
part=(x,y,k)=>{k=Math.round(k*50)/50;const id=k?x+' '+y+' '+k:'';if(id===was)return;was=id;for(let i=0;i<reed.length;i+=8){const d=Math.hypot(reed[i]-x,reed[i+1]-y);reed2[i+2]=reed[i+2]*(1-k*.97*Math.min(1,Math.max(0,(7.5-d)/2.5)))}I.reed.set(reed2)};
// how much stands between an eye and a point on the water: reeds count by how large they look, stones on the line hide everything
veil=(ex,ey,ez,x,y)=>{const dx=x-ex,dy=y-ey,D=Math.hypot(dx,dy)||1,ux=dx/D,uy=dy/D;let v=0;for(let k=0;k<reed.length;k+=8){const a=reed[k]-ex,b=reed[k+1]-ey,t=a*ux+b*uy;if(t<-2||t>D-6)continue;const q=Math.abs(b*ux-a*uy)/(1.2+Math.max(t,0)*.22);if(q>2||reed[k+2]*.9<ez*(1-t/D)-.12*D)continue;v+=Math.exp(-q*q)/(1.5+Math.max(t,0))}
for(let i=0;i<24;i++){const t=i/24,z=ez*(1-t);if(z<6&&!clear(ex+dx*t,ey+dy*t,z<3.5?1.4:0))v+=.6}
for(let i=1;i<9;i++)if(!clear(x+ux*i,y+uy*i,.6))v+=.12;return v};   // and stones right behind the drop spoil its outline
// the meadow is the longest job here, so it is sown a little per frame and then rises; everything else is there at once
grassD=[];I.grass.set([]);I.lawn.set([]);G.uGrow=0;grow=(function*(R){const gr=new Float32Array(Q.grass*8),lawn=[];let gn=0;const near=Math.floor(Q.grass*.25);for(let k=0;k<Q.grass;k++){if(k%400===399)yield;let x,y;if(k<near){const a=R()*6.283,q=-R()*R()*12+1.2;x=cx+Math.cos(a)*(rx+1-q);y=cy+Math.sin(a)*(ry+1-q);if(L.lands&&R()<.3){const l=L.lands[Math.floor(R()*L.lands.length)],r=l[2]*Math.sqrt(R());x=l[0]+.5+Math.cos(a)*r;y=l[1]+.5+Math.sin(a)*r}}else{const a=R()*6.283,q=42+190*Math.pow(R(),1.15);x=60+Math.cos(a)*q;y=60+Math.sin(a)*q}
const s=shoreAt(x,y);if(s>4||s>-1.8&&s>-.5+(k<near?Math.max(-1.3,(fb(x*.075+sd+40,y*.075)-.48)*20):0)||s>-3&&!clear(x,y,.2)||(s>-1&&lil.concat(qs).some(p=>Math.hypot(p[0]-x,p[1]-y)<6.2)))continue;const t=fb(x*.09+3,y*.09+sd),h=(k<near?1.6+3.4*R()*t*1.6:1.8+3.4*R()*t*1.5)*(s>-2.5?.75:1);gr[gn]=x;gr[gn+1]=y;gr[gn+2]=h;gr[gn+3]=.07+.07*R()+(k<near?0:.03);gr[gn+4]=R()*6.28;gr[gn+5]=.35+.75*R();gr[gn+6]=R();gn+=8;if(k%(k<near?260:320)===0&&t>.42&&s<-1.5){const q=Math.floor(R()*3)/3+.05,n=k<near?7:4;for(let j=0;j<n;j++){const a=x+(R()-.5)*6,b=y+(R()-.5)*6;if(shoreAt(a,b)<-1.2)lawn.push(a,b,1.6+1.6*R(),.36+.22*R(),R()*6,q+R()*.2,5,0)}}}
// nearest to the middle first: from above only the blades inside the window are drawn
yield;{const n=gn/8,o=new Float64Array(n);for(let k=0;k<n;k++)o[k]=Math.round(Math.hypot(gr[k*8]-60,gr[k*8+1]-60)*1000)*65536+k;o.sort();const g2=new Float32Array(gn);grassD=new Float32Array(n);for(let j=0;j<n;j++){const k=o[j]%65536;grassD[j]=(o[j]-k)/65536e3;for(let q=0;q<8;q++)g2[j*8+q]=gr[k*8+q]}I.grass.set(g2);yield;const e=[],f=[];for(let k=0;k<gn;k+=8)if(shoreAt(g2[k],g2[k+1])>-9)for(let q=0;q<8;q++)e.push(g2[k+q]);for(let k=0;k<lawn.length;k+=8)if(shoreAt(lawn[k],lawn[k+1])>-6)f.push(...lawn.slice(k,k+8));I.rim.set(e);I.rimF.set(f)}I.lawn.set(lawn);keepT=0})(rnd(seed*389+7));
const wd=[];for(let k=0;k<26;k++){const x=10+R()*100,y=10+R()*100;if(shoreAt(x,y)<11||!clear(x,y,4)||lil.concat(qs).some(p=>Math.hypot(p[0]-x,p[1]-y)<9)||fb(x*.05+sd,y*.05+50)<.54)continue;const n=16+Math.floor(R()*16);for(let j=0;j<n;j++)wd.push(x+(R()-.5)*5,y+(R()-.5)*5,4+6*R()*R()+2,.12+.13*R(),1.1+R()*2.6+(R()<.3?3:0),.35+.7*R(),R(),4)}
I.weed.set(wd);
// lilies: the leaf the flower sits on and a few younger ones around it
pads=[];lil.forEach(([x,y],k)=>{pads.push([x,y,need+.9,R()*6.28,0,.3+.4*R(),k]);const n=2+Math.floor(R()*3),a0=R()*6.28;for(let j=0;j<n;j++){const a=a0+j*6.28/n+R()*.7,r=1.6+1.7*R(),d=need+1.1+r*(.95+.3*R()),px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;if(shoreAt(px,py)>r&&clear(px,py,r+.4)&&!pads.some(p=>p[6]<0&&Math.hypot(p[0]-px,p[1]-py)<p[2]+r))pads.push([px,py,r,R()*6.28,1+j,R(),-1-k])}});qs.forEach(([x,y])=>pads.push([x,y,4.1,R()*6.28,0,.5,-99]));
const pt=[];lil.forEach((_,k)=>{for(const[w,c]of[[0,9],[1,8],[2,7],[3,48]])for(let j=0;j<c;j++)pt.push(k,w,(j+(w%2)*.5+R()*.12)/c*6.283,R(),0,0,0,0)});I.petal.set(pt);I.petalS.set(pt);
const st=[];const put=(x,y,r,z,sq)=>st.push(x,y,r,z,R(),R(),sq||.8,0);for(const a of L.rocks||[])big(a,st,R);
for(const a of L.walls||[]){const dx=a[2]-a[0],dy=a[3]-a[1],len=Math.hypot(dx,dy),w=a[4],n=Math.max(1,Math.round(len/(w*1.32)));for(let k=0;k<=n;k++){const t=k/n,x=a[0]+.5+dx*t,y=a[1]+.5+dy*t;const sd=(k&1?1:-1)*(R()<.8?1:-1),of=k&&k<n?w*(.08+.34*R()):0,nx=-dy/len*sd,ny=dx/len*sd;put(x+nx*of,y+ny*of,w*1.2-of*.75,-.7+R()*1.2,.55+.45*R());   // a big one on this side, two smaller between it and the next
if(k<n)for(let q=0;q<2;q++){const o=(q?1:-1)*w*(.50+.20*R()),al=w*(.45+.35*R());put(x+dx/len*al+nx*o,y+dy/len*al+ny*o,w*(.42+.30*R()*R()+(q?0:.12)),-.35+R()*.7,.7+.3*R())}}}
for(let k=0;k<(small?70:150);k++){const a=R()*6.283,q=R()*4-1.8,x=cx+Math.cos(a)*(rx+q),y=cy+Math.sin(a)*(ry+q),s=shoreAt(x,y);if(s<-3.4||s>1.4||fb(x*.06+31,y*.06+sd)<.47)continue;put(x,y,.35+1.25*R()*R(),-.1,.7)}
I.stone.set(st);
const dk=[];for(const[wx,wy,wr]of L.weeds||[]){const n=Math.floor(wr*wr*(small?14:34));for(let k=0;k<n;k++){const a=R()*6.283,r=wr*Math.sqrt(R())*1.02,x=wx+.5+Math.cos(a)*r,y=wy+.5+Math.sin(a)*r,c=fb(x*.22+sd,y*.22);if(shoreAt(x,y)<.4||!clear(x,y,.2)||c<.24+.24*Math.pow(r/wr,3)||lil.some(p=>Math.hypot(p[0]-x,p[1]-y)<need+.6))continue;dk.push(x,y,-1,.18+.18*R(),R()*6.28,R()*.7+c*.4,3,0)}}
I.duck.set(dk)}
let top=false,keepT=0,keepId='',landW=0,landH=0,pads=[],grassD=[],grow=null,bedPaint=null,on=false,skyRow=-1,tick=0,skyFin=-1;
// ready to draw? asked every frame while the shaders are being built
function ready(){if(on)return true;if(!live||gl.isContextLost()||!FR.make()||!built())return false;sound();tile();on=true;if(bedPaint)bedPaint();if(tier>0)P.drop=prog(FSQ,PIC(1));return true}
function within(R){let a=0,b=grassD.length;while(a<b){const m=a+b>>1;if(grassD[m]<R)a=m+1;else b=m}return a}
function big(a,st,R){const[x,y,r]=[a[0]+.5,a[1]+.5,a[2]];st.push(x,y,r*1.06,-r*.18,R(),.6+.4*R(),.72,0);for(let k=0;k<5;k++){const t=R()*6.28,q=r*(.22+.2*R());st.push(x+Math.cos(t)*(r-q*.7),y+Math.sin(t)*(r-q*.7),q,-.05,R(),R(),.8,0)}}
// the one stone the player moves is warmer and drawn from its own buffer
function mine(s){const st=[];if(s)big(s,st,rnd(5));I.mine.set(st,1);G.uStone=s?[s[0]+.5,s[1]+.5,s[2],0]:[-999,-999,0,0]}

// ---------------------------------------------------------------- one frame
const nrm=a=>{const l=Math.hypot(...a);return a.map(v=>v/l)},cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function solid(){use(P.stone);I.stone.draw(gl.TRIANGLES,SW*SH*6);I.mine.draw(gl.TRIANGLES,SW*SH*6);use(P.pad);I.pad.draw(gl.TRIANGLES,40*7*6);const lo=top||G.uPass>0;G.uPG=lo?[4,8]:[PW,PH];use(P.petal);(lo?I.petalS:I.petal).draw(gl.TRIANGLES,PW*PH*6);use(P.ell);I.ell.draw(gl.TRIANGLES,14*9*6);FR.draw();use(P.blade);I.reed.draw(gl.TRIANGLE_STRIP,16)}
function frame(s){if(!live||gl.isContextLost()||!ready())return;if(P.drop){if(!P.drop.u)built();if(P.drop.bad)P.drop=null}if(grow){const t0=performance.now();while(performance.now()-t0<3.5)if(grow.next().done){grow=null;break}}else if(G.uGrow<1)G.uGrow=Math.min(1,G.uGrow+(1.04-G.uGrow)*.10);tick++; // s: now, U, lil [{x,y,show,lit}], cam {cp,ct,up,f,cx,cy,half}, fin, drop, trains, skaters, fish, ell, flat, glow, tilt, wave
part(...s.part);const W=canvas.width,Hh=canvas.height,c=s.cam,ni=mood.night?1:0,fi=s.fin*(1-ni);
const fw=nrm([c.ct[0]-c.cp[0],c.ct[1]-c.cp[1],c.ct[2]-c.cp[2]]),rt=nrm(cross(c.up,fw)),up=cross(fw,rt),dist=Math.hypot(c.cp[0]-c.ct[0],c.cp[1]-c.ct[1],c.cp[2]-c.ct[2]);
const see=ni?1:1.5-.18*Math.min(1,s.tilt),ka=(mood.ka||(ni?[.115,.075,.09]:[.096,.066,.108])).map(v=>v*see),bo=(mood.body||[.009,.019,.012]).map((v,k)=>v*(1+(see-1)*[-.9,-.7,.3][k]));   // looking down from above the pond is read by its depth: the middle is darker and cooler than the meadow
const day=mood.sun,L3=nrm(mix(day,[-.42,-.86,.30],fi)),tn=mood.tint;
Object.assign(G,{uT:s.now/1000%4096,uFin:fi,uNight:ni,uCloudy:mood.cloudy?1-fi:0,uRain:mood.rain?(1-fi)*s.rain:0,uMist:Math.min(1,s.tilt*1.3),uL:L3,uCP:c.cp,uRt:rt,uUp:up,uFw:fw,uPj:[c.f*c.half*2/W,c.f*c.half*2/Hh,c.cx*2/W-1,1-c.cy*2/Hh],uNF:[dist*.06,3000],uRes:[W,Hh],uDrop:s.drop,uWave:s.wave,uHint:[0,0,0],uGr:Q.ray,
uSC:ni?[.20,.29,.50]:mix(mood.cloudy?[1.25,1.32,1.36]:[2.75*tn[0],2.5*tn[1],2.1*tn[2]],[2.9,1.25,.42],fi),uAmb:ni?[.022,.036,.082]:mix(mood.cloudy?[.80,.90,.98]:[.50,.60,.72],[.30,.27,.38],fi),uKa:ka,uBody:bo,uMirror:s.tilt>.01?1:0});
const lz=new Float32Array(24).fill(-999),ls=new Float32Array(12),gw=new Float32Array(24),pd=new Float32Array(24);s.lil.forEach((l,k)=>{lz.set([l.x,l.y,l.show,l.lit],k*4);ls.set([need,seed*7+k],k*2);gw.set([l.x,l.y,0,l.lit*(ni?.5:fi*.9)],k*4);pd.set([l.x,l.y,need+.9,0],k*4)});G.uLil=lz;G.uLs=ls;G.uGlow=gw;G.uPad=pd;
const e=new Float32Array(48);s.trains.slice(-12).forEach((q,k)=>e.set([q.x,q.y,q.t,q.a],k*4));G.uE=e;const st=new Float32Array(24);s.skaters.slice(0,6).forEach((q,k)=>st.set([q.x,q.y,q.a,1],k*4));G.uStr=st;
const pa=new Float32Array(pads.length*8);pads.forEach((p,k)=>pa.set([p[0],p[1],p[2],p[3],p[4],p[5],p[6]>=0&&s.lil[p[6]]?s.lil[p[6]].lit:0,0],k*8));I.pad.set(pa,1);I.ell.set(s.ell,1);FR.set(s.frogs||[]);I.wing.set(s.wings||[],1);I.flat.set(s.flat,1);I.fish.set(s.fish,1);// a firefly also shines in the water: its mirror ray meets the surface part of the way to the eye, and ripples pull it into a short trembling stroke
const gr=s.glow.slice(),cz=c.cp[2];if(s.tilt>.3)for(let k=0;k<s.glow.length;k+=8){const[x,y,z,q,a,b,d]=s.glow.slice(k,k+7);for(let j=-2;j<=2;j++){const f=cz/(cz+z*(1+j*.11)),X=c.cp[0]+(x-c.cp[0])*f+Math.sin(s.now/170+k+j*2.1)*.22,Y=c.cp[1]+(y-c.cp[1])*f;if(shoreAt(X,Y)<1||!isOpen(X,Y,.3))continue;const e=.11*(1-Math.abs(j)*.25);gr.push(X,Y,.25,q*f*.8,a*e,b*e,d*e,0)}}I.glow.set(gr,1);
HU.set(s.U);for(const[i,a]of edge){let v=0;for(const j of a)v+=HU[j];HU[i]=v/a.length}gl.bindTexture(gl.TEXTURE_2D,TX.uH);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,N,N,gl.RED,gl.FLOAT,HU);
const at=(f,w,h)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.viewport(0,0,w,h||w)},quad=()=>{gl.bindVertexArray(empty);gl.drawArrays(gl.TRIANGLES,0,3)};
const lose=n=>{const t=TX[n];TX[n]=null;return()=>TX[n]=t}; // a texture must not be read while it is written
gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);at(F.srf,Q.srf);let back=lose('uSrf');use(P.srf);quad();back();
// the shade of leaves; and the sky, a strip at a time: it changes slowly
at(F.vis,Q.vis);back=lose('uVis');use(P.vis);quad();back();
{const[w,h]=Q.sky,all=skyRow<0,n=all?h:Math.ceil(h/(skyFin!==fi?4:16));if(all)skyRow=0;if(skyRow===0)skyFin=fi;G.uDirect=0;at(F.sky,w,h);gl.enable(gl.SCISSOR_TEST);gl.scissor(0,skyRow,w,n);back=lose('uSky');use(P.skyt);quad();back();gl.disable(gl.SCISSOR_TEST);skyRow=skyRow+n>=h?0:skyRow+n;G.uDirect=1}
// from above, shadows of slowly swaying things are renewed every other frame
const calm=s.tilt===0&&tick>4;top=s.tilt===0;gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);if(!calm||tick&1){at(F.sh,Q.sh);gl.clear(gl.DEPTH_BUFFER_BIT);G.uPass=1;back=lose('uSh');solid();use(P.flat);I.duck.draw(gl.TRIANGLE_STRIP,4);I.flat.draw(gl.TRIANGLE_STRIP,4);back()}
gl.disable(gl.DEPTH_TEST);if(tier>0||!calm||!(tick&1)){at(F.mid,Q.mid);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);G.uPass=3;back=lose('uMid');use(P.blade);I.weed.draw(gl.TRIANGLE_STRIP,14);use(P.fish);I.fish.draw(gl.TRIANGLE_STRIP,4);back();
if(!(tier>0&&calm&&s.idle&&tick&1)){at(F.ca,Q.ca);gl.clear(gl.COLOR_BUFFER_BIT);gl.blendFunc(gl.ONE,gl.ONE);back=lose('uCau');const near=s.drop[3]>.5&&s.drop[2]>=0&&s.drop[2]<3,hs=36,hx=s.drop[0]-hs/2,hy=s.drop[1]-hs/2,hr=RN;gl.bindVertexArray(empty);
const rays=()=>{G.uGr=Q.ray;G.uPt=[-3,-3,126,1];G.uHole=near?[hx,hy,hs,0]:[0,0,0,0];use(P.ray);rayAll();
if(near){G.uGr=hr;G.uPt=[hx,hy,hs,1];G.uHole=[0,0,0,0];use(P.ray);rayNear()}};G.uMask=[1,1,1,1];G.uEta=.75;rays();back();gl.bindTexture(gl.TEXTURE_2D,TX.uCau);gl.generateMipmap(gl.TEXTURE_2D)}}gl.disable(gl.BLEND);   // while nobody throws, the net of light on the bed is renewed every other time
gl.enable(gl.DEPTH_TEST);if(G.uMirror){const w=W>>(tier?1:2),h=Hh>>(tier?1:2);mirror(w,h);at(refF,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);G.uPass=2;back=lose('uRef');solid();back()}
// still: seen from straight above, nothing grows or turns
const kid=s.tilt===0?[c.cp,c.ct,c.f,c.cx,c.cy,c.half,W,Hh,fi].join():'',still=!!kid&&kid===keepId&&!grow&&G.uGrow===1;keepId=kid;if(!still)keepT=0;G.uKeep=still&&keepT>1?1:0;if(keepT)keepT--;
G.uPass=0;at(null,W,Hh);gl.clear(gl.DEPTH_BUFFER_BIT);gl.depthFunc(gl.ALWAYS);use(s.drop[3]>.5&&P.drop&&P.drop.u?P.drop:P.pic);quad();gl.depthFunc(gl.LEQUAL);if(s.tilt>0){gl.bindVertexArray(empty);use(P.skyv);gl.drawArrays(gl.TRIANGLES,0,3)}
const flowers=(m,all)=>{if(smooth)gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);use(P.flat);if(all){I.duck.draw(gl.TRIANGLE_STRIP,4);I.flat.draw(gl.TRIANGLE_STRIP,4)}if(m)m.draw(gl.TRIANGLE_STRIP,4);if(smooth)gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)};
if(G.uKeep){use(P.blade);I.rim.draw(gl.TRIANGLE_STRIP,8);solid();flowers(I.rimF,1)}else{use(P.blade);I.grass.draw(gl.TRIANGLE_STRIP,8,s.tilt>0?null:within(dist*Math.hypot((1+Math.abs(G.uPj[2]))/G.uPj[0],(1+Math.abs(G.uPj[3]))/G.uPj[1])+Math.hypot(c.ct[0]-60,c.ct[1]-60)+6));flowers(I.lawn);
if(still){if(landW!==W||landH!==Hh){if(TX.uLand)gl.deleteTexture(TX.uLand);TX.uLand=tex(W,Hh,gl.RGB8,gl.NEAREST,gl.NEAREST);landW=W;landH=Hh}gl.bindTexture(gl.TEXTURE_2D,TX.uLand);gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,W,Hh);keepT=3}
solid();flowers(null,1)}
if(I.wing.n){gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);use(P.wing);I.wing.draw(gl.TRIANGLE_STRIP,4);gl.depthMask(true);gl.disable(gl.BLEND)}
if(I.glow.n){gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.depthMask(false);use(P.glow);I.glow.draw(gl.TRIANGLE_STRIP,4);gl.depthMask(true);gl.disable(gl.BLEND)}}
// how long one picture really takes on this machine, in milliseconds
const px=new Uint8Array(4),sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
function ripe(ms=1e9){const t0=performance.now();while(grow&&performance.now()-t0<ms)if(grow.next().done)grow=null;if(grow)return false;G.uGrow=1;return true} // grow the meadow to its full height, for at most so many milliseconds; true when it is done
function bench(s,n){frame(s);sync();const t=performance.now();for(let i=0;i<n;i++)frame(s);sync();return(performance.now()-t)/n}
function free(){live=false;on=false;for(const f of trash)f();trash.length=0}
return{gl,TX,tier,ready,ripe,bench,free,splash:()=>!!(P.drop&&P.drop.u),level,mine,veil:(...a)=>veil(...a),frame,small,bad:()=>bad,shore:(x,y)=>shoreAt(x,y)}}

// The same pond without a graphics card: a flat drawing for browsers where WebGL is missing, forbidden or too slow. It keeps every rule of the
// game readable: the wave, the lilies, the frogs, the stones. The interface is that of Water.
function FlatWater(canvas){
const c=canvas.getContext('2d',{alpha:false}),N=120,M=160,K=5,mk=(w,h)=>{const e=document.createElement('canvas');e.width=w;e.height=h;return e};
const wv=mk(N,N),wx=wv.getContext('2d'),im=wx.createImageData(N,N),land=mk(M*K,M*K),lx=land.getContext('2d'),rim=mk(M*K,M*K),rx2=rim.getContext('2d');let L=null,mood=null,need=4,st=null,seed=1,bed=new Float32Array(N*N),sh=new Float32Array(N*N),bank=new Float32Array(N*N);
const h2=(x,y)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296},vn=(x,y)=>{const i=Math.floor(x),j=Math.floor(y);let f=x-i,g=y-j;f=f*f*(3-2*f);g=g*g*(3-2*g);return(h2(i,j)*(1-f)+h2(i+1,j)*f)*(1-g)+(h2(i,j+1)*(1-f)+h2(i+1,j+1)*f)*g};
const shore=(x,y)=>{const[cx,cy,rx,ry]=L.pond;let r=(1-Math.sqrt(((x-cx)/rx)**2+((y-cy)/ry)**2))*Math.min(rx,ry);for(const[a,b,q]of L.lands||[])r=Math.min(r,Math.hypot(x-a-.5,y-b-.5)-q);return r+.9+(vn(x*.12+seed,y*.12)-.5)*4};
const stone=(g,x,y,r)=>{const ni=mood.night,k0=Math.round(x*3+y*5)%997,ol=(dx,dy,q)=>{g.beginPath();for(let k=0;k<=18;k++){const a=k/18*6.2832,R=r*q*(.84+.30*vn(Math.cos(a)*1.9+7+k0,Math.sin(a)*1.9+7+k0*.37));g.lineTo(x+dx+Math.cos(a)*R*1.04,y+dy+Math.sin(a)*R)}g.closePath()};
g.fillStyle='rgba(0,0,0,.30)';ol(-r*.2,r*.24,1.03);g.fill();const q=g.createRadialGradient(x+r*.35,y-r*.4,r*.1,x,y,r*1.15);q.addColorStop(0,ni?'#5a6472':'#c0b9a8');q.addColorStop(.6,ni?'#3c4654':'#8d8675');q.addColorStop(1,ni?'#232b38':'#57523f');g.fillStyle=q;ol(0,0,1);g.fill();const tn=h2(k0,77);g.fillStyle=tn<.35?'rgba(44,52,60,'+(.1+.9*tn)+')':tn<.7?'rgba(120,84,44,'+(tn-.35)*.7+')':'rgba(235,226,205,'+(tn-.7)*.5+')';g.fill();
for(let k=0;k<9;k++){const a=h2(k,k0)*6.28,d=Math.sqrt(h2(k,3))*r*.72,z=r*(.07+.16*h2(k,5));g.fillStyle=k<4?(ni?'rgba(40,58,54,.5)':'rgba(92,112,48,.38)'):k<7?'rgba(40,36,28,.14)':(ni?'rgba(130,145,165,.14)':'rgba(235,230,215,.22)');g.beginPath();g.ellipse(x+Math.cos(a)*d,y+Math.sin(a)*d,z*1.3,z*.8,a,0,7);g.fill()}};
// the stones that never move are painted once, at the size of the screen: big ones and small ones in turn along a wall
let rk=null;const rocks=u=>{const o=[],q=[];for(const a of L.rocks||[])o.push([a[0]+.5,a[1]+.5,a[2]]);for(const a of L.walls||[]){const dx=a[2]-a[0],dy=a[3]-a[1],len=Math.hypot(dx,dy)||1,w=a[4],n=Math.max(1,Math.round(len/(w*1.32)));for(let k=0;k<=n;k++){const h=j=>h2(k*7+j,a[0]*31+a[1]*17+a[3]|0),sd=k&1?1:-1,of=k&&k<n?w*(.08+.34*h(1)):0,x=a[0]+.5+dx*k/n,y=a[1]+.5+dy*k/n;q.push([x-dy/len*sd*of,y+dx/len*sd*of,w*1.2-of*.75]);
if(k<n)for(const g of[-1,1]){const p=g*w*(.5+.2*h(3+g)),al=w*(.45+.35*h(6+g));o.push([x+dx/len*al-dy/len*sd*p,y+dy/len*al+dx/len*sd*p,w*(.46+.26*h(9+g))])}}}
q.sort((a,b)=>h2(a[0]*9|0,a[1]*9|0)-h2(b[0]*9|0,b[1]*9|0));o.push(...q);if(!o.length)return{u};let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const[x,y,r]of o){x0=Math.min(x0,x-r*1.5);y0=Math.min(y0,y-r*1.5);x1=Math.max(x1,x+r*1.5);y1=Math.max(y1,y+r*1.5)}const e=mk(Math.ceil((x1-x0)*u),Math.ceil((y1-y0)*u)),g=e.getContext('2d');for(const[x,y,r]of o)stone(g,(x-x0)*u,(y-y0)*u,r*u);return{u,e,x:x0,y:y0}};
function level(l,o){L=l;rk=null;mood=o.mood;need=o.need;seed=o.seed*3.1;for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x,s=shore(x+.5,y+.5);sh[i]=Math.max(0,Math.min(1,s));{const u=Math.min(1,Math.max(0,s/24)),n=vn(x*.09+seed,y*.09)*.6+vn(x*.21+3,y*.21+seed)*.3+vn(x*.55,y*.55+seed)*.1;bed[i]=.98-.46*u*(2-u)+.30*(n-.5)+.05*(h2(x,y)-.5);bank[i]=Math.max(0,1-s/5)}}
lx.fillStyle='#4d6a26';lx.fillRect(0,0,M*K,M*K);lx.lineWidth=1.5;for(let k=0;k<15000;k++){const x=h2(k,1+seed)*M*K,y=h2(k,2+seed)*M*K,a=h2(k,3)*6.28,l=5+10*h2(k,4),v=h2(k,5),t=vn(x*.012+seed,y*.012);lx.strokeStyle='hsl('+(74+22*v)+' '+(42+10*t)+'% '+(17+18*v*(.6+.6*t))+'%)';lx.beginPath();lx.moveTo(x,y);lx.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l);lx.stroke()}
for(let k=0;k<34;k++){const x=h2(k,7+seed)*M,y=h2(k,8+seed)*M;if(shore(x-20,y-20)>-3)continue;lx.fillStyle=k%3?'#c6c7ae':'#c3a83c';lx.beginPath();lx.arc(x*K,y*K,3,0,7);lx.fill()}
// the bank: wet earth, pebbles, and tufts of reed that lean over the water
rx2.clearRect(0,0,M*K,M*K);rx2.lineCap='round';const[cx,cy,rx,ry]=L.pond;
for(let k=0;k<2600;k++){const x=h2(k,51+seed)*N,y=h2(k,52+seed)*N,s=shore(x,y);if(s<.6)continue;const f=Math.max(.16,1-s/20)*(.35+.9*vn(x*.07+seed,y*.07+5));if(h2(k,53)>f)continue;const v=h2(k,54),z=(.22+1.05*h2(k,55)**3)*K,a=h2(k,56)*3.14,al=(.16+.34*f);rx2.fillStyle='rgba(10,20,10,'+al*.7+')';rx2.beginPath();rx2.ellipse((x+20)*K-1,(y+20)*K+1.5,z*1.1,z*.8,a,0,7);rx2.fill();rx2.fillStyle=v<.45?'rgba(58,72,58,'+al+')':v<.8?'rgba(120,118,88,'+al+')':'rgba(140,104,66,'+al+')';rx2.beginPath();rx2.ellipse((x+20)*K,(y+20)*K,z,z*.7,a,0,7);rx2.fill()}
for(let k=0;k<900;k++){const a=h2(k,21+seed)*6.283,q=h2(k,22+seed)*7-3.5,x=cx+.5+Math.cos(a)*(rx+q),y=cy+.5+Math.sin(a)*(ry+q),s=shore(x,y);if(s<-1.8||s>2.2)continue;const v=h2(k,23);rx2.fillStyle='rgba('+(92+40*v|0)+','+(76+34*v|0)+','+(48+26*v|0)+',.26)';rx2.beginPath();rx2.arc((x+20)*K,(y+20)*K,(1+1.6*v)*K,0,7);rx2.fill()}
for(let k=0;k<260;k++){const a=h2(k,31+seed)*6.283,q=h2(k,32+seed)*3-1.5,x=cx+.5+Math.cos(a)*(rx+q),y=cy+.5+Math.sin(a)*(ry+q),s=shore(x,y);if(s<-1.2||s>1.6||vn(x*.08+9,y*.08+seed)<.4)continue;const z=(.35+.75*h2(k,33))*K,v=h2(k,34)*40|0;rx2.fillStyle='rgba(15,22,12,.35)';rx2.beginPath();rx2.ellipse((x+20)*K-1,(y+20)*K+2,z*1.1,z*.85,a,0,7);rx2.fill();rx2.fillStyle='rgb('+(118+v)+','+(112+v)+','+(98+v)+')';rx2.beginPath();rx2.ellipse((x+20)*K,(y+20)*K,z,z*.75,a,0,7);rx2.fill()}
if(L.reeds)for(let k=0;k<1500;k++){const a=h2(k,41+seed)*6.283,q=h2(k,42+seed)*9-7,x=cx+.5+Math.cos(a)*(rx+q),y=cy+.5+Math.sin(a)*(ry+q),s=shore(x,y);if(s<-1.5||s>7||vn(x*.06+seed,y*.06+3)<.42+s*.02||L.lilies.concat(L.quiet||[]).some(p=>Math.hypot(p[0]-x,p[1]-y)<7))continue;for(let j=0;j<3;j++){const b=h2(k*3+j,43)*6.283,l=(2.4+3.6*h2(k*3+j,44))*K,X=(x+20)*K,Y=(y+20)*K,ex=X+Math.cos(b)*l,ey=Y+Math.sin(b)*l-l*.25,v=h2(k*3+j,45);for(const sh of[1,0]){rx2.strokeStyle=sh?'rgba(8,18,8,.22)':'hsl('+(64+20*v)+' '+(38+12*v)+'% '+(30+20*v)+'%)';rx2.lineWidth=1.7;rx2.beginPath();rx2.moveTo(X-sh*3,Y+sh*4);rx2.quadraticCurveTo((X+ex)/2-sh*3,(Y+ey)/2-l*.12+sh*4,ex-sh*3,ey+sh*4);rx2.stroke()}}}
if(mood.night){rx2.globalCompositeOperation='source-atop';rx2.fillStyle='rgba(16,25,42,.72)';rx2.fillRect(0,0,M*K,M*K);rx2.globalCompositeOperation='source-over';lx.fillStyle='rgba(14,22,38,.76)';lx.fillRect(0,0,M*K,M*K)}}
function mine(s){st=s}
function frame(s){const W=canvas.width,H=canvas.height,u=s.unit,X=x=>s.x0+x*u,Y=y=>s.y0+y*u,ni=mood.night,U=s.U,d=im.data;c.imageSmoothingEnabled=true;const m=M*u;for(let j=Math.floor((-20*u-s.x0)/m);X(-20)+j*m<W||j<1;j++)for(let i=-1;i<2;i++){if(!L)return;const px=X(-20)+j*m,py=Y(-20)+i*m;if(px<W&&px+m>0&&py<H&&py+m>0)c.drawImage(land,px,py,m+1,m+1)}
const[r0,g0,b0]=ni?[30,44,62]:mood.cloudy?[62,90,74]:[70,112,66];for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x,q=i*4,l=x?U[i-1]:0,t=y?U[i-N]:0,g=Math.max(-.9,Math.min(1.4,(U[i]*2-l-t)*7+U[i]*1.5)),b=bed[i]*1.5*(1+g)+(g>0?g*.35:0);const w=bank[i],e=w*(ni?10:58),b1=b*(1-.28*w);d[q]=(r0+e*1.25)*b1;d[q+1]=(g0+e*.28)*b1;d[q+2]=(b0+e*.1)*b1;d[q+3]=255*sh[i]}
wx.putImageData(im,0,0);c.drawImage(wv,X(0),Y(0),N*u,N*u);c.drawImage(rim,X(-20),Y(-20),M*u,M*u);
if(!rk||rk.u!==u)rk=rocks(u);if(rk.e)c.drawImage(rk.e,Math.round(X(rk.x)),Math.round(Y(rk.y)));if(st)stone(c,X(st[0]+.5),Y(st[1]+.5),st[2]*u);
const pad=(x,y,r,a)=>{c.fillStyle='rgba(0,0,0,.25)';c.beginPath();c.arc(X(x)-.3*u,Y(y)+.4*u,r*u,0,7);c.fill();c.fillStyle=ni?'#22382c':'#3f7a2c';c.beginPath();c.moveTo(X(x),Y(y));c.arc(X(x),Y(y),r*u,a+.25,a+6.03);c.fill();c.strokeStyle=ni?'#36503f':'#6da04a';c.lineWidth=Math.max(1,.1*u);for(let k=1;k<9;k++){const b=a+.25+k*.642;c.beginPath();c.moveTo(X(x),Y(y));c.lineTo(X(x)+Math.cos(b)*r*u*.9,Y(y)+Math.sin(b)*r*u*.9);c.stroke()}};
for(const f of s.fish){c.save();c.translate(X(f[0]),Y(f[1]));c.rotate(f[2]);c.scale(f[3]/3.1,f[3]/3.1);c.fillStyle='rgba(20,30,22,.45)';c.beginPath();c.ellipse(0,0,2.4*u,.55*u,0,0,7);c.fill();c.beginPath();c.moveTo(-2*u,0);c.lineTo(-3.4*u,-.7*u);c.lineTo(-3.4*u,.7*u);c.fill();c.restore()}
s.lil.forEach((l,k)=>{pad(l.x,l.y,need+.9,k*2.1);const o=Math.max(0,Math.min(1.2,l.show));for(let w=0;w<2;w++)for(let j=0;j<8;j++){const a=j*.785+w*.39,r=need*(.22+.75*o)*(w?.66:1)*u;c.save();c.translate(X(l.x),Y(l.y));c.rotate(a);c.fillStyle=w?'#e9dcd8':'#d9a3b3';c.beginPath();c.ellipse(r*.55,0,r*.5,r*.17+1,0,0,7);c.fill();c.restore()}c.fillStyle='#e9b52c';c.beginPath();c.arc(X(l.x),Y(l.y),need*.16*(1+.4*o)*u,0,7);c.fill()});
for(const q of s.leaves||[])pad(q[0]+.5,q[1]+.5,4.1,1);
for(const f of s.frogs3){c.save();c.globalAlpha=f[2]<-.5?.55:1;c.translate(X(f[0]),Y(f[1]));c.rotate(f[3]);const k=1.7*u*(1+Math.max(0,f[2]-.6)*.05),e=(x,y,a,b,q)=>{c.beginPath();c.ellipse(x*k,y*k,a*k,b*k,q||0,0,7);c.fill()};c.fillStyle='rgba(8,20,8,.55)';e(-.1,.12,1.6,.98);e(1.05,.1,.75,.65);c.fillStyle=ni?'#6f8f6c':'#a3c23c';for(const q of[-1,1]){e(-.5,q*.9,.85,.26,q*.55);e(-.4,q*1.3,.75,.16,-q*.1);e(.9,q*.95,.45,.13,q*.2)}e(-.1,0,1.4,.78);e(1.05,0,.6,.5);c.fillStyle=ni?'#97b392':'#dcea8e';e(-.1,0,1.3,.08);for(const q of[-1,1]){c.fillStyle=f[7]?'#f0bd3c':'#5f7d22';e(1,q*.52,.27,.27);if(f[7]){c.fillStyle='#111';e(1.02,q*.54,.13,.1)}}c.restore()}
if(s.drop[3]>.5&&s.drop[2]>=0&&s.drop[2]<1){c.strokeStyle='rgba(255,255,255,'+(1-s.drop[2])*.8+')';c.lineWidth=.35*u;c.beginPath();c.arc(X(s.drop[0]),Y(s.drop[1]),(1+s.drop[2]*4)*u,0,7);c.stroke()}}
return{tier:-1,ready:()=>true,ripe:()=>true,bench:()=>99,free(){},splash:()=>false,level,mine,veil:()=>0,frame,small:true,bad:()=>0,shore}}
