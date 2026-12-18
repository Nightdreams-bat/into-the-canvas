import {app,out,assets} from './stage.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'

const sibling=fileURLToPath(new URL('../../',import.meta.url))
const project=(name)=>process.env[name.toUpperCase().replaceAll('-','_')]||path.join(sibling,'canvas-'+name)
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const ledger=new URL('statue-claims.json',import.meta.url)
export function evidence(copy=false){
 const history=[],photos=[],worlds=[]
 const stage=(src,file=path.basename(src))=>{if(copy)fs.copyFileSync(src,path.join(assets,file))}
 if(copy)fs.mkdirSync(assets,{recursive:true})
 for(const f of ['three.module.js','three.core.js'])stage(app+'/node_modules/three/build/'+f)
 for(const name of ['gloock','cinzel','eb-garamond'])for(const variant of name==='eb-garamond'?['italic','normal']:['normal'])
  stage(app+'/node_modules/@fontsource/'+name+'/files/'+name+'-latin-400-'+variant+'.woff2',name+'-'+variant+'.woff2')
 for(const src of ['index','shader','distance.worker'])stage(project('reveal')+'/src/reveal/'+src+'.js')
 const refs=project('statue')+'/public/leaders/washington/refs/'
 for(const file of ['reference-201087972.jpg','reference-15826042.jpg']){
  const {title,author,license,licenseUrl,source}=read(refs+'LICENSES.json').find(p=>p.file===file)
  photos.push({file,title,author,license,licenseUrl,source,changes:'Cropped, color graded and animated for the film.'})
  stage(refs+file)
 }
 for(const [id,branch,chapter,beat] of [['washington','a',0,0],['prince-eugene','a',2,0],['joan-of-arc','b',3,0],['napoleon','b',1,0]]){
  const dir='public/leaders/'+id+'/',root=project('battles-'+branch)+'/'+dir
  const leader=read(root+'leader.json'),line=leader.chapters[chapter]
  const source={branch:'Night/canvas-battles-'+branch,file:dir+'leader.json',id,name:leader.name,battle:leader.battle.name}
  assert(line.beats[beat]&&line.data_source.startsWith('https://'))
  history.push({...source,field:'chapters.'+chapter+'.beats.'+beat,text:line.beats[beat],url:line.data_source})
  const files=[]
  for(const [type,src] of [['color',leader.battle.image],['depth',leader.battle.depth]]){
    const target=id+'-'+type+'.webp'
    stage(root+src,target)
    const data=fs.readFileSync(path.join(assets,target))
    if(copy)assert(data.equals(fs.readFileSync(root+src)),id+' '+type+' changed during staging')
    files.push({file:dir+src,sha256:createHash('sha256').update(data).digest('hex')})
  }
  worlds.push({id,branch:source.branch,files})
  if(id==='napoleon'){
   const legacy=leader.legacy.find(l=>l.id==='memorial')
   assert(legacy.verified&&legacy.sources.length)
   history.push({...source,field:'legacy.'+leader.legacy.indexOf(legacy)+'.text',text:legacy.text,url:legacy.sources[0].url})
  }
 }
 return {history,photos,worlds,recognition:{branch:'Night/canvas-statue',source:'src/statue/worker.js',detail:'Browser inference via WASM after model download. Camera and scan graphics illustrate recognition. The Paris and Boston photos depict different Washington monuments.'},imagery:'Battle scenes are imagined interpretations. See imagery_note in each leader.json.'}
}
if(process.argv.includes('--statue-stage')){
 const claims=evidence(true)
 fs.writeFileSync(ledger,JSON.stringify(claims,null,2)+'\n')
 fs.copyFileSync(ledger,out+'/statue-claims.json')
}
export function check(){
 const {verification,...claims}=read(ledger)
 assert.deepEqual(claims,evidence())
 console.log('Verbatim history and legacy lines:',claims.history.map(c=>c.text))
 return claims
}
