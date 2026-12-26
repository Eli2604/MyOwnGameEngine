/**
 * The operator (soldier) sculpt: a signed-distance-field sculpt of the body, kit, head and
 * carbine, turned into meshes with surface nets. Pure JS (no three.js): it runs in a worker
 * (sculpt.worker.js), on the main thread, or in Node.
 *
 * Each separable object is polygonised on its own (person, backpack, helmet, gun, magazine,
 * gloves) so that it is a closed shape: take the helmet off and the head is whole underneath.
 *
 * Coordinates: the figure stands at the origin facing +z, 1.8 m tall. The head and the rifle
 * are sculpted in their own frames (P.H, P.R) and placed by the rig.
 *
 * The bare variant (a seaman, src/ai/crews/crew.js; operator/rig.js loadSailorAssets): 'personBare'
 * is the person without the shemagh (the shirt's neck open, the head's neck going down into it),
 * 'faceBare' the head without the headset's ear cups, the glasses and the beard: his own ears,
 * eyes in their sockets (id 16), shaven. Both are sculpted from the same fields, so they are as
 * closed and as smooth as the soldier's; their occlusion is worked out against the bare body
 * (no shemagh, no headset, no rifle).
 */
import { FC, FACE_REAL_H, addFaceParts } from './faceRig.js';

export const SC = (function(){
"use strict";
// ---------- vector helpers (arrays) ----------
function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]];}
function add(a,b){return [a[0]+b[0],a[1]+b[1],a[2]+b[2]];}
function mul(a,s){return [a[0]*s,a[1]*s,a[2]*s];}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
function len(a){return Math.sqrt(dot(a,a));}
function norm(a){var l=len(a)||1;return [a[0]/l,a[1]/l,a[2]/l];}
function lerp(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];}
function ik(S,H,a,b,pole){var dir=sub(H,S);var d=Math.min(len(dir),a+b-1e-3);dir=norm(dir);
  var c=(a*a+d*d-b*b)/(2*a*d),s=Math.sqrt(Math.max(0,1-c*c));
  var p=norm(sub(pole,mul(dir,dot(pole,dir))));return add(S,add(mul(dir,a*c),mul(p,a*s)));}
// frame: origin + orthonormal axes
function frame(o,x,y,z){return {o:o,x:x,y:y,z:z};}
function frameN(o,n,upHint){var z=norm(n);var x=norm(cross(upHint||[0,1,0],z));var y=cross(z,x);return frame(o,x,y,z);}
var LX=0,LY=0,LZ=0;
function loc(F,x,y,z){var px=x-F.o[0],py=y-F.o[1],pz=z-F.o[2];
  LX=px*F.x[0]+py*F.x[1]+pz*F.x[2];LY=px*F.y[0]+py*F.y[1]+pz*F.y[2];LZ=px*F.z[0]+py*F.z[1]+pz*F.z[2];}

// ---------- SDF primitives ----------
function sdSph(x,y,z,r){return Math.sqrt(x*x+y*y+z*z)-r;}
function sdE(x,y,z,a,b,c){var k0=Math.sqrt(x*x/(a*a)+y*y/(b*b)+z*z/(c*c));
  var k1=Math.sqrt(x*x/(a*a*a*a)+y*y/(b*b*b*b)+z*z/(c*c*c*c));return k1>1e-9?k0*(k0-1)/k1:-Math.min(a,b,c);}
function sdRB(x,y,z,bx,by,bz,r){var qx=Math.abs(x)-bx+r,qy=Math.abs(y)-by+r,qz=Math.abs(z)-bz+r;
  var mx=qx>0?qx:0,my=qy>0?qy:0,mz=qz>0?qz:0;return Math.sqrt(mx*mx+my*my+mz*mz)+Math.min(Math.max(qx,qy,qz),0)-r;}
function sdCap(x,y,z,a,b,r1,r2){var pax=x-a[0],pay=y-a[1],paz=z-a[2],bax=b[0]-a[0],bay=b[1]-a[1],baz=b[2]-a[2];
  var h=(pax*bax+pay*bay+paz*baz)/(bax*bax+bay*bay+baz*baz);h=h<0?0:h>1?1:h;
  var dx=pax-bax*h,dy=pay-bay*h,dz=paz-baz*h;return Math.sqrt(dx*dx+dy*dy+dz*dz)-(r1+(r2-r1)*h);}
// cylinder with axis along u, radial plane (v,w), rounded edge rr
function sdCyl(u,v,w,r,hl,rr){var dr=Math.sqrt(v*v+w*w)-r+rr,dh=Math.abs(u)-hl+rr;var a=dr>0?dr:0,b=dh>0?dh:0;
  return Math.sqrt(a*a+b*b)+Math.min(Math.max(dr,dh),0)-rr;}
function smin(a,b,k){var h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25;}
function smax(a,b,k){return -smin(-a,-b,k);}
function emod(a,m){return a-m*Math.floor(a/m);}

// ---------- noise ----------
function hash3(i,j,k){var h=(Math.imul(i,374761393)+Math.imul(j,668265263)+Math.imul(k,1274126177))|0;
  h=Math.imul(h^(h>>>13),1274126177);h^=h>>>16;return (h&0xffff)/65535;}
function vn(x,y,z){var i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);var fx=x-i,fy=y-j,fz=z-k;
  fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);fz=fz*fz*(3-2*fz);
  var a=hash3(i,j,k),b=hash3(i+1,j,k),c=hash3(i,j+1,k),d=hash3(i+1,j+1,k),e=hash3(i,j,k+1),f=hash3(i+1,j,k+1),g=hash3(i,j+1,k+1),h=hash3(i+1,j+1,k+1);
  var x1=a+(b-a)*fx,x2=c+(d-c)*fx,x3=e+(f-e)*fx,x4=g+(h-g)*fx;var y1=x1+(x2-x1)*fy,y2=x3+(x4-x3)*fy;return y1+(y2-y1)*fz;}
var NOFOLD=false;
function fold(x,y,z,amp){if(NOFOLD)return 0;return amp*(.0034*(vn(x*26+3.1,y*20,z*26)-.5)+.0016*(vn(x*61,y*55+7.7,z*61)-.5));}

// ---------- accumulators ----------
var D=1e9,ID=0;
function U(d,id){if(d<D){D=d;ID=id;}}
function S(d,id,k){var h=Math.max(k-Math.abs(D-d),0)/k;var m=Math.min(D,d)-h*h*k*.25;if(d<D)ID=id;D=m;}

// ================= POSE =================
var P=(function(){
  var B=[-.24,1.37,.15];var d=norm([.62,-.55,.32]);var up=[0,1,0];
  var y=norm(sub(up,mul(d,dot(up,d))));var z=cross(d,y);
  var t=-.2,c=Math.cos(t),s=Math.sin(t);
  var y2=add(mul(y,c),mul(z,s)),z2=add(mul(y,-s),mul(z,c));
  var R=frame(B,d,y2,z2);
  function rw(l){return add(B,add(mul(d,l[0]),add(mul(y2,l[1]),mul(z2,l[2]))));}
  function rl(w){var q=sub(w,B);return [dot(q,d),dot(q,y2),dot(q,z2)];}
  // grip frames in rifle-local space
  var pg={c:[.28,-.078,0],a:[-.343,-.939,0],f:[.939,-.343,0],s:[0,0,1]};
  var fgp={c:[.56,-.046,0],a:[0,-1,0],f:[1,0,0],s:[0,0,1]};
  var pgM={c:pg.c,a:pg.a,f:pg.f,s:[0,0,-1]};
  function gp(G,aa,ff,ss){return add(G.c,add(mul(G.a,aa),add(mul(G.f,ff),mul(G.s,ss))));}
  var SR=[-.215,1.42,.01],SL=[.215,1.42,.02];
  // the wrists (the hand bones' pivots: the middle of the wrist joint), wff behind the knuckles' line along the grip (FEAT-284,
  // WP-HANDS3: a man's wrist to the middle knuckle ~8 cm; it was 4.9, the palm short)
  var wff=-.0955;
  var WRl=gp(pgM,-.012,wff,-.034),WLl=gp(fgp,-.012,wff,-.034);
  var WR=rw(WRl),WL=rw(WLl);
  // (the elbows where they were solved for the wrists 6.4 and 6 cm behind the knuckles, before WP-HANDS3: the forearm from
  // the elbow to the wrist ~24 cm, a man's radius; the arms, the sleeves and what is draped over them as they were)
  // (WRc, WLc: those wrists, the forearms' ends measured from them: sculpt.js armSetup)
  var WRc=rw(gp(pgM,-.012,-.064,-.034)),WLc=rw(gp(fgp,-.012,-.06,-.034));
  var ER=ik(SR,WRc,.29,.27,[-1,-.45,-.35]),EL=ik(SL,WLc,.29,.27,[1,-.5,-.25]);
  // head frame: Euler XYZ (rx=-.04, ry=.42) => M = Rx*Ry
  var rx=-.04,ry=.42,cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry);
  // columns of Rx*Ry
  var hx=[cy,sx*sy,-cx*sy],hy=[0,cx,sx],hz=[sy,-sx*cy,cx*cy];
  var H=frame([0,1.62,.01],hx,hy,hz);
  return {B:B,R:R,rw:rw,rl:rl,pg:pg,pgM:pgM,fgp:fgp,gp:gp,wff:wff,SR:SR,SL:SL,WR:WR,WL:WL,WRc:WRc,WLc:WLc,WRl:WRl,WLl:WLl,ER:ER,EL:EL,H:H,rot:{rx:rx,ry:ry}};
})();

