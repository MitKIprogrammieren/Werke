/* Teil 3: Form erkennen und Kanten genau anlegen */
Object.assign(Kern,(()=>{const K=Kern;
const at=(e,X,Y)=>{const[x,y]=e.px(X,Y),i=Math.round(x),j=Math.round(y);return i<0||j<0||i>=e.W||j>=e.H?-1:e.G[j*e.W+i]};
// Hell-Dunkel-Sprung quer zur Kante; nx,ny zeigt nach außen. quer = Mittelungsbreite in mm
function kante(e,X,Y,nx,ny,weit,quer,sig){const st=.1,n=Math.round((weit+.9)/st),pr=[];for(let k=-n;k<=n;k++){let s=0,c=0;for(let q=-quer/2;q<=quer/2;q+=.15){const v=at(e,X+nx*k*st-ny*q,Y+ny*k*st+nx*q);if(v>=0){s+=v;c++}}pr.push(c?s/c:NaN)}
const S=[];let b=-1,bv=0;const m=8;for(let k=0;k<pr.length;k++){S[k]=0;if(k<m||k>=pr.length-m)continue;let i=0,o=0;for(let j=1;j<=m;j++){i+=pr[k-j];o+=pr[k+j]}if(isNaN(i+o))continue;const d=(k-n)*st;S[k]=Math.abs(Math.log((i/m+12)/(o/m+12)))*Math.exp(-d*d/(2*sig*sig));if(S[k]>bv){bv=S[k];b=k}}
if(b<1||bv<.05)return null;
// feine Lage: größte Steigung im Umkreis von 0,4 mm
let f=b,fv=0;for(let k=b-4;k<=b+4;k++){const g=Math.abs(pr[k+1]-pr[k-1]);if(g>fv){fv=g;f=k}}const g=k=>Math.abs(pr[k+1]-pr[k-1]),den=g(f-1)-2*g(f)+g(f+1),o=den<0?Math.max(-.5,Math.min(.5,.5*(g(f-1)-g(f+1))/den)):0;return{d:(f-n+o)*st,s:bv}}
function kreisfit(P){let w=P.map(()=>1),r;for(let k=0;k<8;k++){const z=K.lsq(P.map(p=>[p[0],p[1],1]),P.map(p=>p[0]*p[0]+p[1]*p[1]),w);if(!z)return null;const c=[z[0]/2,z[1]/2],R=Math.sqrt(z[2]+c[0]*c[0]+c[1]*c[1]),e=P.map(p=>Math.abs(Math.hypot(p[0]-c[0],p[1]-c[1])-R)),m=[...e].sort((a,b)=>a-b)[e.length>>1];w=e.map(v=>v<Math.max(.08,2.5*m)?1:0);r={c,r:R,streu:m,e}}return r}
function ransac(P,tol){let B=null;let z=7;const rnd=()=>(z=(z*16807)%2147483647)/2147483647;for(let k=0;k<400;k++){const[a,b,c]=[0,0,0].map(()=>P[rnd()*P.length|0]);const d=2*(a[0]*(b[1]-c[1])+b[0]*(c[1]-a[1])+c[0]*(a[1]-b[1]));if(Math.abs(d)<1)continue;const q=p=>p[0]*p[0]+p[1]*p[1],x=(q(a)*(b[1]-c[1])+q(b)*(c[1]-a[1])+q(c)*(a[1]-b[1]))/d,y=(q(a)*(c[0]-b[0])+q(b)*(a[0]-c[0])+q(c)*(b[0]-a[0]))/d,r=Math.hypot(a[0]-x,a[1]-y);if(r>250)continue;let n=0;for(const p of P)if(Math.abs(Math.hypot(p[0]-x,p[1]-y)-r)<tol)n++;if(!B||n>B.n)B={c:[x,y],r,n}}return B}
function kreisfein(e,c,r,weit){let z={c,r};for(let k=0;k<3;k++){const P=[];for(let a=0;a<360;a+=2){const x=Math.cos(a*Math.PI/180),y=Math.sin(a*Math.PI/180),q=kante(e,z.c[0]+x*z.r,z.c[1]+y*z.r,x,y,k?1:weit,Math.min(1.2,r*.4),k?.8:weit*.6);if(q)P.push([z.c[0]+x*(z.r+q.d),z.c[1]+y*(z.r+q.d)])}if(P.length<40)return null;const f=kreisfit(P);if(!f)return null;z={c:f.c,r:f.r,streu:f.streu,n:P.length}}return z}
function rechteckfein(e,c,t,l,b){for(let k=0;k<3;k++){const u=[Math.cos(t),Math.sin(t)],v=[-u[1],u[0]];const S=[[u,v,l,b],[[-u[0],-u[1]],v,l,b],[v,u,b,l],[[-v[0],-v[1]],u,b,l]].map(([n,q,ab,len])=>{const R=[],D=[];for(let i=-6;i<=6;i++){const o=i/6*.42*len,z=kante(e,c[0]+n[0]*ab/2+q[0]*o,c[1]+n[1]*ab/2+q[1]*o,n[0],n[1],k?1:3.5,Math.min(2,len*.07),k?.7:2.2);if(z){R.push([1,o]);D.push(z.d)}}if(R.length<5)return{d:0,m:0,n:0,len};let w=D.map(()=>1),f=[0,0];for(let j=0;j<6;j++){f=K.lsq(R,D,w)||f;const er=R.map((r,i)=>Math.abs(r[0]*f[0]+r[1]*f[1]-D[i])),md=[...er].sort((a,b)=>a-b)[er.length>>1];w=er.map(x=>x<Math.max(.1,2.5*md)?1:0)}return{d:f[0],m:f[1],n:w.reduce((a,b)=>a+b),len}});
// Drehung aus allen Seiten, lange zählen mehr
const dr=[-S[0].m,S[1].m,S[2].m,-S[3].m];let a=0,g=0;S.forEach((s,i)=>{const w=s.n*s.len*s.len;a+=dr[i]*w;g+=w});t+=g?Math.max(-.05,Math.min(.05,a/g)):0;
const cu=(S[0].d-S[1].d)/2,cv=(S[2].d-S[3].d)/2;c=[c[0]+u[0]*cu+v[0]*cv,c[1]+u[1]*cu+v[1]*cv];l+=S[0].d+S[1].d;b+=S[2].d+S[3].d}return{c,t,l,b}}
function komponenten(M,nx,ny,wert){const L=new Int32Array(nx*ny),A=[];let id=0;for(let s=0;s<M.length;s++){if(M[s]!==wert||L[s])continue;id++;const q=[s],Z=[];L[s]=id;while(q.length){const k=q.pop(),x=k%nx,y=k/nx|0;Z.push(k);for(const[a,b]of[[1,0],[-1,0],[0,1],[0,-1]]){const X=x+a,Y=y+b;if(X<0||Y<0||X>=nx||Y>=ny)continue;const n=Y*nx+X;if(M[n]===wert&&!L[n]){L[n]=id;q.push(n)}}}A.push(Z)}return A}
function auto(e,p,r){let B=null;for(let la of[1,.35,.12])for(const f of[.45,.3,.6]){const a=versuch(e,p,r,la,f);if(!B||a.guete>B.guete)B=a;if(B.guete>.93){return fertig(B)}}return fertig(B);function fertig(B){const k=B.masse[0];if(k&&k.typ==='kreis'){B.masse=[k];const f=innenkreis(e,k.c,k.r);if(f)B.masse.push({typ:'kreis',c:f.c,r:f.r,streu:f.streu,name:'Innen'})}return B}}
// Loch in der Mitte: Radius mit dem deutlichsten Sprung rundherum
function innenkreis(e,c,r){let B=null;for(let q=Math.max(1.5,r*.15);q<r-1.5;q+=.25){const v=[];for(let a=0;a<360;a+=6){const x=Math.cos(a*Math.PI/180),y=Math.sin(a*Math.PI/180);let i=0,o=0;for(let k=1;k<=8;k++){i+=at(e,c[0]+x*(q-k*.1),c[1]+y*(q-k*.1));o+=at(e,c[0]+x*(q+k*.1),c[1]+y*(q+k*.1))}v.push(Math.abs(Math.log((i/8+12)/(o/8+12))))}v.sort((a,b)=>a-b);const s=v[20]+v[30];if(!B||s>B.s)B={s,q}}
if(!B||B.s<.2)return null;const f=kreisfein(e,c,B.q,1);return f&&f.streu<.4&&Math.hypot(f.c[0]-c[0],f.c[1]-c[1])<r*.1?f:null}
function versuch(e,p,r,la,fak){const{nx,ny,sub}=p,E=p.E,[x0,y0,x1,y1]=r.bereich,sm=new Float32Array(nx*ny),V=[];
for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){let s=0,f=0,n=0;for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const X=x+i,Y=y+j;if(X<0||Y<0||X>=nx||Y>=ny)continue;const v=E[Y*nx+X];if(!isNaN(v)){s+=Math.min(.09,Math.max(-.02,v));f+=Math.min(.09,Math.max(-.02,p.F[Y*nx+X]));n++}}const o=n?(Math.min(s,f)+la*Math.max(s,f))/n/(1+la):NaN;sm[y*nx+x]=o;if(n)V.push(o)}
V.sort((a,b)=>a-b);const med=V[V.length*.6|0],thr=med*fak,M=new Uint8Array(nx*ny);const mm=k=>[e.x0+(k%nx+.5)/sub,e.y0+((k/nx|0)+.5)/sub];
for(let k=0;k<M.length;k++){const[X,Y]=mm(k);if(isNaN(sm[k])||X<x0+.5||X>x1-.5||Y<y0+.5||Y>y1-.5)continue;if(r.abs&&(X<21||X>159)&&(Y<21||Y>199))continue;M[k]=sm[k]<thr?1:0}
// kleine Lücken schließen (1,5 mm)
{const d=3,morph=(A,v)=>{const o=A.slice();for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)if(A[y*nx+x]===v)for(let j=-d;j<=d;j++)for(let i=-d;i<=d;i++){const X=x+i,Y=y+j;if(i*i+j*j<=d*d+1&&X>=0&&Y>=0&&X<nx&&Y<ny)o[Y*nx+X]=v}return o};const c=morph(morph(M,1),0);for(let k=0;k<M.length;k++)M[k]=c[k]&&!isNaN(sm[k])?1:0;M.set(morph(morph(M,0),1))}
const T=komponenten(M,nx,ny,1).filter(z=>z.length/sub/sub>40).sort((a,b)=>b.length-a.length);const aus=[];let guete=0;
if(T.length){const z=T[0],m=new Uint8Array(nx*ny);z.forEach(k=>m[k]=1);
const innen=k=>{const[X,Y]=mm(k);return X>x0+1.5&&X<x1-1.5&&Y>y0+1.5&&Y<y1-1.5&&!isNaN(sm[k-1]+sm[k+1]+sm[k-nx]+sm[k+nx])};
const loecher=komponenten(m,nx,ny,0).sort((a,b)=>b.length-a.length);const rand=m.slice().fill(0);
// alle Hintergrundflächen, die den Bildrand berühren, sind "außen"
const aussen=new Uint8Array(nx*ny),L=[];loecher.forEach(q=>{if(q.some(k=>!innen(k)&&(isNaN(sm[k])||k%nx<2||k%nx>nx-3||k<2*nx||k>nx*(ny-2))))q.forEach(k=>aussen[k]=1);else if(q.length/sub/sub>30)L.push(q)});
const R=[];let ab=0;z.forEach(k=>{if(!innen(k)){ab++;return}if([1,-1,nx,-nx].some(d=>aussen[k+d]))R.push(mm(k))});
let da=false;const lochR=L.map(q=>{const s=new Set(q),P=[];q.forEach(k=>{if([1,-1,nx,-nx].some(d=>!s.has(k+d)))P.push(mm(k))});return P});
const C=R.length>30&&ransac(R,1);
if(C&&C.n>R.length*.7){const f=kreisfein(e,C.c,C.r,3);if(f&&f.streu<.6&&f.n>120){aus.push({typ:'kreis',c:f.c,r:f.r,streu:f.streu,name:'Außen'});da=true;guete=C.n/R.length}}
if(!da&&R.length>20&&ab/sub<4){let B=null;for(let a=0;a<90;a+=.5){const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180);let u0=1e9,u1=-1e9,v0=1e9,v1=-1e9;for(const q of R){const u=q[0]*c+q[1]*s,v=q[1]*c-q[0]*s;if(u<u0)u0=u;if(u>u1)u1=u;if(v<v0)v0=v;if(v>v1)v1=v}const f=(u1-u0)*(v1-v0);if(!B||f<B.f)B={f,t:a*Math.PI/180}}
// Seiten dort, wo das Teil mindestens halb so breit ist wie üblich: Stifte und Nasen zählen nicht mit
let innenFl=0;{const c=Math.cos(B.t),s=Math.sin(B.t);const seite=(cx,cy)=>{const h=new Map();z.forEach(k=>{const q=mm(k),i=Math.round((q[0]*cx+q[1]*cy)*2);h.set(i,(h.get(i)||0)+1)});const v=[...h.values()].sort((a,b)=>a-b),g=v[v.length*.6|0]*.5,i=[...h].filter(q=>q[1]>g).map(q=>q[0]);return[Math.min(...i)/2,Math.max(...i)/2]};const[a,b]=seite(c,s),[d,f]=seite(-s,c);B={t:B.t,l:b-a,b:f-d,u:(a+b)/2,w:(d+f)/2,f:(b-a)*(f-d)};z.forEach(k=>{const q=mm(k),u=q[0]*c+q[1]*s,v=q[1]*c-q[0]*s;if(u>=a&&u<=b&&v>=d&&v<=f)innenFl++})}
const fl=innenFl/sub/sub+L.reduce((s,q)=>s+q.length/sub/sub,0);if(fl>B.f*.85&&innenFl>z.length*.75){guete=.98*fl/B.f*innenFl/z.length;const c=Math.cos(B.t),s=Math.sin(B.t);aus.push({typ:'rechteck',...rechteckfein(e,[B.u*c-B.w*s,B.u*s+B.w*c],B.t,B.l-1,B.b-1),name:'Teil'});da=true}}
if(da)lochR.forEach(P=>{if(P.length<16)return;const q=ransac(P,1);if(q&&q.n>P.length*.7){const f=kreisfein(e,q.c,q.r,3);if(f&&f.streu<.6&&f.n>120)aus.push({typ:'kreis',c:f.c,r:f.r,streu:f.streu,name:'Innen'}),guete+=.15*(q.r>5)}});
return{masse:aus,rand:R.concat(...(da?[]:lochR)),art:da?aus[0].typ:'frei',abgeschnitten:ab>4,guete:guete||z.length/nx/ny*.01}}
return{masse:[],rand:[],art:'nichts',guete:0}}
return{kante,kreisfit,kreisfein,rechteckfein,auto}})());
