import fs from 'node:fs'
import {execFileSync,spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {check} from './statue-stage.mjs'
import {out} from './stage.mjs'
const claims=check()
const folder=out+'/statue-stills'
const outputs=[]
const run=(args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args])
if(!process.argv.includes('--claims')){
 for(const vertical of [false,true]){
   const file='statue-film'+(vertical?'-vertical':'')+'.mp4'
   const src=out+'/'+file
   const {streams,format}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',src]))
   const v=streams.find(s=>s.codec_type==='video')
   assert.equal(v.width,vertical?1080:1920)
   assert.equal(v.height,vertical?1920:1080)
   assert.equal(v.codec_name,'h264')
   assert.equal(v.pix_fmt,'yuv420p')
   assert.equal(v.avg_frame_rate,'30/1')
   assert.equal(+v.nb_frames,1125)
   assert(streams.some(s=>s.codec_name==='aac'))
   assert.equal(+format.duration,37.5)
   assert(+format.size<50_000_000)
   const result=spawnSync('ffmpeg',['-hide_banner','-nostats','-threads','3','-i',src,'-an','-vf','blackdetect=d=0.3:pix_th=0.05','-f','null','-'],{encoding:'utf8'})
   assert.equal(result.status,0,result.stderr)
   const black=[...result.stderr.matchAll(/black_start:([.\d]+) black_end:([.\d]+)/g)].map(m=>m.slice(1).map(Number))
   assert.equal(black.length,0,JSON.stringify(black))
   outputs.push({file,bytes:+format.size,duration:+format.duration,width:v.width,height:v.height,frames:+v.nb_frames,fps:v.avg_frame_rate,codec:v.codec_name,pixel_format:v.pix_fmt,black})
   console.log(outputs.at(-1))
   if(vertical)continue
   fs.mkdirSync(out+'/transition-stills',{recursive:true})
   for(const [i,t] of [9.47,11.8,13.3].entries())run(['-threads','2','-ss',String(t),'-i',src,'-frames:v','1','-threads','2',out+'/transition-stills/statue-0'+(i+1)+'.png'])
   const picks=[2.6,6.6,9.87,12.72,24.95,36.1]
   fs.mkdirSync(folder,{recursive:true})
   for(const [i,t] of picks.entries())run(['-threads','2','-ss',String(t),'-i',src,'-frames:v','1','-threads','2',folder+'/0'+(i+1)+'.png'])
   run(['-start_number','1','-i',folder+'/%02d.png','-vf','scale=480:270,tile=3x2:padding=3:color=black','-frames:v','1','-q:v','2',out+'/statue-contact-sheet.jpg'])
 }
 claims.verification={verbatimLines:claims.history.length,blackdetect:'d=0.3:pix_th=0.05',outputs}
 const ledger=new URL('statue-claims.json',import.meta.url)
 fs.writeFileSync(ledger,JSON.stringify(claims,null,2)+'\n')
 fs.copyFileSync(ledger,out+'/statue-claims.json')
}
