import {courses,courseItems,collectsGem,laneWidth,cableHeight,openSpan,runnerPoint,trackPoint,viewPoint} from './courses.js';
import {surfaceHeight} from './water.js';
import {cornerMotion,advanceGait,moveSideways,runStride,stridePhase} from './motion.js';
import {tripStoneAt} from './cave.js';
import {createScene} from './scene.js?v=39';
import {sound,unlockAudio} from './sound.js';
import {jumpSpeed,gravity,edgeGrace,turnWindow,routeCue,multiplier} from './guidance.js';
const canvas = document.getElementById('world');
let draw;
function useCanvasRenderer() {
    const fallback = canvas.cloneNode();
    canvas.replaceWith(fallback);
    draw = createScene(fallback, 1.55);
}
const el = id => document.getElementById(id);
const breakDialog = el('break');
const numberFormat = new Intl.NumberFormat('en');
const format = n => numberFormat.format(n);
const storageKey = 'polynesianRunnerHighScore';
let best = 0;
function syncBest(candidate = 0) {
    best = Math.max(best, candidate);
    try {
        const value = Number(localStorage.getItem(storageKey));
        const saved = Number.isSafeInteger(value) && value >= 0 ? value : 0;
        if (best > saved) localStorage.setItem(storageKey, String(best));
        else best = saved;
        el('best-label').textContent = 'Best';
    } catch {
        el('best-label').textContent = 'Session best';
    }
    el('best').textContent = format(best);
}
syncBest();
window.addEventListener('storage', event => { if (event.key === storageKey) syncBest(); });
window.addEventListener('pageshow', () => syncBest());
window.addEventListener('pagehide', () => syncBest(score));

let state = 'start', distance = 0, score = 0, level = 0;
let entities=[], upcoming=[], startingLevel=0, time=0;
let turnIndex=0, turnQueued=false, fallTime=0, failureSpeed=0;
let paused=false, gems=0, streak=0, recordAtStart=0, pace=8;
let edgeTime=0, jumpBuffer=0;
const pickups=[];

const player = { x: 0, lane: 0, y: 0, velocity: 0, jumps: 0, duck: false, crouch: 0, fallen: 0, kneeling: 0 };
const startingLead = 5, hitPenalty = 10;
const cleanMetresPerLeadMetre = 16, recoverySeconds = 1.85;

// The sleeping ridgeback is just inside the entrance, beside the path.
const denAt = 2.4;
const chase = {lead:startingLead, x:1.06, stride:0, stumble:0, hold:0, completedDistance:0};
const gestures = new Map();
const tripTime = 2.8, flightTime = 5.65, introDuration = flightTime + 2;
const introLength = tripStoneAt + .35 + 8;

let slideTime = 0;
let duckKey = false;

const picker=el('level-select');
for(const [i,course] of courses.entries())picker.add(new Option((i+1)+' · '+course.island+' — '+course.name,i));
function selectLevel(index){
    level=index;picker.value=String(index);
    turnIndex=0;turnQueued=false;
    player.corner=null;player.pivot=null;player.queuedAt=-Infinity;
    const course=courses[level], next=courses[(level+1)%courses.length];
    entities=courseItems(course);
    upcoming=courseItems(next).map(item=>({...item,at:item.at+course.length}));
    el('island').textContent='Island '+(level+1)+' · '+course.island;
    el('course-name').textContent=course.name;
    el('route-name').textContent=course.island;
}
selectLevel(0);
function choose(index) {
    if (state !== 'start') return;
    selectLevel((index + courses.length) % courses.length);
    unlockAudio();
    sound('select');
}
picker.addEventListener('change',()=>choose(Number(picker.value)));
el('prev').addEventListener('click',()=>choose(level-1));
el('next').addEventListener('click',()=>choose(level+1));

function clearInput() {
    duckKey = false;
    gestures.clear();
    jumpBuffer = slideTime = 0;
    player.duck = false;
}

