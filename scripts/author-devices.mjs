// Authored in centimeters with +Z perpendicular to the desk.
import fs from 'node:fs';
import { CatmullRomCurve3, ShapeUtils, Vector2, Vector3 } from 'three';
const parts = [];
function loft(name, rings, topRole = 'paper') {
  const vertices = rings.flat(), n = rings[0].length;
  const triangles = ShapeUtils.triangulateShape(rings[0].map(p => new Vector2(p[0], p[1])), []);
  const faces = triangles.map(t => ({ indices: [...t].reverse(), role: 'sideDeep' }));
  faces.push(...triangles.map(t => ({ indices: t.map(i => vertices.length - n + i), role: topRole })));
  for(let k=0;k<rings.length-1;k++) for(let i=0;i<n;i++) {
    const j=(i+1)%n;
    faces.push({indices:[k*n+i,k*n+j,(k+1)*n+j,(k+1)*n+i],role:k===0?'sideDeep':'sideLight'});
  }
  parts.push({name, vertices, faces}); return parts.at(-1);
}
function ring(w,d,r,z,segments=8) {
  const out=[];
  for(let c=0;c<4;c++) for(let s=0;s<=segments;s++) {
    const a=c*Math.PI/2+s/segments*Math.PI/2;
    out.push([(c===0||c===3?1:-1)*(w/2-r)+r*Math.cos(a),(c<2?1:-1)*(d/2-r)+r*Math.sin(a),z]);
  } return out;
}
function bevel(name,w,d,h,r,role='paper') {
  const b=Math.min(h*.16,r*.45,.22);
  return loft(name,[ring(w-2*b,d-2*b,Math.max(.01,r-b),0),ring(w,d,r,b),ring(w,d,r,h-b),ring(w-2*b,d-2*b,Math.max(.01,r-b),h)],role);
}
// Mouse: curved profile cage, narrowing nose and raised wrist-side arch.
const mouseRing=(z,scale)=>Array.from({length:96},(_,i)=>{
  const a=i/96*Math.PI*2,y=Math.sin(a);
  const x = Math.cos(a);
  const ledge = Math.max(0, -x) * Math.exp(-((y + .08) ** 2) * 9) * Math.max(0, 1 - z / 1.55);
  const waist = 1 - .19 * Math.exp(-((y - .1) ** 2) * 10);
  return [(3.95*x*waist - 1.28*ledge + .27*y)*scale, 6.1*y*(1.35-.35*y*y)*scale, z];
});
const mouseShell = loft('mouse.shell',[[.16,.91],[.45,1],...Array.from({length:24},(_,i)=>{const a=(i+1)/25*Math.PI/2;return [.6+3.35*Math.sin(a),Math.cos(a)**.8];})].map(([z,s])=>mouseRing(z,s).map(([x,y,z])=>[x,y-.3,z])));
mouseShell.faces.forEach(f => { if(f.indices.some(i=>i>=96*3)) f.role='paper'; });
bevel('mouse.underside',6.1,11.4,.21,2.95,'sideDeep');
// Sample the baked crown triangles to keep button curvature aligned.
const crownTriangles=mouseShell.faces.flatMap(face=>Array.from({length:face.indices.length-2},(_,i)=>[face.indices[0],face.indices[i+1],face.indices[i+2]].map(index=>mouseShell.vertices[index])));
function shellSideX(y,z) {
  const intersections=[];
  for(const [a,b,c] of crownTriangles) {
    const by=b[1]-a[1],bz=b[2]-a[2],cy=c[1]-a[1],cz=c[2]-a[2],det=by*cz-bz*cy;
    if(Math.abs(det)<1e-9)continue;
    const u=((y-a[1])*cz-(z-a[2])*cy)/det,v=(by*(z-a[2])-bz*(y-a[1]))/det;
    if(u>=-1e-6&&v>=-1e-6&&u+v<=1+1e-6)intersections.push(a[0]+u*(b[0]-a[0])+v*(c[0]-a[0]));
  }
  if(!intersections.length)throw Error(`Side button outside shell at ${y},${z}`);
  return Math.min(...intersections);
}
// Partition the actual crown into two flush, independently pressable skins.
function clip(polygon, axis, boundary, sign) {
  const inside=[], outside=[];
  for(let i=0;i<polygon.length;i++) {
    const a=polygon[i],b=polygon[(i+1)%polygon.length];
    const da=sign*(a[axis]-boundary),db=sign*(b[axis]-boundary);
    (da>=0?inside:outside).push(a);
    if((da>=0)!==(db>=0)) {
      const t=da/(da-db),p=a.map((v,j)=>v+(b[j]-v)*t);
      inside.push(p);outside.push(p);
    }
  }
  return [inside,outside];
}
function polygonPart(name, polygons) {
  const vertices=[],faces=[],lookup=new Map();
  for(const {points,role} of polygons) {
    const indices=points.map(p=>{
      const key=p.map(v=>v.toFixed(5)).join(',');
      if(!lookup.has(key)){lookup.set(key,vertices.length);vertices.push(p);}
      return lookup.get(key);
    }).filter((index,i,all)=>index!==all[(i+all.length-1)%all.length]);
    if(new Set(indices).size>=3) faces.push({indices,role});
  }
  return {name,vertices,faces};
}
let shellPolygons=mouseShell.faces.map(f=>({points:f.indices.map(i=>mouseShell.vertices[i]),role:f.role}));
for(const [name,side] of [['left_button',-1],['right_button',1]]) {
  const remaining=[],patches=[];
  for(const polygon of shellPolygons) {
    if(polygon.points.some(p=>p[2]<.45)){remaining.push(polygon);continue;}
    let candidate=polygon.points;
    for(const [axis,boundary,sign] of [[0,side*.135,side],[1,.45,1],[1,5.05,-1]]) {
      const [inside,outside]=clip(candidate,axis,boundary,sign);
      if(outside.length>=3)remaining.push({points:outside,role:polygon.role});
      candidate=inside;
      if(candidate.length<3)break;
    }
    if(candidate.length>=3) patches.push({points:candidate,role:'paper'});
  }
  const patch=polygonPart('mouse.'+name,patches);
  const edges=new Map();
  for(const face of patch.faces) for(let i=0;i<face.indices.length;i++) {
    const a=face.indices[i],b=face.indices[(i+1)%face.indices.length],key=[Math.min(a,b),Math.max(a,b)].join(':');
    const edge=edges.get(key);if(edge)edge.count++;else edges.set(key,{a,b,count:1});
  }
  remaining.push(...patches.map(p=>({points:p.points.map(([x,y,z])=>[x,y,z-.14]),role:'sideLight'})));
  const skins=patches.map(p=>({points:p.points.map(([x,y,z])=>[x,y,z+.006]),role:'paper'}));
  for(const {a,b,count} of edges.values()) if(count===1) {
    const p=patch.vertices[a],q=patch.vertices[b];
    remaining.push({points:[p,q,[q[0],q[1],q[2]-.14],[p[0],p[1],p[2]-.14]],role:'sideLight'});
    skins.push({points:[[p[0],p[1],p[2]+.006],[p[0],p[1],p[2]-.045],[q[0],q[1],q[2]-.045],[q[0],q[1],q[2]+.006]],role:'sideLight'});
  }
  parts.push(polygonPart('mouse.'+name,skins));shellPolygons=remaining;
}
Object.assign(mouseShell,polygonPart('mouse.shell',shellPolygons));
bevel('mouse.wheel_well',1.1,2.5,.16,.5,'sideDeep');
{
  const vertices=[],faces=[],n=64;
  const rings=[[-.4,.91],[-.34,1],[.34,1],[.4,.91]];
  for(const [x,r] of rings) for(let i=0;i<n;i++) {const a=i/n*Math.PI*2;vertices.push([x,Math.cos(a)*r,Math.sin(a)*r]);}
  for(let k=0;k<rings.length-1;k++) for(let i=0;i<n;i++) faces.push({indices:[k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i],role:'ink'});
  for(const [k,reverse] of [[0,true],[3,false]]) {const center=vertices.length;vertices.push([rings[k][0],0,0]);for(let i=0;i<n;i++) {const face=[center,k*n+i,k*n+(i+1)%n];faces.push({indices:reverse?face.reverse():face,role:'ink'});}}
  parts.push({name:'mouse.wheel',vertices,faces});
}
for(const [name,y,z] of [['side_button_1',.6,1.9],['side_button_2',2.3,1.75]]) {
  const profile=ring(1.35,.36,.14,0,8),n=profile.length;
  const vertices=[-.1,.04].flatMap(offset=>profile.map(([u,v])=>[shellSideX(y+u,z+v)+offset,y+u,z+v]));
  const faces=[{indices:Array.from({length:n},(_,i)=>n-1-i),role:'sideDeep'},{indices:Array.from({length:n},(_,i)=>n+i),role:'sideDeep'}];
  for(let i=0;i<n;i++){const j=(i+1)%n;faces.push({indices:[i,j,n+j,n+i],role:'sideLight'});}
  parts.push({name:'mouse.'+name,vertices,faces});
}
function turned(name, profile) {
  return loft(name,profile.map(([z,r])=>ring(r*2,r*2,r,z,10)));
}