// ================= BODY (world space) =================
var drapeF=frame([.02,1.37,.16],[Math.cos(.2),Math.sin(.2),0],[-Math.sin(.2),Math.cos(.2),0],[0,0,1]);
function armSetup(Sh,E,W,sx){
  var ax=norm(sub(E,Sh));var out=norm(sub([sx,0,0],mul(ax,dot([sx,0,0],ax))));
  var pf=frame(add(add(Sh,mul(sub(E,Sh),.34)),mul(out,.057)),cross(ax,out),ax,out);
  var n=norm(sub(E,W));var C=add(W,mul(n,.03));
  var mid=lerp(Sh,C,.5);var r=Math.max(len(sub(Sh,mid)),len(sub(C,mid)),len(sub(E,mid)))+.1;
  return {S:Sh,E:E,C:C,pf:pf,bc:mid,br:r};
}
// (the forearms' flesh and sleeves end 3 cm before the old wrists (WRc, WLc): at the wrists' pivots WP-HANDS3 moved there)
var ARMS=[armSetup(P.SR,P.ER,P.WRc,-1),armSetup(P.SL,P.EL,P.WLc,1)];
function gLegs(x,y,z){
  for(var sx=-1;sx<=1;sx+=2){
    var hip=[sx*.1,.95,0],knee=[sx*.115,.52,.045],ank=[sx*.125,.12,.005];
    var d=sdCap(x,y,z,hip,knee,.088,.064);
    d=smin(d,sdCap(x,y,z,knee,ank,.061,.048),.03);
    d=smin(d,sdE(x-sx*.115,y-.52,z-.088,.05,.064,.028),.025);
    d=smin(d,sdRB(x-sx*.178,y-.69,z-.012,.024,.068,.052,.014),.014);
    d=smin(d,sdE(x-sx*.12,y-.2,z-.0,.066,.05,.064),.03); // bloused cuff
    if(!NOFOLD){var kx=x-knee[0],ky=y-knee[1],kz=z-knee[2],dk=Math.sqrt(kx*kx+ky*ky+kz*kz);
      d+=.0032*Math.sin(dk*170+x*40)*Math.exp(-dk*dk/(.06*.06));
      var dc=Math.abs(y-.215);d+=.003*Math.sin(Math.atan2(z,x-sx*.12)*11)*Math.exp(-dc*dc/(.03*.03));}
    d+=fold(x,y,z,1.2);
    S(d,18,.04);
    var b=sdRB(x-sx*.125,y-.065,z-.045,.05,.062,.122,.032);
    b=smin(b,sdE(x-sx*.125,y-.055,z-.135,.052,.05,.05),.02);
    b=smin(b,sdCap(x,y,z,[sx*.125,.1,-.005],[sx*.125,.19,0],.054,.052),.025);
    b+= .0012*(vn(x*90,y*90,z*90)-.5);
    U(b,11);
    var so=sdRB(x-sx*.125,y-.009,z-.045,.055,.009,.128,.005);
    so=Math.max(so,-Math.max(Math.abs(emod(z,.014)-.007)-.0022,y-.0045));
    U(so,5);
  }
}
function gTorso(x,y,z){
  var d=sdE(x,y-.97,z,.165,.13,.115);
  d=smin(d,sdE(x,y-1.12,z+.005,.162,.16,.112),.05);
  d=smin(d,sdE(x,y-1.29,z,.18,.17,.122),.06);
  d=smin(d,sdCap(x,y,z,[-.13,1.395,0],[.13,1.395,0],.072,.072),.05);
  d+=fold(x,y,z,.8);
  S(d,0,.03);
  var e=(Math.sqrt(x*x/(.163*.163)+z*z/(.12*.12))-1)*.12;
  U(smax(e,Math.abs(y-1.035)-.022,.006),12);
  U(sdRB(x,y-1.035,z-.123,.028,.019,.007,.003),6);
}
function gCarrier(x,y,z){
  var c=x*x*1.2;
  var d=sdRB(x,y-1.255,z-.117+c,.163,.152,.034,.022);
  d=smin(d,sdRB(x,y-1.27,z+.126-c,.163,.16,.034,.022),.01);
  var e=(Math.sqrt(x*x/(.198*.198)+z*z/(.148*.148))-1)*.148;
  d=smin(d,smax(e,Math.abs(y-1.12)-.056,.012),.012);
  for(var sx=-1;sx<=1;sx+=2){
    d=smin(d,sdCap(x,y,z,[sx*.11,1.4,.12],[sx*.12,1.48,.035],.022,.022),.02);
    d=smin(d,sdCap(x,y,z,[sx*.12,1.48,.035],[sx*.12,1.48,-.045],.022,.022),.02);
    d=smin(d,sdCap(x,y,z,[sx*.12,1.48,-.045],[sx*.11,1.41,-.13],.022,.022),.02);
  }
  for(var i=-1;i<=1;i++){
    var px=x-i*.095, cz=.168-(i*.095)*(i*.095)*1.2;
    d=smin(d,sdRB(px,y-1.115,z-cz,.042,.064,.03,.009),.006);
  }
  d=smin(d,sdRB(x-.06,y-1.32,z-(.163-.0036*1.2),.064,.046,.018,.008),.006);
  d+=fold(x,y,z,.35);
  S(d,17,.015);
  for(var j=-1;j<=1;j++){
    var qx=x-j*.095, fz=.172-(j*.095)*(j*.095)*1.2;
    U(sdRB(qx,y-1.178,z-fz,.045,.02,.033,.007)+fold(x,y,z,.2),17);
    U(sdRB(qx,y-1.155,z-(fz+.034),.011,.014,.0035,.002),12);
  }
  U(sdRB(x+.075,y-1.36,z-(.149-x*x*1.2),.038,.023,.0035,.0015),14);
  var o1=bind2D(x,y-1.255,.163,.152,.022),z1=z-(.147-c);U(Math.sqrt(o1*o1+z1*z1)-.0048,12);
  var o2=bind2D(x,y-1.27,.163,.16,.022),z2=z-(-.156+c);U(Math.sqrt(o2*o2+z2*z2)-.0048,12);
}
function bind2D(x,y,hx,hy,r){var qx=Math.abs(x)-hx+r,qy=Math.abs(y)-hy+r;var mx=qx>0?qx:0,my=qy>0?qy:0;return Math.sqrt(mx*mx+my*my)+Math.min(Math.max(qx,qy),0)-r;}
function gPack(x,y,z){
  var d=sdRB(x,y-1.22,z+.245,.15,.2,.075,.04);
  d=smin(d,sdE(x,y-1.42,z+.24,.13,.04,.07),.04);
  d+=fold(x,y,z,.6);
  U(d,15);
  U(sdRB(x+.1,y-1.44,z+.26,.028,.045,.02,.006),5);
  for(var sx=-1;sx<=1;sx+=2){
    var a=[sx*.1,1.42,-.175],b=[sx*.135,1.513,-.03],c2=[sx*.152,1.44,.138],e=[sx*.168,1.275,.14];
    var st=sdCap(x,y,z,a,b,.017,.017);st=smin(st,sdCap(x,y,z,b,c2,.017,.016),.01);st=smin(st,sdCap(x,y,z,c2,e,.016,.013),.01);
    U(st+fold(x,y,z,.3),15);
    U(sdRB(x-sx*.168,y-1.262,z-.15,.016,.011,.006,.002),5);
    U(sdCap(x,y,z,[sx*.168,1.25,.146],[sx*.171,1.17,.15],.0055,.0055),12);
  }
  var ss=Math.min(sdCap(x,y,z,[-.155,1.395,.142],[0,1.395,.168],.0055,.0055),sdCap(x,y,z,[0,1.395,.168],[.155,1.395,.142],.0055,.0055));
  U(ss,12);U(sdRB(x,y-1.395,z-.171,.017,.009,.005,.002),5);
}
function gArm(A,x,y,z){
  var d=sdCap(x,y,z,A.S,A.E,.061,.051);
  d=smin(d,sdCap(x,y,z,A.E,A.C,.05,.041),.025);
  d=smin(d,sdSph(x-A.S[0],y-A.S[1],z-A.S[2],.07),.03);
  loc(A.pf,x,y,z);d=smin(d,sdRB(LX,LY,LZ,.034,.045,.012,.008),.01);
  d=smin(d,sdRB(LX,LY-.042,LZ-.003,.036,.01,.013,.006),.004);
  if(!NOFOLD){var ex=x-A.E[0],ey=y-A.E[1],ez=z-A.E[2],de=Math.sqrt(ex*ex+ey*ey+ez*ez);
    d+=.0034*Math.sin(de*190+ey*60)*Math.exp(-de*de/(.055*.055));
    var cx=x-A.C[0],cy=y-A.C[1],cz=z-A.C[2],dw=Math.sqrt(cx*cx+cy*cy+cz*cz);
    d+=.003*Math.sin(dw*210)*Math.exp(-dw*dw/(.045*.045));}
  d+=fold(x,y,z,1.4);
  S(d,0,.045);
}
function tX(o,a){return frame(o,[1,0,0],[0,Math.cos(a),Math.sin(a)],[0,-Math.sin(a),Math.cos(a)]);}
function tZ(o,a){return frame(o,[Math.cos(a),Math.sin(a),0],[-Math.sin(a),Math.cos(a),0],[0,0,1]);}
var SHT=[tX([0,1.44,.012],.3),tZ([.004,1.488,.004],-.17),tX([0,1.415,0],-.1),tZ([0,1.465,.006],.12)];
var SHR=[[.088,.036],[.078,.032],[.108,.036],[.085,.03]];
function gShemagh(x,y,z){
  var d=1e9,zz=z/.92;
  for(var i=0;i<4;i++){loc(SHT[i],x,y,zz);var q=Math.sqrt(LX*LX+LZ*LZ)-SHR[i][0];d=smin(d,(Math.sqrt(q*q+LY*LY)-SHR[i][1])*.92,.018);}
  d=smin(d,sdE(x-.015,y-1.425,z-.1,.05,.035,.03),.02);
  var th=Math.atan2(x,z);
  if(!NOFOLD)d+=.004*Math.sin(th*9+y*40)+.006*(vn(x*34,y*34,z*34)-.5)+.002*(vn(x*90,y*90,z*90)-.5);
  loc(drapeF,x,y,z);
  var r=sdE(LX,LY,LZ,.066,.085,.02);
  r=smin(r,sdCap(x,y,z,[.025,1.31,.168],[.038,1.255,.172],.026,.009),.025);
  r+=.004*Math.sin(LX*90+LY*30)+.004*(vn(x*40,y*40,z*40)-.5);
  d=smin(d,r,.03);
  S(d,9,.015);
}
var LEG_GROUPS=[{c:[0,.5,.02],r:.56,f:gLegs}];
function mapLegs(x,y,z){return runGroups(LEG_GROUPS,x,y,z);}
var BODY_GROUPS=[
  {c:[0,1.17,0],r:.32,f:gTorso},
  {c:[0,1.26,0],r:.3,f:gCarrier},
  {c:[0,1.3,-.06],r:.37,f:gPack},
  {c:ARMS[0].bc,r:ARMS[0].br,f:function(x,y,z){gArm(ARMS[0],x,y,z);}},
  {c:ARMS[1].bc,r:ARMS[1].br,f:function(x,y,z){gArm(ARMS[1],x,y,z);}},
  {c:[.01,1.42,.05],r:.24,f:gShemagh}
];
function runGroups(G,x,y,z){
  D=1e9;ID=0;var n=G.length,best=-1,bb=1e9,i;var bs=runGroups.bs||(runGroups.bs=new Float64Array(32));
  for(i=0;i<n;i++){var g=G[i];var dx=x-g.c[0],dy=y-g.c[1],dz=z-g.c[2];bs[i]=Math.sqrt(dx*dx+dy*dy+dz*dz)-g.r;if(bs[i]<bb){bb=bs[i];best=i;}}
  if(bb>.06){D=bb;return D;}
  G[best].f(x,y,z);
  for(i=0;i<n;i++){if(i===best)continue;if(bs[i]>D+.06)continue;G[i].f(x,y,z);}
  if(bs.length&&D>1e8)D=bb;
  return D;
}
function mapBody(x,y,z){return runGroups(BODY_GROUPS,x,y,z);}