function start() {
    if (!draw || (state !== 'start' && state !== 'over')) return;
    const retry = state === 'over';
    if (!retry) startingLevel = level;
    breakDialog.close();
    unlockAudio();
    sound('start');
    selectLevel(startingLevel);
    state = !retry && level===0 ? 'intro' : 'playing';
    lastFrame = undefined;
    document.body.dataset.state = state;
    distance=score=gems=streak=edgeTime=0;
    recordAtStart=best;
    pace=8+courses[level].speed;
    pickups.length=0;
    clearInput();
    Object.assign(player, {riding:false,phase:0,stride:runStride,lean:0,land:0,leadFoot:1,
        speed:pace,carry:0,fastFall:false,x:0,lane:0,laneVelocity:0,y:0,velocity:0,jumps:0,crouch:0,fallen:0,kneeling:0,impact:null,drop:null,grip:0});
    Object.assign(chase, {lead:-denAt,x:1.5,stride:0,stumble:0,hold:0,intro:0,wake:0,stone:0,runIn:0,hitTime:0,completedDistance:0,missedTurn:null,failure:''});
    el('menu').hidden = true;
    el('pause').hidden = false;
    el('skip').hidden = state!=='intro';
    if(state==='playing') {
        chase.lead=startingLead;
        if(level===0) exitCave();
    }
    el('hit').hidden = true;
    updateHud();
    frameId=requestAnimationFrame(frame);
}
function exitCave() {
    chase.runIn = introLength;
    chase.stride = introLength - denAt - startingLead;
    chase.x = .9;
    player.phase=stridePhase(introLength,runStride);
    player.fallen = player.kneeling = 0;
}
function finishIntro() {
    if (state !== 'intro' || paused) return;
    state = 'playing';
    document.body.dataset.state = state;
    chase.lead = startingLead;
    exitCave();
    el('skip').hidden = true;
}
el('skip').addEventListener('click', finishIntro);

