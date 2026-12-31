/* läuft im Hintergrund, damit die Seite bedienbar bleibt */
onmessage=ev=>{const{rgba,w,h}=ev.data;try{const g=Kern.grau(rgba,w,h);postMessage({stand:'Suche Eckmarken und Kästchen'});const R=Kern.raster(g,w,h);if(!R)return postMessage({fehler:'raster'});const r=Kern.verzug(R);
postMessage({stand:'Rechne das Foto gerade'});const[a,b,c,d]=r.bereich,s=Math.min(10,Math.sqrt(6e6/((c-a+16)*(d-b+16))));const e=Kern.entzerren(g,rgba,w,h,r,s);postMessage({stand:'Suche das Teil'});const t=Kern.auto(e,Kern.papier(e),r);
const m=Kern.ap(r.H,(a+c)/2,(b+d)/2),n=Kern.ap(r.H,(a+c)/2+1,(b+d)/2);
postMessage({fertig:{G:e.G,C:e.C,W:e.W,H:e.H,s:e.s,x0:e.x0,y0:e.y0,masse:t.masse,artTeil:t.art,rest:r.rest,n:r.n,art:r.art,pxmm:Math.hypot(n[0]-m[0],n[1]-m[1])}},[e.G.buffer,e.C.buffer])}catch(x){postMessage({fehler:String(x)})}};
