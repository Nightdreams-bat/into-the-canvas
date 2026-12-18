import {makeCamera} from './camera.js'
const canvas=document.querySelector('canvas'), c=canvas.getContext('2d',{alpha:false})
const q=new URLSearchParams(location.search), W=1920,H=1080,B=.625
const names={hd:'11417-hd.jpg',depth:'11417-depth.png',night:'reality.png',chapter:'chapter-1.png',wipe:'wipe.png',
 intro:'intro-1440.png',lo:'11417.jpg',upload:'upload-app.png',battle:'battle.webp',trenton:'battle-depth.webp'}
for(const f of ['nx','px','ny','py','nz','pz'])names[f]=f+'.webp'
for(const n of [0,100])names[n]='reveal-'+n+'.png'
async function load(src){
 const img=new Image()
 img.src='assets/'+src
 await img.decode()
 return img
}
const img={}
await Promise.all([...Object.entries(names).map(async ([k,s])=>img[k]=await load(s)),
 ...['100px Gloock','56px Cinzel','italic 100px EB','100px EB'].map(font=>document.fonts.load(font))])
const camera=await makeCamera(img)
const vertical=q.has('vertical')||q.has('both')
const portrait=document.createElement('canvas')
portrait.width=1080;portrait.height=1920
const v=portrait.getContext('2d',{alpha:false})
window.portrait=portrait
if(q.has('vertical')){
 canvas.style.display='none'
 portrait.style.width='min(100vw,56.25vh)'
 document.body.appendChild(portrait)
}
const clamp=x=>Math.min(1,Math.max(x,0))
const smooth=x=>clamp(x)**2*(3-2*clamp(x))
const ramp=(t,a,b)=>smooth((t-a)/(b-a))
const out=x=>1-(1-clamp(x))**3
const cream='#fff4df',gold='#ffd38b',dark='#090808'
let time=0
function layer(a,draw){
 if(a<=0)return
 c.save();c.globalAlpha*=clamp(a);draw();c.restore()
}
function rect(color,x=0,y=0,w=W,h=H){
 c.fillStyle=color;c.fillRect(x,y,w,h)
}
function grad(g,colors){
 colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v))
 return g
}
function shade(y=480){
 rect(grad(c.createLinearGradient(0,y,0,1080),['#08060500','#08060599','#080605fb']))
}
function veil(x1,x2){
 rect(grad(c.createLinearGradient(x1,0,x2,0),['#090705fb','#0a0806bb','#0a080600']))
}
function glint(x,y,w,h,strength=1){
 layer(strength,()=>{
  c.translate(x,y);c.scale(w,h);c.globalCompositeOperation='lighter'
  rect(grad(c.createRadialGradient(0,0,0,0,0,1),['#ffbf6f','#ce6a2539','#8d451100']),-1,-1,2,2)
 })
}
function text(s,x,y,size,face='Gloock',color=cream,align='center',space=0,fit=1740){
 c.save();c.translate(x,y)
 c.font=(face==='i'?'italic '+size+'px EB':size+'px '+face)
 c.textAlign=align;c.letterSpacing=space+'px'
 if(color==='leaf'){
  const pos=(time*.44)%1
  const g=c.createLinearGradient(-1150+pos*1700,-size,-470+pos*1700,0)
  color=grad(g,['#ebba76','#ffdd98','#fffce0','#ffda91','#ebba76'])
 }
 c.fillStyle=color;c.fillText(s,0,0,fit);c.restore()
}
function rule(x,y,len){
 rect(grad(c.createLinearGradient(x-len,y,x+len,y),['#d49c4300',gold,'#d49c4300']),x-len,y,len*2,2)
 c.save();c.translate(x,y+1);c.rotate(Math.PI/4);rect(gold,-6,-6,12,12);c.restore()
}
function crop(image,cx,cy,scale,x=960,y=540){
 c.drawImage(image,x-cx*scale,y-cy*scale,image.width*scale,image.height*scale)
}
function night(z){
 crop(img.night,414,372,2.52*z)
}
function caption(s,t,size=118,y=935){
 const a=out(t/.6)
 layer(a,()=>{rule(960,y-size-34,360*a);text(s,960,y+42*(1-a),size)})
}
// Fixed pseudo-random stream, so the dust follows the same paths on a seek.
let seed=917
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const motes=Array.from({length:132},()=>[rand()*2000,rand()*1150,rand()*2.5+.55,rand()*7])
const grain=document.createElement('canvas')
grain.width=grain.height=300
const g=grain.getContext('2d'),noise=g.createImageData(300,300)
for(let i=0;i<noise.data.length;i+=4){
 noise.data[i]=noise.data[i+1]=noise.data[i+2]=rand()*255
 noise.data[i+3]=255
}
g.putImageData(noise,0,0)
const pattern=c.createPattern(grain,'repeat')
function finish(t,b){
 const vignette=grad(c.createRadialGradient(960,520,325,960,520,1180),['#09060600','#09060612','#05030394'])
 rect(vignette)
 if(b<24||b>=32&&b<42||b>=67)for(const [x,y,r,p] of motes){
   c.fillStyle='rgba(255,209,128,'+(.2+.17*Math.sin(t*1.6+p))+')'
   c.beginPath();c.arc((x+t*8+23*Math.sin(p+t*.56))%2000-40,(y+3450-t*11*r)%1150-35,r,0,Math.PI*2);c.fill()
 }
 const d=Math.min(...[5,11,24,32,38,42,53,62,65,67].map(n=>Math.abs(n-b)))*B
 layer(.73*(1-smooth(d/.18)),()=>rect('#030201'))
 if(d<.32){
  glint(1050,498,1150,6,.86*(1-smooth(d/.24)))
  glint(1050,498,720,92,.42*(1-smooth(d/.32)))
 }
 layer(.032,()=>{const f=Math.round(t*30);c.translate(-f*83%300,-f*137%300);rect(pattern,0,0,2220,1380)})
 layer(1-ramp(t,.04,.43),()=>rect('#000'))
}
function hook(b){
 const zoom=4.5-.25*b
 camera.paint(c,{zoom,x:.416-380/1937/zoom,y:.354+104/1135/zoom,truck:-38+15*b,radius:20+out(b/2)*510+35*b})
 plate(1340)
 veil(340,1180)
 layer(out((b-.42)/.92),()=>text('Every painting',117,480+48*(1-out((b-.42)/.92)),128,'Gloock',cream,'left'))
 layer(out((b-1.42)/.98),()=>text('is a story.',120,656+48*(1-out((b-1.42)/.98)),175,'i','leaf','left'))
}
function dawn(b){
 const z=1.13-.017*b
 crop(img.hd,968,567,z)
 const x=1920*(1-ramp(b,1.35,3.55))
 if(x<1920)layer(1,()=>{
  c.beginPath();c.rect(x,0,1920,1080);c.clip();night(z)
 })
 if(x>0&&x<1920){glint(x,520,48,1000,.56);rect(gold,x,0,2,1080)}
 plate(835)
 shade(410)
 layer(out(b/.7),()=>text('This dawn',b<2?960:960-275*ramp(b,2,3.2),916,135))
 layer(ramp(b,2.4,3.35),()=>text('is wrong.',1300,916,157,'i','leaf'))
}
function title(b){
 const a=out(b/2.5),leave=ramp(b,4.35,5.15),p=ramp(b,4.85,8)
 const zoom=1.10+.014*b+p*1.508
 camera.paint(c,{zoom,x:.5-.068*p,y:.5-.098*p,truck:75-21.375*b,rise:a*(1-leave),gleam:b/4.5-.17})
 plate(960,.56+p*1.22)
 layer(a*(1-leave),()=>{
  rect(grad(c.createLinearGradient(0,0,0,230),['#100c09c0','#100c0900']))
  text('Into the Canvas',960,112,59,'Cinzel',cream,'center',7)
 })
 layer(ramp(b,5.15,5.8)*(1-ramp(b,7.58,8)),()=>{
   shade(465);text('Test the painting against history.',960,936,112,'i')
 })
}
function boat(b){
 const u=b/5
 camera.paint(c,{zoom:2.72-.88*u,x:.432+.22*u,y:.402+.19*u,truck:-96+210*u})
 plate(955)
 shade(595)
 caption('Light one figure.',b*B)
}
function chapter(b){
 const slide=ramp(b,3.2,4.4)
 const z=1.235+.062*b
 crop(img.chapter,720+12*b,450,z)
 layer(slide,()=>crop(img.wipe,720+12*b,450,z))
 plate(1020,.875)
 if(b>4){
  layer(ramp(b,4,5.1),()=>{shade(605);caption('Read the record.',(b-4)*B,108,983)})
 }
}
function quote(b){
 layer(.58,()=>night(1.09+b*.022))
 rect('#0410216b')
 plate(960)
 const first=b<3,k=b%3,e=out(k/.64)
 layer(e*(1-ramp(k,2.76,3)),()=>{
  text(first?"“pass'd the River":'with allmost',960,465+32*(1-e),149,'i')
  text(first?'on Christmass night':'infinite difficulty”',960,639+32*(1-e),149,'i','leaf')
  if(!first){rule(960,733,415);text('Henry Knox, 1776',960,842,60,'Cinzel',cream,'center',5)}
 })
}
function proof(b){
 layer(.25,()=>crop(img.hd,955,515,1.15+b*.027))
 veil(0,1550)
 plate(960)
 const a=out(b/.95),h=out((b-.35)/1.12)
 layer(a,()=>{
   text(Math.round(a*8)+'/8',520,570,244,'Gloock','leaf')
   text('links verified',520,706,73,'EB')
 })
 rect(grad(c.createLinearGradient(0,180,0,910),['#cb9e4400',gold,'#cb9e4400']),960,180,2,730)
 layer(h,()=>{
   text(Math.round(h*60)+' fps',1400,570,199,'Gloock','leaf')
   text('1280×720 median',1400,706,73,'EB')
 })
}
function look(b){
 camera.turn(c,b/11)
 plate(960)
 shade(656)
 if(b<4)layer(1-ramp(b,3.3,4),()=>caption('Beyond the frame',b*B,114))
 else layer(1-ramp(b,10,11),()=>caption('Imagined from the record.',(b-4)*B,103))
}
async function clip(name,frame){
 return load(name+String(frame).padStart(3,'0')+'.jpg')
}
async function upload(b){
 if(b<4){
  const f=await clip('paste',Math.min(74,Math.floor(b*B*30)))
  const z=1.13+.89*ramp(b,.55,2.43)+.055*b
  crop(f,960,540,z)
  plate(960,1.77-.92*ramp(b,.55,2.43))
  shade(713)
  layer(out(b/.68),()=>text('Bring your own painting.',960,979,102))
 }else{
  const k=b-4,f=await clip('portrait',Math.min(93,Math.floor(k*B*30)))
  const a=ramp(k,.82,1.95)
  crop(f,960,540,2.24-.89*a+.015*k,960+390*a,540)
  plate(960+390*a,.85+.4*a)
  layer(ramp(k,1.45,2.1),()=>{
   veil(400,987)
   text('3D',420,504,232,'Gloock','leaf')
   text('on your device.',425,645,98,'i')
  })
 }
}
function next(b){
 if(b<3){
  const u=ramp(b,.25,2.75)
  camera.reveal(c,u)
  plate(832)
  shade(499);caption('Next: statues come alive.',b*B,108)
 }else{
  const k=b-3
  camera.paint(c,{battle:true,x:.445-.03*k,y:.48-.05*k,zoom:1.16+.14*k,truck:65-66*k})
  plate(682)
  shade(591);caption('An imagined scene',(b-3)*B,94)
 }
}
function end(b){
 layer(.25,()=>crop(img.hd,933,520,1.23+.01*b))
 rect(grad(c.createLinearGradient(0,0,0,1080),['#100d0b38','#090606b0','#070504fc']))
 plate(960)
 const a=out((b-1.82)/.86)
 layer(out(b/.5)*(1-ramp(b,1.52,1.82)),()=>{
   rule(960,410,460);text('Built with Codex · GPT-6.2 Astra',960,606,88,'EB',cream,'center',1)
 })
 layer(a,()=>{
   rule(960,343,490*a)
   text('Into the Canvas',960,593+55*(1-a),191,'Gloock','leaf')
   text('dist-two-lovat-47.vercel.app',960,777,56,'EB',gold,'center',3)
 })
}
// Capture the same camera pass before landscape typography. Compose the
// portrait edition separately rather than trimming text at the sides.
function plate(cx,z=1.779){
 if(!vertical)return
 v.fillStyle=dark;v.fillRect(0,0,1080,1920)
 const x=Math.min(0,Math.max(1080-1920*z,540-cx*z))
 const y=(1920-1080*z)*.43
 v.drawImage(canvas,x,y,1920*z,1080*z)
 if(z<1.77){
  v.fillStyle=grad(v.createLinearGradient(0,y-1,0,y+1080*z+1),[dark,'#08080600','#08080600','#08080600','#08080600',dark])
  v.fillRect(0,0,1080,1920)
 }
 v.fillStyle=grad(v.createLinearGradient(0,850,0,1810),['#08070600','#08060588','#090603fa'])
 v.fillRect(0,850,1080,1070)
}
function verticalType(b){
 function write(s,y,size,face='Gloock',color=cream){
  v.font=face==='i'?'italic '+size+'px EB':size+'px '+face
  v.textAlign='center';v.fillStyle=color;v.fillText(s,540,y,944)
 }
 function line(y){
  v.fillStyle=grad(v.createLinearGradient(220,0,860,0),['#ffd68100',gold,'#ffd68100'])
  v.fillRect(220,y,640,2)
 }
 function pair(k,l1,l2){
  const a=out(k/.9)
  v.globalAlpha=a
  line(1220);write(l1,1380+60*(1-a),118)
  const h=out((k-.4)/.86)
  v.globalAlpha=h;write(l2,1520+55*(1-h),137,'i',gold)
  v.globalAlpha=1
 }
 if(b<5)pair(b-.45,'Every painting','is a story.')
 else if(b<11){
   write('This dawn',1380,127)
   v.globalAlpha=ramp(b,7.4,8.35);write('is wrong.',1545,167,'i',gold)
 }else if(b<19){
   if(b<16.15){v.globalAlpha=out((b-11)/1.1)*(1-ramp(b,15.25,16.15));write('Into the Canvas',480,74,'Cinzel',gold);line(553)}
   else pair(b-16.15,'Test the painting','against history.')
 }else if(b<24)pair(b-19,'Light one','figure.')
 else if(b<32)pair(b-24,'Read the','record.')
 else if(b<38){
   const k=(b-32)%3
   v.globalAlpha=out(k/.64)*(1-ramp(k,2.77,3))
   write(b<35?"“pass'd the River":'with allmost',833,128,'i')
   write(b<35?'on Christmass night':'infinite difficulty”',987,123,'i',gold)
   if(b>=35){line(1100);write('Henry Knox, 1776',1210,63,'Cinzel')}
 }else if(b<42){
   const a=out((b-38)/.95),h=out((b-38.35)/1.12)
   v.globalAlpha=a
   write(Math.round(a*8)+'/8',699,223,'Gloock',gold);write('links verified',810,84,'EB')
   line(937)
   v.globalAlpha=h
   write(Math.round(h*60)+' fps',1205,191,'Gloock',gold);write('1280×720 median',1324,82,'EB')
 }else if(b<46)pair(b-42,'Beyond','the frame')
 else if(b<53)pair(b-46,'Imagined from','the record.')
 else if(b<57)pair(b-53,'Bring your','own painting.')
 else if(b<62)pair(b-57.94,'3D','on your device.')
 else if(b<65)pair(b-62,'Next: statues','come alive.')
 else if(b<67)pair(b-65,'An imagined','scene')
 else{
   const a=out((b-68.82)/.86)
   v.globalAlpha=out((b-67)/.5)*(1-ramp(b,68.52,68.82))
   line(737);write('Built with Codex',920,95,'EB');write('GPT-6.2 Astra',1050,98,'EB',gold)
   v.globalAlpha=a;line(582)
   write('Into the',804+50*(1-a),160);write('Canvas',1018+50*(1-a),220,'Gloock',gold)
   write('dist-two-lovat-47.vercel.app',1280,56,'EB',gold)
 }
 v.globalAlpha=1
 const d=Math.min(...[5,11,24,32,38,42,53,62,65,67].map(n=>Math.abs(n-b)))*B
 v.fillStyle='rgba(0,0,0,'+Math.max(1-ramp(time,.04,.43),.73*(1-smooth(d/.18)))+')'
 v.fillRect(0,0,1080,1920)
 if(d<.19){v.globalAlpha=1-smooth(d/.19);line(902);v.globalAlpha=1}
}
async function draw(t){
 time=t
 const b=t/B
 rect(dark)
 if(b<5)hook(b)
 else if(b<11)dawn(b-5)
 else if(b<19)title(b-11)
 else if(b<24)boat(b-19)
 else if(b<32)chapter(b-24)
 else if(b<38)quote(b-32)
 else if(b<42)proof(b-38)
 else if(b<53)look(b-42)
 else if(b<62)await upload(b-53)
 else if(b<67)next(b-62)
 else end(b-67)
 finish(t,b)
 if(vertical)verticalType(b)
}
window.seek=draw
await draw(+q.get('t')||0)
window.ready=true
if(!q.has('t')){
 const start=performance.now()
 async function play(){const t=(performance.now()-start)/1000; await draw(Math.min(t,45));if(t<45)requestAnimationFrame(play)}
 requestAnimationFrame(play)
}
