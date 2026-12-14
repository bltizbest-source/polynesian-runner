import {swells} from './water.js';
import * as T from './vendor/three.module.min.js';

// A single curved leaf carries a painted silhouette, including the spaces
// between leaflets. Every palm shares this texture and geometry.
export function palmFrond(){
    const canvas=document.createElement('canvas');canvas.width=192;canvas.height=384;
    const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    const rib=y=>w*(.5+.035*Math.sin(y/h*Math.PI));
    for(let i=0;i<25;i++)for(const side of [-1,1]){
        const f=(i+.4)/26, y=(.04+.86*f)*h, x=rib(y);
        const span=w*(.14+.33*Math.sin(Math.PI*(f+.04))**.8)*(1-.47*f);
        const tip=x+side*span, end=y+(.07+.13*f)*h;
        g.fillStyle=['#86b29a','#afd1aa','#d0dcac','#a8c58e'][(i+(side+1))%4];
        g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+side*span*.68,y+.012*h,tip,end);
        g.quadraticCurveTo(x+side*span*.47,y+.076*h,x,y+.026*h);g.fill();
    }
    g.strokeStyle='#cec590';g.lineWidth=3;g.beginPath();g.moveTo(rib(0),0);
    g.quadraticCurveTo(w*.57,h*.5,w*.50,h);g.stroke();
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.flipY=false;
    const positions=[],uv=[],indices=[];
    for(let row=0;row<=7;row++){
        const t=row/7;
        for(let col=0;col<3;col++){
            const side=col-1;
            positions.push(side*.5,.24*Math.sin(t*Math.PI)-.21*t*t-.065*Math.abs(side),t);
            uv.push(col/2,t);
            if(row && col){const a=row*3+col;indices.push(a-4,a-1,a,a-4,a,a-3);}
        }
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
    return {geo,mat:new T.MeshStandardMaterial({map:texture,side:T.DoubleSide,alphaTest:.35,roughness:.83})};
}

export function coastalStone(){
    const g=new T.IcosahedronGeometry(.5,1),pos=g.attributes.position;
    const pigment=[];
    for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
        const k=1+.10*Math.sin(7*x+3*z)*Math.cos(6*y-z)+.07*Math.sin(8*z-3*y);
        pos.setXYZ(i,x*k+.05*y, y*k, z*k);
        const sunward=T.MathUtils.smoothstep(y+.15*x,-.32,.42);
        const vein=.04*Math.sin(11*z+5*x-8*y);
        pigment.push(.71+.29*sunward+vein,.78+.22*sunward+vein,.86+.08*sunward+vein);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(pigment,3));
    return g;
}

// Use a single continuous ten-metre surface for each straight. Sample in
// the local heading of the stone so arrows always point down the trail.
export function trailMaterial(loader){
    const map=loader.load('./assets/causeway.webp');
    map.colorSpace=T.SRGBColorSpace;
    map.wrapT=T.RepeatWrapping;
    map.anisotropy=8;
    const mat=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.025,roughness:.93});
    mat.onBeforeCompile=shader=>{
        shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
            #include <uv_vertex>
            float span=length(instanceMatrix[2].xz);
            float along=dot(instanceMatrix[3].xz,-normalize(instanceMatrix[2].xz));
            vMapUv.y=(along+.5+(vMapUv.y-.5)*span)*.1;
            // The turn landing and exposed sides have plain stone faces.
            if(span>2. || normal.y<.5) vMapUv.x=.115+.77*vMapUv.x;
            vBumpMapUv=vMapUv;
        `);
        shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
            float inset=smoothstep(.07,.13,min(vMapUv.x,1.-vMapUv.x));
            vec3 sandstone=diffuseColor.rgb;
            #include <color_fragment>
            float grey=dot(sandstone,vec3(.38,.50,.12));
            float tint=clamp((1.-vColor.r)*1.55,0.,1.);
            vec3 rock=mix(sandstone,vec3(grey),tint)*vColor.rgb;
            // Gentle pools of shade stay attached to the paving as it passes.
            vec2 p=vMapUv*vec2(6.,10.);
            float canopy=sin(2.4*p.y+.8*sin(p.x))+sin(3.5*p.x-1.7*p.y)
                +.41*sin(11.*p.x+8.*p.y+1.6*sin(5.*p.y));
            float shade=smoothstep(.41,1.67,canopy)*(.11+.26*abs(vMapUv.x-.5)*2.);
            vec3 tintLight=mix(vec3(1.),vec3(.22,.49,.66),shade);
            diffuseColor.rgb=mix(sandstone,rock,inset)*(.83+.10*inset)*tintLight;
        `);
    };
    return mat;
}