const tips = {
    'Missed the turn':'Follow the bright arrow as soon as it appears to queue the turn.',
    'Missed the jump':'Wait for “Jump!” at the edge. You can jump again in midair.',
    'Missed the zipline':'Move into the marked lane first. Jump when you reach the handle.'
};
function showSummary() {
    const metres = chase.completedDistance + (chase.failure ? chase.failureAt : distance);
    el('break-title').textContent = paused ? 'Paused' : chase.failure || 'Caught!';
    el('run-island').textContent = courses[level].island+' · '+courses[level].name;
    el('final-score').textContent = format(score);
    el('final-distance').textContent = format(Math.floor(metres))+' m';
    el('final-gems').textContent = format(gems);
    el('record-line').textContent = !paused && score>recordAtStart && score>=best
        ? 'New personal best!' : 'Best '+format(best);
    el('tip').hidden = paused;
    el('tip').textContent = tips[chase.failure] || 'Jump over logs and slide under gates to keep your lead.';
    el('continue').querySelector('span').textContent = paused ? 'Resume' : 'Run again';
    el('pause').hidden = el('skip').hidden = true;
    breakDialog.showModal();
    el('continue').focus({preventScroll:true});
}
function end() {
    player.riding=false;
    state = 'over';
    document.body.dataset.state = state;
    clearInput();
    syncBest(score);
    sound('end');
    showSummary();
}
function pause() {
    if(paused || (state!=='playing' && state!=='intro')) return;
    paused=true;
    cancelAnimationFrame(frameId);
    // Release physical inputs without cutting a swipe or held slide short.
    if (player.duck) slideTime=Math.max(slideTime,.35);
    duckKey=false;
    gestures.clear();
    syncBest(score);
    showSummary();
}
function resume() {
    if(!paused) return;
    paused=false;
    breakDialog.close();
    unlockAudio();
    el('pause').hidden=false;
    el('skip').hidden=state!=='intro';
    lastFrame=undefined;
    frameId=requestAnimationFrame(frame);
}
el('pause').addEventListener('click', pause);
el('continue').addEventListener('click', () => paused ? resume() : start());
breakDialog.addEventListener('cancel',event=>{
    event.preventDefault();
    if(paused) resume();
});
el('home').addEventListener('click', () => {
    breakDialog.close();
    paused=false;
    clearInput();
    state='start';
    document.body.dataset.state=state;
    el('menu').hidden=false;
    el('start').focus({preventScroll:true});
});
function duckRequested() {
    if (duckKey || slideTime > 0) return true;
    for (const gesture of gestures.values()) {
        if (!gesture.used && gesture.x <= innerWidth / 2 && performance.now() - gesture.start > 100) return true;
    }
    return false;
}
function jump() {
    if (chase.hitTime > 0 || player.riding) return;
    if (player.jumps >= 2) {
        // Carry a late press through the last few frames of a double jump.
        if (player.velocity < 0) jumpBuffer=.10;
        return;
    }
    slideTime=jumpBuffer=0;
    player.fastFall=false;
    // Push off the supporting leg, then switch knees on the air jump.
    player.leadFoot=player.jumps ? -player.leadFoot : player.phase<.5 ? 1 : -1;
    player.velocity=player.jumps ? jumpSpeed*.88 : jumpSpeed;
    player.jumps++;
    sound('jump',player.jumps);
}
el('start').addEventListener('click', start);
function promptedTurn(){
    const turn=courses[level].turns[turnIndex];
    return turn && distance>=turn[0]-turnWindow ? turn : null;
}
function steer(direction) {
    if (chase.hitTime > 0 || player.riding) return;
    const turn=promptedTurn();
    if(turn && !turnQueued){
        turnQueued=direction===turn[1];
        if(turnQueued){
            sound('turn');
            player.corner=turn;
            player.queuedAt=distance;
            chase.missedTurn=null;
        }
        return;
    }
    player.lane = Math.max(-1, Math.min(1, player.lane + direction));
}
function slide() {
    if(player.riding || chase.hitTime>0) return;
    slideTime=.74;
    if(player.y>0){
        player.fastFall=true;
        player.velocity=Math.min(0,player.velocity);
    }
}
document.addEventListener('keydown', e => {
    if (e.target===picker || el('guide').open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code==='KeyP' || e.code==='Escape') {
        if (e.repeat || (state!=='playing' && state!=='intro')) return;
        e.preventDefault();
        if (paused) resume();
        else pause();
        return;
    }
    if (paused || !['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) return;
    if (e.code==='Space' && e.target.closest('button') && state!=='playing') return;
    e.preventDefault();
    if (e.repeat) return;
    const dir = e.code==='ArrowLeft' ? -1 : e.code==='ArrowRight' ? 1 : 0;
    if (state === 'start' && dir) choose(level+dir);
    else if (state==='intro' && e.code==='Space') finishIntro();
    else if (state !== 'playing') {
        if (e.code === 'Space') start();
    } else if (e.code === 'ArrowDown') {
        duckKey = true;
        slide();
    } else if (dir) steer(dir);
    else jump();
});
document.addEventListener('keyup', e => { if(e.code === 'ArrowDown') duckKey = false; });
document.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || e.button !== 0) return;
    if (state !== 'playing' || paused) return;
    gestures.set(e.pointerId, {x:e.clientX, y:e.clientY, start:performance.now(), used:false});
});
function readSwipe(e) {
    const g = gestures.get(e.pointerId);
    if (!g || g.used) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    g.used = true;
    if (Math.abs(dx) > Math.abs(dy)) steer(Math.sign(dx));
    else if (dy > 0) slide();
    else jump();
}
window.addEventListener('pointermove', readSwipe);
window.addEventListener('pointerup', e => {
    readSwipe(e);
    const g = gestures.get(e.pointerId);
    if (g && !g.used && g.x > innerWidth/2) jump();
    gestures.delete(e.pointerId);
});
window.addEventListener('pointercancel', e => gestures.delete(e.pointerId));
let lastFrame, frameId;
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if(document.hidden) pause(); });

function easePhase(time, start, end) {
    const u = Math.max(0, Math.min(1, (time - start) / (end - start)));
    return u * u * (3 - 2 * u);
}

function leaveTrail(reason,speed,missedTurn=null){
    chase.failure=reason;chase.missedTurn=missedTurn;
    chase.failureAt=distance;failureSpeed=Math.max(7,speed);fallTime=0;
    state='falling';document.body.dataset.state=state;
    clearInput();player.riding=false;player.impact=null;
    player.drop={kind:missedTurn!==null?'corner':openSpan(courses[level],distance),
        direction:missedTurn!==null?courses[level].turns[turnIndex][1]:1,phase:0};
    el('pause').hidden=true;
    setCue(['wait',reason]);
}
function advanceFall(dt){
    const runningOut=chase.missedTurn!==null && !fallTime;
    distance+=failureSpeed*dt*(runningOut?1:.50*Math.exp(-3*fallTime));
    const course=courses[level];
    if(runningOut){
        const runner=runnerPoint(course,distance,chase.missedTurn,player.x), road=trackPoint(course,distance);
        const dx=runner.x+Math.cos(runner.heading)*player.x-road.x;
        const dz=runner.z+Math.sin(runner.heading)*player.x-road.z;
        if(Math.abs(dx*Math.cos(road.heading)+dz*Math.sin(road.heading))<2.55)return;
    }
    fallTime+=dt;
    player.drop.phase=Math.min(1,fallTime/.94);
    const point=runnerPoint(course,distance,chase.missedTurn,player.x);
    const x=point.x+Math.cos(point.heading)*player.x, z=point.z+Math.sin(point.heading)*player.x;
    const surface=surfaceHeight(x,z,time);
    if(player.drop.splash){
        // Buoyancy and drag settle the runner with the shoulders above water.
        player.velocity+=((surface-.93-player.y)*22-player.velocity*7)*dt;
    }else{
        player.velocity-=12*dt;
    }
    player.y+=player.velocity*dt;
    if(!player.drop.splash && player.y<=surface && player.velocity<0){
        player.drop.splash={x,z,time,height:surface,strength:Math.min(1.4,Math.abs(player.velocity)/4.5)};
        player.velocity*=.48;
        sound('splash');
    }
    if(player.drop.splash && time-player.drop.splash.time>=.72)end();
}

