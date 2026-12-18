import * as T from './assets/three.module.js'
import {createWorldReveal} from './assets/index.js'

// World units are pixels at the reference plane. Off-axis projection lets
// the camera truck sideways while the depth pivot stays fixed on screen.
export async function makeCamera(images){
 const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true})
 renderer.setSize(1920,1080)
 const canvas=renderer.domElement, scene=new T.Scene(), sky=new T.Scene()
 const reveal=createWorldReveal({THREE:T,renderer,from:images[0],to:images[100],
   depth:images.depth,origin:{x:.416,y:.355},options:{pushIn:.095}})
 await reveal.ready
 const camera=new T.PerspectiveCamera(54,16/9,1,10000)
 function map(image){
   const texture=new T.Texture(image)
   texture.needsUpdate=true
   return texture
 }
 const title=document.createElement('canvas')
 title.width=1920;title.height=560
 const pen=title.getContext('2d')
 pen.font='435px Gloock'
 pen.textAlign='center'
 pen.translate(960,0)
 pen.scale(1740/pen.measureText('DELAWARE').width,1)
 pen.fillStyle='#fff'
 pen.fillText('DELAWARE',0,445)
 const U={art:{value:map(images.hd)},relief:{value:map(images.depth)},letters:{value:map(title)},
   rise:{value:0},gleam:{value:0},light:{value:0},radius:{value:0}}
 const surface=new T.ShaderMaterial({uniforms:U,
  vertexShader:`
    uniform sampler2D relief;
    varying vec2 coord;
    void main(){
      coord=uv;
      float z=texture2D(relief,uv).r;
      vec3 p=position;
      p.z=(z-.4)*140.;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
  fragmentShader:`
    varying vec2 coord;
    uniform sampler2D art,relief,letters;
    uniform float rise,gleam,light,radius;
    void main(){
      vec2 px=vec2(gl_FragCoord.x,1080.-gl_FragCoord.y);
      vec3 c=texture2D(art,coord).rgb;
      float z=texture2D(relief,coord).r;
      if(light>0.) {
        float r=distance(px,vec2(1340.,436.));
        float a=1.-smoothstep(.15*radius,radius,r);
        c*=.052+vec3(1.33,1.19,1.02)*a*(.74+.55*z);
      }
      if(rise>0.){
        vec2 uv=vec2(px.x/1920.,1.-(px.y-59.-(1.-rise)*220.)/560.);
        float ink=texture2D(letters,uv).a*(1.-smoothstep(.055,.25,z));
        float shine=pow(max(0.,1.-abs(uv.x+.06*uv.y-gleam)),14.);
        c*=1.-rise*.46*(1.-smoothstep(300.,760.,px.y));
        c=mix(c,vec3(1.,.88,.62)+vec3(.15,.16,.38)*shine,rise*ink);
      }
      gl_FragColor=vec4(c,1.);
    }`})
 const plane=new T.Mesh(new T.PlaneGeometry(1937,1135,384,224),surface)
 const original=[U.art.value,U.relief.value]
 const trenton=[map(images.battle),map(images.trenton)]
 scene.add(plane)
 for(const [key,x,y] of [['px',0,-1],['nx',0,1],['py',1,0],['ny',-1,0],['pz',0,2],['nz',0,0]]){
   const tex=map(images[key])
   tex.colorSpace=T.SRGBColorSpace
   const mesh=new T.Mesh(new T.PlaneGeometry(2000.1,2000.1),new T.MeshBasicMaterial({map:tex}))
   mesh.rotation.set(x*Math.PI/2,y*Math.PI/2,0)
   mesh.translateZ(-1000)
   sky.add(mesh)
 }
 return {
  reveal(ctx,u){
    reveal.setProgress(u)
    ctx.drawImage(canvas,-192,-50,2304,1296)
  },
  paint(ctx,{zoom=1,x=.5,y=.5,truck=0,rise=0,gleam=0,radius=0,battle=false}={}){
    const width=battle?2649:1937
    plane.scale.x=width/1937
    ;[U.art.value,U.relief.value]=battle?trenton:original
    U.rise.value=rise;U.gleam.value=gleam;U.light.value=radius>0?1:0;U.radius.value=radius
    camera.rotation.set(0,0,0)
    camera.position.set((x-.5)*width+truck,(.5-y)*1135,1800/zoom)
    camera.fov=2*Math.atan(540/1800)*180/Math.PI
    camera.setViewOffset(1920,1080,-truck*zoom,0,1920,1080)
    renderer.render(scene,camera)
    ctx.drawImage(canvas,0,0)
  },
  turn(ctx,u){
    camera.clearViewOffset()
    camera.position.set(0,0,0)
    camera.fov=59+9*Math.sin(Math.PI*u)
    camera.updateProjectionMatrix()
    camera.rotation.set(.06*Math.sin(u*Math.PI*2),-Math.PI*2*(u-.42*Math.sin(2*Math.PI*u)/(2*Math.PI)),0,'YXZ')
    renderer.render(sky,camera)
    ctx.drawImage(canvas,0,0)
  }
 }
}
