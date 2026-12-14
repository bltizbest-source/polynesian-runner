import test from 'node:test';
import assert from 'node:assert/strict';
import {courses, courseItems, trailLane, laneWidth, openSpan, collectsGem, viewPoint, trackPoint} from '../courses.js';
import {advanceGait, sprintStep, moveSideways, turnRadius, cornerMotion} from '../motion.js';
import {gravity, jumpSpeed} from '../guidance.js';

const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,`${a} was expected near ${b}`);

test('each island has one spaced line of gems with time to change lanes',()=>{
    for(const course of courses){
        const gems=courseItems(course).filter(e=>e.kind==='gem');
        assert.equal(gems[0].x,0);
        assert.equal(gems.at(-1).x,0);
        for(const [i,gem] of gems.entries()){
            const context=course.island+' at '+gem.at;
            assert.equal(gem.x,trailLane(course,gem.at)*laneWidth,context);
            if(i){
                const previous=gems[i-1],distance=gem.at-previous.at;
                assert.ok(distance>=2.3-1e-6,context);
                if(previous.x!==gem.x){
                    const speed=8+course.speed+gem.at/160;
                    assert.equal(Math.abs(previous.x-gem.x),laneWidth,context);
                    assert.ok(distance/speed>=.24,context);
                }
            }
            const span=openSpan(course,gem.at);
            if(span==='gap')assert.equal(gem.move,'jump',context);
            if(span==='zipline')assert.equal(gem.move,'ride',context);
            if(gem.move==='ride')assert.equal(gem.x,course.cable.lane*laneWidth,context);
        }
    }
});

test('the jump gems follow the same trajectory and lane as the runner',()=>{
    for(const course of courses){
        const items=courseItems(course);
        for(const at of [...course.gaps,...course.jumps]){
            const speed=8+course.speed+at/160;
            const arc=items.filter(e=>e.move==='jump' && Math.abs(e.at-at)<.36*speed);
            assert.equal(arc.length,3);
            const x=laneWidth*trailLane(course,at);
            for(const gem of arc){
                const t=jumpSpeed/gravity+(gem.at-at)/speed;
                const y=jumpSpeed*t-.5*gravity*t*t;
                near(gem.height,y+.88);
                assert.ok(collectsGem(gem,{x,y,crouch:0}));
            }
            assert.equal(collectsGem(arc[1],{x,y:0,crouch:0}),false);
        }
    }
});

test('picking up a gem respects the lane, crouch and zipline grip',()=>{
    const player={x:0,y:0,crouch:0,riding:false};
    const gem={x:0,move:'run',height:.88};
    assert.ok(collectsGem(gem,player));
    assert.ok(!collectsGem({...gem,x:laneWidth},player));
    for(const [move,property] of [['duck','crouch'],['ride','riding']]){
        assert.ok(!collectsGem({...gem,move},player));
        assert.ok(collectsGem({...gem,move},{...player,[property]:1}));
    }
});

test('touchdown and toe-off are continuous at different speeds',()=>{
    for(const stride of [3.92,4.25,4.85]){
        for(const phase of [0,.81/stride]){
            const a=sprintStep((phase+1-1e-8)%1,stride),b=sprintStep(phase,stride);
            for(const k of ['z','pitch','y'])near(a[k],b[k]);
        }
        const a=sprintStep(.12/stride,stride),b=sprintStep(.35/stride,stride);
        assert.ok(a.contact && b.contact);
        near(b.z-a.z,.23);
        near(b.y,0);
    }
});

test('gait advances with distance and holds during aerial or sliding moves',()=>{
    const p={phase:.15,land:1,y:0};
    advanceGait(p,.08,.01);
    near(p.phase,.15+.08/p.stride);
    const previous=p.phase;
    for(const flag of ['y','duck','riding','impact']){
        const moving={...p,[flag]:1};
        advanceGait(moving,.5,.05);
        assert.equal(moving.phase,previous);
    }
});

test('a two-lane move crosses the middle without overshoot or teleporting',()=>{
    for(const fps of [20,60,120]){
        const p={lane:1,x:-laneWidth,lean:0,laneVelocity:0,y:0};
        for(let i=0;i<fps;i++){
            const previous=p.x;
            moveSideways(p,laneWidth,1/fps);
            assert.ok(p.x-previous<=6.4/fps+1e-8);
            assert.ok(p.x>=previous && p.x<=laneWidth);
        }
        near(p.x,laneWidth,.005);
    }
});

test('a banked turn joins both straight sections in all three lanes',()=>{
    for(const course of courses)for(const corner of course.turns){
        for(const x of [-laneWidth,0,laneWidth])for(const side of [-1,1]){
            const at=corner[0]+side*turnRadius;
            const d=at-side*1e-7;
            const p=viewPoint(course,d,{}, {x,corner,pivot:cornerMotion(corner,d)});
            const straight=trackPoint(course,at,x);
            near(p.x+Math.cos(p.heading)*x,straight.x);
            near(p.z+Math.sin(p.heading)*x,straight.z);
            near(p.heading,straight.heading);
        }
    }
});