// ================= HEAD (head-local) =================
var HF=(function(){
  var C=[0,.05,-.018],A=.11,Bb=.105,Cc=.126;
  var n=norm([.62,.62,.48]);var t=1/Math.sqrt(Math.pow(n[0]/A,2)+Math.pow(n[1]/Bb,2)+Math.pow(n[2]/Cc,2));
  var Pp=add(C,mul(n,t));var nn=norm([(Pp[0]-C[0])/(A*A),(Pp[1]-C[1])/(Bb*Bb),(Pp[2]-C[2])/(Cc*Cc)]);
  var flag=frameN(add(Pp,mul(nn,.0005)),nn,[0,1,0]);
  var n2=norm([0,.4,.92]);var t2=1/Math.sqrt(Math.pow(n2[1]/Bb,2)+Math.pow(n2[2]/Cc,2));
  var P2=add(C,mul(n2,t2));var nn2=norm([0,(P2[1]-C[1])/(Bb*Bb),(P2[2]-C[2])/(Cc*Cc)]);
  var nvg=frameN(add(P2,mul(nn2,.006)),nn2,[0,1,0]);
  var top=frame([0,.152,-.025],[1,0,0],[0,0,-1],[0,1,0]);
  return {C:C,A:A,B:Bb,Cc:Cc,flag:flag,nvg:nvg,top:top};
})();
function gFace(x,y,z){
  var d=sdE(x,y-.025,z+.012,.079,.093,.098);
  d=smin(d,sdE(x,y+.012,z-.033,.067,.075,.07),.03);
  d=smin(d,sdE(x,y+.058,z-.022,.058,.045,.064),.03);
  d=smin(d,sdSph(x,y+.084,z-.056,.024),.02);
  d=smin(d,sdSph(x-.045,y+.006,z-.058,.02),.02);
  d=smin(d,sdSph(x+.045,y+.006,z-.058,.02),.02);
  d=smin(d,sdCap(x,y,z,[-.037,.037,.074],[.037,.037,.074],.012,.012),.02);
  var n=sdCap(x,y,z,[0,.03,.084],[0,-.006,.104],.0068,.0095);
  n=smin(n,sdSph(x,y+.014,z-.106,.0105),.008);
  n=smin(n,sdSph(x-.0118,y+.018,z-.096,.0074),.006);
  n=smin(n,sdSph(x+.0118,y+.018,z-.096,.0074),.006);
  n=smax(n,-sdSph(x-.0062,y+.0258,z-.1,.0034),.002);n=smax(n,-sdSph(x+.0062,y+.0258,z-.1,.0034),.002);
  d=smin(d,n,.012);
  // the folds from the nose to the mouth's corners: the surface let in a little along a line, not a cut (a capsule carved
  // under the skin left a hidden void that met the surface as a black pit by each corner); a soft crease under the
  // cheek's fullness beside it (AAA-1: it was a 1.1 mm groove 2.7 mm wide, a hard line drawn on a young face)
  if(z>.05)for(var sx=-1;sx<=1;sx+=2){var gx=x-sx*.017,gy=y+.012,ux=sx*.0105,uy=-.033,tq=(gx*ux+gy*uy)/(ux*ux+uy*uy);tq=tq<0?0:tq>1?1:tq;
    var qx=gx-ux*tq,qy=gy-uy*tq,ta=Math.min(1,tq*6)*Math.min(1,(1-tq)*4),cx=qx-sx*.0055;
    d+=(.00065*Math.exp(-(qx*qx+qy*qy)/.000016)-.0004*Math.exp(-(cx*cx+qy*qy)/.00003))*ta;}
  d=smin(d,sdCap(x,y,z,[-.015,-.052,.087],[.015,-.052,.087],.0072,.0072),.006);
  // the lips: the upper a roll over the mouth's line, the lower a fuller one under it (the mouth's cut, faceRig.js, between them)
  d=smin(d,sdE(x,y+.0497,z-.0953,.0195,.003,.0042),.0025);
  d=smin(d,sdE(x,y+.0567,z-.0943,.0178,.004,.0047),.0025);
  d=smin(d,sdCap(x,y,z,[0,-.06,-.005],[0,-.2,.0],.05,.056),.03);
  // (the soldier's face too: his sunglasses are an object he wears now, FEAT-198 (kit/headgear/sunglasses, its file), his eyes under them)
  for(var ex=-1;ex<=1;ex+=2){
    // an eye's socket; with the face's rig (faceRig.js: an eyeball and lids of their own in it) a pit for them
    // (the hollow of the orbit round it first: between the brow, the nose's bridge and the cheekbone)
    if(REAL){d=smax(d,-sdE(x-ex*FC.HOLLOW[0],y-FC.HOLLOW[1],z-FC.HOLLOW[2],FC.HOLLOW[3],FC.HOLLOW[4],FC.HOLLOW[5]),.012);
      d=smax(d,-sdE(x-ex*FC.E[0],y-FC.E[1]-FC.PITY,z-FC.PITZ,FC.PIT[0],FC.PIT[1],FC.PIT[2]),.004);}
    else d=smax(d,-sdSph(x-ex*.031,y-.017,z-.074,.0135),.006);
    d=smin(d,sdE(x-ex*.081,y-.004,z+.014,.012,.03,.019),.008); // an ear (under the headset's cup on the soldier)
    d=smax(d,-sdE(x-ex*.093,y-.004,z+.01,.006,.016,.009),.004); // its hollow
  }
  U(d,1);
  if(!REAL)for(var ey=-1;ey<=1;ey+=2)U(sdSph(x-ey*.031,y-.017,z-.071,.0122),16); // the eyes (painted over: garment.js)
  // short hair under helmet at the back/sides
  var hth=Math.atan2(x,z),hc=Math.cos(hth),hs=Math.abs(Math.sin(hth));
  var hline=.068*Math.max(0,hc)*Math.max(0,hc)+.026*hs*(hc>-0.2?1:0)-.045*Math.max(0,-hc)*Math.max(0,-hc);
  var hr=sdE(x,y-.028,z+.012,.0825,.0965,.1015);hr=smax(hr,hline-y,.006);
  if(!NOFOLD)hr+=.0012*(vn(x*320,y*320,z*320)-.5);
  U(hr,19);
  if(BARE)return; // (shaven, no glasses)
  var b=sdE(x,y+.056,z-.025,.072,.062,.077);
  b=smin(b,sdSph(x,y+.092,z-.06,.036),.02);
  var cutY=-.022+.036*Math.min(Math.abs(x)/.065,1);
  b=smax(b,y-cutY,.008);
  b=smax(b,-(z+.012),.01);
  b+=.0035*(vn(x*120,y*55,z*120)-.5)+.0016*(vn(x*300,y*110,z*300)-.5);
  b=smax(b,-sdRB(x,y+.046,z-.096,.016,.0035,.03,.003),.003);
  b=smin(b,sdCap(x,y,z,[-.025,-.043,.092],[0,-.036,.101],.0074,.0058),.006);
  b=smin(b,sdCap(x,y,z,[.025,-.043,.092],[0,-.036,.101],.0074,.0058),.006);
  S(b,2,.004);
  // (his sunglasses: no longer sculpted into his head; an object he wears at his eyes (FEAT-198: its file
  // kit/headgear/sunglasses, the same lenses on the same shell round his face; operator/kitGear.js puts them on him))
}
function gHelmet(x,y,z){
  var C=HF.C;
  var hm=sdE(x-C[0],y-C[1],z-C[2],HF.A,HF.B,HF.Cc);
  var th=Math.atan2(x,z),c=Math.cos(th);
  var cutY=c>0?.028+.017*c*c:.028-.048*c*c;
  hm=smax(hm,cutY-y,.005);
  hm+=.0006*(vn(x*120,y*120,z*120)-.5);
  var rim=Math.max(Math.abs(sdE(x-C[0],y-C[1],z-C[2],HF.A+.002,HF.B+.002,HF.Cc+.002))-.003,Math.abs(y-cutY-.004)-.004);
  U(Math.min(hm,rim),3);
  for(var sx=-1;sx<=1;sx+=2){
    var rz=z+.01,ry=y-.042;
    var rail=sdRB(x-sx*.111,ry,rz,.006,.012,.056,.003);
    rail=Math.max(rail,-Math.max(Math.abs(emod(rz,.012)-.006)-.0025,(sx*x)-.114));
    U(rail,10);
    U(sdCap(x,y,z,[sx*.098,.03,.052],[sx*.072,-.066,.06],.0045,.0045),12);
    U(sdCap(x,y,z,[sx*.072,-.066,.06],[sx*.04,-.1,.045],.0045,.0045),12);
    U(sdCap(x,y,z,[sx*.096,.02,-.07],[sx*.08,-.04,-.06],.0045,.0045),12);
  }
  loc(HF.nvg,x,y,z);U(sdRB(LX,LY,LZ,.028,.017,.007,.004),5);
  U(sdCyl(LZ-.012,LX,LY-.004,.006,.005,.002),5);
  loc(HF.top,x,y,z);U(sdRB(LX,LY,LZ,.045,.055,.003,.002),10);
  loc(HF.flag,x,y,z);U(sdRB(LX,LY,LZ,.03,.019,.0025,.0012),14);
  U(sdRB(x,y-.04,z+.146,.042,.028,.012,.007)+.0008*(vn(x*150,y*150,z*150)-.5),15);
}
function gHeadset(x,y,z){
  for(var sx=-1;sx<=1;sx+=2){
    U(sdCyl(x-sx*.106,y+.012,z+.006,.046,.016,.011),8);
    U(sdCyl(x-sx*.124,y+.012,z+.006,.031,.004,.002),5);
    U(sdCyl(x-sx*.09,y+.012,z+.006,.043,.007,.006),5);
  }
}
// REAL: the head sculpted for the face's rig (polygonize: a face at the full or the game spacing)
var BARE=false,REAL=false;
function gFaceBare(x,y,z){BARE=true;gFace(x,y,z);BARE=false;}
var HEAD_BARE=[{c:[0,-.03,.02],r:.17,f:gFaceBare}];
var HEAD_GROUPS=[
  {c:[0,-.03,.02],r:.17,f:gFace},
  {c:[0,.04,-.01],r:.17,f:gHelmet},
  {c:[0,-.012,-.005],r:.15,f:gHeadset}
];
function mapHead(x,y,z){return runGroups(HEAD_GROUPS,x,y,z);}