// Bake one rounded hand grip. The workstation mirrors it across the bridge.
// Cross sections are [rearward position, center, half-width, base, crown].
const gripSections = [
  [-6.38,6.39,.04,.63,.7], [-6.2,6.37,.73,.26,1.24], [-5.77,6.29,1.22,.05,1.75],
  [-5.05,6.12,1.56,.05,2.28], [-3.5,5.76,1.93,.31,2.86], [-2,5.32,2.31,.48,3.32],
  [-.48,4.99,2.57,.51,3.58], [1,4.85,2.58,.45,3.68], [2.34,4.76,2.26,.26,3.56],
  [3.15,4.72,1.8,.19,3.24], [3.61,4.65,1.4,.23,2.87], [3.82,4.62,.88,.55,2.18],
  [3.93,4.62,.04,1,1.21],
];
const curves = [1,2,3,4].map(j => new CatmullRomCurve3(
  gripSections.map(row => new Vector3(row[0], row[j], 0)), false, 'catmullrom', .48));
const round = a => Math.sign(a) * Math.pow(Math.abs(a), .78);
const grip = loft('controller.grip', Array.from({length:37}, (_,i) => {
  const row = curves.map(curve => curve.getPoint(i/36));
  const [x,r,low,high] = row.map(p => p.y);
  return Array.from({length:28}, (_,k) => {
    const t = k*Math.PI/14;
    return [x+r*round(Math.cos(t)), (high-low)/2*round(Math.sin(t))-(high+low)/2, row[0].x];
  });
}));
// Loft along Y and ground the heel at Z=0.
const base = Math.max(...grip.vertices.map(p => p[1]));
grip.vertices = grip.vertices.map(([x,z,y]) => [x,y,base-z]);

