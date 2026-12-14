import * as T from './vendor/three.module.min.js';
import {facePaint} from './navigator-paint.js';

// A continuous facial surface keeps the painted eyelids, nose and mouth
// registered as the animated head turns into profile.
function surface(columns,rows,sample){
    const positions=[],uv=[],indices=[],colors=[];
    for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
        const u=i/columns,v=j/rows;
        const [x,y,z,color]=sample((u-.5)*Math.PI*2,v);
        positions.push(x,y,z);uv.push(u,v);
        if(color)colors.push(color.r,color.g,color.b);
        if(i && j){const n=j*(columns+1)+i;indices.push(n-columns-2,n-1,n,n-columns-2,n,n-columns-1);}
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    if(colors.length)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setIndex(indices);g.computeVertexNormals();
    return g;
}
export function createNavigatorHead(neck){
    const texture=facePaint();
    // Follow the underside of the mandible back into the throat. Each station
    // gives height, half width, front and rear depth in the head's own space.
    const sections=[
        [0,.027,-.059,-.002],[.035,.062,-.089,.025],[.095,.077,-.101,.055],
        [.18,.091,-.098,.068],[.29,.104,-.099,.090],[.42,.111,-.103,.108],
        [.54,.114,-.100,.114],[.66,.111,-.101,.118],[.79,.106,-.097,.110],
        [.9,.086,-.084,.096],[1,.027,-.028,.052]
    ];
    const profile=new T.CatmullRomCurve3(sections.map(([,width,front,back])=>
        new T.Vector3(width,front,back)),false,'catmullrom',.38);
    function headSection(v){
        let i=0;
        while(i<sections.length-2 && v>sections[i+1][0])i++;
        const t=(v-sections[i][0])/(sections[i+1][0]-sections[i][0]);
        return profile.getPoint((i+t)/(sections.length-1));
    }
    const head=surface(96,72,(a,v)=>{
        const {x:width,y:front,z:back}=headSection(v);
        const cos=Math.cos(a),x=Math.sin(a)*width;
        const bulge=(cx,cy,rx,ry)=>Math.exp(-(((x-cx)/rx)**2+((v-cy)/ry)**2));
        const pair=(cx,cy,rx,ry)=>bulge(cx,cy,rx,ry)+bulge(-cx,cy,rx,ry);
        const relief=.020*bulge(0,.49,.018,.138)+.017*bulge(0,.399,.021,.056)
            +.010*pair(.022,.376,.014,.041)+.007*bulge(0,.266,.044,.052)
            +.008*bulge(0,.194,.040,.028)+.012*bulge(0,.12,.043,.065)
            +.014*pair(.070,.442,.037,.092)-.006*pair(.047,.54,.039,.068)
            +.007*pair(.047,.532,.027,.032)
            +.010*pair(.046,.617,.040,.042);
        const z=(front+back)/2-(back-front)/2*Math.sign(cos)*Math.abs(cos)**.86
            -Math.max(0,cos)**2*relief;
        const y=v*.298-.012+.014*(1-v)**12+(.5-.5*cos)*.045*(1-v)**3;
        return [x,y,z];
    });
    // Close the lids by bringing just the eye rows together. No per-frame
    // canvas painting or texture uploads are needed to blink.
    const lids=head.attributes.position.clone(),gaze=lids.clone();
    for(let i=0;i<lids.count;i++){
        const x=Math.abs(head.attributes.uv.getX(i)-.5)*1024;
        const y=(1-head.attributes.uv.getY(i))*512;
        const eye=T.MathUtils.smoothstep(x,16,31)*(1-T.MathUtils.smoothstep(x,107,128));
        const lid=1-T.MathUtils.smoothstep(Math.abs(y-239),17,40);
        lids.setY(i,lids.getY(i)+(y-241)*.00056*eye*lid);
        const iris=1-T.MathUtils.smoothstep(Math.abs(x-64),19,39);
        gaze.setX(i,gaze.getX(i)+.006*iris*lid);
    }
    head.morphAttributes.position=[lids,gaze];
    const face=new T.Mesh(head,new T.MeshStandardMaterial({map:texture,roughness:.92}));
    face.castShadow=true;neck.add(face);

    const ink=new T.Color(0x130e1e),chestnut=new T.Color(0x593338);
    const hairMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.62});
    const shade=t=>ink.clone().lerp(chestnut,t);
    function hair(parent,geo){
        const obj=new T.Mesh(geo,hairMat);
        obj.castShadow=true;parent.add(obj);
    }
    // A swept hairline that drops just ahead of the ears, with a tapered nape.
    function crown(a,v){
        const c=Math.cos(a),s=Math.sin(a),t=v*Math.PI/2;
        const wave=Math.cos(16*a+4*v+1.4*Math.sin(3*a+4*v));
        const r=Math.cos(t)**.72*(1+.022*wave);
        const edge=.157+.064*c-.034*Math.exp(-(((Math.abs(a)-1.28)/.19)**2))
            -.007*Math.cos(6*a)*Math.max(0,c);
        const y=edge+(.319-edge)*Math.sin(t);
        const h=headSection((y+.012)/.298);
        const fit=1-T.MathUtils.smoothstep(v,0,.27);
        return [T.MathUtils.lerp(.128*s*r,(h.x+.003)*s,fit),y,
            T.MathUtils.lerp(.015-.138*c*r+.048*v,
                (h.y+h.z)/2-((h.z-h.y)/2+.003)*Math.sign(c)*Math.abs(c)**.86,fit),
            shade(.10+.15*(wave+1))];
    }
    hair(neck,surface(96,27,crown));
    // Each lock has a wide, fluted middle and two tapered ends. Batching
    // the locks by joint keeps the number of draw calls independent of curl count.
    const batch=new Map();
    function lock(parent,controls,width,tint=1){
        if(!batch.has(parent))batch.set(parent,{positions:[],colors:[],indices:[]});
        const {positions,colors,indices}=batch.get(parent);
        const curve=new T.CatmullRomCurve3(controls.map(p=>new T.Vector3(...p)));
        const steps=24, sides=16;
        const frame=curve.computeFrenetFrames(steps,false),p=new T.Vector3();
        for(let i=0;i<=steps;i++){
            const t=i/steps,bulge=Math.sin(Math.PI*t)**.56*(1.22-.49*t);
            const center=curve.getPointAt(t);
            for(let k=0;k<sides;k++){
                const a=k*Math.PI*2/sides;
                const groove=Math.cos(a*4-2.7*t);
                const r=width*bulge*(1+.12*groove+.06*Math.sin(a*7+t*6));
                p.copy(center).addScaledVector(frame.normals[i],r*Math.cos(a))
                    .addScaledVector(frame.binormals[i],r*.82*Math.sin(a));
                const n=positions.length/3;
                positions.push(p.x,p.y,p.z);
                const color=shade(Math.max(.02,tint*(.21+.15*groove+.075*Math.cos(2*a)+.105*Math.cos(7*a+t*6))*bulge));
                colors.push(color.r,color.g,color.b);
                const next=k===sides-1?n-sides+1:n+1;
                if(i)indices.push(n-sides,next-sides,n,next-sides,next,n);
            }
        }
    }
    const bun=new T.Group();bun.position.set(0,.293,.078);neck.add(bun);
    hair(bun,surface(56,22,(a,v)=>{
        const t=(v-.5)*Math.PI,wave=Math.sin(8*a+4*t);
        const r=Math.cos(t)*(1+.073*wave);
        return [.094*r*Math.sin(a),.067*Math.sin(t)+.053,-.082*r*Math.cos(a)+.012,shade(.22+.13*wave)];
    }));
    for(let i=0;i<10;i++){
        const a=Math.PI*i/5;
        const polar=(r,y,offset)=>[r*Math.sin(a+offset),y,.012-r*.89*Math.cos(a+offset)];
        lock(bun,[polar(.045,.006,-.6),polar(.087,.039,-.21),polar(.088,.078,.27),
            polar(.055,.114,.54),polar(.021,.118,1.04),polar(.009,.099,1.7)],.023);
    }
    // Two intertwined strands encircle the gathered hair at its narrowest point.
    const cord=new T.MeshStandardMaterial({color:0xffb437,roughness:.52,metalness:.27});
    for(const side of [-1,1]){
        const loop=[];
        for(let i=0;i<72;i++){
            const a=i*Math.PI/36,r=.070+.003*side*Math.sin(12*a);
            loop.push(new T.Vector3(r*Math.sin(a),.002+side*(.006+.003*Math.cos(12*a)),r*Math.cos(a)));
        }
        bun.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(loop,true),96,.009,7,true),cord));
    }

    // Meet the tie from both sides of the part. The wind lifts loose curls
    // separately from the close-fitting hair along the temples.
    const loose=new T.Group();loose.position.y=.195;neck.add(loose);
    for(const sign of [-1,1]){
        for(let i=0;i<9;i++){
            const a=sign*(.095+i*.35);
            const flow=[.013,.15,.36,.59,.82,.96].map(v=>{
                const turn=a+sign*(.29*Math.sin(v*6+i*.25)*Math.sin(v*3.15)+.47*v);
                const [x,y,z]=crown(turn,v);
                const root=1-T.MathUtils.smoothstep(v,0,.21);
                return [x*(.98-.11*root),y-.005,z*(1-.13*root)];
            });
            lock(neck,flow,.022+.007*Math.sin(i*2+sign),1.05);
        }
        const sweep=(points,radius)=>lock(loose,points.map(([x,y,z])=>
            [x*sign,y-.195+(sign===1?.008:0),z]),radius);
        sweep([[.041,.234,-.067],[.09,.235,-.071],[.135,.206,-.033],
            [.148,.227,.016],[.134,.245,.011],[.103,.244,-.002]],.019);
        sweep([[.072,.226,-.053],[.128,.221,-.022],[.135,.181,.049],
            [.154,.156,.106],[.171,.185,.129],[.146,.198,.104]],.026);
        sweep([[.092,.208,.004],[.123,.184,.052],[.112,.159,.115],
            [.124,.108,.164],[.149,.132,.168],[.131,.145,.153]],.022);
        sweep([[.033,.16,.104],[.056,.13,.126],[.092,.086,.14],
            [.123,.091,.129],[.122,.111,.111]],.016);
    }
    lock(loose,[[-.019,-.016,.112],[-.042,-.043,.131],[-.03,-.096,.154],
        [-.061,-.119,.161],[-.083,-.091,.163],[-.057,-.076,.157]],.021);
    lock(loose,[[.036,.01,.111],[.068,-.044,.125],[.046,-.082,.148],
        [.023,-.105,.168],[.045,-.126,.165],[.063,-.116,.155]],.018);
    // A few narrower wisps loop back into the larger locks.
    lock(neck,[[.031,.241,-.079],[-.015,.242,-.099],[-.079,.266,-.074],
        [-.119,.264,-.036],[-.134,.29,-.04],[-.117,.311,-.041],[-.099,.299,-.046]],.018);
    lock(neck,[[.067,.236,-.052],[.072,.267,-.089],[.043,.294,-.074],
        [.028,.309,-.046],[.047,.324,-.033],[.059,.315,-.042]],.011);
    lock(neck,[[.002,.235,-.082],[-.028,.237,-.111],[-.069,.252,-.103],
        [-.1,.238,-.085],[-.091,.225,-.083],[-.076,.231,-.082]],.009);
    lock(neck,[[.106,.226,-.042],[.151,.18,-.025],[.168,.197,.001],
        [.151,.205,.019],[.138,.19,.003]],.01);
    lock(bun,[[.03,.03,.025],[.102,.063,.026],[.122,.107,.01],[.095,.128,.012],[.079,.107,.007]],.012);
    for(const [parent,{positions,colors,indices}] of batch){
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
        g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
        g.setIndex(indices);g.computeVertexNormals();hair(parent,g);
    }
    return function animateHead(t,angle,run,wind,velocity,land){
        const blink=(t+2.35)%3.63;
        face.morphTargetInfluences[0]=1-T.MathUtils.smoothstep(Math.abs(blink-.076),.012,.076);
        face.morphTargetInfluences[1]=(.7*Math.sin(2.4*t)-.45*wind)*(1-face.morphTargetInfluences[0]);
        bun.rotation.x=.058*Math.sin(angle*2-.75)*run+.06*land;
        bun.rotation.z=-.09*wind;
        loose.rotation.x=-.15*run+.13*Math.sin(angle*2-.84)*run+.032*velocity-.16*land;
        loose.rotation.y=.21*wind+.055*Math.sin(angle)*run;
    };
}