// White preserves the original sandstone. Cooler tints mark the later islands.
export const trailTints=[0xfffafa,0x9e918a,0xc0d5c4,0xe3e1d9,0xe2bd98,0xa3c2ca];

export function waterMaterial(time){
    const mat=new T.MeshStandardMaterial({color:0x43a8aa,roughness:.34,metalness:.09});
    const origin={value:new T.Vector2()}, heading={value:new T.Vector2(1,0)};
    // xy is the impact in island coordinates, z its age, and w its strength.
    const impact={value:new T.Vector4(0,0,-1,0)};
    const waveTerms=swells.map(({kx,kz,omega,amplitude,phase})=>
        `addSwell(surface, p, vec2(${kx},${kz}), ${omega}, ${amplitude}, ${phase.toFixed(2)});`).join('\n');
    mat.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,{waterTime:time,waterOrigin:origin,waterHeading:heading,waterImpact:impact});
        shader.vertexShader=`
            varying vec2 waterPoint;
            varying float waveHeight;
            uniform float waterTime;
            uniform vec2 waterOrigin,waterHeading;
            uniform vec4 waterImpact;
            void addSwell(inout vec3 surface,vec2 p,vec2 k,float rate,float amplitude,float offset){
                float phase=dot(p,k)-waterTime*rate+offset;
                surface+=amplitude*vec3(sin(phase),k*cos(phase));
            }
        `+shader.vertexShader.replace('#include <beginnormal_vertex>',`
            #include <beginnormal_vertex>
            vec2 local=(modelMatrix*vec4(position,1.)).xz;
            vec2 p=waterOrigin+vec2(dot(local,vec2(waterHeading.x,-waterHeading.y)),dot(local,waterHeading.yx));
            waterPoint=p;
            vec3 surface=vec3(0.);
            ${waveTerms}
            vec2 delta=p-waterImpact.xy;
            float radius=length(delta), age=waterImpact.z;
            float front=radius-2.8*age;
            float envelope=waterImpact.w*exp(-front*front*2.4-1.3*max(age,0.));
            surface.x+=.14*envelope*cos(6.*front);
            surface.yz+=.14*envelope*(-4.8*front*cos(6.*front)-6.*sin(6.*front))*delta/max(radius,.001);
            vec2 slope=vec2(dot(surface.yz,waterHeading),dot(surface.yz,vec2(-waterHeading.y,waterHeading.x)));
            objectNormal=normalize(vec3(-slope.x,1.,-slope.y));
            waveHeight=surface.x;
        `).replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.y+=waveHeight;');
        shader.fragmentShader='varying vec2 waterPoint; varying float waveHeight; uniform float waterTime; uniform vec4 waterImpact;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            float chop=sin(dot(waterPoint,vec2(1.4,3.1))-3.9*waterTime+.65*sin(waterPoint.x+waterTime));
            float glint=smoothstep(.66,.96,chop)*(1.-smoothstep(.15,1.,fwidth(chop)));
            float crest=smoothstep(.015,.20,waveHeight);
            float front=length(waterPoint-waterImpact.xy)-2.8*waterImpact.z;
            float foam=waterImpact.w*exp(-5.*front*front-1.6*max(0.,waterImpact.z));
            float spangle=sin(3.6*waterPoint.x+1.7*waterPoint.y+waterTime*1.2);
            diffuseColor.rgb*=vec3(.52,1.18,1.40)*(.82+.50*crest);
            vec2 q=waterPoint*1.64+vec2(.19,.22)*waterTime;
            float ripple=sin(2.6*q.x+.65*sin(q.y))+sin(2.7*q.y+1.27*sin(q.x))
                +.58*sin(4.2*(q.x+q.y)+waterTime);
            float bands=.5+.5*sin(.8*q.x+.64*sin(.6*q.y)+chop*.41);
            float caustic=1.-smoothstep(.01,.26,abs(ripple));
            float clarity=1.-smoothstep(.08,.43,length(fwidth(waterPoint)));
            diffuseColor.rgb*=.82+.20*bands+.08*ripple*clarity;
            diffuseColor.rgb+=vec3(.05,.14,.116)*caustic*clarity*(.38+.62*bands);
            diffuseColor.rgb+=vec3(.19,.32,.30)*smoothstep(.76,.98,spangle)*glint;
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.73,.91,.84),clamp(.32*crest*glint+foam,0.,.87));`);
    };
    return {mat,origin,heading,impact};
}

// Painted cutouts turn about their roots, so the same silhouette holds up
// from either leg of a corner without duplicating foliage overdraw.
export function paintedFlora(loader){
    const texture=loader.load('./assets/island-flora.webp');texture.colorSpace=T.SRGBColorSpace;texture.flipY=false;
    const mat=new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,alphaTest:.32});
    mat.onBeforeCompile=shader=>{
        shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
            vec4 base=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
            vec3 up=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
            vec3 right=normalize(cross(vec3(0.,0.,-1.),up));
            vec4 mvPosition=base+vec4(right*position.x*length(instanceMatrix[0].xyz)+up*position.y*length(instanceMatrix[1].xyz),0.);
            gl_Position=projectionMatrix*mvPosition;`);
    };
    const shapes=Array.from({length:4},(_,i)=>{
        const geo=new T.PlaneGeometry(1,1);geo.translate(0,.5,0);
        const uv=geo.attributes.uv;
        for(let j=0;j<uv.count;j++)uv.setXY(j,(i%2+.002+uv.getX(j)*.996)/2,
            (Math.floor(i/2)+.002+(1-uv.getY(j))*.996)/2);
        return geo;
    });
    return {shapes,mat};
}