function housing(name,w,d,h,r,b) {
  loft('controller.'+name, [[0,b],[.3*b,.29*b],[b,0],[h-b,0],[h-.3*b,.29*b],[h,b],[h,b+.025]]
    .map(([z,i])=>ring(w-2*i,d-2*i,Math.max(.02,r-i),z,5)));
}
function disc(name,profile) {
  loft('controller.'+name,profile.map(([z,r])=>Array.from({length:32},(_,i)=>{
    const t=i*Math.PI/16;
    return [r*Math.cos(t),r*Math.sin(t),z];
  })));
}
housing('bridge',11.38,6.18,2.8,1.92,.65);
housing('shell',10.4,6.13,1.05,1.83,.41);
housing('pad_frame',5.14,3.06,.31,.52,.12);
housing('pad',4.99,2.92,.14,.46,.06);
housing('grille',1.61,.46,.02,.08,.005);
disc('home',[[0,.47],[.13,.45],[.19,.39],[.19,.32]]);
disc('cluster',[[0,2.09],[.24,2.3],[.45,2.38],[.62,2.38],[.83,2.31],[.96,2.1],[.97,1.98]]);
disc('socket',[[0,1.55],[.37,1.69],[.63,1.58],[.85,1.38],[.89,1.24]]);
disc('stick_well',[[0,1.25],[.075,1.23],[.12,1.14],[.12,1.08]]);
disc('stick',[[0,1.02],[.16,.89],[.26,.65],[.33,.52],[.43,.86],[.55,.98],[.76,.98],[.83,.91],[.83,.8],[.73,.63],[.72,.5]]);
housing('menu',.42,.83,.27,.2,.08);
disc('face_seat',[[0,.63],[.075,.61],[.09,.56]]);
disc('face_button',[[0,.535],[.22,.535],[.29,.49],[.34,.4],[.34,.33]]);
disc('dpad_seat',[[0,1.72],[.04,1.68],[.04,1.6]]);
housing('hub',1,1,.22,.12,.065);
housing('dpad',.99,1.06,.32,.19,.09);
housing('mount',3.08,1.17,3.24,.52,.36);
// The bumper follows the shoulder curve. The paddle origin is its hinge.
loft('controller.shoulder',[[0,.18],[.08,.08],[.24,0],[.82,0],[1.04,.09],[1.16,.25],[1.18,.37]]
  .map(([h,d])=>ring(2.91-2*d,1.48-2*d,.61-d,h,5).map(([x,y,z])=>[x,y-.071*x*x,z*.89-.056*x*x])));
