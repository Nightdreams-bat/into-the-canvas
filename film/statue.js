import {makeStatueCamera} from './statue-camera.js'
document.title='Into the Canvas · Statues come alive'
const {history,photos}=await (await fetch('statue-claims.json')).json()
const q=new URLSearchParams(location.search)
async function load(src){const i=new Image();i.src='assets/'+src;await i.decode();return i}
const worlds=await Promise.all(history.slice(0,4).map(({id})=>Promise.all(['color','depth'].map(k=>load(id+'-'+k+'.webp')))))
const [city,statue]=await Promise.all(photos.map(p=>load(p.file)))
await Promise.all(['Gloock','Cinzel','EB','italic'].map(f=>document.fonts.load(f==='italic'?'italic 100px EB':'100px '+f)))
const camera=await makeStatueCamera(worlds,city,statue)
const wide=document.querySelector('canvas'),tall=document.createElement('canvas')
tall.width=1080;tall.height=1920;window.portrait=tall
if(q.has('vertical')){wide.hidden=true;tall.style.width='min(100vw,56.25vh)';document.body.appendChild(tall)}
const clamp=x=>Math.max(0,Math.min(1,x))
const ease=x=>clamp(x)**2*(3-2*clamp(x))
const ramp=(x,a,b)=>ease((x-a)/(b-a)),out=x=>1-(1-clamp(x))**3
const mix=(a,b,u)=>a+(b-a)*u
const cream='#fff4de',gold='#ffd08a',ink='#080709'
const heads=[[850,168],[752,171],[741,166],[668,197]]
let seed=6638
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const dust=Array.from({length:220},()=>[rand(),rand(),rand()*4,rand()*8])
// Angular fractures radiate from the registered eye. Side branches open
// only after their parent segment has reached the junction.
const fissures=[]
function crack(x,y,angle,n,age,width){
 for(let i=0;i<n;i++){
  const a=angle+(rand()-.5)*1.48,len=2.3+rand()*5.4
  const xx=x+len*Math.cos(a),yy=y+len*Math.sin(a)
  fissures.push({x,y,xx,yy,age:age+i,width:width*(1-.65*i/n)})
  if(i%5===3&&width>.28)crack(xx,yy,a+(rand()>.5?1:-1)*.84,5,age+i+1,width*.45)
  x=xx;y=yy
 }
}
for(const a of [1.73,2.24,2.87,3.54,4.04,4.71])crack(856,163,a,9+Math.floor(rand()*10),rand()*6,.47)
const bg=document.createElement('canvas');bg.width=960;bg.height=540
const bctx=bg.getContext('2d')
bctx.filter='blur(12px) brightness(.53)';bctx.drawImage(city,-60,-96,1080,810)
const logo='dist-two-lovat-47.vercel.app'
function draw(t){
 const b=t/.625
 let plate,focus=960,index=0,f=0,lightX=0,lightY=0,eye
 if(b>=13&&b<28){
   const u=b-13,pan=ramp(u,2.1,14.4),pull=ramp(u,1.8,12.9)
   const z=1/mix(1/(4.55+.45*ramp(u,0,2)),1/1.055,pull)
   const sweep=ramp(u,9.3,15)
   const x=848+(437*pan+262*sweep)/z,y=163+(136+269*pull)/z
   const reveal=.084*ramp(u,0,4.7)+.916*ramp(u,5.05,14.55)
   plate=camera(0,{x,y,z,truck:21*Math.sin(5.5*pan),t,reveal,depth:ramp(u,2.3,6.8)})
   eye={x:960+(856-x)*z,y:540+(163-y)*z,z}
   focus=eye.x+pan*100+66*sweep
 }else if(b>=28){
   index=Math.min(3,Math.floor((b-28)/5))
   f=(b-28-index*5)/5
   const [hx,hy]=heads[index]
   const u=out(f*.74)
   const z=[1.36+.2*u,1.58-.45*u,1.17+.24*u,1.31-.2*u][index]
   const entrance=index===0?0:340*(1-out(f*3.6))
   let x=hx+(490+95*u+entrance)/z,y=hy+299/z
   if(b>=48){const a=ramp(b,48,54);x=1120+450*a;y=490+35*a}
   x=Math.max(1010/z,x);y=Math.max(558/z,y)
   plate=camera(index,{x,y,z,truck:(index%2?-1:1)*(u*84-42),t})
   lightX=960+(hx-x)*z;lightY=540+(hy-y)*z
   focus=b<48?lightX+110+entrance*.25:960
 }
 for(const canvas of [wide,tall]){
 const v=canvas===tall,w=canvas.width,h=canvas.height,m=w/2
 const c=canvas.getContext('2d',{alpha:false})
 function layer(alpha,fn){if(alpha<=0)return;c.save();c.globalAlpha*=clamp(alpha);fn();c.restore()}
 function rect(color,x=0,y=0,width=w,height=h){c.fillStyle=color;c.fillRect(x,y,width,height)}
 function grad(g,colors){colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s));return g}
 function shade(start,end){rect(grad(c.createLinearGradient(0,start,0,end),['#04040a00','#07060988','#06050af7']))}
 function text(s,x,y,size,face='Gloock',color=cream,align='center',fit=w*.9,spacing=0){
  c.save();c.font=face==='i'?'italic '+size+'px EB':size+'px '+face;c.textAlign=align
  c.letterSpacing=spacing+'px';c.fillStyle=color;c.fillText(s,x,y,fit);c.restore()
 }
 function flare(x,y,rx,ry,alpha){
   layer(alpha,()=>{c.translate(x,y);c.scale(rx,ry);c.globalCompositeOperation='lighter'
    rect(grad(c.createRadialGradient(0,0,0,0,0,1),['#fff1c1','#ff912e55','#ff691600']),-1,-1,2,2)})
 }
 function line(x,y,r){
  rect(grad(c.createLinearGradient(x-r,y,x+r,y),['#e7994200',gold,'#e7994200']),x-r,y,r*2,2)
  c.save();c.translate(x,y+1);c.rotate(Math.PI/4);rect(gold,-6,-6,12,12);c.restore()
 }
 function circle(x,y,r,col,l=2,fill=false){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.strokeStyle=col;c.lineWidth=l
  if(fill){c.fillStyle=col;c.fill()}else c.stroke()
 }
 function brackets(x,y,width,height){
  for(const a of [-1,1])for(const d of [-1,1]){
    const xx=x+width*a/2,yy=y+height*d/2
    rect(gold,xx,yy,-36*a,-4*d);rect(gold,xx,yy,-4*a,-36*d)
  }
 }
 rect(ink)
 if(b<13){
  const scan=b>=6,k=b-6
  c.drawImage(bg,(w-h*16/9)/2,0,h*16/9,h)
  rect(grad(c.createLinearGradient(0,0,w,0),['#050509ec','#0d0a09b0','#0a122016']))
  const px=v?540:1390,py=v?666:540,z=(v?1.19:1)*(.78+.18*out(b/1.35)+.01*b)
  layer(1,()=>{
    c.translate(px,py+132*(1-out(b/1.2)));c.rotate(-.07*(1-ramp(b,0,4)));c.scale(z,z)
    function box(rad,col,border){
     c.beginPath();c.roundRect(-241,-468,482,936,rad)
     if(border){c.strokeStyle=col;c.lineWidth=border;c.stroke()}else{c.fillStyle=col;c.fill()}
    }
    c.shadowBlur=52;c.shadowColor='#000d';box(68,ink);c.shadowBlur=0
    box(68,grad(c.createLinearGradient(-250,-340,250,450),['#98846b','#fff7db','#332921','#826e4d','#ead7ab']),6)
    c.beginPath();c.roundRect(-229,-456,458,912,58);c.clip()
    if(!scan){
      const size=2.48+.034*b
      c.drawImage(city,-278*size,-160*size,500*size,375*size)
      brackets(0,-65,370,472)
    }else{
      const size=1.38+.04*k
      c.drawImage(statue,-265*size,-456,500*size,667*size)
      rect('#14254a30',-230,-456,460,912)
      const y=-422+765*ramp(k,0,2)
      if(k<2.1){rect(grad(c.createLinearGradient(0,y-185,0,y),['#ffd17500','#ffbf5b5c']),-230,y-185,460,185)
      rect(gold,-230,y,460,3);flare(0,y,350,28,.76)}
      brackets(24,-209+6*k,221,255)
      if(k>2){circle(31,-193,137+42*ramp(k,2,3),'rgba(255,230,157,'+(1-ramp(k,2,3))+')',3)}
    }
    rect(grad(c.createLinearGradient(0,259,0,456),['#05040900','#050409ed']),-230,260,460,196)
    circle(0,360,47,cream,4);circle(0,360,39,cream,1,true)
    c.beginPath();c.roundRect(-69,-443,138,39,20);c.fillStyle='#080709';c.fill()
    rect('#fff7e2',-73,431,146,5)
  })
  const x=v?540:128,align=v?'center':'left'
  if(!scan){
    const y=v?1490:450
    layer(out((b-.16)/.9),()=>text('Every statue',x,y+40*(1-out(b)),v?128:147,'Gloock',cream,align,955))
    layer(out((b-1.42)/1.1),()=>text('was once a person.',x,y+148,v?114:129,'i',gold,align,964))
  }else{
    const y=v?1400:361
    layer(1-ramp(k,1.55,2),()=>text('Recognizing…',x,y+147,91,'i',gold,align))
    layer(out((k-1.85)/.64),()=>{
     text('George',x,y,v?90:114,'Cinzel',gold,align,960,6)
     text('Washington',x,y+151,v?137:160,'Gloock',cream,align,973)
     line(v?540:561,y+221,440)
    })
    layer(ramp(k,2.35,3.05),()=>{
     text('Recognized on your device.',x,y+322,v?70:78,'EB',cream,align,960)
     text('No photo upload.',x,y+400,v?68:74,'i',gold,align,960)
    })
  }
 }else{
  const scale=v?1920/1080:1,dx=v?Math.min(0,Math.max(w-1920*scale,m-focus*scale)):0
  c.drawImage(plate,dx,0,1920*scale,h)
  if(b<28){
    const k=b-13
    layer(1-ramp(k,4,8),()=>rect(grad(c.createRadialGradient(m,h*.39,h*.08,m,h*.39,h*.59),['#0b070300','#06050643','#030309f5'])))
    if(k<2.1){
     const ex=dx+eye.x*scale,ey=eye.y*scale
     flare(ex,ey,w*.25,6,.68*ramp(k,0,.4)*(1-ramp(k,.55,1.35)))
     layer(ramp(k,.1,.36)*(1-ramp(k,1.04,2.07)),()=>{
      c.translate(ex,ey);c.scale(eye.z*scale,eye.z*scale);c.translate(-856,-163)
      c.shadowColor='#ff882a';c.shadowBlur=8;c.lineCap='round'
      for(const s of fissures){
       const age=k*20-s.age
       if(age<0||age>16)continue
       c.lineWidth=s.width;c.strokeStyle='rgba(255,215,132,'+(1-ramp(age,5,16))+')'
       c.beginPath();c.moveTo(s.x,s.y);c.lineTo(s.xx,s.yy);c.stroke()
      }
     })
    }
    if(k>8){
      layer(ramp(k,8,9.3),()=>{
        shade(h*.65,h);text('An imagined scene',m,h*.899,v?60:55,'Cinzel',cream,'center',w*.88,4)
      })
    }
  }else if(b<48){
    const a=out(f*6)
    const r=h*(.34+.42*out(f*1.6))
    rect(grad(c.createRadialGradient(dx+lightX*scale,lightY*scale,r*.19,dx+lightX*scale,lightY*scale,r),['#0b040000','#08070c1a','#07060a8a']))
    shade(h*.47,h)
    const data=history[index],y=v?1220:730
    const cut=[4,4,5,5][index],words=data.text.split(' ')
    layer(a,()=>{
      text(data.name,m,y+34*(1-a),v?88:100,'Gloock',cream,'center',w*.87)
      line(m,y+46,a*455)
      text(words.slice(0,cut).join(' '),m,y+139,v?82:78,'i',gold)
      text(words.slice(cut).join(' '),m,y+223,v?83:78,'i',gold)
    })
    layer(.91,()=>{rect('#0a090bbe',0,0,w,v?116:84);text('Imagined  ·  '+data.battle,m,v?82:58,v?45:41,'Cinzel',cream,'center',w*.94,3)})
  }else if(b<54){
    rect('#070912ad');shade(h*.29,h)
    const a=out((b-48)/.88),y=v?694:379
    layer(a,()=>{
      text('Legacy',m,y,64,'Cinzel',gold,'center',w*.8,10)
      line(m,y+59,398*a)
      const words=history[4].text.split(' ')
      const cuts=v?[0,4,7,10,12]:[0,6,12]
      for(let j=1;j<cuts.length;j++)text(words.slice(cuts[j-1],cuts[j]).join(' '),m,y+93+j*121+39*(1-a),v?99:112,'i')
    })
  }else{
    rect('#040407d9');shade(h*.2,h)
    const a=out((b-54)/1.1)
    layer(a,()=>{
     line(m,v?485:239,495*a)
     if(v){text('Into the',m,707,157);text('Canvas',m,925,221)}
     else text('Into the Canvas',m,492+62*(1-a),191)
    })
    layer(out((b-54.68)/1.1),()=>text('Statues come alive',m,v?1114:650,v?103:124,'i',gold))
    layer(ramp(b,55.25,56.2),()=>text(logo,m,v?1455:877,v?63:62,'EB',cream,'center',w*.92,2))
  }
 }
 const vignette=grad(c.createRadialGradient(m,h/2,h*.2,m,h/2,Math.hypot(w,h)/2),['#06050600','#07060710','#03030681'])
 rect(vignette)
 for(const [x,y,r,p] of dust){
   const a=.23+.17*Math.sin(t*1.38+p)
   c.fillStyle='rgba(255,212,143,'+a+')'
   c.beginPath();c.arc((x*w+t*7+27*Math.sin(t+p)+w)%w,(y*h+4*h-t*r*14)%h,r*.67,0,Math.PI*2);c.fill()
 }
 const d=Math.min(...[6,13,28,33,38,43,48,54].map(a=>Math.abs(b-a)))
 layer(.78*(1-ramp(d,0,.25)),()=>rect(ink))
 if(d<.46){flare(m,h*.455,w*.75,7,1-ramp(d,0,.42));flare(m,h*.455,w*.57,143,.55*(1-ramp(d,0,.46)))}
 if(b<.6)layer(1-ramp(b,0,.58),()=>rect('#000'))
 }
}
window.seek=draw
draw(+q.get('t')||0);window.ready=true
if(!q.has('t')){
 const start=performance.now()
 function play(){const t=(performance.now()-start)/1000;draw(Math.min(t,37.5));if(t<37.5)requestAnimationFrame(play)}
 requestAnimationFrame(play)
}
