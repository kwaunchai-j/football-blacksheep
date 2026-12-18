/* eslint-disable */
// สร้างชิ้นภาพ (layer) ของกรอบที่ผู้ใช้เลือก 2026-12-19 — storm-lightning.html · golden-ball-silver-cup.html
// ใช้: node build.js <โฟลเดอร์ชั่วคราว> → sheet.html + sheet.json · ถ่ายภาพด้วย Chrome/Edge headless พื้นโปร่งใส แล้ว slice.py ตัดเป็น webp (ดู README.md)
// พิกัดทุกค่าอยู่ในกรอบ 240×240 (ศูนย์กลาง 120,120 · หน้าอวาตาร์รัศมี 64)
const fs = require('fs');
const trophy = (() => {
let sd=99;const R=()=>(sd=(sd*16807)%2147483647)/2147483647;
const P=(r,d,o=120)=>{const a=(d-90)*Math.PI/180;return[o+r*Math.cos(a),o+r*Math.sin(a)]};
const n1=n=>+n.toFixed(1),N=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const C=(r,s,w,x='')=>`<circle cx="120" cy="120" r="${r}" fill="none" stroke="${s}" stroke-width="${w}" ${x}/>`;
const at=(r,d,rot,inner)=>{const[x,y]=P(r,d);return`<g transform="translate(${n1(x)} ${n1(y)}) rotate(${n1(rot)})">${inner}</g>`};
const LG=(id,st,v)=>`<linearGradient id="${id}" x1="0" y1="0" x2="${v=='v'?0:1}" y2="${v=='h'?0:1}">${st.map(([o,c])=>`<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const RG=(id,st,x='')=>`<radialGradient id="${id}" ${x}>${st.map(([o,c,a=1])=>`<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;
const AG='#3E2604',GD='#8A5A0C',GM='#D9A02B',GL='#FFE48A',GH='#FFF9DC', SK='#2B3443',SD='#6D7A8E',SM='#AEB9C9',SL='#E9EEF5';
const gold=[[0,GH],[.18,GL],[.4,GM],[.55,'#A86F12'],[.72,GL],[1,GD]], goldR=[[0,GD],[.3,GM],[.6,GL],[.8,GH],[1,GM]];
const silv=[[0,'#fff'],[.2,SL],[.42,SM],[.56,'#7C899C'],[.74,SL],[1,SD]], silvR=[[0,SD],[.35,SM],[.65,SL],[.85,'#fff'],[1,SM]];
const defs=(u,k,glow)=>`<defs>${LG(u+'m',k=='g'?gold:silv)}${LG(u+'r',k=='g'?goldR:silvR)}${LG(u+'h',k=='g'?[[0,GD],[.2,GM],[.38,GH],[.6,GM],[1,'#6E4508']]:[[0,SD],[.2,SM],[.36,'#fff'],[.62,SM],[1,'#566276']],'h')}${RG(u+'a',[[.5,glow,.55],[.74,glow,.2],[1,glow,0]])}`
 +[['b','#1A3FA8','#4F86FF','#0C1F5C'],['d','#C51F33','#FF5B62','#6E0C1B'],['w','#DDE5F0','#FFFFFF','#93A0B5'],['e','#0F7A43','#2FBF74','#06402A']].map(([i,c,l,d])=>LG(u+i,[[0,d],[.22,l],[.45,c],[.62,d],[.8,l],[1,c]],'v')).join('');
const aura=(u)=>`<g class="o br"><circle cx="120" cy="120" r="122" fill="url(#${u}a)"/></g>`;
const rays=(c,n=20,r1=116,r2=100)=>`<g class="o r3 mv">${N(n,i=>{const d=i*360/n,q=(r,a)=>P(r,a).map(n1).join(',');return`<polygon points="${q(76,d-2.6)} ${q(i%2?r2:r1,d)} ${q(76,d+2.6)}" fill="${c}" opacity="${i%2?.28:.45}"/>`})}</g>`;
const ring=(u,k,face)=>C(75,k=='g'?AG:SK,25)+C(75,`url(#${u}m)`,22.4)+C(84.6,`url(#${u}r)`,2.8)+C(65.6,`url(#${u}r)`,3)+C(82.6,k=='g'?AG:SK,.9,'opacity=".55"')+C(67.8,k=='g'?AG:SK,.9,'opacity=".55"')+(face||'')+C(86,'#fff',.7,'opacity=".55"');
const shine=(l=40)=>{const t=2*Math.PI*75;return`<g class="o r1 mv">${[[15,.16,1.5],[9,.28,1],[3.5,.75,.6]].map(([w,o,k])=>C(75,'#fff',w,`stroke-dasharray="${n1(l*k)} ${n1(t-l*k)}" stroke-dashoffset="${n1(l*k/2)}" opacity="${o}" stroke-linecap="round"`)).join('')}</g>`};
const rel=(d,k,t='')=>`<g transform="${t}"><path transform="translate(.7 .9)" d="${d}" fill="${k=='g'?'#6B4307':'#4A566A'}"/><path d="${d}" fill="${k=='g'?GL:'#F6F9FC'}"/></g>`;
const leaf=(s,k,rot)=>rel(`M0,0Q${3.4*s},${-4*s} 0,${-10*s}Q${-3.4*s},${-4*s} 0,0Z`,k,`rotate(${rot})`);
const sprig=(a,b,n,k,s=1)=>N(n,i=>{const d=a+(b-a)*i/(n-1),dir=b>a?1:-1;return at(75,d,d+dir*90,leaf(s,k,-38)+leaf(s,k,38))});
const starP=(r,q=.42)=>'M'+Array.from({length:10},(_,i)=>P(i%2?r*q:r,i*36,0).map(n1).join(',')).join('L')+'Z';
const pent=r=>'M'+Array.from({length:5},(_,i)=>P(r,i*72,0).map(n1).join(',')).join('L')+'Z';
const ball=(r,k)=>`<circle r="${r}" fill="${k=='g'?GL:'#F4F7FB'}" stroke="${k=='g'?AG:SK}" stroke-width="1"/><path d="${pent(r*.36)}" fill="${k=='g'?GD:SD}"/>`+N(5,i=>{const a=P(r*.36,i*72,0),b=P(r*.72,i*72,0),c=P(r*.95,i*72-24,0),e=P(r*.95,i*72+24,0);return`<path d="M${a.map(n1)}L${b.map(n1)}M${c.map(n1)}L${b.map(n1)}L${e.map(n1)}" fill="none" stroke="${k=='g'?GD:SD}" stroke-width="${n1(r*.11)}"/>`});
const tw=(x,y,s,d,c='#fff')=>`<g class="mv" transform="translate(${x} ${y})"><path class="tw" style="animation-delay:${d}s" fill="${c}" d="M0,${-s}Q${s*.12},${-s*.12} ${s},0Q${s*.12},${s*.12} 0,${s}Q${-s*.12},${s*.12} ${-s},0Q${-s*.12},${-s*.12} 0,${-s}Z"/></g>`;
const conf=(cs,n=14)=>{sd=4242;return N(n,i=>{const d=i*360/n+R()*14,[x,y]=P(98+R()*20,d);return`<g class="mv" transform="translate(${n1(x)} ${n1(y)}) rotate(${Math.round(R()*90)})"><g class="cf" style="animation-delay:${n1(-R()*4)}s"><path d="M-2.4,-3.4Q1,-1 -1,3.4L2.4,3.4Q4,-1 1.4,-3.4Z" fill="${cs[i%cs.length]}"/></g></g>`})};
const tail=(w,l,f,cls,dl,rot)=>`<g transform="rotate(${rot})"><g class="${cls}" style="animation-delay:${dl}s"><path d="M${-w},0C${-w-5},${l*.32} ${-w+6},${l*.66} ${-w-1},${l}L${0},${l-w*.9}L${w-1},${l}C${w+6},${l*.66} ${w-5},${l*.32} ${w},0Z" fill="url(#${f})" stroke="#0A1322" stroke-opacity=".55" stroke-width="1" stroke-linejoin="round"/></g></g>`;
const mir=s=>s+`<g transform="translate(240 0) scale(-1 1)">${s}</g>`;
const tube=(d,u,k,w)=>`<g fill="none" stroke-linecap="round"><path d="${d}" stroke="${k=='g'?AG:SK}" stroke-width="${w+2.6}"/><path d="${d}" stroke="url(#${u}h)" stroke-width="${w}"/><path d="${d}" stroke="#fff" stroke-width="${w*.2}" opacity=".85"/></g>`;


const strip=x=>x.replace(/ class="[^"]*"/g,'').replace(/ style="[^"]*"/g,'');
const groups=(str,n)=>{const g=str.match(/<g class="mv".*?<\/g><\/g>/gs);return Array.from({length:n},(_,k)=>g.filter((_,i)=>i%n===k).join(''))};
const spark=c=>`<path transform="translate(120 120)" fill="${c}" d="M0,-12Q1.400,-1.400 12,0Q1.400,1.400 0,12Q-1.400,1.400 -12,0Q-1.400,-1.400 0,-12Z"/>`;
const common=(u,rc,cs,n,sc)=>{const c=groups(conf(cs,n),3);return{aura:aura(u),rays:rays(...rc),shine:shine(),conf0:c[0],conf1:c[1],conf2:c[2],spark:spark(sc)}};
function ball3(u){
 const orb=()=>`<g><circle r="24" fill="${AG}"/><circle r="22.600" fill="url(#${u}o)"/></g>`;
 const pil=`<g transform="translate(33 78) rotate(-15)"><path d="M-21,9C-20,34 -9,42 -9,62C-9,74 -15,82 -17,92L17,92C15,82 9,74 9,62C9,42 20,34 21,9C13,25 -13,25 -21,9Z" fill="url(#${u}h)" stroke="${AG}" stroke-width="1.800" stroke-linejoin="round"/>
 ${['M-17,24C-4,36 10,44 8,64','M-9,42C0,56 8,62 10,78','M2,24C10,32 14,30 17,22','M-9,62C-3,74 5,80 8,91'].map(d=>`<path d="${d}" transform="translate(1.200 1)" fill="none" stroke="#6B4307" stroke-width="2.400" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${GH}" stroke-width="1.500" stroke-linecap="round"/>`).join('')}
 ${[[92,19,'h'],[98,20,'e'],[105,21,'h'],[111,22,'e'],[118,23.5,'h']].map(([y,w,f])=>`<rect x="${-w}" y="${y-1}" width="${w*2}" height="7.500" rx="2" fill="url(#${u}${f=='h'?'h':'E'})" stroke="${AG}" stroke-width="1.100"/>`).join('')}${orb()}</g>`;
 
 const wing=`<g transform="translate(106 42)"><g class="fw">${[[0,34,0],[-11,31,1],[-22,27,2],[-33,22,3]].map(([a,l])=>`<path transform="rotate(${a})" d="M2,4C${-l*.4},6 ${-l*.85},-1 ${-l},-12C${-l*.6},-9 ${-l*.2},-8 2,-4Z" fill="url(#${u}m)" stroke="${AG}" stroke-width="1.100" stroke-linejoin="round"/>`).reverse().join('')}</g></g>`;
 const face=C(75,AG,15.5)+C(75,`url(#${u}E)`,13.5)+sprig(-170,-142,3,'g',.95)+sprig(170,142,3,'g',.95)+[-26,26].map(d=>at(75,d,d,rel(starP(6.5),'g'))).join('');
 
 const d=defs(u,'g','#FFC23A')+LG(u+'E',[[0,'#34C77B'],[.35,'#0F7A43'],[.65,'#064A2C'],[1,'#1FA563']])+RG(u+'o',[[0,GH],[.35,GL],[.75,GM],[1,GD]],'cx=".36" cy=".3" r=".8"')+RG(u+'s',[[.55,'#3E2604',0],[1,'#3E2604',.75]],'cx=".42" cy=".38" r=".68"')+`<clipPath id="${u}c"><circle r="22.600"/></clipPath></defs>`;
 const shade=`<g transform="translate(33 78) rotate(-15)"><circle r="22.600" fill="url(#${u}s)"/><ellipse cx="-7.500" cy="-10" rx="7" ry="4.200" transform="rotate(-35 -7.500 -10)" fill="#fff" opacity=".7"/></g>`;
 const star=`<g transform="translate(120 40)"><circle r="18" fill="url(#${u}a)"/><path d="${starP(22)}" fill="url(#${u}m)" stroke="${AG}" stroke-width="2" stroke-linejoin="round"/><path d="${starP(13)}" fill="${GH}" opacity=".75"/></g>`;
 const band=`<g transform="translate(120 120)">${N(4,k=>`<g transform="translate(${-72+k*48} 0)"><g transform="translate(0 -8) rotate(180)"><path d="${pent(7.5)}" fill="${GD}"/></g><g transform="translate(24 8)"><path d="${pent(7.5)}" fill="${GD}"/></g><path d="M0,-.5L0,5L17,6M0,5L-17,6M24,.5L24,-5L7,-6M24,-5L41,-6M4.400,-14L8,-24M-4.400,-14L-8,-24M28.400,14L32,24M19.600,14L16,24" fill="none" stroke="${GD}" stroke-width="1.600" stroke-linecap="round"/></g>`)}</g>`;
 return{defs:d,layers:{...common(u,['#7BE3A4',20,114,98],['#FFE48A','#2FBF74','#FFF9DC'],14,GH),back:ring(u,'g',face),wingL:wing,front:star+mir(pil)+at(75,180,0,rel(starP(8.5),'g')),band,shade:mir(shade)},
 still:L=>L.aura+L.rays+L.back+mir(L.wingL)+L.front+[[33,-15],[207,15]].map(([x,r])=>`<g transform="translate(${x} 78) rotate(${r})"><g clip-path="url(#${u}c)"><g transform="translate(-120 -120)">${band}</g></g></g>`).join('')+L.shade};
}
function cup4(u){
 const top=`<path d="M85,22C88,34 100,36 101,50L96,62L144,62L139,50C140,36 152,34 155,22Z" fill="url(#${u}h)" stroke="${SK}" stroke-width="1.800" stroke-linejoin="round"/><path d="M99,44Q120,50 141,44" fill="none" stroke="${SK}" stroke-width="1.200" opacity=".6"/><path d="M92,31Q120,40 148,31" fill="none" stroke="#fff" stroke-width="1.400" opacity=".7"/><rect x="80" y="13" width="80" height="10" rx="4" fill="url(#${u}h)" stroke="${SK}" stroke-width="1.600"/><ellipse cx="120" cy="13" rx="39" ry="6.500" fill="${SK}"/><ellipse cx="120" cy="13" rx="36.500" ry="5" fill="#FFE9A0"/><ellipse class="eye" cx="120" cy="13" rx="28" ry="3.600" fill="#fff"/>`;
 const foot=`<path d="M100,190L140,190Q139,204 150,214L90,214Q101,204 100,190Z" fill="url(#${u}h)" stroke="${SK}" stroke-width="1.800" stroke-linejoin="round"/><rect x="82" y="213" width="76" height="8" rx="2.500" fill="url(#${u}h)" stroke="${SK}" stroke-width="1.500"/><rect x="74" y="220" width="92" height="11" rx="3" fill="url(#${u}h)" stroke="${SK}" stroke-width="1.600"/>`;
 const hand=tube('M98,40C74,30 52,40 52,60C52,72 58,78 64,76',u,'s',7.5)+[[76,36],[60,44],[53,57]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="5" fill="url(#${u}m)" stroke="${SK}" stroke-width="1.200"/>`).join('');
 const face=sprig(-172,-128,4,'s')+sprig(172,128,4,'s')+sprig(-112,-58,5,'s')+sprig(112,58,5,'s')+at(75,-120,0,rel(starP(6),'s'))+at(75,120,0,rel(starP(6),'s'));
 const rib=(x,a,b,s)=>`<g transform="translate(${x} 122)">${tail(7.5,74,u+a,'sw','-.3',s*20)}${tail(7.5,80,u+'w','sw','-1.100',s*6)}${tail(7.500,72,u+b,'sw','-1.900',s*-8)}<circle r="11" fill="${SK}"/><circle r="9.600" fill="url(#${u}r)"/><path d="${starP(7)}" fill="${SK}"/><path d="${starP(6)}" fill="#fff"/></g>`;
 
 sd=777;const spray=N(14,i=>{const a=-46+i*92/13+(R()-.5)*6;return`<g class="mv" transform="translate(120 12) rotate(${n1(a)})"><g class="sy" style="animation-delay:${n1(-R()*2.4)}s"><path d="${i%3?`M0,-4L1.300,0L0,4L-1.300,0Z`:starP(4)}" fill="${['#FFF3B8','#fff','#8FC1FF','#FF8A92'][i%4]}"/></g></g>`});
 
 const d=defs(u,'s','#7FA8FF')+RG(u+'L',[[0,'#FFEFA8',.75],[1,'#FFD45C',0]])+'</defs>';
 const t=(x,f,l,r)=>`<g transform="translate(${x} 122)">${tail(7.5,l,u+f,'','0',r)}</g>`;
 const med=x=>`<g transform="translate(${x} 122)"><circle r="11" fill="${SK}"/><circle r="9.600" fill="url(#${u}r)"/><path d="${starP(7)}" fill="${SK}"/><path d="${starP(6)}" fill="#fff"/></g>`;
 const sp=groups(spray,3).map(x=>x.replace(/<g class="sy"[^>]*>/g,'<g transform="translate(0 -40)">'));
 return{defs:d,layers:{...common(u,['#C5D8FF'],['#4F86FF','#FFFFFF','#FF5B62'],12,'#fff'),glow:`<ellipse cx="120" cy="2" rx="52" ry="34" fill="url(#${u}L)"/>`,back:mir(hand)+foot+ring(u,'s',face),
  tailL1:t(38,'b',74,20),tailL2:t(38,'w',80,6),tailL3:t(38,'b',72,-8),tailR1:t(202,'d',74,-20),tailR2:t(202,'w',80,-6),tailR3:t(202,'d',72,8),
  front:top+med(38)+med(202)+`<g transform="translate(120 198)">${ball(11,'s')}</g>`,spray0:sp[0],spray1:sp[1],spray2:sp[2]},
 still:L=>L.aura+L.rays+L.glow+L.back+L.tailL1+L.tailL2+L.tailL3+L.tailR1+L.tailR2+L.tailR3+L.front};
}
return{trophy_golden_ball:ball3('gb'),trophy_silver_cup:cup4('sc')};
})();
const storm = (() => {
let sd=7;const R=()=>(sd=(sd*16807)%2147483647)/2147483647,seed=n=>{sd=n};
const P=(r,d)=>{const a=(d-90)*Math.PI/180;return[120+r*Math.cos(a),120+r*Math.sin(a)]},f=p=>p.map(n=>n.toFixed(1)).join(','),J=a=>a.map(f).join(' ');
const N=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const C=(r,s,w,x='')=>`<circle cx="120" cy="120" r="${r}" fill="none" stroke="${s}" stroke-width="${w}" ${x}/>`;
const CY='#39C6FF',VI='#A24BFF';
const line=(p,c,w=1)=>`<g fill="none" stroke-linejoin="round" stroke-linecap="round"><polyline points="${p}" stroke="${c}" stroke-width="${9*w}" opacity=".14"/><polyline points="${p}" stroke="${c}" stroke-width="${5*w}" opacity=".35"/><polyline points="${p}" stroke="${c}" stroke-width="${2.6*w}"/><polyline points="${p}" stroke="#fff" stroke-width="${1.1*w}"/></g>`;
const zig=(a0,a1,r0,amp,n)=>{const o=[];let g=R()>.5?1:-1;for(let i=0;i<=n;i++){const t=i/n,e=.3+Math.sin(Math.PI*t),m=a0+(a1-a0)*(t+(i&&i<n?(R()-.5)*.45/n:0)),r=r0+g*amp*e*(.25+R()*.75);o.push(P(r,m));if(i&&i<n&&R()>.45)o.push(P(r-g*amp*(.5+R()*.5),m-(a1-a0)*.28/n));if(R()>.25)g=-g}return o};
const arcs=()=>N(8,i=>{const m=i*45+(i%2?22:0),c=i%2?VI:CY;return N(3,v=>{const w=30+R()*14,m0=[0,90,180,270][i%4]+(i>3?(i%2?24:-24):0);const z=zig(m0-w,m0+w,i>3?86:75,i>3?9:8,6+Math.floor(R()*3));const k=z[2+Math.floor(R()*4)],d=Math.atan2(k[1]-120,k[0]-120)*180/Math.PI+90,rr=Math.hypot(k[0]-120,k[1]-120);const tw=[k,P(rr+7,d+3),P(rr+10,d-2),P(rr+18+R()*6,d+4)];return`<g class="a v${v}" style="animation-delay:${(-v*.45-i*.17).toFixed(2)}s">${line(J(z),c)}${i>3?line(J(tw),c,.6):''}</g>`})});
const shard=(rot,s,u)=>`<g transform="rotate(${rot}) scale(${s})"><path d="M-2,20L6.6,-9L2.4,-9.6L4.5,-52L-7.4,-8L-2.8,-7.6Z" fill="url(#${u}s)" stroke="#7C5BFF" stroke-width="1.3" stroke-linejoin="round"/><path d="M-1,12L3.4,-7.4L.4,-8.2L2.8,-38L-4.4,-9.6L-.9,-9Z" fill="#fff" opacity=".85"/></g>`;
const spike=(rot,l,w,u)=>`<path transform="rotate(${rot})" d="M${-w},2L0,${-l}L${w},2L0,8Z" fill="url(#${u}s)" stroke="#7C5BFF" stroke-width=".9" stroke-linejoin="round"/>`;
const burst=(d,i,u)=>{const[x,y]=P(78,d),dl=`animation-delay:${[0,-3.86,-3.92,-3.8][i]}s`;return`<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${d})"><g class="b" style="${dl}"><circle r="30" fill="url(#${u}g)"/>${spike(-66,29,2.2,u)}${spike(63,26,2.1,u)}${spike(-36,35,2.7,u)}${spike(33,32,2.6,u)}${spike(118,17,3,u)}${spike(-120,18,3,u)}${shard(0,1,u)}<g class="hot mv" style="${dl}"><circle r="30" fill="url(#${u}h)"/></g></g>${N(4,k=>`<g class="mv" transform="rotate(${[-48,-17,20,50][k]})"><rect class="sp" style="animation-delay:${(-k*.53-i*.31).toFixed(2)}s" x="-1" y="-26" width="2" height="${4+k%2*3}" rx="1" fill="${k%2?'#8FE7FF':'#D9B3FF'}"/></g>`)}</g>`};
const surge=(r,c,w,l,cl)=>{const t=2*Math.PI*r;return`<g class="o ${cl} mv">${[[w*2.4,.25],[w,.9]].map(([k,o])=>C(r,c,k,`stroke-dasharray="${l} ${t/2-l}" stroke-linecap="round" opacity="${o}"`)).join('')}${C(r,'#fff',w*.45,`stroke-dasharray="${l*.7} ${t/2-l*.7}" stroke-linecap="round"`)}</g>`};

const u='st';seed(4211);
const defs=`<defs><linearGradient id="${u}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C9A6FF"/><stop offset=".55" stop-color="#F3ECFF"/><stop offset="1" stop-color="#7FD8FF"/></linearGradient><linearGradient id="${u}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B25BFF"/><stop offset=".35" stop-color="#4FC8FF"/><stop offset=".65" stop-color="#5A7BFF"/><stop offset="1" stop-color="#C45BFF"/></linearGradient><radialGradient id="${u}g"><stop offset="0" stop-color="#B678FF" stop-opacity=".75"/><stop offset="1" stop-color="#7A3DFF" stop-opacity="0"/></radialGradient><radialGradient id="${u}h"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#EBD9FF" stop-opacity=".75"/><stop offset="1" stop-color="#B678FF" stop-opacity="0"/></radialGradient><radialGradient id="${u}a"><stop offset=".5" stop-color="#6A5BFF" stop-opacity=".6"/><stop offset=".72" stop-color="#4A7BFF" stop-opacity=".25"/><stop offset="1" stop-color="#4A7BFF" stop-opacity="0"/></radialGradient></defs>`;
const groupsOf=arcs().split('<g class="a ').slice(1).map(x=>'<g class="a '+x); // ลำดับ i(0-7) × v(0-2)
const arc=(v,p)=>groupsOf.filter((_,k)=>k%3===v&&Math.floor(k/3)%2===p).join('');
const all=[45,135,225,315].map((d,i)=>burst(d,i,u));
const clean=b=>b.replace(/<g class="hot mv".*?<\/g>/s,'').replace(/<g class="mv" transform="rotate\([^)]*\)"><rect.*?<\/g>/gs,'');
const sparks=k=>[45,135,225,315].map((d,i)=>{const[x,y]=P(78,d);return`<g transform="translate(${x} ${y}) rotate(${d})">${[-48,-17,20,50].map((a,j)=>(i+j)%2===k?`<g transform="rotate(${a})"><rect x="-1" y="-46" width="2" height="${5+j%2*3}" rx="1" fill="${j%2?'#8FE7FF':'#D9B3FF'}"/></g>`:'').join('')}</g>`}).join('');
const layers={aura:`<circle cx="120" cy="120" r="116" fill="url(#${u}a)"/>`,wave:`${C(84,CY,3)}${C(84,'#fff',1)}`,back:`${C(73,'#16204A',18)}${C(73,`url(#${u}r)`,16,'opacity=".42"')}${C(81.5,`url(#${u}r)`,2.2)}${C(76.5,'#CFE6FF',1,'opacity=".7"')}${C(71,`url(#${u}r)`,3.4,'opacity=".85"')}${C(65.2,'#DDF3FF',1.8)}<g class="o r3">${C(73.8,'#fff',1.4,'stroke-dasharray="26 50 8 70" opacity=".55"')}</g>`,surge1:surge(73,VI,4,46,'r1'),surge2:surge(79,CY,2.6,34,'r2'),
 arc00:arc(0,0),arc01:arc(0,1),arc10:arc(1,0),arc11:arc(1,1),arc20:arc(2,0),arc21:arc(2,1),
 burst1:clean(all[0]),burst2:clean(all[1]),burst3:clean(all[2]),burst4:clean(all[3]),hot:`<circle cx="120" cy="120" r="30" fill="url(#${u}h)"/>`,sparks0:sparks(0),sparks1:sparks(1)};
return{aura_storm:{defs,layers,still:L=>L.aura+L.back+L.arc00+L.arc01+L.burst1+L.burst2+L.burst3+L.burst4}};
})();
const PAD=40, CELL=320, COLS=8, cells=[];
for(const [code,f] of Object.entries({...storm,...trophy})){
  cells.push([code,'still',f.defs,f.still(f.layers)]);
  for(const [k,v] of Object.entries(f.layers)) cells.push([code,k,f.defs,v]);
}
const rows=Math.ceil(cells.length/COLS);
// id ของ gradient ซ้ำกันข้าม svg ได้ เพราะนิยามเหมือนกันทุกตัวในกรอบเดียวกัน
const html=`<!DOCTYPE html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}svg{position:absolute;overflow:hidden}</style>${cells.map(([c,k,d,v],i)=>`<svg style="left:${i%COLS*CELL}px;top:${Math.floor(i/COLS)*CELL}px" width="${CELL}" height="${CELL}" viewBox="${-PAD} ${-PAD} ${CELL} ${CELL}">${d}${v}</svg>`).join('')}`;
const out=process.argv[2];
fs.writeFileSync(out+'/sheet.html',html);
fs.writeFileSync(out+'/sheet.json',JSON.stringify({pad:PAD,cell:CELL,cols:COLS,rows,cells:cells.map(c=>c.slice(0,2))}));
console.log(cells.length,'cells',COLS*CELL+'x'+rows*CELL);
