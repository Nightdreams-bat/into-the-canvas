import * as T from './assets/three.module.js'
import {computeDistanceField} from './assets/index.js'
// Eye positions in the four 2560 x 1097 battle plates, in ledger order.
export const heads=[[918,201],[610,181],[648,190],[637,169]]
const [eyeX,eyeY]=heads[0]
export const bronzeScale=1.84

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
 c.translate(eyeX,eyeY)
 c.rotate(.24)
 c.drawImage(face,-286*bronzeScale,-145*bronzeScale,500*bronzeScale,667*bronzeScale)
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
 const field=await computeDistanceField({depth:worlds[0][1],origin:{x:eyeX/2560,y:eyeY/1097},slope:25})
 const dist=new T.DataTexture(field.pixels,field.width,field.height)
 dist.magFilter=dist.minFilter=T.LinearFilter
 dist.needsUpdate=true
 const u={uFrom:texture(bronze(city,statue),true),uTo:null,uDist:dist,uProgress:0,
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
   z=mix(.72,z,smoothstep(185.,365.,distance(world,head)));
   vec2 torso=(world-head-vec2(-20.,112.))/vec2(85.,145.);
   float weight=exp(-dot(torso,torso));
   world+=weight*breath*vec2(1.4*torso.x,-3.3);
   vec2 rel=world-move.xy;
   float parallax=(z-.45)*depthStrength;
   vec2 pt=(rel-vec2(move.w,8.)*parallax)*move.z/(1.-.065*parallax);
   gl_Position=vec4(pt/vec2(960.,-540.),-z*.6,1.);
 }`
 // Depth determines when a region changes exposure. A broad feather
 // dissolves the two photographs without drawing the boundary.
 const liquid=`
 varying vec2 vUv;
 uniform sampler2D uFrom,uTo,uDist;
 uniform float uProgress;
 void main(){
   vec3 color=texture2D(uTo,vUv).rgb;
   if(uProgress<1.){
     vec2 packedDist=texture2D(uDist,vec2(vUv.x,1.-vUv.y)).rg;
     float d=dot(packedDist,vec2(256.,1.)/257.);
     float edge=.045+.115*smoothstep(.04,.38,uProgress);
     float phase=uProgress+edge*(smoothstep(.75,1.,uProgress)-1.+smoothstep(0.,.05,uProgress));
     float alpha=smoothstep(d-edge,d+edge,phase);
     // Keep the entire face in sync as the bronze yields to the live portrait.
     float eyeDistance=length((vUv-vec2(.358594,.816773))*vec2(2560.,1097.));
     float face=1.-smoothstep(102.,255.,eyeDistance);
     alpha=mix(alpha,smoothstep(.011,.051,uProgress),face);
     color=mix(texture2D(uFrom,vUv).rgb,color,alpha);
   }
   gl_FragColor=vec4(color,1.);
   #include <colorspace_fragment>
 }`
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2,400,182),new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:liquid,side:T.DoubleSide}))
 mesh.frustumCulled=false;scene.add(mesh)
 return function camera(i,{x,y,z,truck=0,t=0,reveal=1,depth=1}){
  uniforms.uTo.value=maps[i][0];uniforms.relief.value=maps[i][1]
  uniforms.head.value.set(heads[i][0]-22,heads[i][1])
  uniforms.move.value.set(x,y,z,truck)
  uniforms.uProgress.value=reveal
  uniforms.breath.value=i===0?Math.sin(t*2.7)*depth:0
  uniforms.depthStrength.value=depth
  renderer.render(scene,cam)
  return renderer.domElement
 }
}