// ================= RIFLE + GLOVES (rifle-local) =================
function railTeeth(x,y,z,x0,x1,yb){
  var d=sdRB(x-(x0+x1)/2,y-yb,z,(x1-x0)/2,.004,.011,.0015);
  if(x>x0&&x<x1){var q=emod(x-x0,.01)-.005;d=Math.min(d,sdRB(q,y-(yb+.0062),z,.0026,.0035,.0105,.001));}
  return d;
}
function gStock(x,y,z){
  U(sdRB(x-.012,y+.005,z,.012,.055,.022,.006),5);
  var s=sdRB(x-.09,y,z,.07,.04,.02,.009);
  s=smax(s,(y+.04)-(x-.02)*.3,.006);
  s=Math.max(s,-sdRB(x-.105,y+.012,z,.028,.011,.03,.005));
  s=smin(s,sdRB(x-.1,y-.038,z,.065,.01,.018,.006),.006);
  U(s,5);
  U(sdCyl(x-.2,y-.02,z,.016,.065,.002),6);
  U(sdCyl(x-.268,y-.02,z,.02,.006,.002),6);
}
function gReceiver(x,y,z){
  var lr=sdRB(x-.34,y,z,.075,.03,.022,.004);
  lr=Math.min(lr,sdRB(x-.42,y+.035,z,.035,.03,.023,.004));
  U(lr,6);
  loc(PGF,x,y,z);
  var g=sdRB(LX,LY,LZ,.0175,.055,.02,.008);
  for(var k=-1;k<=1;k++)g=smax(g,-sdCyl(LZ,LX-.024,LY-k*.025,.009,.03,.0),.003);
  U(g,5);
  var tg=Math.max(sdRB(x-.33,y+.045,z,.033,.013,.005,.004),-sdRB(x-.33,y+.042,z,.026,.009,.01,.004));
  U(tg,6);
  U(sdRB(x-.326,y+.04,z,.0025,.011,.003,.0015),6);
  var ur=sdRB(x-.37,y-.058,z,.11,.03,.024,.004);
  ur=Math.max(ur,-sdRB(x-.37,y-.055,z+.026,.03,.009,.004,.002));
  U(ur,6);
  U(sdCyl(z+.03,x-.39,y-.06,.007,.008,.002),6);
  U(sdRB(x-.27,y-.075,z,.016,.008,.019,.003),6);
  U(railTeeth(x,y,z,.26,.78,.094),5);
  U(sdRB(x-.29,y-.118,z,.012,.014,.014,.003),5);
}
function gFront(x,y,z){
  var hg=sdRB(x-.625,y-.045,z,.145,.035,.032,.006);
  var q=Math.abs(emod(x-.48,.01)-.005)-.0026;
  if(y>.02&&y<.075)hg=Math.max(hg,-Math.max(q,.0285-Math.abs(z)));
  hg=Math.max(hg,-Math.max(q,(y-.045)+.0315));
  U(hg,13);
  U(sdRB(x-.775,y-.045,z,.012,.022,.018,.004),6);
  U(sdCyl(x-.85,y-.045,z,.0105,.08,.002),6);
  // flash hider with slots
  var fh=sdCyl(x-.955,y-.045,z,.016,.035,.003);
  var yy=y-.045,r=Math.sqrt(yy*yy+z*z),a=Math.atan2(z,yy),sec=Math.PI/3;
  var a2=emod(a+sec/2,sec)-sec/2;
  fh=Math.max(fh,-Math.max(Math.abs(r*Math.sin(a2))-.0026,Math.max(Math.abs(x-.962)-.022,.011-r)));
  fh=Math.max(fh,-sdCyl(x-.99,yy,z,.0065,.01,0));
  U(fh,5);
  U(sdRB(x-.745,y-.118,z,.008,.016,.012,.002),6);
  // tan laser box
  var lz=sdRB(x-.54,y-.135,z,.045,.024,.026,.006);
  U(lz,10);
  U(sdCyl(x-.586,y-.14,z-.011,.007,.003,.001),7);
  U(sdCyl(x-.586,y-.14,z+.011,.006,.003,.001),7);
  // foregrip
  var fg=sdCyl(y+.046,x-.56,z,.017,.042,.004);
  U(fg,10);
  // weapon light
  U(sdCyl(x-.7,y-.045,z-.052,.015,.04,.003),5);
  U(sdCyl(x-.744,y-.045,z-.052,.018,.007,.003),5);
  U(sdCyl(x-.752,y-.045,z-.052,.012,.002,.001),7);
  U(sdRB(x-.7,y-.045,z-.036,.016,.01,.008,.003),5);
}
function magX(y){var t=y+.06;return .425+1.87*t*t;}
function gMag(x,y,z){
  if(y>-.06){U(sdRB(x-.425,y+.04,z,.031,.03,.0135,.004),5);return;}
  var xc=magX(y),dd=sdRB(x-xc,y+.14,z,.031,.08,.0135,.004)*.85;
  var rib=Math.max(Math.abs(emod(y,.018)-.009)-.002,.0115-Math.abs(z));
  if(y<-.07&&y>-.2)dd=smax(dd,-rib,.002);
  U(dd,5);
  U(sdRB(x-magX(-.217),y+.218,z,.035,.008,.017,.004),10);
}
// ---------- the hands' digits (FEAT-284, WP-HANDS2) ----------
// Each digit a chain of three joints and a tip, laid along the path the sculpted grip gives it (a finger round the grip,
// the right index along the trigger), at a man's proportions: joint to joint, the last to the fingertip (m; the middle
// finger longest, the little one shortest, each phalanx shorter than the one before: hand-anthropometry means for a man
// of ~1.78 m). These chains are the digit bones (scripts/rigDigits.mjs writes them into human.rig.json), the gloves'
// fingers and the bare hand's (gHandBare) alike, so a finger's flesh lies on its own bones.
var DIGIT_LEN={index:[.040,.025,.021],middle:[.045,.029,.022],ring:[.042,.028,.022],little:[.034,.021,.020]};
// the bare digits' radii at each joint and the tip (m): a man's finger ~2 cm across at its base, 1.4 cm at the tip
var DIGIT_R={index:[.0094,.0084,.0074,.0066],middle:[.0096,.0087,.0076,.0068],ring:[.0090,.0081,.0072,.0065],little:[.0080,.0072,.0065,.0059],thumb:[.0118,.0108,.0098,.0088]};
// (the gloves' radii: the old glove's, the little finger's a little thinner)
// the bare fingers' shape (WP-HANDS3; ratios of a segment's radius): across it acr; out of its back back, the back over
// a joint knuck more (the head of the bone before, at its root over the first ~knuckW of its length); the palm's side palm,
// its pad padd more in each phalanx's middle (padF the fingertip's pulp), creased at the joints; flat the palm's side's
// cross-section's power (2 round: a superellipse, flatter); crease the depth (m) of the two lines across the back of each
// joint; web, webR the webs; palmT the palm's half thickness (m); nail: the plate's rise over the skin and its groove (m)
var FS={acr:1.04,back:.9,knuck:.1,knuckW:.16,palm:.78,padd:.12,padF:.2,flat:2.7,crease:.00022,web:.32,webR:.0042,palmT:.0108,nailUp:.0003,nailGroove:.00035};
var GLOVE_R={index:[.0105,.0102,.0096,.009],middle:[.0108,.0104,.0098,.009],ring:[.0106,.0102,.0096,.0088],little:[.0098,.0094,.0088,.0082]};
/** The point s along the polyline Q (past its end: on along its last segment). */
function alongPath(Q,s){for(var i=0;i<Q.length-1;i++){var l=len(sub(Q[i+1],Q[i]));if(s<=l||i===Q.length-2)return lerp(Q[i],Q[i+1],s/(l||1));s-=l;}return Q[0];}
/** A finger's chain on its path Q, each bone L[k] long (joint to joint, straight: the next joint where the path is that far from the last). → { joints: [3 points], tip }. */
function chainOn(Q,L){var s=0,p=alongPath(Q,0),pts=[p];
  for(var k=0;k<3;k++){var lo=s,hi=s+L[k]*2;for(var it=0;it<40;it++){var m=(lo+hi)/2;if(len(sub(alongPath(Q,m),p))<L[k])lo=m;else hi=m;}
    s=hi;p=alongPath(Q,s);pts.push(p);}
  return {joints:pts.slice(0,3),tip:pts[3]};}
// gloves
function buildHand(G,aas,roles,pistol,Elocal){
  var gp=P.gp;var segs=[];var digits={};
  var W=gp(G,-.012,P.wff,-.034);var n=norm(sub(Elocal,W));
  aas.forEach(function(aa,i){
    var role=roles[i];
    digits[role]=chainOn([gp(G,aa,-.016,-.034),gp(G,aa,.022,-.03),gp(G,aa,.031,.005),gp(G,aa,.013,.03)],DIGIT_LEN[role]);
  });
  // (the right index along the trigger: its path the trigger finger's)
  // (straight on along it past the trigger: its corner there bent the last joint 11° sideways, a hinge no finger has; WP-HANDS3)
  if(pistol){var sz=-G.s[2],ik=gp(G,-.046,-.006,-.034),it=[.355,-.024,.031*sz];digits.index=chainOn([ik,it,lerp(ik,it,1.5)],DIGIT_LEN.index);}
  // the thumb: its metacarpal's joint inside the ball of the thumb (between the carpus and its base: 45 % of the way from a
  // point 6.2 cm behind the knuckles' line, where the wrist was before WP-HANDS3: the carpometacarpal joint ~3 cm before
  // the wrist's pivot), then two phalanges
  var a0=aas[0];var tb=gp(G,a0-.02,-.034,.004),t1=gp(G,a0-.026,-.014,.03),tt=gp(G,a0-.02,.01,.034);
  // (r: each joint's reach for the skin, the glove's radius: operator/figureDetail.js fineSkin)
  var Wc=gp(G,-.012,-.062,-.034);
  digits.thumb={joints:[lerp(Wc,tb,.45),tb,t1],tip:tt,r:[.01375,.0125,.011]};
  ['index','middle','ring','little'].forEach(function(role){var d=digits[role],R=GLOVE_R[role],p=d.joints.concat([d.tip]);
    d.r=R.slice(0,3);
    for(var k=0;k<3;k++)segs.push([p[k],p[k+1],R[k],R[k+1]]);});
  segs.push([tb,t1,.0125,.011]);
  segs.push([t1,tt,.011,.0095]);
  // (the glove's palm from the knuckles back to the wrist: along f from .009 before it to -.015)
  var plo=P.wff+.009,phi=-.015,phl=(phi-plo)/2;
  var palmF=frame(gp(G,(aas[0]+aas[aas.length-1])/2-.004,(plo+phi)/2,-.017),G.f,mul(G.a,-1),G.s);
  var hl=(aas[aas.length-1]-aas[0])/2+.02;
  var knuck=[gp(G,aas[0]-.008,-.008,-.042),gp(G,aas[aas.length-1]+.006,-.008,-.042)];
  var all=[].concat.apply([],segs.map(function(s){return [s[0],s[1]];})).concat([W,add(W,mul(n,.09))]);
  var c=[0,0,0];all.forEach(function(p){c=add(c,p);});c=mul(c,1/all.length);
  var r=0;all.forEach(function(p){r=Math.max(r,len(sub(p,c)));});
  // (Wc: the carpus's point the digits' root bends are measured from, rigDigits.mjs: the poses' angles as before WP-HANDS3)
  var Hd={segs:segs,digits:digits,palmF:palmF,phl:phl,hl:hl,Wc:Wc,W:W,n:n,knuck:knuck,c:c,r:r+.05};
  Hd.bare=bareHandOf(Hd,G);
  return Hd;
}
/**
 * The bare hand's parts (FEAT-284, WP-HANDS2), laid on its digit chains: the palm (the metacarpals fanned from the wrist
 * to the knuckles, the palm's pad, the ball of the thumb, the heel under the little finger), the wrist, and each digit a
 * chain of tapered capsules on its own bones with a nail on its last. The digits are joined to the palm, never to each
 * other (gHandBare), so each finger is whole and apart however it is posed.
 */
