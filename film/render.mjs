import {app,out,assets} from './stage.mjs'
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const here=fileURLToPath(new URL('.',import.meta.url))
const {chromium}=createRequire(app+'/package.json')('playwright')
const statue=process.argv.includes('--statue'),rough=statue&&process.argv.includes('--rough')
const fps=rough?4:30,base=statue?'statue-film'+(rough?'-rough':''):'into-the-canvas-film'
const server=createServer((req,res)=>{
 let name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html'
 if(!/^(assets\/)?[a-zA-Z0-9._-]+$/.test(name)){res.writeHead(404).end();return}
 const file=name.startsWith('assets/')?path.join(assets,path.basename(name)):path.join(here,name)
 if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}
 res.setHeader('content-type',({'.js':'text/javascript','.html':'text/html','.woff2':'font/woff2','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png'})[path.extname(file)]||'application/octet-stream')
 fs.createReadStream(file).pipe(res)
})
const serve=process.argv.includes('--serve')
server.listen(serve?8337:0,'127.0.0.1')
await once(server,'listening')
const host='http://127.0.0.1:'+server.address().port
console.log(host)
if(!serve){
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']})
 try{
 const page=await browser.newPage({viewport:{width:1920,height:1080}})
 page.on('pageerror',console.error)
 page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
 await page.goto(host+'/?t=0&both'+(statue?'&statue':''))
 await page.waitForFunction(()=>window.ready,null,{timeout:15000})
 const start=Date.now()
 async function frame(t){
   const data=await page.evaluate(async t=>{
     await window.seek(t)
     return [document.querySelector('canvas'),window.portrait].map(canvas=>canvas.toDataURL('image/jpeg',.965).split(',')[1])
   },t)
   return data.map(d=>Buffer.from(d,'base64'))
 }
 // The first 13 beats contain only the licensed city and bronze views.
 // Cache them separately while revised battle artwork is being prepared.
 const opening=out+'/statue-opening'
 const openingFile=(i,k)=>opening+'/'+i+'-'+k+'.jpg'
 const openingFrames=Math.ceil(13*.625*30)
 if(statue&&process.argv.includes('--prepare-opening')){
  fs.mkdirSync(opening,{recursive:true})
  for(let i=0;i<openingFrames;i++){
    const data=await frame(i/30)
    data.forEach((jpeg,k)=>fs.writeFileSync(openingFile(i,k),jpeg))
  }
 }else if(process.argv.includes('--render')){
  const encoders=(statue?['','-vertical']:['','-vertical','-small']).map(suffix=>spawn('ffmpeg',[
    '-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-c:v','mjpeg','-threads','2','-i','-',
    '-i',out+(statue?'/statue-score.wav':'/score.wav'),'-vf','scale='+(rough?'iw/2:ih/2:':'')+'in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
    '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264','-preset',rough?'veryfast':'fast','-threads','3','-crf','18',
    ...(suffix==='-small'||statue?['-maxrate',statue?'9000k':'7500k','-bufsize','12000k']:[]),
    '-c:a','aac','-b:a','224k','-movflags','+faststart',out+'/'+base+suffix+'.mp4'],{stdio:['pipe','ignore','inherit']}))
  const done=Promise.all(encoders.map(e=>once(e,'exit')))
  for(let i=0;i<(statue?37.5:45)*fps;i++){
    const cached=statue&&!rough&&i<openingFrames&&process.argv.includes('--reuse-opening')
    const data=cached?[0,1].map(k=>fs.readFileSync(openingFile(i,k))):await frame(i/fps)
    await Promise.all(encoders.map(async (enc,k)=>{if(!enc.stdin.write(data[k%2]))await once(enc.stdin,'drain')}))
    if(i%90===0)console.log(i,Date.now()-start)
  }
  encoders.forEach(e=>e.stdin.end())
  if((await done).some(([code])=>code!==0))throw Error('encoding failed')
 }else{
  const times=process.argv.slice(2).filter(s=>!s.startsWith('--')).map(Number)
  for(const t of times)(await frame(t)).forEach((data,k)=>fs.writeFileSync(out+'/test'+(k?'v':'')+t+'.jpg',data))
  console.log(times.length,'frames',Date.now()-start,'ms')
 }
 }finally{await browser.close();server.close()}
}
