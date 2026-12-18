import * as T from './assets/three.module.js'
import {computeDistanceField} from './assets/index.js'
import {fragmentShader} from './assets/shader.js'

// Register the bronze profile to the painter's eye line. Extend the edges
// with city lights while the camera pulls away from the face.
function bronze(city,statue){
 const bg=document.createElement('canvas'),face=document.createElement('canvas')
 bg.width=2560;bg.height=1097;face.width=500;face.height=667
 const c=bg.getContext('2d'),f=face.getContext('2d')
 c.filter='blur(18px) saturate(.52) brightness(.46)'
 c.drawImage(city,-60,-165,2680,2010)
 c.filter='none'
 f.filter='grayscale(.52) brightness(.83) contrast(1.13)'
 f.drawImage(statue,0,0)
 f.globalCompositeOperation='source-atop'
 f.fillStyle='#15386342';f.fillRect(0,0,500,667)
 f.globalCompositeOperation='destination-in'
 for(const [x,y] of [[500,0],[0,667]]){
  const g=f.createLinearGradient(0,0,x,y)
  g.addColorStop(0,'transparent');g.addColorStop(.134,'black')
  g.addColorStop(.81,'black');g.addColorStop(1,'transparent')
  f.fillStyle=g;f.fillRect(0,0,500,667)
 }
 c.drawImage(face,856-286*.81,163-145*.81,405,540)
 return bg
}
export async function makeStatueCamera(worlds,city,statue){
 const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true})
 renderer.setSize(1920,1080)
 const scene=new T.Scene(),cam=new T.Camera()
 function texture(image,color=false){
   const tex=new T.Texture(image)
   if(color)tex.colorSpace=T.SRGBColorSpace
   tex.needsUpdate=true
   return tex
 }
 const maps=worlds.map(([paint,height])=>{
   const smooth=document.createElement('canvas')
   smooth.width=1024;smooth.height=439
   const c=smooth.getContext('2d')
   c.filter='blur(4px)';c.drawImage(height,-5,-2,1034,443)
   return [texture(paint,true),texture(smooth)]
 })
 const field=await computeDistanceField({depth:worlds[0][1],origin:{x:856/2560,y:163/1097},slope:25})
 const dist=new T.DataTexture(field.pixels,field.width,field.height)
 const noise=new T.DataTexture(new Uint8Array(128*128*2),128,128,T.RGFormat)
 let seed=858
 for(let i=0;i<noise.image.data.length;i++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0
   noise.image.data[i]=seed>>>24
 }
 noise.wrapS=noise.wrapT=T.RepeatWrapping
 for(const x of [dist,noise]){x.magFilter=x.minFilter=T.LinearFilter;x.needsUpdate=true}
 const u={uFrom:texture(bronze(city,statue),true),uTo:null,uDist:dist,uNoise:noise,uEdgeColor:new T.Color(0xffad38),
   uFromScale:new T.Vector2(1,1),uToScale:new T.Vector2(1,1),uFieldScale:new T.Vector2(1,1),
   uBounds:new T.Vector2(),uLife:-1,uProgress:0,uAspect:2560/1097,uPush:0,uReduced:false,uDebug:false,
   relief:null,move:new T.Vector4(),head:new T.Vector2(),breath:0,depthStrength:0}
 const uniforms=Object.fromEntries(Object.entries(u).map(([k,value])=>[k,{value}]))
 const vertexShader=`
 varying vec2 vUv;
 uniform sampler2D relief;
 uniform vec4 move;
 uniform vec2 head;
 uniform float breath,depthStrength;
 void main(){
   vUv=uv;
   vec2 world=vec2(uv.x,1.-uv.y)*vec2(2560.,1097.);
   float z=texture2D(relief,uv).r;
   // Keep the head rigid across sharp foreground/background depth steps.
   z=mix(.72,z,smoothstep(103.,225.,distance(world,head)));
   vec2 torso=(world-vec2(812.,275.))/vec2(85.,145.);
   float weight=exp(-dot(torso,torso));
   world+=weight*breath*vec2(1.4*torso.x,-3.3);
   vec2 rel=world-move.xy;
   float parallax=(z-.45)*depthStrength;
   vec2 pt=(rel-vec2(move.w,8.)*parallax)*move.z/(1.-.065*parallax);
   gl_Position=vec4(pt/vec2(960.,-540.),-z*.6,1.);
 }`
 // The close-up calls for a narrower molten rim than the gallery view.
 const liquid=fragmentShader.replace('t - .024','t - .012').replace('delta + .012','delta + .006')
   .replace('.001, .0045, rim','.00045, .0023, rim')
   .replace('.86 * line + .28 * halo','1.65 * line + .39 * halo')
   .replace('uv + flow * .012','uv + flow * .003')
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2,400,182),new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:liquid,side:T.DoubleSide}))
 mesh.frustumCulled=false;scene.add(mesh)
 return function camera(i,{x,y,z,truck=0,t=0,reveal=1,depth=1}){
  uniforms.uTo.value=maps[i][0];uniforms.relief.value=maps[i][1]
  uniforms.head.value.set(...[[830,168],[730,171],[720,166],[650,197]][i])
  uniforms.move.value.set(x,y,z,truck)
  uniforms.uProgress.value=reveal;uniforms.uReduced.value=reveal>=1||reveal<=0
  uniforms.breath.value=i===0?Math.sin(t*2.7)*depth:0
  uniforms.depthStrength.value=depth
  renderer.render(scene,cam)
  return renderer.domElement
 }
}
