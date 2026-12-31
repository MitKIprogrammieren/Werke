/* Teil 2: Restverzug ausgleichen, entzerren, Teil an verdeckten Kästchen erkennen */
Object.assign(Kern,(()=>{const K=Kern;
const poly=(x,y)=>[1,x,y,x*x,x*y,y*y,x*x*x,x*x*y,x*y*y,y*y*y];
function verzug(r){const I=K.inv(r.H),P=r.punkte;let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;P.forEach(([s])=>{x0=Math.min(x0,s[0]);x1=Math.max(x1,s[0]);y0=Math.min(y0,s[1]);y1=Math.max(y1,s[1])});const cx=(x0+x1)/2,cy=(y0+y1)/2,q=Math.max(x1-x0,y1-y0)/2||1;
const R=[],dx=[],dy=[];P.forEach(([s,z])=>{const m=K.ap(I,...z);R.push(poly((s[0]-cx)/q,(s[1]-cy)/q));dx.push(m[0]-s[0]);dy.push(m[1]-s[1])});
let w=R.map(()=>1),a,b;const n=P.length>=40?10:P.length>=20?6:3,R2=R.map(v=>v.slice(0,n));let e;for(let k=0;k<6;k++){a=K.lsq(R2,dx,w);b=K.lsq(R2,dy,w);e=R2.map((v,i)=>Math.hypot(v.reduce((s,c,j)=>s+c*a[j],0)-dx[i],v.reduce((s,c,j)=>s+c*b[j],0)-dy[i]));const m=Math.max(.04,[...e].sort((p,q)=>p-q)[e.length>>1]);w=e.map(v=>v<4*m?1:0)}
const g=e.filter((_,i)=>w[i]);r.rest=Math.sqrt(g.reduce((s,v)=>s+v*v,0)/g.length);r.bereich=[x0,y0,x1,y1];
r.pos=(X,Y)=>{const v=poly(Math.max(-1.3,Math.min(1.3,(X-cx)/q)),Math.max(-1.3,Math.min(1.3,(Y-cy)/q)));let u=0,t=0;for(let j=0;j<n;j++){u+=a[j]*v[j];t+=b[j]*v[j]}return K.ap(r.H,X+u,Y+t)};return r}
function entzerren(g,rgba,w,h,r,s){const[a,b,c,d]=r.bereich,x0=a-8,y0=b-8,W=Math.round((c-a+16)*s),Hh=Math.round((d-b+16)*s),G=new Float32Array(W*Hh),C=rgba&&new Uint8ClampedArray(W*Hh*4);
// Stützstellen alle 8 Pixel, dazwischen linear
const T=8,nx=Math.ceil(W/T)+1,ny=Math.ceil(Hh/T)+1,Q=new Float32Array(nx*ny*2);for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const p=r.pos(x0+i*T/s,y0+(Hh-j*T)/s);Q[(j*nx+i)*2]=p[0];Q[(j*nx+i)*2+1]=p[1]}
for(let y=0;y<Hh;y++){const j=y/T|0,v=y/T-j;for(let x=0;x<W;x++){const i=x/T|0,u=x/T-i,k=(j*nx+i)*2,l=k+nx*2;const px=(Q[k]*(1-u)+Q[k+2]*u)*(1-v)+(Q[l]*(1-u)+Q[l+2]*u)*v,py=(Q[k+1]*(1-u)+Q[k+3]*u)*(1-v)+(Q[l+1]*(1-u)+Q[l+3]*u)*v,o=y*W+x;const z=K.bil(g,w,h,px,py);G[o]=isNaN(z)?-1:z;if(C){if(isNaN(z)){C[o*4+3]=255;C[o*4]=C[o*4+1]=C[o*4+2]=236}else{const X=px|0,Y=py|0,A=px-X,B=py-Y,e=(Y*w+X)*4;for(let c=0;c<3;c++)C[o*4+c]=(rgba[e+c]*(1-A)+rgba[e+4+c]*A)*(1-B)+(rgba[e+w*4+c]*(1-A)+rgba[e+w*4+4+c]*A)*B;C[o*4+3]=255}}}}
return{G,C,W,H:Hh,s,x0,y0,mm:(x,y)=>[x0+x/s,y0+(Hh-y)/s],px:(X,Y)=>[(X-x0)*s,Hh-(Y-y0)*s]}}
// Papier = dort sieht man die Millimeterlinien
function papier(e){const{G,W,H,s}=e,D=K.linien(G,W,H),sub=2,nx=Math.floor(W/s*sub),ny=Math.floor(H/s*sub),E=new Float32Array(nx*ny).fill(NaN),F=new Float32Array(nx*ny).fill(NaN),V=new Float32Array(nx*ny);
const fx=((-e.x0)%1+1)%1,fy=((-e.y0)%1+1)%1;const m=K.box(G,W,H,Math.round(s*.7));
for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const X=Math.round(i/sub)+fx,cx=(i+.5)/sub,cy=(j+.5)/sub;let a=0,b=0,n=0,ok=1;
for(let q=-1;q<=1;q++){const gx=(Math.round(cx-fx)+fx+q)*s,gy=(Math.round(cy-fy)+fy+q)*s;for(let t=-1.2;t<=1.2;t+=.15){const yy=(cy+t)*s,xx=(cx+t)*s;const S=(x,y)=>{x=Math.round(x);y=H-1-Math.round(y);if(x<0||y<0||x>=W||y>=H||G[y*W+x]<0){ok=0;return 0}return G[y*W+x]};
const l=Math.min(S(gx-1,yy),S(gx,yy),S(gx+1,yy)),z=Math.min(S(gx+s/2-1,yy),S(gx+s/2,yy),S(gx+s/2+1,yy)),l2=Math.min(S(xx,gy-1),S(xx,gy),S(xx,gy+1)),z2=Math.min(S(xx,gy+s/2-1),S(xx,gy+s/2),S(xx,gy+s/2+1));
a+=(z-l)/(z+l+20);b+=(z2-l2)/(z2+l2+20);n++}}
if(ok){E[j*nx+i]=a/n;F[j*nx+i]=b/n;V[j*nx+i]=1}}
return{E,F,V,nx,ny,sub}}
return{verzug,entzerren,papier}})());