function bareHandOf(Hd,G){
  var D=Hd.digits,W=Hd.W,F=['index','middle','ring','little'];
  var K=F.map(function(f){return D[f].joints[0];});
  var Kc=mul(add(add(K[0],K[1]),add(K[2],K[3])),.25);
  var bx=norm(sub(K[3],K[0])),fwd=norm(sub(Kc,W));fwd=norm(sub(fwd,mul(bx,dot(fwd,bx))));
  var pal=norm(cross(bx,fwd));
  // (palmar: the side the fingers curl to)
  var m=D.middle;if(dot(sub(m.tip,Kc),pal)<0)pal=mul(pal,-1);
  // the curl's axis (the middle finger's): a digit's palmar side is this crossed with its segment
  var ax=norm(cross(norm(sub(m.joints[1],m.joints[0])),norm(sub(m.joints[2],m.joints[1]))));
  if(dot(cross(ax,norm(sub(m.joints[1],m.joints[0]))),pal)<0)ax=mul(ax,-1);
  var meta=K.map(function(k,i){var o=dot(sub(k,Kc),bx);
    return [add(add(W,mul(fwd,.014)),mul(bx,o*.55)),sub(k,mul(fwd,.003)),i===3?.0094:.0102,i===3?.0086:.0094];});
  var spread=dot(sub(K[3],K[0]),bx);
  var pc=add(lerp(add(W,mul(fwd,.02)),sub(Kc,mul(fwd,.012)),.5),mul(pal,.004));
  var palmL=len(sub(sub(Kc,mul(fwd,.012)),add(W,mul(fwd,.02))))/2;
  var palmF=frame(pc,bx,fwd,pal);
  var T=D.thumb;
  var thenar=[add(T.joints[0],mul(pal,.003)),add(lerp(T.joints[1],K[0],.25),mul(pal,.004)),.0135,.0105];
  var hypo=[add(add(meta[3][0],mul(pal,.007)),mul(bx,.002)),add(sub(K[3],mul(fwd,.014)),mul(pal,.006)),.0105,.0085];
  var wrist=[-1,1].map(function(s){return [add(sub(W,mul(fwd,.006)),mul(bx,s*.011)),add(add(W,mul(Hd.n,.07)),mul(bx,s*.012)),.0165,.018];});
  function chain(role){var d=D[role],R=DIGIT_R[role],p=d.joints.concat([d.tip]);
    var dl=norm(sub(p[3],p[2]));
    // (the capsule's end a tip's radius short of the fingertip: its round end is the tip)
    var q=p.slice(0,3).concat([sub(p[3],mul(dl,R[3]*.9))]);
    // (the thumb's back: away from the grip's axis it wraps; a finger's: its segment crossed with the hand's curl axis)
    function backOf(a,b){var d=norm(sub(b,a));if(role==='thumb'){var v=sub(a,G.c);v=sub(v,mul(G.a,dot(v,G.a)));return norm(sub(v,mul(d,dot(v,d))));}
      var c=cross(d,ax);return len(c)>.2?norm(c):norm(sub(pal,mul(d,dot(pal,d))));}
    // each segment [a, b, r0, r1, its frame: along (unit), its length, across, out of its back] (WP-HANDS3: a finger's shape)
    var segs=[];for(var k=0;k<3;k++){var sa=q[k],sb=q[k+1],sd=norm(sub(sb,sa)),sbk=backOf(sa,sb);
      sbk=norm(sub(sbk,mul(sd,dot(sbk,sd))));segs.push([sa,sb,R[k],R[k+1],{d:sd,L:len(sub(sb,sa)),x:norm(cross(sbk,sd)),y:sbk,k:k}]);}
    // the nail: a plate on the back of the last phalanx (its frame: along it, across it, out of its back)
    var bk=segs[2][4].y;
    var Ld=len(sub(q[3],q[2]));
    var nail={F:frame(add(add(q[2],mul(dl,Ld*.66)),mul(bk,R[2]*.62)),dl,norm(cross(bk,dl)),bk),hx:Ld*.36+R[3]*.3,hy:R[3]*.66};
    return {role:role,segs:segs,nail:nail,thumb:role==='thumb'};}
  var digits=F.concat(['thumb']).map(chain);
  // the webs between the fingers (WP-HANDS3): skin from one first phalanx to the next a third of the way along them, on
  // the palm's side (the web line: none past their middles, so each finger stays apart)
  var webs=[];for(var wi=0;wi<3;wi++){var sA=digits[wi].segs[0],sB=digits[wi+1].segs[0];
    var pA=add(lerp(sA[0],sA[1],FS.web),mul(pal,sA[2]*.25)),pB=add(lerp(sB[0],sB[1],FS.web),mul(pal,sB[2]*.25));
    webs.push([pA,pB,FS.webR,FS.webR]);}
  return {palmF:palmF,palm:[spread/2+.004,palmL,FS.palmT],webs:webs,meta:meta,thenar:thenar,hypo:hypo,wrist:wrist,digits:digits,pal:pal,bx:bx,fwd:fwd,K:K};
}
var HANDS=[buildHand(P.pgM,[-.02,.004,.028],['middle','ring','little'],true,P.rl(P.ER)),buildHand(P.fgp,[-.028,-.006,.016,.037],['index','middle','ring','little'],false,P.rl(P.EL))];
var PGF=frame(P.pg.c,P.pg.f,mul(P.pg.a,-1),P.pg.s);
function gHand(Hd,x,y,z){
  loc(Hd.palmF,x,y,z);
  var d=sdRB(LX,LY,LZ,Hd.phl,Hd.hl,.028,.016);
  for(var i=0;i<Hd.segs.length;i++){var s=Hd.segs[i];d=smin(d,sdCap(x,y,z,s[0],s[1],s[2],s[3]),.007);}
  d=smin(d,sdCap(x,y,z,Hd.W,add(Hd.W,mul(Hd.n,.068)),.039,.043),.02);
  d+=.0006*(vn(x*300,y*300,z*300)-.5);
  U(d,4);
  U(sdCap(x,y,z,Hd.knuck[0],Hd.knuck[1],.0085,.0085),12);
  U(sdCap(x,y,z,add(Hd.W,mul(Hd.n,.04)),add(Hd.W,mul(Hd.n,.06)),.0445,.0445),12);
}
var RIFLE_GROUPS=[
  {c:[.14,0,0],r:.16,f:gStock},
  {c:[.35,.02,0],r:.16,f:gReceiver},
  {c:[.75,.05,0],r:.26,f:gFront},
  {c:[.44,-.12,0],r:.13,f:gMag},
  {c:HANDS[0].c,r:HANDS[0].r,f:function(x,y,z){gHand(HANDS[0],x,y,z);}},
  {c:HANDS[1].c,r:HANDS[1].r,f:function(x,y,z){gHand(HANDS[1],x,y,z);}}
];
function mapRifle(x,y,z){return runGroups(RIFLE_GROUPS,x,y,z);}

// ================= THE BARE BODY: an anatomical base for sculpting (world space) =================
// The man under his clothes, as a sculptor's base mesh: no seams, pockets, pads or straps, the forms
// of the muscles over the skeleton at the average man's build (18 % fat: the masses there, their edges
// soft). The Rig's sculpt mode shows and brushes it (operator/sculptLayers.js); his clothes are worn
// over it (each clothed vertex reads his sculpt where the skin under it is: `skinDepth`).
// Torso, arms and legs are one closed mesh (labels as BODY_GROUPS': 0 the trunk, 3 and 4 the arms;
// 6 and 7 the legs: operator/rig.js skinWeights), with dark briefs (id 24) over the groin and seat.
function ellF(o,ex,ey){var x=norm(ex),z=norm(cross(x,ey)),y=cross(z,x);return frame(o,x,y,z);}
function sdEF(F,x,y,z,a,b,c){loc(F,x,y,z);return sdE(LX,LY,LZ,a,b,c);}
var ANAT=(function(){
  var o={};
  // the chest's plates (pectorals: from the sternum out to the arm, the lower edge rising towards the armpit),
  // the lats (the back's V: from under the armpit down and in to the waist), the shoulder blades
  o.pec=[-1,1].map(function(sx){return ellF([sx*.07,1.305,.066],[sx,.22,.1*sx],[0,1,-.55]);});
  o.lat=[-1,1].map(function(sx){return ellF([sx*.118,1.21,-.035],[sx,0,-.3*sx],[-.2*sx,1,0]);});
  o.scap=[-1,1].map(function(sx){return ellF([sx*.088,1.33,-.08],[sx,0,-.4*sx],[0,1,0]);});
  o.obl=[-1,1].map(function(sx){return ellF([sx*.115,1.0,.006],[sx,0,0],[0,1,0]);});
  o.glu=[-1,1].map(function(sx){return ellF([sx*.072,.875,-.052],[sx,0,.3*sx],[0,1,0]);});
  // the arms: a frame per bone (along it, towards the bend: the biceps' side, across)
  o.arm=ARMS.map(function(A,i){
    var sx=i?1:-1,u=norm(sub(A.E,A.S)),f=norm(sub(A.C,A.E));
    var b=sub(f,mul(u,dot(f,u)));b=len(b)<1e-3?[0,0,1]:norm(b);
    var out=norm(sub([sx,0,0],mul(u,u[0]*sx)));
    var lu=len(sub(A.E,A.S));
    var bf=norm(sub(mul(u,-1),mul(f,dot(mul(u,-1),f)))); // (the forearm's side towards the upper arm: its front)
    var of=norm(cross(f,bf)); // (across the forearm)
    return {S:A.S,E:A.E,C:A.C,u:u,f:f,b:b,out:out,lu:lu,sx:sx,
      delt:ellF(add(add(A.S,mul(u,.03)),mul(out,.016)),u,b),
      bic:ellF(add(add(A.S,mul(u,lu*.55)),mul(b,.02)),u,b),
      brach:ellF(add(add(add(A.S,mul(u,lu*.72)),mul(b,.006)),mul(out,.018)),u,b),
      tri:ellF(add(add(A.S,mul(u,lu*.38)),mul(b,-.022)),u,b),
      fore:ellF(add(add(A.E,mul(f,.075)),mul(bf,.004)),f,bf),
      brr:ellF(add(add(A.E,mul(f,.06)),mul(of,.016*sx)),f,bf),
      bc:lerp(A.S,A.C,.5),br:Math.max(len(sub(A.S,A.C)),len(sub(A.E,A.S)),len(sub(A.E,A.C)))*.5+.16};
  });
  // the legs: hip, knee, ankle (as the soldier's), and the muscles' frames on each bone (x across, y along it)
  o.leg=[-1,1].map(function(sx){
    var hip=[sx*.1,.95,0],knee=[sx*.115,.52,.045],ank=[sx*.125,.12,.005];
    var ut=norm(sub(hip,knee)),us=norm(sub(knee,ank));
    var T=function(t,dx,dz){return ellF(add(lerp(hip,knee,t),[dx,0,dz]),[1,0,0],ut);};
    var C=function(t,dx,dz){return ellF(add(lerp(knee,ank,t),[dx,0,dz]),[1,0,0],us);};
    return {sx:sx,hip:hip,knee:knee,ank:ank,
      vl:T(.5,sx*.03,.008),     // vastus lateralis: the outer sweep
      rf:T(.42,0,.028),         // rectus femoris: down the front
      vm:T(.8,-sx*.028,.02),    // vastus medialis: the teardrop over the knee
      ad:T(.22,-sx*.034,-.004), // the adductors (the inner thigh)
      ham:T(.45,0,-.03),        // the hamstrings
      gm:C(.27,-sx*.016,-.03), // the calf's inner head, lower
      gl:C(.22,sx*.018,-.026),  // and its outer head, higher
      ta:C(.3,sx*.017,.02),     // tibialis anterior
      c:[sx*.12,.48,.02],r:.62};
  });
  return o;
})();
// (the briefs, 0..1: over the groin and the seat, their edges smooth (the mesh's uv: the shader draws them))
function briefs(x,y,z){var ax=Math.abs(x),top=.985-.22*Math.max(0,ax-.06);
  var low=.79+(.5-.38*sm01((-z+.03)/.08))*Math.max(0,ax-.025);
  return sm01((y-low+.004)/.008)*(1-sm01((y-top+.004)/.008));}