// Grain follows the cylinder's long axis. The same tile gives the trunks
// and the timber hurdles dark fissures and narrow strips of exposed wood.
export function woodMaterial(){
    const tile=document.createElement('canvas');
    tile.width=256;tile.height=512;
    const g=tile.getContext('2d');
    g.fillStyle='#92532f';g.fillRect(0,0,256,512);
    for(let i=-8;i<154;i++){
        const x=i*1.8;
        g.lineWidth=1.2+1.4*Math.cos(i*7)**2;
        g.strokeStyle=['#4f2e25aa','#b76e39','#87482f','#e5a76088','#693825'][Math.abs(i)%5];
        g.beginPath();
        for(let y=0;y<=512;y+=4){
            const bend=4*Math.sin(.027*y+.12*x)+2*Math.cos(.085*y+.23*x);
            g.lineTo(x+bend+.64*Math.sin(i*2+y*4),y);
        }
        g.stroke();
    }
    for(let j=0;j<14;j++){
        const x=128+88*Math.sin(j*7),y=j*38;
        g.fillStyle='#421d15aa';g.beginPath();
        g.ellipse(x,y,3.3,13,.08,0,Math.PI*2);g.fill();
        g.lineWidth=1.5;g.strokeStyle='#d39658';g.stroke();
    }
    const map=new T.CanvasTexture(tile);map.colorSpace=T.SRGBColorSpace;
    map.wrapS=T.RepeatWrapping;map.anisotropy=4;
    return new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.008,roughness:.88});
}

