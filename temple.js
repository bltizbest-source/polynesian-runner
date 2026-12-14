import {courses,trackPoint,routePoint,cableHeight,viewPoint,openSpan} from './courses.js';
import {seaLevel,forEachSplashDrop} from './water.js';
import {renderPixelRatio} from './viewport.js?v=35';
import * as T from './vendor/three.module.min.js';
import {caveFaces,tripStoneAt} from './cave.js';
import {paintedFlora,palmFrond,coastalStone,cliffMaterials,trailMaterial,trailTints,woodMaterial,waterMaterial} from './island-art.js?v=39';
import {createEffects,createJewel} from './effects.js';
import {createRunner} from './runner.js';
import {createPursuer} from './pursuer.js';

// Each course is built once. Its static scenery shares instanced geometry.
export function createTempleScene(canvas) {
    // The skinned characters use textureSize(), which requires WebGL 2.
    // A WebGL 1 context can initialise successfully but leave the runner invisible.
    const context=canvas.getContext('webgl2',{antialias:true,powerPreference:'high-performance'});
    if (!context) return null;
    const renderer = new T.WebGLRenderer({canvas,context});
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(58,1,.1,160);
    scene.background=new T.Color(0xd0bc87);
    scene.fog=new T.FogExp2(0xabc4a4,.020);
    const loader=new T.TextureLoader();
    const horizonReady={value:0};
    const horizon=loader.load('./assets/island-horizon.webp',()=>{horizonReady.value=1;});
    horizon.colorSpace=T.SRGBColorSpace;horizon.wrapS=T.MirroredRepeatWrapping;
    scene.add(new T.HemisphereLight(0xfff9ed,0x80b9d1,1.83));
    const sun=new T.DirectionalLight(0xffe0af,2.52);
    sun.position.set(-11,19,1);sun.target.position.set(0,0,-11);
    sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-17,right:17,top:17,bottom:-17,near:.2,far:59});
    sun.shadow.normalBias=.027;sun.shadow.bias=-.0003;
    scene.add(sun,sun.target);
    const sky=new T.Mesh(new T.SphereGeometry(145,24,12),new T.ShaderMaterial({
        side:T.BackSide,depthWrite:false, uniforms:{paint:{value:horizon},ready:horizonReady},
        vertexShader:'varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:`uniform sampler2D paint;uniform float ready;varying vec3 v; void main(){vec3 d=normalize(v);
            float h=smoothstep(-.02,.65,d.y),s=dot(d,normalize(vec3(-.42,.42,-1.)));
            vec3 col=mix(vec3(.82,.85,.71),vec3(.35,.68,.71),h);
            col+=vec3(.28,.17,.02)*pow(max(s,0.),18.);
            col=mix(col,vec3(1.,.92,.68),smoothstep(.992,.995,s));// Mirror a whole number of horizons without a seam behind the camera.
            float angle=atan(d.x,-d.z);
            float u=.5+asin(sin(2.*angle))/3.14159265;
            vec2 uv=vec2(u,clamp(.12+d.y*1.03,0.,1.));
            gl_FragColor=vec4(mix(col,texture2D(paint,uv).rgb,ready),1.);
            #include <colorspace_fragment>
            }`
    }));
    scene.add(sky);
    const effects=createEffects(scene), jewel=createJewel();
    // Use a slightly cooler daylight grade for the hand-painted horizon.
    canvas.style.filter='saturate(1.18) contrast(1.05)';
    const box=new T.BoxGeometry(), rock=coastalStone();
    const flame=new T.LatheGeometry([[.02,-.45],[.28,-.35],[.36,-.12],[.25,.12],[.12,.29],[.012,.50]]
        .map(([r,y])=>new T.Vector2(r,y)),10);
    const ember=flame.attributes.position;
    for(let i=0;i<ember.count;i++)ember.setX(i,ember.getX(i)+.19*(ember.getY(i)+.45)**2);
    const glow=new T.MeshBasicMaterial();
    glow.onBeforeCompile=shader=>{
        shader.uniforms.flameTime=sprayTime;
        shader.vertexShader='uniform float flameTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            float phase=flameTime*9.+instanceMatrix[3].z;
            float tip=pow(position.y+.5,2.);
            transformed.xy+=tip*vec2(.23*sin(phase),.12*sin(phase*1.7));`);
    };
    const pole=new T.CylinderGeometry(.43,.53,1,12), cone=new T.ConeGeometry(.5,1,7);
    const mat=new T.MeshStandardMaterial({roughness:.93});
    const spray=rock.clone(), foam=mat.clone(), sprayTime={value:0};
    const terrain=cliffMaterials(sprayTime);
    const waterfall=new T.CylinderGeometry(.41,.59,1,14);
    foam.onBeforeCompile=shader=>{
        shader.uniforms.sprayTime=sprayTime;
        shader.vertexShader='uniform float sprayTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nfloat surge = smoothstep(-0.25, 0.9, sin(sprayTime * 2.0 + instanceMatrix[3].z * 0.16));\ntransformed.y = (transformed.y + 0.5) * (0.16 + 0.84 * surge) - 0.5;');
    };
    // A ridged, tapering leaf catches light on both sides of its midrib.
    const leaf=new T.BufferGeometry();
    leaf.setAttribute('position',new T.Float32BufferAttribute([
        0,0,0, -.47,.18,.44, 0,.32,.48, 0,0,0, 0,.32,.48,.47,.18,.44,
        -.47,.18,.44,0,-.13,1,0,.32,.48, 0,.32,.48,0,-.13,1,.47,.18,.44
    ],3));leaf.computeVertexNormals();
    const leaves=mat.clone();leaves.side=T.DoubleSide;
    const bark=woodMaterial();
    const flora=paintedFlora(loader), frond=palmFrond(), trunk=new T.CylinderGeometry(.42,.54,1,10,5);
    const trunkVertices=trunk.attributes.position;
    for(let i=0;i<trunkVertices.count;i++){
        const h=trunkVertices.getY(i)+.5;
        trunkVertices.setX(i,trunkVertices.getX(i)+1.6*h*h);
    }
    trunk.computeVertexNormals();
    const trail=new T.BoxGeometry(),paintedTrail=trailMaterial(loader);
    const roof=new T.SphereGeometry(.5,32,12,0,Math.PI*2,0,Math.PI*.52);
    const straw=mat.clone();
    straw.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec2 thatch;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            thatch=uv;
            transformed.y+=.035*sin(uv.x*94.25)*(1.-uv.y);`);
        shader.fragmentShader='varying vec2 thatch;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            float strand=sin(490.*thatch.x+2.*sin(201.*thatch.x));
            float skirt=fract(thatch.y*6.+.05*strand);
            diffuseColor.rgb*=.76+.19*strand+.29*skirt-.29*smoothstep(.85,1.,skirt);`);
    };
    const volcano=new T.CylinderGeometry(.115,.67,1,23,6);
    const basalt=volcano.attributes.position;
    for(let i=0;i<basalt.count;i++){
        const x=basalt.getX(i),y=basalt.getY(i),z=basalt.getZ(i);
        const a=Math.atan2(z,x), k=1+.15*Math.sin(7*a+2*y)+.11*Math.sin(5*a-3*y);
        basalt.setXYZ(i,x*k,y+.036*Math.sin(4*a-5*y),z*k);
    }
    volcano.computeVertexNormals();
    function buildLandscape(course) {
        const forest=new T.Group();scene.add(forest);
        const approach=new T.Group();forest.add(approach);
        forest.userData.approach=approach;
        const entranceBatches=new Map(), courseBatches=new Map(), temp=new T.Object3D();
        let batches=entranceBatches;
        const limits=[-36,...course.turns.map(([at])=>at),course.length];
        const segments=limits.slice(1).map((end,i)=>{
            const start=limits[i],p=trackPoint(course,start),q=trackPoint(course,end);
            return {start,end,p,dx:(q.x-p.x)/(end-start),dz:(q.z-p.z)/(end-start)};
        });
        function put(shape,color,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0,along=0) {
            const at=trackPoint(course,-z),cs=Math.cos(at.heading),sn=Math.sin(at.heading);
            const wx=at.x+cs*x+sn*along,wz=at.z+sn*x-cs*along;
            // Keep scenery from the approach off the perpendicular exit lane.
            if(Math.abs(x)>3 && y+sy/2>0 && segments.some(({start,end,p,dx,dz})=>{
                if(-z>=start && -z<=end)return false;
                const u=wx-p.x,v=wz-p.z;
                const nearest=Math.max(0,Math.min(end-start,u*dx+v*dz));
                return Math.hypot(u-nearest*dx,v-nearest*dz)<2.75+Math.max(sx,sz)*.5;
            }))return;
            temp.position.set(wx,y,wz);temp.scale.set(sx,sy,sz);temp.rotation.set(rx,ry-at.heading,rz,'YXZ');temp.updateMatrix();
            if(!batches.has(shape))batches.set(shape,[]);
            batches.get(shape).push([temp.matrix.clone(),new T.Color(color)]);
        }
        let seed=8925;
        function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
        const basalt=[0x44655c,0x708670,0x647169,0x91a96d], paving=trailTints[courses.indexOf(course)];
        const green=[0x346748,0x4f8050,0x628d4d,0x235c49,0x7b9c4d];
        const pick=colors=>colors[Math.floor(random()*colors.length)];
        function palm(x,z,height) {
            const tilt=(random()-.5)*.22;
            put(trunk,0xc49f7a,x,height*.5-.73,z,.40,height,.42,0,0,tilt);
            const crown=x+.64-height*.50*Math.sin(tilt);
            for(const side of [-1,1]){
                put(rock,0x8e682f,crown+side*.16,height-.91,z+.08,.42,.52,.43);
                put(rock,0xb18d38,crown+side*.14,height-.88,z-.13,.37,.43,.43);
            }
            for(let i=0;i<9;i++)
                put(frond.geo,pick(green),crown,height-.72,z,.98+random()*.64,2.6,2.8+random()*1.3,(random()-.55)*.58,i*.698+tilt);

        }
        const [lagoon,lava,fern,cliffs,plains,falls]=courses.map(c=>c===course);
        for(let j=-36;j<course.length;j++){
            if(j===0)batches=courseBatches;
            if(openSpan(course,j))continue;
            if(course.turns.some(([at])=>Math.abs(j-at)<=2))continue;
            const z=-j;
            put(trail,paving,0,-.26,z,5.12,.52,1.002);
            for(const s of [-1,1]){
                const x=s*2.65;
                // The capstones and broken mossy edges sit outside the lanes.
                put(rock,pick(basalt),s*2.67,-.26,z,.57,.64,1.33,0,.08*Math.sin(j));
                if((j+3*s)%5===0 && !lava){
                    for(let n=-2;n<=2;n++){
                        put(leaf,n%2?0x668e33:0x9fb535,s*2.6,.01,z+n*.052,.18,.44,.48,
                            -.4-Math.cos(n)*.25,s*1.3+n*.52);
                    }
                }
                if(j%4===0){
                    put(rock,lava?0x604b48:0x467041,s*(8.8+random()*2),-1.35,z,7.7,2.6,7.2);
                    put(rock,pick(basalt),s*(4+random()*5),-.58,z,2+random()*2,1.6,2.3);
                    const fx=s*(3.1+random()*1.5);
                    const size=.77+random()*.5, shrub=lava || plains?3:2;
                    put(flora.shapes[shrub],0xfffbe3,fx,-.31,z,2.65*size,1.36*size,1);
                    if(!lava && !plains && j%8===0){
                        // Heliconia spikes rise through the low ferns.
                        const bx=s*3.22;
                        for(let n=0;n<5;n++){
                            const sign=n%2 ? -1 : 1;
                            put(leaf,n<3 ? 0xf53217 : 0xff9134,bx,.48+n*.112,z+.26,.16,.39,.37,-.8,sign*1.16);
                        }
                    }
                }
                if(j%7===0){
                    const x=s*(5.1+random()*4.5);
                    if(lagoon){
                        const h=4.4+random()*3;
                        if(j%21===0)palm(x,z,h);
                        else put(flora.shapes[0],0xfff7e2,x,-.54,z,h*.77,h,1);
                        put(rock,0x779240,x,-1.03,z,4.9,1.2,3.9);
                    }
                    else if(lava){
                        put(rock,0x413544,x,.14,z,3,2.9,3.7);
                        for(let i=0;i<6;i++){
                            const height=1.16+.75*Math.sin(x+i*1.35);
                            put(rock,i%2?0x54404a:0x855c4c,x-s*1.12,height*.28-.53,z+i-2.5,
                                1.45,height,1.85,.12,i,.21);
                        }
                        put(box,0xe87638,x,.12,z+1.7,2,.06,.15,0,.32);
                        if(j%21===0){
                            const height=7+Math.cos(x)*2;
                            put(volcano,0x62474a,x*2.4,1.7,z,15,height,14,0,x);
                        }
                    }else if(fern){
                        put(flora.shapes[2],0x7ad57c,x,-.42,z,5.2,2.3,1);
                        put(trunk,0xa29366,x-.41,1.38,z,.35,3.5,.4);
                        for(let k=0;k<12;k++)
                            put(frond.geo,k%2?0x99bc89:0x648b6a,x,2.9,z,.58,1.3,2.8,-.3,k*.524);
                    }else if(cliffs){
                        for(let i=0;i<5;i++){
                            const rise=.93+1.2*Math.sin(x+i*1.5)**2;
                            put(rock,i%2?0xad927c:0x86766b,x+s*.66*Math.sin(i),rise*.43-1.01,z+i-2,
                                3.5,rise,2.06,.03,.23*i,.19);
                        }
                        put(flora.shapes[2],0xd4cf86,x,.27,z,2.64,1.36,1);
                        if(j%21===0){
                            for(let k=0;k<7;k++){
                                const height=1.8+2*Math.sin(k*.97)**2;
                                put(spray,k%2?0xc5e9e5:0xe3f4ea,x+Math.sin(k)*.38,height*.5,z+Math.cos(k)*.33,.36,height,.38,0,0,Math.sin(k)*.22);
                            }
                        }
                    }else if(plains){
                        put(rock,0x919049,x,-.56,z,7,2.1,8);
                        for(let k=0;k<18;k++){
                            const blade=x+.85*Math.sin(k*1.64);
                            put(leaf,k%2?0xd4ae4d:0x938538,blade,.35,z+2.8*Math.cos(k),.22,.65,1.14,-1.10,k);
                        }
                        put(flora.shapes[2],0xf2c578,x,.22,z-.4,3.55,1.54,1);
                        if(j%21===0)put(rock,0x77604f,x*2,.7,z,7,4.2,9);
                    }else if(falls){
                        const wall=s*(8.3+.42*Math.sin(x)),lip=4.4+random()*3;
                        put(rock,0x44665d,wall+s*.45,lip*.43,z,5.3,lip*1.36,7.4);
                        for(const side of [-1,1]){
                            const h=lip*(.66+.23*Math.cos(x+side));
                            put(rock,0x456a56,wall-s*1.64,h*.44,z+side*2.45,3.4,h*1.4,3.1);
                            put(flora.shapes[2],0xa6dbc0,wall-s*2.7,h*.78,z+side*2.5,4.3,2.3,1);
                        }
                        put(flora.shapes[1],0x97c6ad,wall,lip*.8,z+.64,6.1,4.6,1);
                        if((j/7+s)%3===0 || j===14){
                            for(let k=-1;k<=1;k++){
                                const waterX=wall-s*(2.58+.2*Math.cos(k));
                                put(waterfall,k?0x92cdde:0xc0e6e8,waterX,lip*.49,z+k*.57,.62,lip*1.09,.75,0,0,-s*.11);
                                put(spray,0xe5f7f1,waterX-s*.39,.05,z+k*.68,1.52,.84,1.5);
                            }
                            put(rock,0xccdfd3,wall-s*3.4,-.27,z,2.4,.7,2.8);
                        }
                    }
                }
                if((lagoon || fern || falls) && j%11===0){
                    const tx=s*(10+random()*10), ht=5+random()*7;
                    put(rock,0x799065,tx,-1.10,z,8,1.55,7);
                    put(flora.shapes[1],0xe5efdc,tx,-.43,z,ht*1.23,ht,1);
                }
                if(j%20===6){
                    put(pole,0x534d39,x,.72,z,.18,1.6,.18);
                    put(pole,0xbc965b,x,1.44,z,.35,.25,.35);
                    put(flame,0xff8b40,x,1.85,z,.32,.84,.32);
                    put(flame,0xffdf83,x,1.89,z+.08,.19,.55,.19);
                }
            }
            if(lagoon && j%36===14){
                const x=7;
                put(box,0xa68159,x,.3,z,4.4,.35,3.2);
                for(const sx of [-1,1])for(const sz of [-1,1])
                    put(pole,0x835c3c,x+sx*1.55,1.35,z+sz, .18,2,.18);
                put(roof,0xc18d53,x,2.28,z,5.5,3.1,4.5);
                for(const side of [-1,1]){
                    put(box,0x7c4935,x,.93,z+side,3.24,.14,.16);
                    put(box,0xffc666,x,2.15,z+side,3.5,.12,.20);
                }
                put(pole,0x997048,x,2.24,z,5.55,.17,4.58);
            }
        }
        for(const [at,dir] of course.turns){
            const x=-dir*2.85,z=3-at;
            // Fill the shared 5 m square once. Its two open sides connect the legs.
            put(trail,paving,0,-.26,-at,5.12,.52,5.01);
            put(box,pick(basalt),-dir*2.55,-.16,-at,.37,.47,5.49);
            put(box,pick(basalt),0,-.16,-at,5.45,.47,.37,0,0,0,2.55);
            put(pole,0x795537,x,.85,z,.15,1.7,.15);
            put(box,0xe7a344,x,1.62,z,1.48,.96,.17);
            put(box,0x0c3740,x,1.62,z+.05,1.36,.84,.18);
            for(const offset of [-.29,.21])for(const side of [-1,1]){
                put(box,0xffe176,x+offset,1.62+side*.145,z+.16,.48,.14,.06,0,0,-dir*side*.77);
            }
            // Inlaid arrowheads delineate the outside of the bend.
            for(const dx of [-1,0,1])for(const side of [-1,1]){
                put(box,0x07494c,dx,.009,-at,1.04,.022,.29,0,-dir*side*.64,0,1.52+side*.28);
                put(box,0xffce63,dx,.023,-at,.91,.018,.14,0,-dir*side*.64,0,1.52+side*.28);
            }
        }
        for(const at of [...course.gaps.map(g=>g-2),course.cable.at+1]){
            put(box,0x123a3c,0,.009,-at-.14,4.17,.025,.70);
            for(const dz of [-.18,.46])put(box,0xeaa74d,0,.025,-at-dz,4.19,.025,.074);
            for(let i=-2;i<=2;i++)for(const side of [-1,1]){
                put(box,0xffcb51,i*.79+side*.15,.026,-at-.16,.41,.022,.155,0,-side*.56);
            }
        }
        // Poles straddle the zip lane; a sagging cable joins the crossarms.
        const cable=course.cable, laneX=cable.lane*1.55;
        for(const d of [cable.at,cable.end]){
            const y=cableHeight(cable,d)+.40;
            const side=laneX<0?-1:1;
            put(pole,0x825837,side*2.66,y/2,-d,.28,y,.28);
            put(box,0xa57d51,(side*2.66+laneX)/2,y,-d,Math.abs(side*2.66-laneX)+.18,.2,.22);
        }
        for(let d=cable.at;d<cable.end;d++){
            const y=cableHeight(cable,d)+.40, next=cableHeight(cable,d+1)+.40;
            put(box,0x453830,laneX,(y+next)/2,-d-.5,.045,.045,Math.hypot(1,next-y)+.02,Math.atan(next-y));
        }
        // Leave space above both a jumping runner and the chase camera.
        const end=-course.length, lintel=4.4;
        for(const x of [-2.68,2.68]){
            put(pole,0x7c4935,x,(lintel+.32)*.5,end,.46,lintel+.32,.46);
            for(const h of [.32,.55,lintel-.64,lintel-.42,lintel+.39]){
                put(pole,0xe4a951,x,h,end,.54,.13,.54);
            }
            put(flame,0xff7e19,x,lintel+.76,end,.44,1.1,.44);
        }
        put(box,0x774031,0,lintel,end,6.3,.58,.37);
        for(const h of [lintel-.27,lintel+.29])put(box,0xefad54,0,h,end,6.39,.10,.42);
        put(box,0x135e62,0,lintel,end+.24,.84,.84,.17,0,0,Math.PI/4);
        for(let i=-5;i<=5;i++){
            const size=i===0?.5:.22;
            put(box,0xffcb55,i*.46,lintel,end+(i===0?.37:.2),size,size,.12,0,0,Math.PI/4);
        }
        const surfaces=new Map([[trunk,bark],[roof,straw],[rock,terrain.rock],[volcano,terrain.volcano],[waterfall,terrain.cascade],[frond.geo,frond.mat],[trail,paintedTrail],[leaf,leaves],[spray,foam],[flame,glow],
            ...flora.shapes.map(shape=>[shape,flora.mat])]);
        for(const [group,parts] of [[approach,entranceBatches],[forest,courseBatches]])for(const [shape,instances] of parts){
            const mesh=new T.InstancedMesh(shape,surfaces.get(shape)||mat,instances.length);
            mesh.castShadow=shape!==spray && shape!==frond.geo && !flora.shapes.includes(shape);mesh.receiveShadow=true;
            instances.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
            group.add(mesh);
        }
        forest.visible=false;
        return forest;
    }
    const landscapes=new Map(), route=new T.Group();scene.add(route);
    const paletteEnd=new T.Color();
    function landscapeFor(course){
        if(!landscapes.has(course)){
            const landscape=buildLandscape(course);
            route.add(landscape);landscapes.set(course,landscape);
        }
        return landscapes.get(course);
    }
    let activeCourse,forest;
    const materials=new Map();
    function piece(parent,shape,color,x,y,z,sx,sy,sz) {
        if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.84}));
        const obj=new T.Mesh(shape,materials.get(color));
        obj.castShadow=true;obj.receiveShadow=true;
        obj.position.set(x,y,z);obj.scale.set(sx,sy,sz);parent.add(obj);return obj;
    }
    const ripples=waterMaterial(sprayTime);
    // Concentrate vertices near the runner, where the swells and impact rings are visible.
    const ocean=new T.PlaneGeometry(2,2,96,96).rotateX(-Math.PI/2);
    const positionsXZ=ocean.attributes.position;
    for(let i=0;i<positionsXZ.count;i++){
        const x=positionsXZ.getX(i),z=positionsXZ.getZ(i);
        positionsXZ.setXYZ(i,160*x*Math.abs(x),0,(z<0?211:99)*z*Math.abs(z));
    }
    const water=new T.Mesh(ocean,ripples.mat);
    water.position.y=seaLevel;water.receiveShadow=true;scene.add(water);

    const droplets=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
        new T.MeshBasicMaterial({color:0xd6f5ed}),16);
    droplets.frustumCulled=false;droplets.count=0;scene.add(droplets);
    const dropTransform=new T.Object3D();

    const cave=new T.Group();
    scene.add(cave);
    const positions=[], colors=[];
    for(const face of caveFaces){
        const color=new T.Color(face.color);
        for(const [x,y,d] of face.vertices){
            positions.push(x,y,-d);
            colors.push(color.r,color.g,color.b);
        }
    }
    const shell=new T.BufferGeometry();
    shell.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    shell.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    shell.computeVertexNormals();
    const vault=new T.Mesh(shell,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1}));
    vault.castShadow=vault.receiveShadow=true;cave.add(vault);
    const floor=piece(cave,box,0x544c43,0,-.043,-5.5,6.25,.12,8.4);
    floor.castShadow=false;
    for(let i=0;i<32;i++){
        const d=1.55+(i*.731%1)*7.8, x=(i*.38197%1-.5)*5.9;
        const shard=piece(cave,rock,i%3?0x655d52:0x48494a,x,.027,-d,.16+i%5*.08,.037,.10+i%3*.05);
        shard.rotation.y=i*1.4;
    }
    for(let i=0;i<16;i++){
        const side=i%2?1:-1, d=1.45+i*.49;
        piece(cave,rock,i%3?0x485056:0x625f59,side*(2.95+.19*Math.sin(i)),.10,-d,1.25,.85,1.5);
        piece(cave,cone,0x404954,side*(1.45+.30*Math.cos(i)),3.70,-d,.35,.72,.44,Math.PI);
    }
    const looseStone=piece(cave,rock,0xb28c69,.09,.14,-tripStoneAt,.74,.42,.55);
    const caveLight=new T.PointLight(0xffc599,17,10,2);
    caveLight.position.set(-1.8,2.2,-3.6);cave.add(caveLight);
    cave.visible=false;
    const poseRunner=createRunner(scene);
    const beastFrame=new T.Group();scene.add(beastFrame);
    const posePursuer=createPursuer(beastFrame);
    const shadow=new T.Mesh(new T.CircleGeometry(1,20),new T.MeshBasicMaterial({color:0x29382d,transparent:true,opacity:.38,depthWrite:false}));
    const penumbra=document.createElement('canvas');penumbra.width=penumbra.height=64;
    const ink=penumbra.getContext('2d'),radial=ink.createRadialGradient(32,32,2,32,32,31);
    radial.addColorStop(0,'white');radial.addColorStop(.52,'#ffffffbb');radial.addColorStop(1,'#ffffff00');
    ink.fillStyle=radial;ink.fillRect(0,0,64,64);shadow.material.map=new T.CanvasTexture(penumbra);
    shadow.rotation.x=-Math.PI/2;scene.add(shadow);
    const objects=new Map();
    const timber=new T.CylinderGeometry(.49,.51,1,24);
    function log(g,y,diameter,length){
        const beam=piece(g,timber,0xffffff,0,y,0,diameter,length,diameter);
        beam.material=bark;beam.rotation.z=Math.PI/2;
        for(const side of [-1,1])for(const i of [-1,0,1]){
            const radius=diameter+.028;
            const x=side*(length*.385+i*.056);
            const binding=piece(g,timber,i?0xedbb65:0x86341c,x,y,0,radius,.058,radius);
            binding.rotation.z=Math.PI/2;
        }
    }
    function build(kind){
        const g=new T.Group();
        if(kind==='gem'){
            const crystal=jewel.clone();
            crystal.scale.set(.58,.58,.58);
            g.add(crystal);
        }else if(kind==='hurdle'){
            log(g,.29,.67,5.05);
            for(const x of [-1.94,1.94]){
                piece(g,box,0x144546,x,.31,.33,.33,.33,.036).rotation.z=Math.PI/4;
                piece(g,box,0xffdf71,x,.31,.36,.21,.21,.038).rotation.z=Math.PI/4;
            }
            piece(g,pole,0xbc9864,-1.05,.45,0,.20,.6,.20).rotation.z=.65;
        }else{
            const gate=kind==='gate',y=gate?1.46:.335;
            if(gate)for(const s of [-1,1])piece(g,pole,0x654936,s*.71,.92,0,.18,1.84,.18);
            for(const dy of [-.15,.13]) log(g,y+dy,.36,1.58);
            piece(g,box,0x153945,0,y,.15,.31,.31,.05).rotation.z=Math.PI/4;
            piece(g,box,0xe9b26b,0,y,.17,.18,.18,.04).rotation.z=Math.PI/4;
        }
        scene.add(g);return g;
    }
    const grip=new T.Group();scene.add(grip);
    piece(grip,box,0xe8b257,0,.22,0,.07,.44,.07);
    piece(grip,box,0xffd383,0,0,0,.72,.10,.13);
    const free={barrier:[],gate:[],gem:[],hurdle:[]};
    const shotPosition=new T.Vector3(),shotTarget=new T.Vector3(),shotDirection=new T.Vector3();
    let prevW=0,prevH=0,previousRatio=0;
    return function draw(state,distance,p,entities,t,menu,chase,course,pickups){
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w || !h)return;
        sprayTime.value=t;
        const ratio=renderPixelRatio(w,h);
        if(w!==prevW || h!==prevH || ratio!==previousRatio){
            renderer.setDrawingBufferSize(w,h,ratio);
            prevW=w;prevH=h;previousRatio=ratio;
        }
        const aspect=w/h, narrow=1-T.MathUtils.smoothstep(aspect,.65,1.12);
        const sway=Math.sin(t*.19)*.34;
        const lift=Math.min(1.5,Math.max(0,p.y));
        const rush=state==='playing' ? T.MathUtils.smoothstep(p.speed,8,12) : 0;
        camera.fov=56+10*narrow+3*rush+4*(p.grip||0);
        const verticalFov=T.MathUtils.degToRad(camera.fov);
        const chaseDepth=Math.max(5.0,2.32/(Math.tan(verticalFov/2)*aspect));
        camera.setViewOffset(w,h,-w*menu*(.22-.18*narrow),h*menu*narrow*.24,w,h);
        const catchFocus=chase.stumble*(1-menu);
        camera.position.set(T.MathUtils.lerp(p.x*.31,p.x+3.95,catchFocus)+(-1.25+sway*.45)*menu,
            3.17+.24*lift-.17*p.crouch-.058*(p.land||0)-.79*menu-.75*catchFocus,
            T.MathUtils.lerp(T.MathUtils.lerp(chaseDepth,3.85+narrow*.7,menu),2.05,catchFocus));
        camera.lookAt(p.x*(.22+.78*catchFocus),.93+.23*lift-.47*catchFocus,-4.35+menu*3.7+5.11*catchFocus);
        // Look diagonally across the grip. A centred camera would travel
        // directly through the cable, especially under the crossbar.
        if(p.riding || (state==='playing' && distance>course.cable.at-4 && distance<course.cable.end+12)){
            const pan=T.MathUtils.smoothstep(distance,course.cable.at-4,course.cable.at+3)
                *(1-T.MathUtils.smoothstep(distance,course.cable.end+6,course.cable.end+12));
            const side=course.cable.lane>0 ? -1 : 1;
            camera.position.x+=side*pan*(1.9-.7*narrow);
            camera.position.y-=pan*.71;
            camera.lookAt(p.x*.22,.93+.23*lift+.27*pan,-4.35+pan*1.75);
        }
        camera.rotateZ(-.024*(p.pivot?.lean||0)-.009*(p.lean||0));
        const opening=state==='intro';
        cave.visible=course===courses[0] && !chase.completedDistance && (opening || (state==='playing' && distance<20));
        if(cave.visible){
            cave.position.z=chase.runIn+(opening?0:distance);
            const roll=opening?chase.stone:1;
            looseStone.position.set(.09+1.02*roll,.14+.18*Math.sin(Math.PI*roll),-tripStoneAt+.49*roll);
            looseStone.rotation.z=-2.65*roll;
        }
        if(opening){
            const focus=T.MathUtils.smoothstep(chase.intro,3.30,3.93);
            const follow=T.MathUtils.smoothstep(chase.intro,5.55,7.50);
            const trip=p.fallen+p.kneeling;
            camera.getWorldDirection(shotDirection).multiplyScalar(5).add(camera.position);
            // Track the walk, then cut in beside the waking head.
            shotPosition.set(-1.36-.30*trip,1.45,3.3+.8*narrow);
            shotPosition.lerp(shotTarget.set(-.50,1.02,chase.lead-.98),focus);
            camera.position.lerp(shotPosition,1-follow);
            shotTarget.set(.04+focus*1.40,.91-.44*trip*(1-focus),-.40+focus*(chase.lead+.41));
            camera.lookAt(shotDirection.lerp(shotTarget,1-follow));
            // Open on the navigator before cutting to the stone at his feet.
            if(chase.intro<2.15) {
                const pull=chase.intro/2.15;
                camera.position.set(-.32-.93*pull,1.57-.29*pull,-.79-.93*pull-.29*narrow);
                camera.lookAt(0,1.49-.28*pull,-.04);
            }
        }
        if(state==='playing' && p.impact){
            const fallShot=Math.sin(Math.PI*p.impact.phase)**2;
            camera.getWorldDirection(shotDirection);
            shotDirection.multiplyScalar(5).add(camera.position);
            const side=p.lane<0 ? 1 : -1;
            camera.position.lerp(shotPosition.set(p.x+side*(1.65+.4*narrow),1.9,chaseDepth-.75),fallShot);
            camera.lookAt(shotDirection.lerp(shotTarget.set(p.x-.16,.50,0),fallShot));
        }
        if(p.drop){
            const follow=T.MathUtils.smoothstep(p.drop.phase,0,.9)*(1-menu);
            camera.position.y-=.48*follow;
            camera.getWorldDirection(shotDirection).multiplyScalar(5).add(camera.position);
            camera.lookAt(shotDirection.lerp(shotTarget.set(p.x,Math.max(-2.1,p.y+.62),0),follow*.85));
        }
        if(chase.hold>0 && state!=='start'){
            const closeUp=T.MathUtils.smoothstep(chase.hold,0,1.12);
            // Let the grab read in profile first, then fill the results
            // backdrop with the face while keeping the clasp in view.
            const portraitZoom=state==='over'?menu:0;
            camera.position.lerp(shotPosition.set(p.x+2.85-1.84*portraitZoom,
                1.45-.10*portraitZoom,-.46+.46*portraitZoom),closeUp);
            shotTarget.set(p.x,.87+.15*portraitZoom,1.16);
            camera.getWorldDirection(shotDirection);
            shotDirection.multiplyScalar(3.5).add(camera.position).lerp(shotTarget,closeUp);
            camera.lookAt(shotDirection);
        }
        const strideDistance=state==='intro' ? chase.runIn : chase.completedDistance+distance+(chase.runIn || 0);
        if(course!==activeCourse){
            for(const land of landscapes.values())land.visible=false;
            forest=landscapeFor(course);forest.position.set(0,0,0);forest.rotation.y=0;
            forest.visible=true;activeCourse=course;
        }
        forest.userData.approach.visible=!chase.completedDistance;
        const index=courses.indexOf(course);
        const previous=courses[(index+courses.length-1)%courses.length];
        const back=landscapes.get(previous);
        if(back){
            back.visible=chase.completedDistance>0 && distance<18;
            if(back.visible){
                const end=trackPoint(previous,previous.length),cs=Math.cos(end.heading),sn=Math.sin(end.heading);
                back.rotation.y=end.heading;back.position.set(-cs*end.x-sn*end.z,0,sn*end.x-cs*end.z);
            }
        }
        const nextCourse=courses[(index+1)%courses.length];
        const blend=T.MathUtils.smoothstep(distance,course.length-18,course.length);
        scene.fog.color.setHex(course.fog).lerp(paletteEnd.setHex(nextCourse.fog),blend);
        water.material.color.setHex(course.water).lerp(paletteEnd.setHex(nextCourse.water),blend);
        if(distance>course.length-65){
            const next=landscapeFor(nextCourse),end=trackPoint(course,course.length);
            next.visible=true;next.userData.approach.visible=false;
            next.position.set(end.x,0,end.z);next.rotation.y=-end.heading;
        }else if(landscapes.has(nextCourse))landscapes.get(nextCourse).visible=false;
        const origin=viewPoint(course,distance,chase,p),cs=Math.cos(origin.heading),sn=Math.sin(origin.heading);
        sky.rotation.y=origin.heading;
        ripples.origin.value.set(origin.x,origin.z);ripples.heading.value.set(cs,sn);
        const splash=p.drop?.splash;
        if(splash && t-splash.time<3)
            ripples.impact.value.set(splash.x,splash.z,t-splash.time,splash.strength);
        else ripples.impact.value.set(0,0,-1,0);
        droplets.count=0;
        forEachSplashDrop(splash,t,(x,y,z,radius)=>{
            const dx=x-origin.x,dz=z-origin.z;
            dropTransform.position.set(cs*dx+sn*dz,y,-sn*dx+cs*dz);
            dropTransform.scale.set(radius,1.65*radius,radius);
            dropTransform.updateMatrix();
            droplets.setMatrixAt(droplets.count++,dropTransform.matrix);
        });
        if(droplets.count)droplets.instanceMatrix.needsUpdate=true;
        route.rotation.y=origin.heading;
        route.position.set(-cs*origin.x-sn*origin.z,0,sn*origin.x-cs*origin.z);
        function place(obj,d,x,y){
            const point=routePoint(course,d,x),dx=point.x-origin.x,dz=point.z-origin.z;
            obj.position.set(cs*dx+sn*dz,y,-sn*dx+cs*dz);
            obj.rotation.y=origin.heading-point.heading;
        }
        const gripAt=p.riding?distance:course.cable.at;
        grip.visible=p.riding || distance<course.cable.at+1;
        place(grip,gripAt,course.cable.lane*1.55,cableHeight(course.cable,gripAt));
        const behind=.8+chase.lead;
        beastFrame.visible=!chase.failure && !openSpan(course,distance-behind);
        place(beastFrame,distance-behind,chase.x,0);
        beastFrame.translateX(-chase.x);
        beastFrame.translateZ(-behind);
        const bite=posePursuer(state,p,t,chase);
        const runnerPosition=poseRunner(state,strideDistance,p,t,menu,chase.stumble,bite,chase.hold,chase.intro);
        shadow.visible=!openSpan(course,distance) && !chase.failure;
        shadow.position.set(runnerPosition.x,.018,.02+runnerPosition.z);shadow.scale.set(.42+lift*.11,.66+lift*.09,1);
        shadow.material.opacity=.49-lift*.19;
        effects.begin();
        for(const [e,obj] of objects)if(!entities.includes(e) || e.at-distance>55){obj.visible=false;free[e.kind].push(obj);objects.delete(e);}
        for(const e of entities){
            if(e.at-distance>55) continue;
            let obj=objects.get(e);
            if(!obj){obj=free[e.kind].pop()||build(e.kind);objects.set(e,obj);}
            obj.visible=e.kind!=='gate' || e.at-distance>-1.5;
            place(obj,e.at,e.x,0);
            if(e.kind==='barrier'){
                const topple=e.struckAt===undefined ? 0 : T.MathUtils.smoothstep(t-e.struckAt,0,.30);
                obj.rotation.x=-1.55*topple;
                obj.position.y=.18*topple;
            }
            if(e.kind==='gem'){
                const scale=1-T.MathUtils.smoothstep(e.at-distance,17,28);
                obj.visible=scale>0;
                if(!obj.visible) continue;
                obj.scale.setScalar(scale);
                obj.rotation.y=t*1.7+e.at*.29;
                obj.position.y=e.height+Math.sin(t*3+e.at*.55)*.035;
                effects.jewel(obj.position,t*4+e.at,scale);
            }
        }
        effects.finish(pickups,t);
        renderer.render(scene,camera);
    };
}