function advance(dt) {
    const lostTime = Math.min(dt, chase.hitTime);
    chase.hitTime = Math.max(0, chase.hitTime - dt);
    const sinceHit = recoverySeconds - chase.hitTime;
    const fall = easePhase(sinceHit, 0, .30);
    const stand = easePhase(sinceHit, 1.30, recoverySeconds);
    if(player.impact){
        player.impact.phase=sinceHit/recoverySeconds;
        if(chase.hitTime===0)player.impact=null;
    }
    // Slide briefly on impact, stop on the ground, then accelerate off one knee.
    const course=courses[level], cable=course.cable;
    pace=8+course.speed+distance/160;
    if(chase.completedDistance && distance<16){
        const previous=courses[(level+courses.length-1)%courses.length];
        const entryPace=8+previous.speed+previous.length/160;
        pace=entryPace+(pace-entryPace)*easePhase(distance,0,16);
    }
    const slide=player.impact?.kind==='gate'?0:.19;
    const impactPace=1-fall+slide*fall*(1-easePhase(sinceHit,.30,.72))+stand;
    // Lose a little forward speed planting a turn. The zipline accelerates
    // on the descent, then momentum bleeds off during the landing.
    const turnLoad=player.pivot?.plant || 0;
    if(player.riding){
        const u=(distance-cable.at)/(cable.end-cable.at);
        player.carry+=(.16+.10*Math.cos(u*Math.PI)-player.carry)*(1-Math.exp(-4*dt));
    }else player.carry*=Math.exp(-3.8*dt);
    const speed=pace*impactPace*(1+player.carry-.19*turnLoad-.05*player.crouch);
    player.speed=speed;
    const before=player.pivot && viewPoint(course,distance,chase,player);
    const previousMetres = Math.floor(distance);
    distance += dt * speed;
    player.pivot=cornerMotion(player.corner,distance,player.queuedAt);
    score += Math.floor(distance) - previousMetres;
    // Both actors move in track metres. While the runner is down, spend the
    // 10 m penalty over the recovery, so the beast must run the intervening ground.
    const oldLead = chase.lead;
    chase.lead = Math.max(0, oldLead + speed * (dt-lostTime) / cleanMetresPerLeadMetre
        - hitPenalty * lostTime / recoverySeconds);
    chase.stride += speed * dt + oldLead - chase.lead;
    el('hit').hidden = chase.hitTime === 0;
    const targetX = player.x + .08 + Math.min(1, chase.lead / 7);
    chase.x += (targetX - chase.x)*(1-Math.exp(-5*dt));
    if (chase.lead === 0) {
        state = 'catching';
        el('pause').hidden=true;
        document.body.dataset.state = state;
        clearInput();
        return;
    }
    const previousX=player.x;
    moveSideways(player,laneWidth,dt);
    jumpBuffer=Math.max(0,jumpBuffer-dt);
    if(!player.riding) {
        const acceleration=gravity*(player.fastFall ? 2.5 : 1);
        const nextHeight=player.y+player.velocity*dt-.5*acceleration*dt*dt;
        if(nextHeight>0){
            player.y=nextHeight;
            player.velocity-=acceleration*dt;
        } else {
            const landed=player.y>0 && !openSpan(course,distance);
            if(landed){
                player.land=Math.min(1,Math.abs(player.velocity)/jumpSpeed);
                player.phase=player.leadFoot>0 ? .5 : 0;
                sound('land');
            }
            player.y=player.velocity=0;
            // A mistimed jump can't reset the double jump by hitting
            // an invisible floor in the middle of a ravine.
            if(!openSpan(course,distance)){
                player.jumps=0;
                player.fastFall=false;
                if(jumpBuffer>0) jump();
            }
        }
    }
    if(player.y===0) slideTime=Math.max(0,slideTime-dt);
    const wasDucking=player.duck;
    player.duck=!chase.hitTime && !player.riding && !player.y && duckRequested();
    if(player.duck && !wasDucking) sound('slide');
    player.crouch+=((player.duck?1:0)-player.crouch)*(1-Math.exp(-23*dt));

    let travelled=Math.hypot(speed*dt,player.x-previousX);
    if(before && player.pivot){
        const after=viewPoint(course,distance,chase,player);
        travelled=Math.hypot(
            after.x+Math.cos(after.heading)*player.x-before.x-Math.cos(before.heading)*previousX,
            after.z+Math.sin(after.heading)*player.x-before.z-Math.sin(before.heading)*previousX);
    }
    advanceGait(player,travelled,dt);
    if(!player.riding && chase.hitTime===0 && Math.abs(distance-cable.at)<.65 &&
        Math.abs(player.x-cable.lane*laneWidth)<.50 && player.y>.48){
        sound('zip');
        player.riding=true;player.lane=cable.lane;
        player.grabHeight=player.y;player.grabTime=0;
    }
    if(player.riding){
        player.grabTime+=dt;
        player.y=player.grabHeight+(cableHeight(cable,distance)-1.9-player.grabHeight)*easePhase(player.grabTime,0,.14);
        player.velocity=0;
        if(distance>=cable.end){
            player.riding=false;player.jumps=2;
            player.velocity=.4;
        }
    }
    player.grip+=((player.riding?1:0)-player.grip)*(1-Math.exp(-20*dt));
    const turn=course.turns[turnIndex];
    if(turn && distance>=turn[0]){
        if(turnQueued){turnIndex++;turnQueued=false;}
        else{
            // A swipe just past the center can still plant on the landing.
            chase.missedTurn=turn[0];
            if(distance-turn[0]>.95){leaveTrail('Missed the turn',speed,turn[0]);return;}
        }
    }
    const span=openSpan(course,distance);
    edgeTime = span && !player.riding && player.y<=0 ? edgeTime+dt : 0;
    if(edgeTime>edgeGrace){
        leaveTrail(span==='zipline'?'Missed the zipline':'Missed the jump',speed);
        return;
    }
    for (const e of entities) {
        if (e.done) continue;
        const gap = e.at - distance;
        const lateralGap = Math.abs(player.x-e.x);
        const reach=e.kind==='gem' ? .64 : .36;
        if (Math.abs(gap) <= reach && (e.kind==='gem' || e.kind==='hurdle' || lateralGap < .94)) {
            if (e.kind === 'gem') {
                if (chase.hitTime > 0) continue;
                if (collectsGem(e,player)) {
                    gems++;
                    streak++;
                    score += 10 * multiplier(streak);
                    e.done=true;
                    pickups.push({x:e.x, height:e.height, time});
                    sound('gem',streak);
                }
            } else {
                const clearsObstacle = e.kind === 'gate'
                    ? player.y >= 1.85 || (player.crouch >= .8 && lateralGap <= .52)
                    : player.y >= .62;
                if (clearsObstacle) continue;
                e.done = true;
                e.struckAt = time;
                streak=0;
                sound('hit');
                chase.hitTime = recoverySeconds;
                player.impact={kind:e.kind==='gate'?'gate':'trip',phase:0};
                el('hit').hidden = false;
                player.velocity = Math.min(0, player.velocity);
                clearInput();
                player.lane = Math.round(player.x / laneWidth);
            }
        }
        if (gap < -reach) {
            if(e.kind==='gem') streak=0;
            else score++;
            e.done=true;
        }
    }
    if(distance>=course.length){
        distance-=course.length;
        chase.completedDistance+=course.length;
        sound('arch');
        selectLevel((level+1)%courses.length);
        return;
    }
    entities = entities.filter(e => e.kind === 'gem' ? !e.done && e.at >= distance-.64 : e.at > distance-7);
}
function advanceCapture(dt) {
    chase.stumble = Math.min(1,chase.stumble + 2.8*dt);
    player.velocity -= gravity*dt;
    player.y = Math.max(0,player.y + player.velocity*dt);
    player.crouch += (1-player.crouch)*(1-Math.exp(-9*dt));
    player.fallen *= Math.exp(-4*dt);
    player.kneeling *= Math.exp(-4*dt);
    if(player.impact){
        player.impact.phase=Math.min(1,player.impact.phase+dt*1.5);
        if(player.impact.phase===1)player.impact=null;
    }
    chase.hold += dt;
    if(chase.hold >= 1.65) end();
}
function setCue(cue) {
    const banner=el('route-hud');
    banner.hidden=!cue;
    if(!cue) return;
    const [action,label]=cue;
    if(banner.dataset.action!==action) banner.dataset.action=action;
    if(el('cue').textContent!==label) el('cue').textContent=label;
}

