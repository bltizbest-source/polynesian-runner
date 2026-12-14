import {turnRadius} from './motion.js';
import {jumpSpeed,gravity} from './guidance.js';
export const laneWidth=1.55;

// Each turn is [distance along the centerline, quarter-turn direction].
export const courses = [
    {name:'Lagoon Coast',switches:[[18,-1],[41,0],[114,-1],[126,0]],
         island:'Sāmoa', length:148, speed:0, fog:0xafdacc, water:0x39a7aa,
        stone:[0xbb9b6b,0xc3a77a,0xbba077,0xcfb68a], turns:[[36,1],[109,-1]],
        gaps:[14,62,132], jumps:[49], cable:{at:71,end:93,lane:0}, obstacles:[[24,0,'barrier'],[122,-1,'gate'],[143,1,'barrier']]},
    {name:'Lava Ridge',switches:[[45,-1],[59,0],[72,1],[134,0]],
         island:'Hawaiʻi', length:174, speed:.8, fog:0xd4ad99, water:0x44363d,
        stone:[0x615455,0x766668,0x685a59,0x594e54], turns:[[38,-1],[128,1]],
        gaps:[17,67,153], jumps:[54,141], cable:{at:86,end:112,lane:1}, obstacles:[[27,1,'barrier'],[77,-1,'gate'],[165,0,'barrier']]},
    {name:'Fern Valley',switches:[[20,-1],[44,0],[95,-1],[155,0]],
         island:'Aotearoa', length:196, speed:1.5, fog:0x9cbeb6, water:0x325851,
        stone:[0x74826d,0x768675,0x617865,0x849684], turns:[[38,1],[88,-1],[166,1]],
        gaps:[16,74,148,184], jumps:[58], cable:{at:106,end:136,lane:-1}, obstacles:[[27,-1,'gate'],[140,1,'barrier'],[194,0,'gate']]},
    {name:'Blowhole Cliffs',switches:[[19,-1],[42,0],[64,1],[122,0],[148,-1],[173,0]],
         island:'Tonga', length:210, speed:1.7, fog:0xa7d4d4, water:0x217689,
        stone:[0xad9d8b,0xbfaf99,0xa59482,0xcdbca4], turns:[[36,-1],[117,1],[167,-1]],
        gaps:[15,60,143,195], jumps:[130,182], cable:{at:76,end:100,lane:1}, obstacles:[[24,0,'barrier'],[68,-1,'gate'],[155,1,'gate']]},
    {name:'Crater Grasslands',switches:[[45,1],[61,0],[98,-1],[129,0],[185,-1],[208,0]],
         island:'Rapa Nui', length:226, speed:1.9, fog:0xc5c9a2, water:0x828147,
        stone:[0xa48261,0xad906c,0xb29a77,0x977957], turns:[[39,1],[92,-1],[180,1]],
        gaps:[16,70,122,201], jumps:[55,106,215], cable:{at:138,end:165,lane:0}, obstacles:[[27,1,'barrier'],[80,-1,'gate'],[191,0,'barrier']]},
    {name:'Waterfall Pass',switches:[[46,1],[63,0],[75,-1],[150,0],[174,1],[219,0]],
         island:'Tahiti', length:244, speed:2.1, fog:0xabc9be, water:0x2d555b,
        stone:[0x586262,0x65706b,0x525c5b,0x708078], turns:[[39,-1],[132,1],[169,-1],[214,1]],
        gaps:[16,71,145,198,233], jumps:[57,184], cable:{at:88,end:119,lane:-1}, obstacles:[[27,-1,'gate'],[80,1,'barrier'],[156,0,'gate'],[225,1,'barrier']]}
];

export function trackPoint(course, distance, laneX=0) {
    let x=0, z=0, heading=0, previous=0;
    // Offset lanes meet on the diagonal of the square junction. This keeps
    // each lane continuous through its own right-angle pivot.
    const halfWidth=turnRadius;
    let shear=0;
    for(const [at,direction] of course.turns){
        const delta=distance-at;
        if(Math.abs(delta)<halfWidth)
            shear=direction*(delta<=0?-1:1)*(1-Math.abs(delta)/halfWidth);
        if(delta<=0)break;
        x+=Math.sin(heading)*(at-previous);
        z-=Math.cos(heading)*(at-previous);
        heading+=direction*Math.PI/2;
        previous=at;
    }
    const forward=distance-previous+laneX*shear;
    return {x:x+Math.sin(heading)*forward+Math.cos(heading)*laneX,
        z:z-Math.cos(heading)*forward+Math.sin(heading)*laneX,heading,shear};
}

export function cableHeight(cable, at) {
    const u=Math.max(0,Math.min(1,(at-cable.at)/(cable.end-cable.at)));
    return 3.05-.7*u-.38*Math.sin(Math.PI*u);
}

export function openSpan(course, at) {
    if(at>=course.cable.at+1.5 && at<course.cable.end-1.5)return 'zipline';
    return course.gaps.some(center=>at>=center-1.5 && at<center+1.5) ? 'gap' : null;
}

