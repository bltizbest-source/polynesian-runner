export function ease(value){
    const t=Math.max(0,Math.min(1,value));
    return t*t*(3-2*t);
}
// Distance per full gait cycle, shared with the prerendered animation.
export const runStride=4.25, walkStride=1.52, gallopStride=3.95;
export function stridePhase(distance,length,offset=0){
    const cycle=distance/length+offset;
    return cycle-Math.floor(cycle);
}

// While planted, the foot moves backward at exactly the speed of the trail.
// The swing retains that velocity at both ends and folds early after toe-off.
export function footPath(phase,length,stance,clearance){
    const span=length*stance;
    if(phase<stance)return {z:length*phase-span/2,y:0,swing:0};
    const u=(phase-stance)/(1-stance),mid=u*(1-u);
    const carry=length*(1-stance)*mid*(1-2*u)*Math.exp(-15*mid);
    const arc=Math.sin(Math.PI*u);
    return {z:span*(.5-ease(u))+carry,y:clearance*arc**1.6*(1.42-.84*u),swing:u};
}

// The ankle path is specified in metres from the hip. While the shoe is
// on the ground its contact moves one metre per metre of trail. During
// recovery the heel rises first, then the knee drives the foot forward.
function hermite(a,b,v0,v1,t) {
    return a+(b-a)*t*t*(3-2*t)+t*(1-t)*(v0*(1-t)-v1*t);
}
export function sprintStep(phase,stride) {
    const stance=.81/stride;
    if (phase<stance) {
        const u=phase/stance;
        const push=ease((u-.46)/.54);
        const pitch=.10*(1-ease(u/.25))-.88*push;
        // Roll around the ball of the foot during push-off.
        const roll=pitch<0 ? .17*(1-Math.cos(pitch))+.05*Math.sin(-pitch) : 0;
        return {z:phase*stride-.30-roll, y:0, pitch,contact:true};
    }
    const u=(phase-stance)/(1-stance), flight=stride-.81;
    const z0=.51-.17*(1-Math.cos(.88))-.05*Math.sin(.88);
    let z;
    if(u<.16) z=hermite(z0,.63,.16*flight,0,u/.16);
    else if(u<.86) z=hermite(.63,-.47,0,0,(u-.16)/.70);
    else z=hermite(-.47,-.30,0,.14*flight,(u-.86)/.14);
    const y=u<.33 ? .50*ease(u/.33) : .50*(1-ease((u-.33)/.67));
    const pitch=-.88-.27*Math.sin(Math.PI*Math.min(1,u/.50))+ .98*ease((u-.33)/.55);
    return {z,y,pitch,contact:false};
}

// Integrate phase, rather than recomputing it from distance when the
// stride length changes. The lead leg extends for the next touchdown.
export function advanceGait(p,metres,dt) {
    if(!dt) return;
    const speed=metres/dt;
    p.stride=3.92+Math.max(0,Math.min(1,speed/12)-.58)*2.25;
    p.land*=Math.exp(-12*dt);
    if(p.y>0 || p.riding || p.impact || p.duck) return;
    p.phase=(p.phase+metres/p.stride)%1;
}

export function moveSideways(p,width,dt) {
    const target=p.lane*width;
    // Accelerate into a cut and brake into the new lane. Bound sideways
    // speed so two quick swipes can't teleport through the middle lane.
    const rate=p.y>0 ? 14 : 16;
    const offset=p.x-target, v=p.laneVelocity+rate*offset, decay=Math.exp(-rate*dt);
    const next=target+(offset+v*dt)*decay;
    const limit=6.4*dt;
    p.x+=Math.max(-limit,Math.min(limit,next-p.x));
    p.laneVelocity=Math.max(-6.4,Math.min(6.4,(p.laneVelocity-rate*v*dt)*decay));
    p.lean+=(p.laneVelocity/6.4-p.lean)*(1-Math.exp(-13*dt));
}

export const turnRadius=2.75;
export function cornerMotion(turn,metres,queuedAt=-Infinity) {
    if(!turn) return null;
    const d=metres-turn[0], direction=turn[1];
    if(Math.abs(d)>=turnRadius) return null;
    const phase=(d+turnRadius)/(2*turnRadius);
    // A last-second turn still starts from the current position.
    const blend=ease((metres-queuedAt)/1.45);
    const look=ease(phase)*blend;
    const strength=Math.sin(Math.PI*phase)**2*blend;
    return {phase,direction,blend,angle:direction*Math.PI/2*look,
        yaw:direction*Math.PI/2*(look-phase*blend),plant:strength,lean:direction*strength};
}

// Rows describe pelvis height, forward pitch, side roll, shoulder reach,
// leading thigh, and knee bend. Times are fractions of the recovery.
const trip=[
    [0,.84,0,0,0,.1,.12], [.10,.69,-.48,.06,1.12,.76,.95],
    [.23,.27,-1.23,.34,1.50,.52,.9], [.32,.21,-1.36,.55,1.35,.21,.71],
    [.48,.23,-1.09,.48,.85,.22,.77], [.65,.36,-.68,.22,.53,1.32,1.76],
    [.78,.49,-.41,.09,.27,1.13,1.58], [1,.84,0,0,0,.1,.12]
];
const gate=[
    [0,.84,0,0,0,.1,.12], [.10,.71,.44,-.12,1.14,.78,1.26],
    [.25,.30,.72,-.47,1.25,1.38,1.39], [.39,.22,.55,-.84,.45,1.22,1.46],
    [.55,.27,-.12,-.56,.50,1.13,1.72], [.70,.37,-.55,-.22,.74,1.40,1.83],
    [.83,.54,-.30,-.06,.24,.93,1.25], [1,.84,0,0,0,.1,.12]
];
export function impactPose(kind,phase){
    const keys=kind==='gate'?gate:trip;
    let i=1;
    while(i<keys.length-1 && phase>keys[i][0])i++;
    const a=keys[i-1], b=keys[i], t=ease((phase-a[0])/(b[0]-a[0]));
    const sample=n=>a[n]+(b[n]-a[n])*t;
    return {height:sample(1),pitch:sample(2),roll:sample(3),reach:sample(4),
        thigh:sample(5),knee:sample(6),weight:ease(phase/.07)*(1-ease((phase-.79)/.21))};
}
