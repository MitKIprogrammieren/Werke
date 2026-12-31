/* Rechenkern: Foto -> Raster finden -> entzerren -> Teil finden -> messen. Einheit: mm, y nach oben. */
const Kern=(()=>{
// ---------- Mathe ----------
function solve(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;[A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];if(Math.abs(A[i][i])<1e-14)return null;for(let r=i+1;r<n;r++){const f=A[r][i]/A[i][i];if(f){for(let c=i;c<n;c++)A[r][c]-=f*A[i][c];b[r]-=f*b[i]}}}const x=Array(n);for(let i=n-1;i>=0;i--){let s=b[i];for(let c=i+1;c<n;c++)s-=A[i][c]*x[c];x[i]=s/A[i][i]}return x}
function lsq(rows,rhs,w){const n=rows[0].length,A=Array.from({length:n},()=>Array(n).fill(0)),b=Array(n).fill(0);rows.forEach((r,k)=>{const g=w?w[k]:1;for(let i=0;i<n;i++){b[i]+=g*r[i]*rhs[k];for(let j=0;j<n;j++)A[i][j]+=g*r[i]*r[j]}});return solve(A,b)}
const ap=(H,x,y)=>{const w=H[6]*x+H[7]*y+H[8];return[(H[0]*x+H[1]*y+H[2])/w,(H[3]*x+H[4]*y+H[5])/w]};
const mul=(a,b)=>{const r=[];for(let i=0;i<3;i++)for(let j=0;j<3;j++)r.push(a[i*3]*b[j]+a[i*3+1]*b[3+j]+a[i*3+2]*b[6+j]);return r};
function inv(m){const[a,b,c,d,e,f,g,h,i]=m,A=e*i-f*h,B=f*g-d*i,C=d*h-e*g,D=a*A+b*B+c*C;return[A,c*h-b*i,b*f-c*e,B,a*i-c*g,c*d-a*f,C,b*g-a*h,a*e-b*d].map(v=>v/D)}
function norm(P){let x=0,y=0,s=0;P.forEach(p=>{x+=p[0];y+=p[1]});x/=P.length;y/=P.length;P.forEach(p=>s+=Math.hypot(p[0]-x,p[1]-y));s=1.414*P.length/(s||1);return[s,0,-s*x,0,s,-s*y,0,0,1]}
function homog(S,D){const a=norm(S),b=norm(D),R=[],r=[];S.forEach((p,k)=>{const[x,y]=ap(a,...p),[u,v]=ap(b,...D[k]);R.push([x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]);r.push(u,v)});const h=lsq(R,r);return h&&mul(inv(b),mul([...h,1],a))}
function robust(S,D,tol){let H=homog(S,D),idx=S.map((_,i)=>i);for(let k=0;k<5&&H;k++){const e=S.map((p,i)=>{const q=ap(H,...p);return Math.hypot(q[0]-D[i][0],q[1]-D[i][1])});const m=[...e].sort((a,b)=>a-b)[e.length>>1];const t=Math.max(tol,3*m);const n=idx.filter(i=>e[i]<t);if(n.length<6)break;H=homog(n.map(i=>S[i]),n.map(i=>D[i]));if(k==4)return{H,n}}return{H,n:idx}}
// ---------- Bild ----------
function grau(rgba,w,h){const g=new Float32Array(w*h);for(let i=0;i<g.length;i++)g[i]=.3*rgba[i*4]+.59*rgba[i*4+1]+.11*rgba[i*4+2];return g}
function box(g,w,h,r){const o=new Float32Array(w*h),t=new Float32Array(w*h),n=2*r+1;for(let y=0;y<h;y++){let s=0;for(let x=-r;x<=r;x++)s+=g[y*w+Math.min(w-1,Math.max(0,x))];for(let x=0;x<w;x++){t[y*w+x]=s/n;s+=g[y*w+Math.min(w-1,x+r+1)]-g[y*w+Math.max(0,x-r)]}}for(let x=0;x<w;x++){let s=0;for(let y=-r;y<=r;y++)s+=t[Math.min(h-1,Math.max(0,y))*w+x];for(let y=0;y<h;y++){o[y*w+x]=s/n;s+=t[Math.min(h-1,y+r+1)*w+x]-t[Math.max(0,y-r)*w+x]}}return o}
const bil=(g,w,h,x,y)=>{if(x<0||y<0||x>=w-1||y>=h-1)return NaN;const i=x|0,j=y|0,a=x-i,b=y-j,k=j*w+i;return(g[k]*(1-a)+g[k+1]*a)*(1-b)+(g[k+w]*(1-a)+g[k+w+1]*a)*b};
// dunkle Linien, unabhängig von der Beleuchtung: 0..1
function linien(g,w,h){const m=box(g,w,h,Math.round(w/150)),f=box(g,w,h,1),o=new Float32Array(w*h);for(let i=0;i<o.length;i++)o[i]=Math.min(.35,Math.max(0,1-f[i]/(m[i]+8)));return o}
// ---------- Eckmarken (ArUco 4x4, Nr. 0-3) ----------
const CODE=[0xB532,0x0F9A,0x332D,0x9946];
const ORT=[[3,217],[163,217],[3,17],[163,17]];
function marken(g,w,h){const m=box(g,w,h,Math.round(w/18)),B=new Uint8Array(w*h),L=new Int32Array(w*h),out={};for(let i=0;i<B.length;i++)B[i]=g[i]<m[i]*.72?1:0;let id=0;const st=[];
for(let s=0;s<B.length;s++){if(!B[s]||L[s])continue;id++;L[s]=id;st.push(s);let c=0,x0=w,x1=0,y0=h,y1=0;const ex=[[1e9],[-1e9],[1e9],[-1e9]],e2=[[1e9],[-1e9],[1e9],[-1e9]];
while(st.length){const k=st.pop(),x=k%w,y=k/w|0;c++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;const a=x+y,b=x-y;if(a<ex[0][0])ex[0]=[a,x,y];if(a>ex[1][0])ex[1]=[a,x,y];if(b<ex[2][0])ex[2]=[b,x,y];if(b>ex[3][0])ex[3]=[b,x,y];if(x<e2[0][0])e2[0]=[x,x,y];if(x>e2[1][0])e2[1]=[x,x,y];if(y<e2[2][0])e2[2]=[y,x,y];if(y>e2[3][0])e2[3]=[y,x,y];
if(x>0&&B[k-1]&&!L[k-1]){L[k-1]=id;st.push(k-1)}if(x<w-1&&B[k+1]&&!L[k+1]){L[k+1]=id;st.push(k+1)}if(y>0&&B[k-w]&&!L[k-w]){L[k-w]=id;st.push(k-w)}if(y<h-1&&B[k+w]&&!L[k+w]){L[k+w]=id;st.push(k+w)}}
const bw=x1-x0,bh=y1-y0;if(bw<w/45||bh<w/45||bw>w/4||bh>w/4||bw/bh>1.6||bh/bw>1.6||c<bw*bh*.2)continue;
for(const q of[[ex[0],ex[3],ex[1],ex[2]],[e2[2],e2[1],e2[3],e2[0]]]){const Q=q.map(p=>[p[1],p[2]]),H=homog([[0,0],[6,0],[6,6],[0,6]],Q);if(!H)continue;const v=[];for(let r=0;r<6;r++)for(let k=0;k<6;k++){const[x,y]=ap(H,k+.5,r+.5);v.push(bil(g,w,h,x,y))}if(v.some(isNaN))continue;const lo=Math.min(...v),hi=Math.max(...v),t=(lo+hi)/2;if(hi-lo<40)continue;let ok=0;const bit=[];for(let r=0;r<6;r++)for(let k=0;k<6;k++){const z=v[r*6+k]>t;if(r%5==0||k%5==0){if(!z)ok++}else bit.push(z?1:0)}if(ok<19)continue;
let bs=bit,E=Q;for(let rot=0;rot<4;rot++){const n=bs.reduce((a,b)=>a*2+b,0);const z=CODE.indexOf(n);if(z>=0)out[z]=E;const nb=[];for(let r=0;r<4;r++)for(let k=0;k<4;k++)nb.push(bs[(3-k)*4+r]);bs=nb;E=[E[3],E[0],E[1],E[2]]}}}
return out}
// ---------- Raster ohne Marken ----------
function saat(D,w,h){ // sucht in Fenstern Richtung und Kästchengröße
const R=Math.round(w*.19),best=[];for(let cy=R;cy<=h-R;cy+=R*.8)for(let cx=R;cx<=w-R;cx+=R*.8){const P=[];for(let y=-R;y<=R;y+=2)for(let x=-R;x<=R;x+=2)if(x*x+y*y<R*R){const v=D[(cy+y|0)*w+(cx+x|0)];if(v>.05)P.push(x,y,v)}
const prof=t=>{const c=Math.cos(t),s=Math.sin(t),a=new Float32Array(2*R+1),n=new Float32Array(2*R+1);for(let i=0;i<P.length;i+=3)a[Math.round(P[i]*c+P[i+1]*s)+R]+=P[i+2];for(let i=0;i<a.length;i++){const d=i-R;a[i]/=Math.sqrt(R*R-d*d)+20}return a};
const sc=t=>{const a=prof(t);let s=0;for(let i=20;i<a.length-20;i++){const d=a[i]-(a[i-3]+a[i+3])/2;if(d>0)s+=d*d*d}return s};
let bt=0,bs=0;for(let k=0;k<90;k++){const t=k*Math.PI/180,s=sc(t)*sc(t+Math.PI/2);if(s>bs){bs=s;bt=t}}
for(const st of[.5,.25])for(const d of[-st,st]){const t=bt+d*Math.PI/180,s=sc(t)*sc(t+Math.PI/2);if(s>bs){bs=s;bt=t}}
const per=t=>{const a=prof(t),b=new Float32Array(a.length);for(let i=4;i<a.length-4;i++){b[i]=Math.max(0,(a[i-1]+a[i]*2+a[i+1])/4-(a[i-4]+a[i+4])/2);b[i]*=b[i]}
let q=[0,0,0];for(let p=w*.03;p<w*.13;p+=.5)for(let o=0;o<p;o+=1){let s=0,n=0,mi=1e9;for(let x=20+((o-20)%p+p)%p;x<a.length-21;x+=p){const i=Math.round(x),v=Math.max(b[i],b[i-1],b[i+1]);s+=Math.min(v,1);mi=Math.min(mi,v);n++}if(n<3)continue;const m=(s/n)*Math.sqrt(n)+mi*2;if(m>q[0])q=[m,p,o-R]}
let tot=0;for(const v of b)tot+=v;return[q[0]/(tot/b.length+1e-6),q[1],q[2]]};
const u=per(bt),v=per(bt+Math.PI/2);if(Math.abs(u[1]/v[1]-1)>.12)continue;best.push({s:Math.min(u[0],v[0])*Math.sqrt(bs),cx,cy,t:bt,u,v})}
best.sort((a,b)=>b.s-a.s);return best}
function kreuz(D,w,h,H,X,Y){ // genaue Lage der Kreuzung X,Y (mm) nahe der Vorhersage
const p=ap(H,X,Y);if(p[0]<8||p[1]<8||p[0]>w-9||p[1]>h-9)return null;const ex=ap(H,X+1,Y),ey=ap(H,X,Y+1),u=[ex[0]-p[0],ex[1]-p[1]],v=[ey[0]-p[0],ey[1]-p[1]];
const fit=(a,b)=>{const st=.08;let pr=[],z=[];for(let k=-14;k<=14;k++){let s=0,n=0;for(let j=-4;j<=4;j+=.25){if(Math.abs(j)<.6)continue;const q=bil(D,w,h,p[0]+a[0]*k*st+b[0]*j,p[1]+a[1]*k*st+b[1]*j);if(!isNaN(q)){s+=q;n++}}pr.push(n>16?s/n:0)}let bi=-1,bv=0;for(let k=2;k<27;k++){const q=pr[k]*2+pr[k-1]+pr[k+1];if(q>bv){bv=q;bi=k}}if(bi<0)return null;const m=[...pr].sort((x,y)=>x-y)[14];const c=pr[bi]-m;if(c<.045)return null;const den=pr[bi-1]-2*pr[bi]+pr[bi+1];const o=den<0?.5*(pr[bi-1]-pr[bi+1])/den:0;return[(bi-14+o)*st,c]};
const a=fit(u,v),b=fit(v,u);if(!a||!b)return null;return[p[0]+u[0]*a[0]+v[0]*b[0],p[1]+u[1]*a[0]+v[1]*b[0],Math.hypot(a[0],b[0])]}
function wachse(D,w,h,H,X0,Y0,blatt){ // von der Mitte nach außen, Vorhersage immer aus den nächsten Nachbarn
const ok=(X,Y)=>!blatt||(X>=0&&X<=180&&Y>=0&&Y<=220);
for(let k=0;k<4;k++){const S=[],Z=[],r=blatt?100:20;for(let X=-r;X<=r;X+=10)for(let Y=-r;Y<=r;Y+=10){if(!ok(X0+X,Y0+Y))continue;const q=kreuz(D,w,h,H,X0+X,Y0+Y);if(q){S.push([X0+X,Y0+Y]);Z.push([q[0],q[1]])}}if(S.length<6)return null;const o=robust(S,Z,3);if(!o||!o.H)return null;H=o.H}
const C=[];for(let X=-250;X<=250;X+=10)for(let Y=-250;Y<=250;Y+=10)if(ok(X0+X,Y0+Y))C.push([X0+X,Y0+Y,X*X+Y*Y]);C.sort((a,b)=>a[2]-b[2]);
const da=new Map();let von=0;
const vor=(X,Y)=>{const N=[];for(const[,p]of da)if(p[0]!==X||p[1]!==Y)N.push([Math.hypot(p[0]-X,p[1]-Y),p]);N.sort((a,b)=>a[0]-b[0]);const L=N.slice(0,12).filter(n=>n[0]<60);if(L.length<6)return null;
// Abweichung von H örtlich als Ebene
const R=L.map(n=>[1,(n[1][0]-X)/10,(n[1][1]-Y)/10]),W=L.map(n=>1/(n[0]*n[0]+50));for(let i=0;i<3;i++){}const f=c=>{const v=L.map(n=>{const q=ap(H,n[1][0],n[1][1]);return n[1][2+c]-q[c]});const A=[...R,[0,.7,0],[0,0,.7]],B=[...v,0,0],ww=[...W,.004,.004];const z=lsq(A,B,ww);return z?z[0]:0};return[f(0),f(1)]};
const mess=(X,Y,d,max)=>{const G=d?mul([1,0,d[0],0,1,d[1],0,0,1],H):H;const q=kreuz(D,w,h,G,X,Y);return q&&q[2]<max?q:null};
for(const[X,Y,r2]of C){const p=ap(H,X,Y);if(!(p[0]>8&&p[1]>8&&p[0]<w-9&&p[1]<h-9))continue;von++;let d=null,m=.7;if(r2>450||blatt){d=vor(X,Y);if(!d){if(blatt)m=1;else continue}}const q=mess(X,Y,d,m);if(q)da.set(X+','+Y,[X,Y,q[0],q[1]])}
for(let k=0;k<2;k++)for(const[key,p]of[...da]){const d=vor(p[0],p[1]);const q=d&&mess(p[0],p[1],d,.35);if(q){p[2]=q[0];p[3]=q[1]}else da.delete(key)}
const P=[...da.values()];if(P.length<8)return null;const S=P.map(p=>[p[0],p[1]]),Z=P.map(p=>[p[2],p[3]]);H=homog(S,Z);const I=inv(H);let e=0;S.forEach((s,i)=>{const q=ap(I,...Z[i]);e+=Math.hypot(q[0]-s[0],q[1]-s[1])**2});return{H,n:P.length,von,fehler:Math.sqrt(e/P.length),punkte:S.map((s,i)=>[s,Z[i]])}}
function raster(g,w,h){const D=linien(g,w,h),M=marken(g,w,h),k=Object.keys(M);
if(k.length>=2){const S=[],Z=[];k.forEach(i=>{const[x,y]=ORT[i];[[0,0],[14,0],[14,-14],[0,-14]].forEach((d,j)=>{S.push([x+d[0],y+d[1]]);Z.push(M[i][j])})});const H=homog(S,Z);const r=wachse(D,w,h,H,90,110,true);if(r&&r.n>=8)return{...r,art:k.length+' Eckmarken',abs:true}}
let B=null;for(const s of saat(D,w,h).slice(0,6)){const c=Math.cos(s.t),n=Math.sin(s.t),q=(s.u[1]+s.v[1])/20;const near=(p,o)=>o-Math.round(o/p)*p;const a=near(s.u[1],s.u[2]),b=near(s.v[1],s.v[2]);const x0=s.cx+a*c-b*n,y0=s.cy+a*n+b*c;const H=[c*q,n*q,x0,n*q,-c*q,y0,0,0,1];const r=wachse(D,w,h,H,0,0);if(r&&(!B||r.n/r.von*Math.sqrt(r.n)>B.n/B.von*Math.sqrt(B.n)))B=r;}
if(!B||B.n<10)return null;
if(k.length==1){const i=+k[0],I=inv(B.H),c=M[i].map(p=>ap(I,...p)),vx=[c[1][0]-c[0][0],c[1][1]-c[0][1]],rot=Math.round(Math.atan2(vx[1],vx[0])/(Math.PI/2));const co=[1,0,-1,0][(rot%4+4)%4],si=[0,1,0,-1][(rot%4+4)%4];const dx=Math.round((c[0][0]-(co*ORT[i][0]-si*ORT[i][1]))/10)*10,dy=Math.round((c[0][1]-(si*ORT[i][0]+co*ORT[i][1]))/10)*10;B.H=mul(B.H,[co,-si,dx,si,co,dy,0,0,1]);const T=inv([co,-si,dx,si,co,dy,0,0,1]);B.punkte=B.punkte.map(([s,z])=>[ap(T,...s),z]);return{...B,art:'1 Eckmarke und Kästchen',abs:true}}
return{...B,art:'Kästchen',abs:false}}
return{raster,marken,grau,linien,box,ap,inv,mul,homog,bil,lsq,solve,robust,saat}})();
if(typeof module!=='undefined')module.exports=Kern;