loft('controller.trigger',[
  [-2.05,.84,1.36,.39],[-1.97,.96,1.77,.61],[-1.8,.95,1.95,.85],[-1.55,.81,2.07,.88],
  [-1.2,.67,2.16,.93],[-.72,.58,2.22,1.06],[-.22,.53,2.28,1.08],[-.06,.52,2.17,.96],[0,.52,1.93,.78],
].map(([z,y,w,h])=>ring(w,h,Math.min(h*.47,.4),z,5).map(([x,v,z])=>[x,y+v-.09*x*x,z])));
bevel('monitor.foot',21,11,.76,.95);
bevel('monitor.stem',2.5,2.8,10.9,.29);
bevel('monitor.junction',5.5,2.4,4,.6,'sideDeep');
bevel('monitor.panel',54,30.8,1.45,1.1);bevel('monitor.display',52.34,29.14,.055,.34);
const keyboard = loft('keyboard.chassis',[ring(44.4,14.8,1.4,0),ring(45.8,15.6,1.65,.48),
  ring(45.8,15.6,1.65,1.23),ring(45.35,15.15,1.48,1.45)]);
const deck = bevel('keyboard.deck',43.65,12.94,.18,.64);
deck.vertices.forEach(p=>{p[2]+=p[1]/14.5*.5;});
turned('keyboard.dial',[[0,1.05],[.14,1.05],[.16,.89],[.77,.89],[.84,.8]]);
bevel('keyboard.marker',.1,.49,.05,.045);
keyboard.vertices.forEach(p=>{p[2]+=p[2]/1.45*p[1]/14.5*.5;});
bevel('webcam.housing',10.5,3.85,2.05,1.88);
turned('webcam.grille',[[0,1.09],[.04,1.06]]);
bevel('webcam.light',.38,.38,.12,.19);
turned('webcam.glass',[[0,1.05],[.22,.87],[.31,.61],[.36,.36]]);
bevel('webcam.mount',2.8,2.7,.4,.2,'sideDeep');
bevel('webcam.hinge',1.5,1.5,.8,.75,'sideDeep');
bevel('webcam.lens_outer',3.3,3.3,.25,1.65,'sideDeep');
bevel('webcam.lens_ring',2.8,2.8,.14,1.4,'paper');
bevel('webcam.lens_center',2.3,2.3,.1,1.15,'ink');
turned('microphone.base',[[0,2.43],[.13,2.6],[.4,2.6],[.55,2.44],[.58,.62]]);
turned('microphone.body',[[0,1.29],[.13,1.47],[.68,1.47]]);
turned('microphone.grille',[[0,1.46],[.16,1.56],[5.95,1.56],[6.48,1.47],[6.96,1.15],[7.24,.69],[7.36,.27]]);
bevel('microphone.light',.18,1.04,.09,.09);
turned('microphone.stem',[[0,.5],[.13,.42],[5.54,.42],[5.75,.55]]);
bevel('microphone.collar',3.01,3.01,.14,1.505);
loft('speaker.cabinet', [
  ring(8.04,7.14,.37,0), ring(8.48,7.58,.59,.11), ring(8.7,7.8,.7,.36),
  ring(8.7,7.8,.7,18.34), ring(8.48,7.58,.59,18.59), ring(8.04,7.14,.37,18.7),
]);
bevel('speaker.baffle',7.92,17.85,.06,.52);
turned('speaker.woofer',[[0,2.94],[.19,2.94],[.31,2.85],[.34,2.64],[.23,2.31],[.11,2.06],[.09,1.28]]);
turned('speaker.woofer_center',[[0,2.1],[.09,2.05],[.15,1.94],[.12,1.8],[.04,1.16],[.12,1.06],[.24,.77],[.29,.28]]);
turned('speaker.tweeter',[[0,1.55],[.33,1.55],[.4,1.38],[.17,1.18],[.39,1],[.57,.67],[.64,.28]]);
bevel('speaker.base',8.14,7.3,.2,.65);
const chunks=[], views=[], accessors=[], meshes=[], nodes=[]; let offset=0;
function accessor(values) {
  const buffer=Buffer.from(new Float32Array(values).buffer); const view=views.length;
  views.push({buffer:0,byteOffset:offset,byteLength:buffer.length,target:34962});chunks.push(buffer);offset+=buffer.length;
  const xyz=[0,1,2].map(i=>values.filter((_,j)=>j%3===i)); const index=accessors.length;
  accessors.push({bufferView:view,componentType:5126,count:values.length/3,type:'VEC3',min:xyz.map(v=>Math.min(...v)),max:xyz.map(v=>Math.max(...v))});return index;
}
for(const part of parts) {
  const position = accessor(part.vertices.flat());
  const indices = [];
  for (const {indices: face} of part.faces) {
    for (let i=1; i<face.length-1; i++) indices.push(face[0],face[i],face[i+1]);
  }
  if (part.vertices.length > 65535) throw new Error('Part exceeds 16-bit indices');
  const bytes = Buffer.from(new Uint16Array(indices).buffer);
  views.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target:34963});
  chunks.push(bytes); offset+=bytes.length;
  if (offset%4) { chunks.push(Buffer.alloc(2)); offset+=2; }
  accessors.push({bufferView:views.length-1,componentType:5123,count:indices.length,type:'SCALAR'});
  meshes.push({name:part.name,primitives:[{attributes:{POSITION:position},indices:accessors.length-1,mode:4}]});
  nodes.push({name:part.name,mesh:meshes.length-1});
}
const asset={asset:{version:'2.0',generator:'IO control-point mesh authoring'},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,buffers:[{byteLength:offset,uri:'data:application/octet-stream;base64,'+Buffer.concat(chunks).toString('base64')}],bufferViews:views,accessors};
fs.mkdirSync('assets',{recursive:true});fs.writeFileSync('assets/devices.gltf',JSON.stringify(asset,(_,v)=>typeof v==='number'?Math.round(v*100000)/100000:v));
console.log(`Authored ${parts.length} parts, ${offset/1024|0} KiB geometry`);
