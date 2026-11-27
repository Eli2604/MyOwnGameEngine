/**
 * The skin's detail and the weather's masks in the operator's one shared program (operator/shader.js;
 * the sculpting tool's phase 2): uniforms of each figure's material, so no figure has a program of
 * its own. Set by operator/sculptLayers.js (fleshFigure's applySkin, skinMasks).
 *
 *  - uSkL: veins, tendons, age (0..1 each), the sculpt view (1: his clothes drawn as his skin).
 *  - uSkM: x the scars' count, y the weather masks on.
 *  - uScA[4], uScB[4]: each scar a segment (a.xyz, its width; b.xyz), in the bind pose.
 *  - uWx[18]: per region of the body (sculptLayers.js WX_REGIONS: head, neck, chest, belly, back, seat,
 *    each arm's upper and fore, each hand, each thigh, shin and foot) wet, mud, snow, sweat (0..1).
 *
 * Veins: the iso-lines of a stretched noise on the forearms (along them), the backs of the hands and
 * the neck's sides, raised and bluish. Tendons: the backs of the hands' lines to the knuckles, the
 * wrist's front, the neck's cords. Age: blotches, a fine crepe, a drier skin.
 */
export const SKIN_UNIFORMS = ['uSkL', 'uSkM', 'uScA', 'uScB', 'uWx'];
/** Its uniforms' starting values (each material its own). */
export const skinUniformValues = () => ({ uSkL: { value: [0, 0, 0, 0] }, uSkM: { value: [0, 0, 0, 0] }, uScA: { value: new Float32Array(16) }, uScB: { value: new Float32Array(16) }, uWx: { value: new Float32Array(72) } });

export const SKIN_FRAG_DECL = 'uniform vec4 uSkL;uniform vec4 uSkM;uniform vec4 uScA[4];uniform vec4 uScB[4];uniform vec4 uWx[18];';