function sm01(t){t=t<0?0:t>1?1:t;return t*t*(3-2*t);}
function gTorsoA(x,y,z){
  var ax=Math.abs(x),si=1,sx=1;x=ax;
  // ribcage (its top wide under the shoulders), waist, pelvis
  var d=sdE(x,y-1.262,z+.004,.148,.17,.1);
  d=smin(d,sdE(x,y-1.37,z+.012,.165,.085,.09),.06);
  d=smin(d,sdE(x,y-1.075,z-.002,.128,.13,.092),.075);
  d=smin(d,sdE(x,y-.935,z+.008,.15,.1,.1),.065);
  // the shoulders' girdle: the clavicles out to the shoulder, the trapezius' slope from the neck
  d=smin(d,sdCap(x,y,z,[sx*.02,1.43,.048],[sx*.18,1.455,.0],.015,.016),.035);
  d=smin(d,sdCap(x,y,z,[0,1.5,-.03],[sx*.17,1.445,-.025],.046,.03),.05);
  d=smin(d,sdE(x,y-1.33,z+.058,.105,.13,.045),.06); // (the trapezius' middle over the upper back)
  // the chest: two plates; the lats; the shoulder blades
  d=smin(d,sdEF(ANAT.pec[si],x,y,z,.078,.074,.03),.03);
  // the neck's base (the head's own neck goes up out of it)
  d=smin(d,sdCap(x,y,z,[0,1.4,-.012],[0,1.5,-.004],.058,.056),.04);
  d=smin(d,sdEF(ANAT.lat[si],x,y,z,.052,.13,.058),.05);
  d=smin(d,sdEF(ANAT.scap[si],x,y,z,.058,.072,.024),.035);
  // the spine's two ridges (erector spinae), the groove between them
  d=smin(d,sdCap(x,y,z,[sx*.028,.97,-.08],[sx*.03,1.3,-.085],.026,.022),.035);
  // the abdomen's wall (rectus), the obliques over the hips, the navel
  d=smin(d,sdE(x,y-1.075,z-.062,.08,.13,.036),.05);
  d=smin(d,sdEF(ANAT.obl[si],x,y,z,.05,.075,.07),.05);
  d=smax(d,-sdSph(x,y-1.015,z-.108,.009),.007);
  // the seat
  d=smin(d,sdEF(ANAT.glu[si],x,y,z,.08,.095,.068),.05);
  S(d,1,.03);
}
function gArmA(A,x,y,z){
  var d=sdCap(x,y,z,A.S,A.E,.044,.034);
  d=smin(d,sdSph(x-A.S[0],y-A.S[1],z-A.S[2],.05),.03);
  d=smin(d,sdEF(A.delt,x,y,z,.085,.06,.06),.03);
  d=smin(d,sdEF(A.bic,x,y,z,.085,.032,.032),.028);
  d=smin(d,sdEF(A.brach,x,y,z,.05,.024,.024),.02);
  d=smin(d,sdEF(A.tri,x,y,z,.1,.031,.037),.03);
  d=smin(d,sdSph(x-A.E[0],y-A.E[1],z-A.E[2],.034),.025);
  // the forearm: its muscles full below the elbow, tapering flat to the wrist
  d=smin(d,sdCap(x,y,z,A.E,A.C,.034,.023),.025);
  d=smin(d,sdEF(A.fore,x,y,z,.085,.036,.034),.035);
  d=smin(d,sdEF(A.brr,x,y,z,.07,.022,.024),.02);
  S(d,1,.05);
}
function gLegA(L,x,y,z){
  var sx=L.sx;
  var d=sdCap(x,y,z,L.hip,L.knee,.08,.05);
  d=smin(d,sdEF(L.vl,x,y,z,.044,.17,.045),.04);
  d=smin(d,sdEF(L.rf,x,y,z,.034,.17,.038),.04);
  d=smin(d,sdEF(L.vm,x,y,z,.033,.065,.032),.03);
  d=smin(d,sdEF(L.ad,x,y,z,.04,.13,.044),.04);
  d=smin(d,sdEF(L.ham,x,y,z,.048,.17,.042),.04);
  // the knee: its cap in front
  d=smin(d,sdSph(x-L.knee[0],y-L.knee[1],z-L.knee[2],.044),.03);
  d=smin(d,sdE(x-L.knee[0],y-L.knee[1]-.005,z-L.knee[2]-.034,.024,.028,.014),.012);
  // the shin and the calf
  d=smin(d,sdCap(x,y,z,L.knee,L.ank,.047,.03),.03);
  d=smin(d,sdEF(L.gm,x,y,z,.037,.12,.039),.035);
  d=smin(d,sdEF(L.gl,x,y,z,.032,.1,.034),.03);
  d=smin(d,sdEF(L.ta,x,y,z,.018,.12,.017),.02);
  // the ankle's bones, the heel, the foot, the toes (the sole flat)
  var A=L.ank;
  d=smin(d,sdSph(x-A[0]-sx*.022,y-A[1]+.012,z-A[2],.013),.01);
  d=smin(d,sdSph(x-A[0]+sx*.02,y-A[1]+.004,z-A[2],.013),.01);
  var f=sdE(x-A[0],y-.045,z+.045,.031,.042,.04);
  f=smin(f,sdCap(x,y,z,[A[0],.05,-.03],[A[0]+sx*.008,.03,.12],.034,.024),.03);
  f=smin(f,sdE(x-A[0]-sx*.008,y-.025,z-.125,.044,.022,.03),.025);
  for(var t=0;t<5;t++){var tx=A[0]-sx*.026+sx*t*.0135,tz=.17-t*t*.0028-(t?.006:0),tr=t?.0068-.0006*t:.0105;
    f=smin(f,sdCap(x,y,z,[tx,.022,.135],[tx+sx*.002*t,.013+(t?0:.002),tz],tr,tr*.92),.007);}
  f=smax(f,-y,.006);
  d=smin(d,f,.025);
  S(d,1,.04);
}
function uvAnat(id,x,y,z){return [0,briefs(x,y,z)];}
var ANAT_GROUPS=[
  {c:[0,1.15,0],r:.34,f:gTorsoA},null,null,
  {c:ANAT.arm[0].bc,r:ANAT.arm[0].br,f:function(x,y,z){gArmA(ANAT.arm[0],x,y,z);}},
  {c:ANAT.arm[1].bc,r:ANAT.arm[1].br,f:function(x,y,z){gArmA(ANAT.arm[1],x,y,z);}},
  null,
  {c:ANAT.leg[0].c,r:ANAT.leg[0].r,f:function(x,y,z){gLegA(ANAT.leg[0],x,y,z);}},
  {c:ANAT.leg[1].c,r:ANAT.leg[1].r,f:function(x,y,z){gLegA(ANAT.leg[1],x,y,z);}}
];
var mapAnat=null,mapHandsBare=null;
/** The bare body's field (m, outside > 0): how far a point of his clothes is from his skin. */
function skinDepth(x,y,z){mapAnat=mapAnat||mapOf(ANAT_GROUPS,[0,3,4,6,7]);return mapAnat(x,y,z);}
function anatInit(){mapAnat=mapAnat||mapOf(ANAT_GROUPS,[0,3,4,6,7]);mapHandsBare=mapHandsBare||mapOf(HANDS_BARE,[4,5]);mapHeadSailor=mapHeadSailor||mapOf(HEAD_BARE,[0]);}
// his bare hands (rifle-local, as the gloves; FEAT-284, WP-HANDS2): the palm's parts blended into one, each digit a chain
// of capsules on its own bones blended into the palm only (the min of palm-with-each-digit: two digits never melt into
// each other, however close they lie), a nail on each last phalanx (the finger's skin raised 0.6 mm over its footprint)
function gHandBare(Hd,x,y,z){
  var B=Hd.bare,i,k,s;
  loc(B.palmF,x,y,z);
  var palm=sdRB(LX,LY,LZ,B.palm[0],B.palm[1],B.palm[2],.0075);
  for(i=0;i<4;i++){s=B.meta[i];palm=smin(palm,sdCap(x,y,z,s[0],s[1],s[2],s[3]),.012);}
  // the knuckles: the metacarpals' heads under the skin
  for(i=0;i<4;i++){var q=B.K[i];palm=smin(palm,sdSph(x-q[0]+B.pal[0]*.002,y-q[1]+B.pal[1]*.002,z-q[2]+B.pal[2]*.002,B.meta[i][3]+.0004),.006);}
  s=B.thenar;palm=smin(palm,sdCap(x,y,z,s[0],s[1],s[2],s[3]),.012);
  s=B.hypo;palm=smin(palm,sdCap(x,y,z,s[0],s[1],s[2],s[3]),.01);
  for(i=0;i<2;i++){s=B.wrist[i];palm=smin(palm,sdCap(x,y,z,s[0],s[1],s[2],s[3]),.014);}
  for(i=0;i<B.webs.length;i++){s=B.webs[i];palm=smin(palm,sdCap(x,y,z,s[0],s[1],s[2],s[3]),.009);}
  var d=1e9;
  for(i=0;i<B.digits.length;i++){var G=B.digits[i],fd=1e9,last=0;
    for(k=0;k<2;k++)fd=Math.min(fd,sdFinger(x,y,z,G.segs[k],false));
    last=sdFinger(x,y,z,G.segs[2],true);
    // (the nail set into the tip: its plate 0.3 mm over the skin, a narrow groove round it, the skin folded over its sides
    // and root; it was a plate 0.8 mm proud, a cap)
    if(last<.004){loc(G.nail.F,x,y,z);var nm=sdRB(LX,LY,LZ-.02,G.nail.hx,G.nail.hy,.021,.0015),ga=Math.abs(nm);
      var sk=last+(ga<.0009?FS.nailGroove*(1-ga/.0009):0)-(nm>0&&nm<.0024?FS.nailUp*.7*Math.sin(Math.PI*nm/.0024):0);
      last=Math.min(sk,Math.max(last-FS.nailUp,nm));}
    fd=Math.min(fd,last);
    d=Math.min(d,smin(palm,fd,G.thumb?.014:.009));}
  d+=.00015*(vn(x*250,y*250,z*250)-.5);
  U(d,1);
}
/**
 * A bare finger's segment (WP-HANDS3): no longer a round tube, a capsule in a scaled frame: a little wider across than
 * deep, flatter on the palm's side with a pad in each phalanx's middle (the fingertip's pulp fuller), a knuckle on its
 * back at its root (the head of the bone before), two shallow creases across the back of that joint; the taper its
 * radii's.  s: [a, b, r0, r1, {d, L, x, y, k}]; tip: the last phalanx.
 */
