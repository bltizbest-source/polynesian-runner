import test from 'node:test';
import assert from 'node:assert/strict';
import {courses} from '../courses.js';
import {routeCue, jumpDuration, edgeGrace, multiplier} from '../guidance.js';

const runner = {lane:0, y:0, velocity:0, jumps:0};
function cue(course, distance, pose=runner, queued=false) {
    const speed=8+course.speed+distance/160;
    const turns=course.turns.filter(([at])=>at<distance).length;
    return routeCue(course,distance,speed,pose,turns,queued);
}

test('every gap has a warning and enough airtime at the first jump prompt',()=>{
    for(const course of courses) for(const at of course.gaps){
        let warning=false, takeoff;
        for(let d=at-12;d<at-1.5;d+=.05){
            const action=cue(course,d);
            if(action?.[1]==='Gap ahead') warning=true;
            if(warning && action?.[0]==='up'){takeoff=d;break;}
        }
        const context=course.island+' gap at '+at;
        assert.ok(warning,context);
        const speed=8+course.speed+takeoff/160;
        assert.ok(takeoff+speed*jumpDuration>=at+1.5,context);
        assert.ok(takeoff+speed*(.38-edgeGrace)<at-1.5,context);
    }
});

test('early jumps get a recovery prompt only when needed',()=>{
    const falling={...runner,y:.42,velocity:-3,jumps:1};
    assert.equal(cue(courses[0],11,falling)[0],'up');
    assert.equal(cue(courses[0],11,{...falling,velocity:6}),null);
    assert.equal(cue(courses[0],11,{...falling,jumps:2}),null);
});

test('a turn takes precedence over lane changes until the corner',()=>{
    for(const course of courses) for(const [at,dir] of course.turns){
        assert.equal(cue(course,at-4)[0],dir===1?'right':'left');
        assert.equal(cue(course,at-4,runner,true)[0],'ok');
    }
});

test('a two-lane zipline approach starts before the intervening obstacle',()=>{
    for(const course of [courses[1],courses[3],courses[5]]){
        const {lane,at}=course.cable;
        const player={...runner,lane:-lane};
        assert.equal(cue(course,at-12,player)[0],lane>0?'right':'left');
        assert.equal(cue(course,at-4,{...runner,lane})[0],'up');
        assert.equal(cue(course,at+4,{...runner,lane,riding:true})[0],'ok');
    }
});

test('only a gate in the current lane calls for a slide',()=>{
    assert.equal(cue(courses[0],119,{...runner,lane:-1})[0],'down');
    assert.notEqual(cue(courses[0],119)?.[0],'down');
});

test('gem bonuses activate at five and ten, then cap at triple',()=>{
    assert.deepEqual([0,4,5,9,10,100].map(multiplier),[1,1,2,2,3,3]);
});
