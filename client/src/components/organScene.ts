import * as T from 'three'

type Point=[number,number,number]
const ivory=0xfff9e9,rose=0xff8990,red=0xd14154,blue=0x45a5c7
function organ(name:string){
  const group=new T.Group()
  function mesh(shape:any,color:number){
    const m=new T.Mesh(shape,new T.MeshStandardMaterial({color,roughness:.36,side:T.DoubleSide}))
    group.add(m)
    return m
  }
  function oval(color:number,x:number,y:number,z:number,w:number,h:number,d:number,tilt=0){
    const m=mesh(new T.SphereGeometry(1,40,30),color)
    m.position.set(x,y,z)
    m.scale.set(w,h,d)
    m.rotation.z=tilt
    return m
  }
  function tube(color:number,r:number,...pts:Point[]){
    const curve=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p)))
    mesh(new T.TubeGeometry(curve,36,r,14,false),color)
  }
  switch(name){
    case 'eye':
      oval(ivory,0,0,0,1,1,1)
      oval(0x084c50,0,0,.83,.64,.64,.22)
      oval(0x16b899,0,0,.9,.58,.58,.19)
      oval(0x082432,0,0,1,.34,.34,.13)
      oval(0xffffff,-.18,.22,1.11,.11,.11,.05)
      oval(0xffffff,.22,-.14,1.12,.048,.048,.03)
      break
    case 'bone':
      tube(ivory,.27,[0,-.94,0],[0,0,0],[0,.94,0])
      for(const s of [-1,1])for(const j of [-1,1])oval(ivory,s*.22,j*.9,0,.36,.34,.36)
      group.rotation.z=-.78
      break
    case 'tooth':
      oval(ivory,0,.36,0,.84,.57,.69)
      for(const s of [-1,1]){
        oval(ivory,s*.36,-.32,0,.27,.79,.37,-s*.12)
        for(const j of [-1,1])oval(ivory,s*.33,.57,j*.22,.49,.43,.47)
      }
      group.rotation.z=-.14
      break
    case 'lungs':
      tube(0xc2ede6,.13,[0,1.04,0],[0,.27,0])
      for(const s of [-1,1]){
        oval(rose,s*.64,-.12,0,.52,.95,.49,s*.23)
        tube(0xc2ede6,.105,[0,.35,0],[s*.16,.12,.22],[s*.55,-.12,.49])
        tube(0xfbc7bb,.048,[s*.46,-.06,.45],[s*.64,-.32,.49],[s*.7,-.62,.42])
        tube(0xfbc7bb,.048,[s*.55,-.12,.49],[s*.76,-.17,.48],[s*.92,-.32,.43])
      }
      break
    case 'brain':
      // A flattened medial wall keeps a narrow fissure between the hemispheres.
      for(const side of [-1,1]){
        const shape=new T.SphereGeometry(1,196,144)
        const pos=shape.attributes.position
        const colors=[]
        for(let i=0;i<pos.count;i++){
          const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
          const u=x+.28*Math.sin(5*y+2*z)+.12*Math.sin(8*z-3*y)
          const v=y+.21*Math.sin(4*x+3*z)+.09*Math.sin(8*x-2*z+side)
          const fold=Math.sin(7*u+2*z+side*.7)+Math.cos(12*v-4*z)+.53*Math.sin(11*z+4*y)
          const groove=Math.exp(-fold*fold*3)
          const r=1-.12*groove+.028*Math.sin(8*v+5*u)
          const lateral=side*x
          const medial=lateral<0?1-Math.pow(1+lateral,3.6):0
          const width=.575-.08*y*y
          pos.setXYZ(i,side*(.012+width*(1-medial+Math.max(lateral,0)*r)+.028*groove),.08+1.10*y*r-.055*lateral,.95*z*r)
          colors.push(1-.41*groove,1-.64*groove,1-.59*groove)
        }
        shape.setAttribute('color',new T.Float32BufferAttribute(colors,3))
        shape.computeVertexNormals()
        const lobe=mesh(shape,0xf7848b)
        lobe.material.vertexColors=true
        lobe.material.roughness=.63
        for(let j=0;j<9;j++){
          const scale=Math.sqrt(1-((j-4)/5)**2)
          oval(0xd9747c,side*.44,-.66-j*.05,-.28,.48*scale,.15,.46*scale,side*.08)
        }
      }
      group.rotation.x=.08
      break
    default:
      oval(red,.08,-.25,0,.72,.92,.62,.45)
      oval(0xfa6771,-.46,.04,.08,.47,.53,.48)
      oval(0xef6871,.49,.07,0,.4,.55,.45)
      tube(red,.18,[-.14,.18,0],[-.18,.82,0],[.28,.91,0],[.39,.27,-.19])
      tube(blue,.14,[-.53,.22,0],[-.64,.7,0],[-.65,.96,0])
      tube(blue,.14,[-.14,.07,.42],[.12,.53,.39],[.7,.62,.22])
      for(const x of [-.15,.07,.29])tube(red,.069,[x,.84,0],[x+.04,1.2-Math.abs(x)*.4,0])
      tube(0xffad86,.04,[-.21,.24,.54],[.12,-.02,.63],[.24,-.52,.58],[.43,-.88,.4])
      tube(0xffad86,.03,[.13,-.12,.63],[-.08,-.31,.59],[-.25,-.5,.48])
  }
  return group
}

export function mount(el:HTMLElement,name:string,animate:boolean){
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
  renderer.setSize(384,384,false)
  renderer.outputEncoding=T.sRGBEncoding
  const scene=new T.Scene()
  const camera=new T.OrthographicCamera(-1.4,1.4,1.4,-1.4,.1,20)
  camera.position.z=5
  const model=organ(name)
  const key=new T.DirectionalLight(0xfff5eb,.82)
  key.position.set(-3,5,4)
  const rim=new T.DirectionalLight(0xcafff5,.86)
  rim.position.set(3,2,-3)
  scene.add(model,key,rim,new T.HemisphereLight(0xffffff,0x667b89,.59))
  let frame=0,last=-100
  const start=performance.now()
  function draw(now:number){
    if(animate)frame=requestAnimationFrame(draw)
    if(now-last<40)return
    last=now
    model.rotation.y=(name==='brain' ? .23 : .48)*Math.sin((now-start)*.00075)-(name==='brain'?0:.1)
    renderer.render(scene,camera)
  }
  draw(start)
  el.appendChild(renderer.domElement)
  return ()=>{
    cancelAnimationFrame(frame)
    renderer.domElement.remove()
    for(const m of model.children){m.geometry.dispose();m.material.dispose()}
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
