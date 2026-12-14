import * as T from './vendor/three.module.min.js';

// Pool the entire trail's glow and sparkles into two draws. Their positions
// are in camera-relative metres, so they follow the chase around corners.
export function createEffects(scene) {
    const transform = new T.Object3D();
    function batch(star, capacity) {
        const tile = document.createElement('canvas');
        tile.width = tile.height = 64;
        const brush = tile.getContext('2d');
        const light = brush.createRadialGradient(32,32,0,32,32,32);
        light.addColorStop(0, '#ffffff');
        light.addColorStop(.4, '#ffffff60');
        light.addColorStop(1, '#ffffff00');
        brush.fillStyle = light;
        if (star) {
            brush.beginPath();
            brush.moveTo(32,0);
            for (const [x,y] of [[64,32],[32,64],[0,32],[32,0]]) brush.quadraticCurveTo(32,32,x,y);
            brush.fillStyle = 'white';
            brush.fill();
        } else brush.fillRect(0,0,64,64);
        const mesh = new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
            map:new T.CanvasTexture(tile), transparent:true, depthWrite:false, blending:T.AdditiveBlending
        }),capacity);
        mesh.frustumCulled=false;
        mesh.count=0;
        scene.add(mesh);
        return mesh;
    }
    const halo=batch(false,64), spark=batch(true,128);
    const amber=new T.Color(0xff9e18), flash=new T.Color(0xffffc2);
    function add(mesh, color, x,y,z, size, angle=0) {
        if (size<=0 || mesh.count>=mesh.instanceMatrix.count) return;
        transform.position.set(x,y,z);
        transform.scale.setScalar(size);
        transform.rotation.z=angle;
        transform.updateMatrix();
        mesh.setMatrixAt(mesh.count, transform.matrix);
        mesh.setColorAt(mesh.count++, color);
    }
    return {
        begin() { halo.count=spark.count=0; },
        jewel({x,y,z}, phase, scale) {
            add(halo,amber,x,y,z,scale*(.78+.05*Math.sin(phase)));
            add(spark,flash,x+.14*Math.cos(phase),y+.12,z+.21,scale*.25*Math.max(0,Math.sin(phase))**4,.23);
        },
        finish(pickups,time) {
            for (const pickup of pickups) {
                const t=(time-pickup.time)/.48;
                const radius=.14+.71*(1-(1-t)**2);
                for (let i=0;i<10;i++) {
                    const angle=i*2.4+pickup.time*3;
                    const r=radius*(i%2 ? .74 : 1);
                    add(spark,i%3 ? flash : amber,
                        pickup.x+Math.cos(angle)*r, pickup.height+Math.sin(angle)*r+t*(1.2-t),
                        .32+t*(.8+Math.cos(i*3)),(.18+.09*Math.cos(i))*(1-t),angle+.7*t);
                }
            }
            for (const group of [halo,spark]) if (group.count) {
                group.instanceMatrix.needsUpdate=true;
                group.instanceColor.needsUpdate=true;
            }
        }
    };
}

export function createJewel() {
    const profile=[[0,-.51],[.39,-.06],[.42,.025],[0,.53]];
    const shape=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),6).toNonIndexed();
    const colors=[];
    const gold=[0xffbc0c,0xffeb54,0xffa411,0xffdc2e,0xffad0a,0xfff980];
    const color=new T.Color();
    // Flat faces with a bright girdle and a darker point.
    const pos=shape.attributes.position;
    for (let i=0;i<pos.count;i++) {
        const side=Math.floor(i/18), band=Math.floor(i%18/6);
        color.setHex(band===1 ? 0xfff8ae : gold[(side+band)%6]);
        if (!band) color.lerp(new T.Color(0xff6800),pos.getY(i)<-.4 ? .84 : .16);
        if (pos.getY(i)>.48) color.lerp(new T.Color(0xfffee0),.72);
        colors.push(...color.toArray());
    }
    shape.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    return new T.Mesh(shape,new T.MeshBasicMaterial({vertexColors:true}));
}