function sq(v){return v*v;}
function sdFinger(x,y,z,s,tip){var F=s[4],a=s[0],px=x-a[0],py=y-a[1],pz=z-a[2];
  var al=px*F.d[0]+py*F.d[1]+pz*F.d[2],t=al/F.L,tc=t<0?0:t>1?1:t;
  var cx=px-F.d[0]*al,cy=py-F.d[1]*al,cz=pz-F.d[2]*al;
  var u=cx*F.x[0]+cy*F.x[1]+cz*F.x[2],w=cx*F.y[0]+cy*F.y[1]+cz*F.y[2];
  var R=s[2]+(s[3]-s[2])*tc,sn=Math.sin(Math.PI*tc);
  var kn=F.k>0?FS.knuck*Math.exp(-sq(tc/FS.knuckW)):0;
  var hb=w>0?FS.back+kn:FS.palm+(tip?FS.padF*Math.pow(Math.min(1,tc*1.25),.6)*(1-.35*tc):FS.padd*sn*sn);
  var pw=w>0?2:FS.flat,rr=w>0?Math.sqrt(sq(u/FS.acr)+sq(w/hb)):Math.pow(Math.pow(Math.abs(u/FS.acr),pw)+Math.pow(-w/hb,pw),1/pw),e=al-F.L*tc;
  var d=Math.sqrt(e*e+rr*rr)-R;
  // (the creases across the back of the joint at its root: 2 lines ~3 mm apart, on the back only)
  if(F.k>0&&w>0&&al<.006&&al>-.004){var cm=Math.min(1,w/(R*.6))*(1-Math.min(1,Math.abs(u)/(R*.9)));
    d+=FS.crease*cm*(Math.exp(-sq((al-.0016)/.0011))+Math.exp(-sq((al+.0016)/.0011)));}
  return d;}
/** The box round a bare hand (rifle-local): its parts' ends and radii, a margin round them. */
function bareHandBox(Hd){var B=Hd.bare,lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
  function put(p,r){for(var k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]-r);hi[k]=Math.max(hi[k],p[k]+r);}}
  var caps=B.meta.concat([B.thenar,B.hypo],B.wrist);B.digits.forEach(function(g){caps=caps.concat(g.segs);});
  caps.forEach(function(s){put(s[0],s[2]);put(s[1],s[3]);});
  var o=B.palmF.o,e=Math.max(B.palm[0],B.palm[1])+B.palm[2];put(o,e);
  var m=.012;return [lo[0]-m,lo[1]-m,lo[2]-m,hi[0]+m,hi[1]+m,hi[2]+m];}
var HANDS_BARE=[null,null,null,null,
  {c:HANDS[0].c,r:HANDS[0].r,f:function(x,y,z){gHandBare(HANDS[0],x,y,z);}},
  {c:HANDS[1].c,r:HANDS[1].r,f:function(x,y,z){gHandBare(HANDS[1],x,y,z);}}];

// ================= UVs =================
// combined world-space field (all chunks) for occlusion
// the shirt under the plate carrier is shaded as if the carrier were not there (it shows when he
// goes without armour); everything else sees the whole body
// the bare variant (SAILOR) sees the bare body and head, and no rifle
var AO_BARE=false,mapBodyBare=null,SAILOR=false,mapBodySailor=null,mapHeadSailor=null,ANATW=false;
function mapWorld(x,y,z){
  // (the bare body sees itself, the bare head and its bare hands: no clothes, no rifle)
  if(ANATW){var da=skinDepth(x,y,z);var Hh=P.H.o,hx=x-Hh[0],hy=y-Hh[1],hz=z-Hh[2];if(Math.sqrt(hx*hx+hy*hy+hz*hz)-.24<da){loc(P.H,x,y,z);da=Math.min(da,mapHeadSailor(LX,LY,LZ));}
    loc(P.R,x,y,z);var qx=LX,qy=LY,qz=LZ;if(sdRB(qx-.49,qy+.045,qz+.015,.52,.25,.16,0)<da)da=Math.min(da,mapHandsBare(qx,qy,qz));return da;}
  var d=SAILOR?mapBodySailor(x,y,z):AO_BARE?mapBodyBare(x,y,z):mapBody(x,y,z);if(y<1.1)d=Math.min(d,mapLegs(x,y,z));
  var H=P.H.o,dx=x-H[0],dy=y-H[1],dz=z-H[2],hb=Math.sqrt(dx*dx+dy*dy+dz*dz)-.24;
  if(hb<d){loc(P.H,x,y,z);var a=LX,b=LY,c=LZ;d=Math.min(d,SAILOR?mapHeadSailor(a,b,c):mapHead(a,b,c));}
  if(SAILOR)return d;
  loc(P.R,x,y,z);var rx=LX,ry=LY,rz=LZ;
  var rb=sdRB(rx-.49,ry+.045,rz+.015,.52,.25,.16,0);
  if(rb<d)d=Math.min(d,mapRifle(rx,ry,rz));
  return d;
}
var AOH=[.012,.035,.07],AOW=[1,.75,.5];
function aoAt(x,y,z,nx,ny,nz){var o=0,ws=0;
  for(var i=0;i<3;i++){var h=AOH[i];var d=mapWorld(x+nx*h,y+ny*h,z+nz*h);var t=1-Math.max(d,0)/h;if(t<0)t=0;o+=AOW[i]*t;ws+=AOW[i];}
  var a=1-1.25*o/ws;return a<.08?.08:a>1?1:a;}
function uvBody(id,x,y,z){
  if(id===9){if(z>.12&&y<1.43)return [x*1.0,y];return [Math.atan2(x,z)*.14,y];}
  if(id===14)return [(x+.075)/.076+.5,(y-1.36)/.046+.5];
  return [0,0];
}
function uvHead(id,x,y,z){if(id===14){loc(HF.flag,x,y,z);return [LX/.06+.5,LY/.038+.5];}
  if(id===16)return [(Math.abs(x)-.031)/.0122,(y-.017)/.0122]; // an eye: from its middle, in its radii (the iris, the pupil)
  // hair and beard: v 1 (the skin's 0): across a triangle between them the shader blends one into the other
  // by it (the id is the triangle's one vertex's: alone, their edge was the mesh's staircase)
  if(id===2||id===19)return [0,1];
  return [0,0];}
function uvNone(){return [0,0];}

function mapOf(G,idx){var sub=idx.map(function(i){return G[i];});return function(x,y,z){return runGroups(sub,x,y,z);};}
var CHUNKS={
  body:{map:mapBody,uv:uvBody,b:[-.42,.8,-.37,.42,1.62,.44],h:.0042},
  legs:{map:mapLegs,uv:uvNone,skin:1,b:[-.26,-.01,-.14,.26,1.06,.21],h:.0045},
  // the person without the plate carrier (the torso is whole beneath it); the carrier is a closed
  // mesh of its own, so the soldier can go without armour
  person:{map:mapOf(BODY_GROUPS,[0,3,4,5]),uv:uvBody,lg:BODY_GROUPS,li:[0,3,4,5],bare:0,skin:1,b:[-.42,.8,-.37,.42,1.62,.44],h:.0045},
  // the seaman's (the bare variant): no shemagh; the head without headset, glasses and beard
  personBare:{map:mapOf(BODY_GROUPS,[0,3,4]),uv:uvBody,lg:BODY_GROUPS,li:[0,3,4],sailor:1,skin:1,b:[-.42,.8,-.37,.42,1.62,.44],h:.0045},
  faceBare:{F:P.H,map:mapOf(HEAD_BARE,[0]),uv:uvHead,sailor:1,b:[-.15,-.2,-.17,.15,.17,.17],h:.0021},
  // the bare body (the sculpt mode's): torso, arms and legs one mesh; his bare hands (rifle-local)
  anat:{map:mapOf(ANAT_GROUPS,[0,3,4,6,7]),uv:uvAnat,lg:ANAT_GROUPS,li:[0,3,4,6,7],anat:1,b:[-.42,-.01,-.37,.42,1.62,.44],h:.0045},
  // (in two boxes, one round each hand: fine enough to part the fingers without sculpting the rifle's whole box)
  handsBare:{F:P.R,map:mapOf(HANDS_BARE,[4,5]),uv:uvNone,lg:HANDS_BARE,li:[4,5],anat:1,b:[-.02,-.29,-.17,1.0,.2,.14],boxes:HANDS.map(bareHandBox),h:.0018},
  carrier:{map:mapOf(BODY_GROUPS,[1]),uv:uvBody,lg:BODY_GROUPS,li:[1],skin:1,b:[-.24,.99,-.21,.24,1.54,.25],h:.0045},
  pack:{map:mapOf(BODY_GROUPS,[2]),uv:uvBody,b:[-.25,.95,-.36,.25,1.58,.2],h:.0045},
  face:{F:P.H,map:mapOf(HEAD_GROUPS,[0,2]),uv:uvHead,b:[-.15,-.2,-.17,.15,.17,.17],h:.0021},
  helmet:{F:P.H,map:mapOf(HEAD_GROUPS,[1]),uv:uvHead,b:[-.15,-.13,-.17,.15,.17,.17],h:.0021},
  gun:{F:P.R,map:mapOf(RIFLE_GROUPS,[0,1,2]),uv:uvNone,b:[-.02,-.1,-.08,1.0,.2,.08],h:.0026},
  mag:{F:P.R,map:mapOf(RIFLE_GROUPS,[3]),uv:uvNone,b:[.36,-.26,-.04,.52,-.02,.04],h:.0022},
  hands:{F:P.R,map:mapOf(RIFLE_GROUPS,[4,5]),uv:uvNone,lg:RIFLE_GROUPS,li:[4,5],b:[-.02,-.29,-.17,1.0,.2,.14],h:.0026},
  head:{F:P.H,map:mapHead,uv:uvHead,b:[-.15,-.2,-.17,.15,.17,.17],h:.0021},
  rifle:{F:P.R,map:mapRifle,uv:uvNone,b:[-.02,-.29,-.17,1.0,.2,.14],h:.0026}
};