/** After the garment's functions (vn, vQ, fbm, lin, sc, sr, sh, vG in scope). */
export const SKIN_FRAG_FN = `
void skinDetail(vec3 p){
 float rg=vG.x,t=vG.y,ax=abs(p.x);
 // veins: the forearms (an arm from the elbow down), the backs of the hands, the neck's sides
 if(uSkL.x>0.){
  float fa=(rg>.5&&rg<1.5)?smoothstep(.95,1.2,t)*(1.-smoothstep(1.92,2.05,t))+.35*smoothstep(.45,.8,t)*(1.-smoothstep(.85,1.,t)):0.;
  float hd=(rg>3.5&&rg<4.5)?1.:0.;
  float nk=(1.-smoothstep(1.52,1.57,p.y))*smoothstep(1.4,1.45,p.y)*smoothstep(.022,.04,ax)*(1.-smoothstep(.06,.075,ax));
  float wh=max(max(fa,hd*.9),nk*.8);
  if(wh>0.){float n1=vQ(vec3(p.x*36.,p.y*11.+t*3.,p.z*36.),36.);float v=(1.-smoothstep(0.,.045,abs(n1-.5)))*wh*uSkL.x;
   sh+=.00055*v;sc=mix(sc,sc*vec3(.74,.82,1.04),v*.55);}
 }
 // tendons: the backs of the hands to the knuckles, the wrist's front, the neck's cords
 if(uSkL.y>0.){
  float te=0.;
  if(rg>3.5&&rg<4.5)te=pow(abs(sin(p.x*260.+p.z*120.)),10.)*.7;
  else if(rg>.5&&rg<1.5)te=smoothstep(1.8,1.95,t)*(1.-smoothstep(1.98,2.05,t))*pow(abs(sin((p.x+p.z)*300.)),8.);
  te+=(1.-smoothstep(.006,.011,abs(ax-.03-(1.5-p.y)*.25)))*smoothstep(1.4,1.44,p.y)*(1.-smoothstep(1.5,1.54,p.y))*.8;
  sh+=.0004*te*uSkL.y;sc*=1.+.05*te*uSkL.y;
 }
 // age: blotches, a fine crepe, a drier skin
 if(uSkL.z>0.){float a=uSkL.z;float sp=smoothstep(.62,.8,vQ(p*90.,90.));sc=mix(sc,sc*vec3(.82,.7,.58),sp*a*.45);
  sh+=.00005*a*vQ(vec3(p.x*900.,p.y*260.,p.z*900.),900.);sr=mix(sr,.68,a*.4);}
 // scars: a pale, raised, glossier line
 for(int i=0;i<4;i++){if(float(i)>=uSkM.x)break;vec3 a=uScA[i].xyz,b=uScB[i].xyz,ab=b-a;
  float h=clamp(dot(p-a,ab)/max(dot(ab,ab),1e-8),0.,1.);float d=length(p-a-ab*h);float w=max(uScA[i].w,.001);
  float s=1.-smoothstep(w*.45,w,d);sc=mix(sc,sc*vec3(1.16,.9,.88),s*.75);sh+=.0005*s*(1.-d/w);sr=mix(sr,.32,s);}
}
// (the weather's region of the body: sculptLayers.js WX_REGIONS)
int wxRegion(vec3 p){
 float rg=vG.x,t=vG.y;int sx=p.x<0.?1:0;bool back=p.z<-.02;
 if(rg<.5){if(abs(p.x)>.19&&p.y>1.28)return 6+sx;if(p.y>1.45)return 1;if(p.y<.97)return back?5:3;if(p.y>1.18)return back?4:2;return back?4:3;}
 if(rg<1.5)return t<1.?6+sx:t<2.?8+sx:10+sx;
 if(rg<2.5)return t<0.?5:t<1.?12+sx:t<1.85?14+sx:16+sx;
 if(rg<3.5)return p.y<1.53?1:0;
 if(rg<4.5)return 10+sx;
 return 3;
}
// (up: how far the surface faces up in the world, 0..1: worked out where the normal's varying is declared)
void wxSurf(vec3 p,int id,float up){
 vec4 W=uWx[wxRegion(p)];
 if(W.x+W.y+W.z+W.w<=0.)return;
 bool skin=id==1||id==16||id==20;
 // wet: darker and glossier
 sc*=mix(1.,skin?.85:.6,W.x);sr=mix(sr,skin?.2:.3,W.x);
 // mud: caked earth, broken by its noise (where the coarse mud (uMud) is on, it draws it: not twice)
 if(W.y>0.&&uMud.x+uMud.y+uMud.z<=0.){float mn=fbm(p*18.)*.6+fbm(p*55.)*.4;float mf=smoothstep(.35,.75,W.y*(.55+.9*mn));sc=mix(sc,lin(vec3(.42,.34,.24))*(.85+.3*mn),mf);sr=mix(sr,.9,mf);}
 // snow: on what faces up
 if(W.z>0.){float s=W.z*smoothstep(.15,.7,up)*(.55+.45*vn(p*40.));sc=mix(sc,vec3(.86,.88,.9),s);sr=mix(sr,.75,s);}
 // sweat: a sheen on the skin, dark patches in cloth
 if(W.w>0.){if(skin){sr=mix(sr,.22,W.w);}else{float pt=smoothstep(.4,.7,fbm(p*9.))*W.w;sc*=1.-.35*pt;}}
}
`;
/** In GARMENT_FRAG, before the skin is drawn: the sculpt view (his clothes as skin); after: its detail. */
export const SKIN_VIEW = ' if(uSkL.w>.5&&(id==0||id==17||id==18||id==9||id==12||id==4||id==15))gSkin=true;';
export const SKIN_AFTER = ' if(gSkin&&(uSkL.x+uSkL.y+uSkL.z+uSkM.x)>0.)skinDetail(p);';
