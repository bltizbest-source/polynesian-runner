import * as T from './vendor/three.module.min.js';

// Each section follows a wave down the fabric. Integrating the tangent
// keeps the strip at a fixed length while the end trails a jump or a turn.
export function sashTail(parent,material,length,width,side) {
    const rows=14, pos=new T.BufferAttribute(new Float32Array((rows+1)*9),3);
    const uv=[],indices=[];
    for(let j=0;j<=rows;j++) for(let i=0;i<3;i++){
        const k=j*3+i;
        uv.push(i/2,1-j/rows);
        if(i && j)indices.push(k-4,k-1,k,k-4,k,k-3);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',pos);
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(indices);
    const cloth=new T.Mesh(geo,material);
    cloth.frustumCulled=false;
    cloth.castShadow=true;
    parent.add(cloth);
    return (time,run,steer,velocity,crouch)=>{
        let x=0,y=0,z=0;
        for(let j=0;j<=rows;j++){
            const u=j/rows;
            const phase=9*time-7*u+side*.7;
            const tilt=side*.38+.52*Math.sin(phase*.77)*u;
            const half=width*(.74+.29*Math.sin(2.9*u));
            for(let col=0;col<3;col++){
                const w=(col-1)*half;
                pos.setXYZ(j*3+col,x+w*Math.cos(tilt),y+w*Math.sin(tilt)+(col===1?.016:0),
                    z-w*.25-(col===1 && j===rows?.055:0));
            }
            const pitch=-1.18+run*.85+.21*crouch+.42*Math.sin(phase)*(.32+.68*run)-velocity*.061*u;
            const yaw=side*(.64-.20*u)+.18*Math.cos(phase)-.48*steer*u;
            const d=length/rows;
            x+=d*Math.sin(yaw)*Math.cos(pitch);
            y+=d*Math.sin(pitch);
            z+=d*Math.cos(yaw)*Math.cos(pitch);
        }
        pos.needsUpdate=true;
        geo.computeVertexNormals();
    };
}

// One warm key and a cool sky reflection along the silhouette. Operate
// in view space so the relief follows the skinned joints and the camera.
export function lightCharacter(root){
    const seen=new Set();
    root.traverse(obj=>{
        if(!obj.isMesh) return;
        for(const m of Array.isArray(obj.material) ? obj.material : [obj.material]){
            if(!m.isMeshStandardMaterial || seen.has(m)) continue;
            seen.add(m);
            m.onBeforeCompile=shader=>{
                shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
                    float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.75);
                    float key=smoothstep(-.37,.88,dot(normal,normalize(vec3(.82,.64,-.2))));
                    vec3 rim=mix(vec3(.035,.15,.23),vec3(1.,.52,.15),key);
                    outgoingLight=outgoingLight*(.88+.22*key)+rim*edge*.88;
                    #include <opaque_fragment>
                `);
            };
        }
    });
}