function updateText(id, value) {
    const field=el(id);
    if (field.textContent!==value) field.textContent=value;
}
function updateHud() {
    const course=courses[level];
    const metres=chase.lead>0 ? Math.max(1,Math.round(chase.lead)) : 0;
    updateText('lead',metres+' m');
    el('safety').style.transform='scaleX('+Math.min(1,Math.max(0,chase.lead/hitPenalty))+')';
    el('lead-hud').classList.toggle('danger',chase.lead<3);
    el('travel').style.transform='scaleX('+Math.min(1,distance/course.length)+')';
    updateText('remaining',Math.max(0,Math.ceil(course.length-distance))+' m');
    updateText('score',format(score));
    if(Number(el('gems').textContent)!==gems) {
        el('gems').textContent=gems;
        if(gems && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            el('gems').animate([{transform:'scale(1.45)'},{transform:'scale(1)'}],{duration:200});
        }
    }
    const factor=multiplier(streak);
    el('combo').hidden=factor===1;
    updateText('combo','×'+factor);
    setCue(state==='playing' && !chase.hitTime ?
        routeCue(course,distance,pace,player,turnIndex,turnQueued) : null);
}
function frame(now) {
    if (paused || state==='start' || state==='over') return;
    const elapsed = Math.max(0, now - (lastFrame ?? now)) / 1000;
    const dt = Math.min(elapsed, .075);
    lastFrame = now;
    time += dt;
    if (state === 'intro') {
        chase.intro = Math.min(introDuration, chase.intro + elapsed);
        const t = chase.intro;
        const trip = easePhase(t, tripTime, tripTime+.40);
        const kneel = easePhase(t, 4.62, 5.14);
        const rise = easePhase(t, 5.17, flightTime);
        const flight = Math.max(0,(t-flightTime)/2);
        chase.runIn = Math.min(t/tripTime,1)*tripStoneAt + .35*trip + 8*flight*flight;
        player.fallen = trip*(1-kneel);
        player.kneeling = kneel*(1-rise);
        chase.stone = easePhase(t,tripTime,tripTime+.62);
        chase.wake = easePhase(t,tripTime+.53,4.45);
        chase.stride = (introLength - denAt - startingLead)*flight*flight;
        chase.lead = chase.runIn - denAt - chase.stride;
        chase.x = 1.5 - .6*flight;
        if (t === introDuration) finishIntro();
    } else if (state === 'playing') {
        const steps = Math.max(1,Math.ceil(dt*90));
        for(let i=0;i<steps && state==='playing';i++) advance(dt/steps);
    } else if(state==='catching') advanceCapture(dt);
    else if(state==='falling') advanceFall(dt);
    if (state==='over') return;
    if (state==='playing' || state==='catching') updateHud();
    while(pickups.length && time-pickups[0].time>.48) pickups.shift();
    const courseDistance = state === 'intro' ? chase.runIn - introLength : distance;
    const visibleItems=distance>courses[level].length-58 ? entities.concat(upcoming.filter(e=>e.at-distance<65)) : entities;
    draw(state, courseDistance, player, visibleItems, time, 0, chase, courses[level],pickups);
    frameId=requestAnimationFrame(frame);
}
export async function initializeGame() {
    try {
        const {createTempleScene} = await import('./temple.js?v=39');
        draw = createTempleScene(canvas);
        if(draw) {
            draw('start',0,player,entities,0,0,chase,courses[level],[]);
            canvas.addEventListener('webglcontextlost', useCanvasRenderer, {once:true});
        } else useCanvasRenderer();
    } catch (error) {
        console.warn('Using the canvas renderer', error);
        useCanvasRenderer();
    }
    el('start-label').textContent = 'Start run';
    el('start').disabled = false;
}
