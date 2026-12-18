/** createGiltFrame(THREE, width, height, { railWidth, depth } = {}) returns a
 * Group around a centered XY opening of the given dimensions, facing +Z.
 * The caller owns the geometry, material and bump texture. */
export function createGiltFrame(THREE, width, height, options = {}) {
  const rail = options.railWidth ?? Math.min(width,height) * 0.065;
  const depth = options.depth ?? rail * 0.65;
  const profile = [[0,-0.2],[0,0.2],[0.06,0.37],[0.11,0.4],[0.17,0.28],
    [0.22,0.29],[0.27,0.19],[0.37,0.18],[0.47,0.26],[0.58,0.49],
    [0.68,0.83],[0.75,0.96],[0.82,1],[0.89,0.9],[0.94,0.7],[1,0.68],[1,-0.2]];
  const corners = [[-1,-1],[1,-1],[1,1],[-1,1]];
  const positions = [], uv = [], indices = [];
  for (let side = 0; side < 4; side++) {
    for (let band = 1; band < profile.length; band++) {
      const first = positions.length / 3;
      for (const [step,end] of [[band-1,0],[band,0],[band,1],[band-1,1]]) {
        const [x,y] = corners[(side + end) % 4];
        const [r,z] = profile[step];
        positions.push(x*(width/2+r*rail), y*(height/2+r*rail), z*depth);
        uv.push(end * (side%2 ? height : width)/rail, r);
      }
      indices.push(first,first+1,first+2,first,first+2,first+3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const size = 64, data = new Uint8Array(size*size);
  for (let y=0;y<size;y++) {
    for (let x=0;x<size;x++) {
      const groove = Math.cos(2*Math.PI*(x/size + Math.abs(y/size-0.5)));
      data[y*size+x] = 90 + 100*Math.pow((1+groove)/2,5);
    }
  }
  const bump = new THREE.DataTexture(data,size,size,THREE.RedFormat);
  bump.wrapS = THREE.RepeatWrapping;
  bump.magFilter = bump.minFilter = THREE.LinearFilter;
  bump.needsUpdate = true;
  const material = new THREE.MeshStandardMaterial({color:0xd9aa53,metalness:1,
    roughness:0.35,bumpMap:bump,bumpScale:rail*0.035,emissive:0x503514,emissiveIntensity:0.65});
  const group = new THREE.Group();
  group.name = 'Carved gilt frame';
  group.add(new THREE.Mesh(geo,material));
  return group;
}