// The scenery follows the trail. A runner who misses a bend keeps the
// incoming heading and runs off the outside edge instead.
export function runnerPoint(course, distance, missedTurn, laneX=0) {
    const p=trackPoint(course,missedTurn ?? distance);
    const travel=(missedTurn==null?0:distance-missedTurn)+laneX*p.shear;
    p.x+=Math.sin(p.heading)*travel;
    p.z-=Math.cos(p.heading)*travel;
    return p;
}

// A quarter circle joins the incoming and outgoing lane tangents. Orbit
// the camera around the athlete so it doesn't swing across a side lane.
export function viewPoint(course,distance,chase,player){
    const {pivot,corner,x}=player;
    if(!pivot) return runnerPoint(course,distance,chase.missedTurn,x);
    const at=corner[0], a=trackPoint(course,at-turnRadius,x);
    const b=trackPoint(course,at+turnRadius,x), joint=trackPoint(course,at,x);
    const theta=pivot.phase*Math.PI/2, s=Math.sin(theta), c=1-Math.cos(theta);
    const heading=a.heading+pivot.angle;
    const straight=runnerPoint(course,distance,Math.min(at,distance),x);
    const position={heading};
    for(const [key,right,side] of [['x',Math.cos(a.heading),Math.cos(heading)],
                                   ['z',Math.sin(a.heading),Math.sin(heading)]]){
        const arc=a[key]+(joint[key]-a[key])*s+(b[key]-joint[key])*c;
        const start=straight[key]+x*right;
        position[key]=start+(arc-start)*pivot.blend-x*side;
    }
    return position;
}

// Express the next course in the outgoing trail's coordinate system.
export function routePoint(course, distance, laneX=0) {
    if(distance<=course.length)return trackPoint(course,distance,laneX);
    const end=trackPoint(course,course.length);
    const next=courses[(courses.indexOf(course)+1)%courses.length];
    const p=trackPoint(next,distance-course.length,laneX);
    const cs=Math.cos(end.heading),sn=Math.sin(end.heading);
    return {x:end.x+cs*p.x-sn*p.z,z:end.z+sn*p.x+cs*p.z,heading:end.heading+p.heading,shear:p.shear};
}

// Each island has one continuous line. A switch marks the middle of the
// clear space for a sidestep. Enter and leave every island in the centre.
export function trailLane(course, at) {
    let lane=0;
    for(const [change,to] of course.switches){
        if(change>at) break;
        lane=to;
    }
    return lane;
}

export function courseItems(course) {
    const {cable,turns}=course;
    const obstacles=[...course.obstacles,...course.jumps.map(at=>[at,0,'hurdle'])]
        .map(([at,lane,kind])=>({kind,at,x:lane*laneWidth}));
    const gems=[];
    function add(at,height,move) {
        gems.push({kind:'gem',at,x:trailLane(course,at)*laneWidth,height,move});
    }

    // Sample the chest's ballistic arc around its apex. The spacing grows
    // with the course speed so the takeoff rhythm stays the same.
    const waist=.88;
    function arc(at) {
        const speed=8+course.speed+at/160;
        for(const t of [-.348,0,.348]){
            add(at+t*speed,waist+jumpSpeed**2/(2*gravity)-gravity*t*t/2,'jump');
        }
    }
    for(const at of course.gaps) arc(at);
    for(const {kind,at,x} of obstacles) {
        if(kind==='hurdle' || (kind==='barrier' && trailLane(course,at)*laneWidth===x)) arc(at);
        if(kind==='gate' && trailLane(course,at)*laneWidth===x) {
            for(const offset of [-1.28,1.28]) add(at+offset,.46,'duck');
        }
    }
    add(cable.at,2.07,'jump');
    const count=Math.round((cable.end-cable.at)/3.3);
    for(let i=1;i<count;i++){
        const at=cable.at+(cable.end-cable.at)*i/count;
        add(at,cableHeight(cable,at)-1.04,'ride');
    }

    // Reserve the special moves first, then fit evenly spaced strings of
    // ground gems between them. Never ask for two inputs on the same step.
    const clearances=[
        ...course.switches.map(([at])=>[at-2.45,at+2.45]),
        ...turns.map(([at])=>[at-2.85,at+2.85]),
        [cable.at-4.4,cable.end+3.3],
        ...gems.map(({at,move})=>[at-(move==='jump'?2.65:2.3),at+(move==='jump'?2.65:2.3)])
    ].sort((a,b)=>a[0]-b[0]);
    let start=3.5;
    for(const [from,to] of [...clearances,[course.length-2,course.length]]){
        const length=Math.min(course.length-2,from)-start;
        if(length>=0){
            const intervals=Math.floor(length/2.55);
            if(!intervals) add(start+length/2,waist,'run');
            else for(let i=0;i<=intervals;i++) add(start+length*i/intervals,waist,'run');
        }
        start=Math.max(start,to);
    }
    return [...obstacles,...gems].sort((a,b)=>a.at-b.at);
}

// Check the volume swept by the runner, including the reach of the torso.
// A low gate still rewards sliding, and a cable gem requires the grip.
export function collectsGem(gem,player) {
    if(Math.abs(player.x-gem.x)>.62) return false;
    if(gem.move==='ride') return player.riding;
    if(gem.move==='duck') return player.crouch>.52;
    if(gem.move==='jump' && gem.height>1.55 && player.y<.14) return false;
    const chest=player.y+.93-.48*player.crouch;
    return Math.abs(chest-gem.height)<=.89;
}