// Mipmapped noise gives cliff faces fine grain nearby without flickering
// in the distance. All the islands share the same two small textures.
export function cliffMaterials(time){
    let seed=47;
    const tile=document.createElement('canvas');tile.width=tile.height=256;
    const g=tile.getContext('2d');
    g.imageSmoothingEnabled=true;
    for(const n of [256,128,64,32,16,8]){
        const pixels=g.createImageData(n,n);
        for(let i=0;i<pixels.data.length;i+=4){
            seed=(Math.imul(1664525,seed)+1013904223)>>>0;
            pixels.data.fill(seed>>>24,i,i+3);pixels.data[i+3]=255;
        }
        const layer=document.createElement('canvas');layer.width=layer.height=n;
        layer.getContext('2d').putImageData(pixels,0,0);
        g.globalAlpha=n===256?1:.34;
        g.drawImage(layer,0,0,256,256);
    }
    const grain=new T.CanvasTexture(tile);
    grain.wrapS=grain.wrapT=T.RepeatWrapping;
    const rock=new T.MeshStandardMaterial({roughness:.97,vertexColors:true});
    rock.onBeforeCompile=shader=>{
        shader.uniforms.grain={value:grain};
        shader.vertexShader='varying vec3 stonePoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            stonePoint=(instanceMatrix*vec4(position,1.)).xyz;`);
        shader.fragmentShader='varying vec3 stonePoint;uniform sampler2D grain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            vec3 p=stonePoint;
            vec2 uv=vec2(p.x-.37*p.z,p.z+.86*p.y+.36*p.x);
            float n=texture2D(grain,uv*.29).r-.5;
            float coarse=texture2D(grain,uv*.063).r-.5;
            float strata=sin(dot(p,vec3(1.6,6.3,.9))+coarse*5.+sin(3.4*p.z+2.*p.x));
            float edge=smoothstep(.55,.9,strata);
            diffuseColor.rgb*=.97+.09*strata+.095*edge+.81*n+1.25*coarse;
            diffuseColor.rgb*=mix(vec3(.29,.45,.55),vec3(1.),smoothstep(-.84,.21,p.y+coarse));`);
    };
    const volcano=new T.MeshStandardMaterial({roughness:.94});
    volcano.onBeforeCompile=shader=>{
        shader.uniforms.grain={value:grain};
        shader.vertexShader='varying vec2 slope;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            slope=uv;`);
        shader.fragmentShader='varying vec2 slope;uniform sampler2D grain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            float n=texture2D(grain,slope*vec2(4.,1.7)).r-.5;
            float grooves=sin(slope.x*150.796+11.*n+sin(slope.y*9.));
            float channel=sin(slope.x*31.416+1.6*sin(8.*slope.y)+.26*sin(slope.y*37.)+n);
            float stream=1.-smoothstep(.02,.12+fwidth(channel),abs(channel));
            float lava=max(stream*smoothstep(.42,.79,slope.y+n),smoothstep(.86,.98,slope.y+n*.38));
            diffuseColor.rgb*=vec3(.62,.54,.68)*(.78+1.25*n+.16*grooves);
            totalEmissiveRadiance+=vec3(1.,.19,.013)*lava*(.8+.59*slope.y);`);
    };
    const cascade=new T.MeshStandardMaterial({roughness:.34,transparent:true,opacity:.88,depthWrite:false});
    cascade.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,{grain:{value:grain},clock:time});
        shader.vertexShader='varying vec2 fall;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            fall=uv;`);
        shader.fragmentShader='varying vec2 fall;uniform sampler2D grain;uniform float clock;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            float drops=texture2D(grain,vec2(fall.x*3.,fall.y*.76+clock*.58)).r;
            float froth=smoothstep(.54,.76,drops)+.36*(1.-smoothstep(.0,.21,fall.y));
            diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.67,.96,1.),vec3(1.),froth);
            totalEmissiveRadiance+=vec3(.16,.25,.28)*(.64+froth);`);
    };
    return {rock,volcano,cascade};
}