// ================= surface nets =================
function labelG(G,x,y,z){var best=0,bd=1e9;for(var i=0;i<G.length;i++){D=1e9;ID=0;G[i].f(x,y,z);if(D<bd){bd=D;best=i;}}return best;}
/** A chunk sculpted in several boxes (its parts far apart: the two hands), the meshes joined (vertices, then triangles). */
function polygonizeBoxes(name,prog,hOverride){
  var C=CHUNKS[name],R=C.boxes.map(function(b,i){var Cb={};for(var k in C)Cb[k]=C[k];Cb.b=b;Cb.boxes=null;
    return polygonize(name,prog&&function(p){prog((i+p)/C.boxes.length);},hOverride,Cb);});
  var nv=0,ni=0;R.forEach(function(r){nv+=r.pos.length/3;ni+=r.idx.length;});
  function cat(key,w,T){if(!R[0][key])return null;var o=new T(nv*w),at=0;R.forEach(function(r){o.set(r[key],at);at+=r.pos.length/3*w;});return o;}
  var I=nv>65535?new Uint32Array(ni):new Uint16Array(ni),at=0,base=0;
  R.forEach(function(r){for(var j=0;j<r.idx.length;j++)I[at+j]=r.idx[j]+base;at+=r.idx.length;base+=r.pos.length/3;});
  var out={lb:cat('lb',1,Uint8Array),ao:cat('ao',1,Float32Array),pos:cat('pos',3,Float32Array),nrm:cat('nrm',3,Float32Array),id:cat('id',1,Float32Array),uv:cat('uv',2,Float32Array),idx:I,
    evals:R.reduce(function(a,r){return a+r.evals;},0),grid:R.map(function(r){return r.grid;})};
  var sk=cat('sk',1,Float32Array);if(sk)out.sk=sk;
  return out;
}
function polygonize(name,prog,hOverride,Cx){
  if(!Cx&&CHUNKS[name].boxes)return polygonizeBoxes(name,prog,hOverride);
  var C=Cx||CHUNKS[name],b=C.b,h=hOverride||C.h,map=C.map;
  REAL=(name==='face'||name==='faceBare')&&h<=FACE_REAL_H;
  var nx=Math.ceil((b[3]-b[0])/h)+1,ny=Math.ceil((b[4]-b[1])/h)+1,nz=Math.ceil((b[5]-b[2])/h)+1;
  var sxy=nx*ny,N=sxy*nz;var vals=new Float32Array(N);
  var hx=(b[3]-b[0])/2,hy=(b[4]-b[1])/2,hz=(b[5]-b[2])/2,mx=b[0]+hx,my=b[1]+hy,mz=b[2]+hz;
  function f(x,y,z){var d=map(x,y,z);var bx=sdRB(x-mx,y-my,z-mz,hx-1.5*h,hy-1.5*h,hz-1.5*h,0);return d>bx?d:bx;}
  var cs=4,cx=Math.ceil((nx-1)/cs)+1,cy=Math.ceil((ny-1)/cs)+1,cz=Math.ceil((nz-1)/cs)+1;
  var cv=new Float32Array(cx*cy*cz),i,j,k;
  for(k=0;k<cz;k++)for(j=0;j<cy;j++)for(i=0;i<cx;i++)cv[i+j*cx+k*cx*cy]=f(b[0]+i*cs*h,b[1]+j*cs*h,b[2]+k*cs*h);
  var thr=9*h,evals=0;
  for(k=0;k<nz;k++){var ck=Math.min(cz-1,Math.round(k/cs));
    for(j=0;j<ny;j++){var cj=Math.min(cy-1,Math.round(j/cs));
      for(i=0;i<nx;i++){var ci=Math.min(cx-1,Math.round(i/cs));var c=cv[ci+cj*cx+ck*cx*cy];
        vals[i+j*nx+k*sxy]=Math.abs(c)>thr?c:(evals++,f(b[0]+i*h,b[1]+j*h,b[2]+k*h));}}
    if(prog&&(k&7)===0)prog(.75*k/nz);}
  var cellV=new Int32Array(N);var pos=[],idx=[];
  var off=[0,1,nx,nx+1,sxy,sxy+1,sxy+nx,sxy+nx+1];
  var E=[];for(var a=0;a<8;a++)for(var bb=a+1;bb<8;bb++){var x_=a^bb;if(x_===1||x_===2||x_===4)E.push([a,bb]);}
  var v=new Float64Array(8),stride=[1,nx,sxy],cc=[0,0,0],vote=0;
  for(k=0;k<nz-1;k++)for(j=0;j<ny-1;j++)for(i=0;i<nx-1;i++){
    var m=i+j*nx+k*sxy,mask=0;
    for(var q=0;q<8;q++){v[q]=vals[m+off[q]];if(v[q]<0)mask|=1<<q;}
    if(mask===0||mask===255)continue;
    var px=0,py=0,pz=0,cnt=0;
    for(var e=0;e<12;e++){var e0=E[e][0],e1=E[e][1];if(((mask>>e0)&1)===((mask>>e1)&1))continue;
      var t=v[e0]/(v[e0]-v[e1]);
      px+=(e0&1)+((e1&1)-(e0&1))*t;py+=((e0>>1)&1)+(((e1>>1)&1)-((e0>>1)&1))*t;pz+=((e0>>2)&1)+(((e1>>2)&1)-((e0>>2)&1))*t;cnt++;}
    var vi=pos.length/3;cellV[m]=vi;
    pos.push(b[0]+(i+px/cnt)*h,b[1]+(j+py/cnt)*h,b[2]+(k+pz/cnt)*h);
    cc[0]=i;cc[1]=j;cc[2]=k;
    for(var ax=0;ax<3;ax++){
      if((mask&1)===((mask>>(1<<ax))&1))continue;
      var iu=(ax+1)%3,iv=(ax+2)%3;if(cc[iu]===0||cc[iv]===0)continue;
      var du=stride[iu],dv=stride[iv];
      var A=vi,Bq=cellV[m-du],Cq=cellV[m-du-dv],Dq=cellV[m-dv];
      var ux=pos[Bq*3]-pos[A*3],uy=pos[Bq*3+1]-pos[A*3+1],uz=pos[Bq*3+2]-pos[A*3+2];
      var wx=pos[Cq*3]-pos[A*3],wy=pos[Cq*3+1]-pos[A*3+1],wz=pos[Cq*3+2]-pos[A*3+2];
      var nrm=[uy*wz-uz*wy,uz*wx-ux*wz,ux*wy-uy*wx][ax];
      if(mask&1){idx.push(A,Bq,Cq,A,Cq,Dq);vote+=nrm>0?1:-1;}else{idx.push(A,Cq,Bq,A,Dq,Cq);vote+=nrm<0?1:-1;}
    }
  }
  vals=null;cellV=null;

  // project to surface, gradient normals, ids, uvs
  var nv=pos.length/3,P32=new Float32Array(pos),Nm=new Float32Array(nv*3),Id=new Float32Array(nv),UV=new Float32Array(nv*2);
  var e2=h*.5;
  for(var p=0;p<nv;p++){
    var x=P32[p*3],y=P32[p*3+1],z=P32[p*3+2];
    var a1=map(x+e2,y-e2,z-e2),a2=map(x-e2,y-e2,z+e2),a3=map(x-e2,y+e2,z-e2),a4=map(x+e2,y+e2,z+e2);
    var gx=a1-a2-a3+a4,gy=-a1-a2+a3+a4,gz=-a1+a2-a3+a4;var gl=Math.sqrt(gx*gx+gy*gy+gz*gz)||1;gx/=gl;gy/=gl;gz/=gl;
    var d0=(a1+a2+a3+a4)*.25;if(d0>h)d0=h;if(d0<-h)d0=-h;
    x-=gx*d0;y-=gy*d0;z-=gz*d0;P32[p*3]=x;P32[p*3+1]=y;P32[p*3+2]=z;
    Nm[p*3]=gx;Nm[p*3+1]=gy;Nm[p*3+2]=gz;
    map(x,y,z);Id[p]=ID;var uv=C.uv(ID,x,y,z);UV[p*2]=uv[0];UV[p*2+1]=uv[1];
    if(prog&&(p&8191)===0)prog(.75+.13*p/nv);
  }
  for(var fi=0;fi<idx.length;fi+=3){var ia=idx[fi],ib=idx[fi+1],ic=idx[fi+2];
    var ux2=P32[ib*3]-P32[ia*3],uy2=P32[ib*3+1]-P32[ia*3+1],uz2=P32[ib*3+2]-P32[ia*3+2];
    var wx2=P32[ic*3]-P32[ia*3],wy2=P32[ic*3+1]-P32[ia*3+1],wz2=P32[ic*3+2]-P32[ia*3+2];
    var tx=uy2*wz2-uz2*wy2,ty=uz2*wx2-ux2*wz2,tz=ux2*wy2-uy2*wx2;
    var sd=tx*(Nm[ia*3]+Nm[ib*3]+Nm[ic*3])+ty*(Nm[ia*3+1]+Nm[ib*3+1]+Nm[ic*3+1])+tz*(Nm[ia*3+2]+Nm[ib*3+2]+Nm[ic*3+2]);
    if(sd<0){idx[fi+1]=ic;idx[fi+2]=ib;}}
  var LB=null,LG=C.lg?C.li.map(function(i){return C.lg[i];}):{body:BODY_GROUPS,head:HEAD_GROUPS,rifle:RIFLE_GROUPS}[name];
  NOFOLD=true;
  if(LG){LB=new Uint8Array(nv);for(p=0;p<nv;p++){var li=labelG(LG,P32[p*3],P32[p*3+1],P32[p*3+2]);LB[p]=C.li?C.li[li]:li;}}
  if(C.bare!=null&&!mapBodyBare)mapBodyBare=mapOf(BODY_GROUPS,[0,2,3,4,5]);
  SAILOR=!!C.sailor;if(SAILOR&&!mapBodySailor){mapBodySailor=mapOf(BODY_GROUPS,[0,3,4]);mapHeadSailor=mapOf(HEAD_BARE,[0]);}
  ANATW=!!C.anat;if(ANATW)anatInit();
  var AO=new Float32Array(nv),F=C.F;
  for(p=0;p<nv;p++){AO_BARE=C.bare!=null&&LB[p]===C.bare;var lx=P32[p*3],ly=P32[p*3+1],lz=P32[p*3+2],qx=Nm[p*3],qy=Nm[p*3+1],qz=Nm[p*3+2];
    if(F){var wx3=F.o[0]+F.x[0]*lx+F.y[0]*ly+F.z[0]*lz,wy3=F.o[1]+F.x[1]*lx+F.y[1]*ly+F.z[1]*lz,wz3=F.o[2]+F.x[2]*lx+F.y[2]*ly+F.z[2]*lz;
      var nx3=F.x[0]*qx+F.y[0]*qy+F.z[0]*qz,ny3=F.x[1]*qx+F.y[1]*qy+F.z[1]*qz,nz3=F.x[2]*qx+F.y[2]*qy+F.z[2]*qz;lx=wx3;ly=wy3;lz=wz3;qx=nx3;qy=ny3;qz=nz3;}
    AO[p]=aoAt(lx+qx*.002,ly+qy*.002,lz+qz*.002,qx,qy,qz);
    if(prog&&(p&8191)===0)prog(.88+.12*p/nv);}
  AO_BARE=false;SAILOR=false;ANATW=false;
  // (a garment's vertices: how far each is out from the bare body's skin, m: where his sculpt is read under it)
  var SK=null;if(C.skin){SK=new Float32Array(nv);for(p=0;p<nv;p++)SK[p]=skinDepth(P32[p*3],P32[p*3+1],P32[p*3+2]);}
  NOFOLD=false;
  var I32=nv>65535?new Uint32Array(idx):new Uint16Array(idx);
  var out={lb:LB,ao:AO,pos:P32,nrm:Nm,id:Id,uv:UV,idx:I32,evals:evals,grid:[nx,ny,nz]};if(SK)out.sk=SK;
  // the face's rig (faceRig.js): the mouth cut, its inside and teeth; a bare head's eyeballs and lids
  if(REAL){REAL=false;addFaceParts(out,{eyes:name==='faceBare'||name==='face',detail:h<=.0025});}
  return out;
}
// mapReal: a chunk's field as the face's rig sculpts it (REAL: the eyes' pits, faceRig.js), for the tests
return {ARMS:ARMS,P:P,HF:HF,CHUNKS:CHUNKS,polygonize:polygonize,HANDS:HANDS,ANAT:ANAT,skinDepth:function(x,y,z){var n=NOFOLD;NOFOLD=true;var d=skinDepth(x,y,z);NOFOLD=n;return d;},getId:function(){return ID;},mapReal:function(name,x,y,z){REAL=true;var d=CHUNKS[name].map(x,y,z);REAL=false;return d;}};
})();

