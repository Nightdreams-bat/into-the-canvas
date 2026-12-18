import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
export const app=process.env.APP || 'D:/Projects/into-the-canvas'
export const out=process.env.OUT || 'D:/tmp/canvas-film'
export const assets=out+'/assets'
export function stage(){
  fs.mkdirSync(assets,{recursive:true})
  fs.mkdirSync(out+'/stills',{recursive:true})
  const copy=(file,name=path.basename(file))=>fs.copyFileSync(path.resolve(app,file),assets+'/'+name)
  for(const name of ['battle','battle-depth'])copy((process.env.BATTLES || 'C:/Users/darga/orca/workspaces/into-the-canvas/canvas-battles-a')+'/public/leaders/washington/'+name+'.webp')
  for(const name of ['11417.jpg','11417-hd.jpg','11417-depth.png'])copy('public/paintings/'+name)
  for(const face of ['nx','px','ny','py','nz','pz'])copy('public/panorama/11417/'+face+'.webp')
  for(const shot of ['chapter-1','wipe','reality','intro-1440','upload-app'])copy('tests/shots/'+shot+'.png')
  const reveal=process.env.REVEAL || 'C:/Users/darga/orca/workspaces/into-the-canvas/canvas-reveal'
  for(const pct of [0,100])copy(reveal+'/tests/shots/reveal-'+pct+'.png')
  for(const src of ['index','shader','distance.worker'])copy(reveal+'/src/reveal/'+src+'.js')
  for(const font of ['gloock','cinzel','eb-garamond'])for(const style of font==='eb-garamond'?['italic','normal']:['normal'])
    copy('node_modules/@fontsource/'+font+'/files/'+font+'-latin-400-'+style+'.woff2',font+'-'+style+'.woff2')
  for(const module of ['three.module.js','three.core.js'])copy('node_modules/three/build/'+module)
  for(const [name,start,count] of [['paste',38.84,75],['portrait',46.1,94]]){
    execFileSync('ffmpeg',['-y','-loglevel','error','-ss',String(start),'-threads','3','-i',process.env.DEMO||'D:/tmp/canvas-demo/demo.webm','-vf','fps=30','-frames:v',String(count),'-threads','3','-q:v','1','-start_number','0',assets+'/'+name+'%03d.jpg'])
  }
}
if(process.argv.includes('--stage'))stage()
