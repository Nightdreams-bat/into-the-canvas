import fs from 'node:fs'
import assert from 'node:assert/strict'
import {spawnSync,execFileSync} from 'node:child_process'
import {out} from './stage.mjs'
const read=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8')
const claims=JSON.parse(read('claims.json'))
const script=read('timeline.js')
const byId=Object.fromEntries(claims.map(c=>[c.id,c]))
for(const id of ['chapter','quote','attribution','links','report','fps','viewport','depth','credit'])assert(byId[id],id)
for(const entry of claims){
 const {id,source,field,screen,equals,contains}=entry
 assert(source&&field&&screen,id)
 const raw=read('../'+source)
 const json=source.endsWith('.json')?JSON.parse(raw):null
 const value=json?field.split('.').reduce((data,k)=>data[k],json):
   source.endsWith('.md')?raw.split('## '+field)[1]?.split('\n## ')[0]:raw
 assert(value!=null,id)
 if(equals!==undefined)assert.equal(value,equals,id)
 if(contains)for(const term of [contains].flat())assert(value.includes(term),term)
 if(entry.test)assert(value.some(c=>c.name===entry.test&&c.pass),id)
 if(id==='deployment')assert.equal(script.split(screen).length-1,2)
 if(id==='quote'){
   assert.equal(value.replaceAll('’',"'"),screen)
   assert(json.differences[0].sources[0].verified)
   for(const phrase of ["pass'd the River","on Christmass night","with allmost","infinite difficulty"])assert(script.includes(phrase))
 }
 if(id==='report'){
   assert.equal(value,json[entry.denominator])
   assert.equal(value,json.differences.flatMap(d=>d.sources).filter(s=>s.verified&&s.quoteFound).length)
   assert(script.includes('Math.round(a*8)'))
 }
 if(id==='links')assert(json.checks[3].pass)
 if(id==='fps'){
   assert.equal(Math.round(1000/value)+' fps',screen)
   assert(json.checks[5].pass)
   assert(script.includes('Math.round(h*60)'))
 }
}
console.log('Verified claims:',claims.length)
if(!process.argv.includes('--claims')){
 const reports=[]
 for(const suffix of ['-small','','-vertical']){
   const vertical=suffix==='-vertical'
   const file=out+'/into-the-canvas-film'+suffix+'.mp4'
   const {streams,format}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file]))
   if(suffix==='-small')assert(+format.size<50_000_000,'Upload exceeds size limit')
   const v=streams.find(s=>s.codec_type==='video')
   assert.equal(v.width,vertical?1080:1920)
   assert.equal(v.height,vertical?1920:1080)
   assert.equal(v.codec_name,'h264')
   assert.equal(v.pix_fmt,'yuv420p')
   assert.equal(v.avg_frame_rate,'30/1')
   assert.equal(+v.nb_frames,1350)
   assert(streams.some(s=>s.codec_name==='aac'))
   assert(+format.duration>=44&&+format.duration<=46)
   const result=spawnSync('ffmpeg',['-hide_banner','-nostats','-threads','3','-i',file,'-an','-vf','blackdetect=d=0.3:pix_th=0.05','-f','null','-'],{encoding:'utf8'})
   assert.equal(result.status,0,result.stderr)
   const black=[...result.stderr.matchAll(/black_start:([.\d]+) black_end:([.\d]+)/g)].map(m=>m.slice(1).map(Number))
   assert(black.every(([start,stop])=>start>=0&&stop<=.5),JSON.stringify(black))
   reports.push({file,bytes:+format.size,duration:+format.duration,width:v.width,height:v.height,frames:+v.nb_frames,fps:v.avg_frame_rate,codec:v.codec_name,pixel_format:v.pix_fmt,black})
   console.log(reports.at(-1))
   if(!suffix){
     fs.mkdirSync(out+'/transition-stills',{recursive:true})
     for(const [i,t] of [4.67,10.75,39.65].entries())execFileSync('ffmpeg',['-loglevel','error','-y','-threads','2','-ss',String(t),'-i',file,'-frames:v','1','-threads','2',out+'/transition-stills/launch-0'+(i+1)+'.png'])
     const picks=[1.9,5.7,9.1,18.9,22.9,29.9,37.4,39.55,44.3]
     fs.mkdirSync(out+'/stills',{recursive:true})
     for(const [i,t] of picks.entries())execFileSync('ffmpeg',['-loglevel','error','-y','-threads','2','-ss',String(t),'-i',file,'-frames:v','1','-threads','2',out+'/stills/0'+(i+1)+'.png'])
     execFileSync('ffmpeg',['-loglevel','error','-y','-start_number','1','-i',out+'/stills/%02d.png','-vf','scale=480:270,tile=3x3:padding=3:color=black','-frames:v','1','-q:v','2',out+'/contact-sheet.jpg'])
   }
 }
 fs.writeFileSync(out+'/verification.json',JSON.stringify(reports,null,2))
 fs.copyFileSync(new URL('claims.json',import.meta.url),out+'/claims.json')
}
