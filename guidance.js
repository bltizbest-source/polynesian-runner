// Distances are measured from the centre of a hazard. A jump has to last
// through the far edge of the gap, even on the slowest stretch of trail.
export const jumpSpeed = 6.7;
export const gravity = 16;
export const jumpDuration = 2 * jumpSpeed / gravity;
export const edgeGrace = .09;
export const turnWindow = 11;

export function multiplier(streak) {
    return Math.min(3, 1 + Math.floor(streak / 5));
}

const hazardLists = new WeakMap();
function hazardsFor(course) {
    if (!hazardLists.has(course)) {
        const list = [
            ...course.gaps.map(at => [at,'gap']),
            ...course.jumps.map(at => [at,'hurdle']),
            ...course.obstacles.map(([at,lane,kind]) => [at,kind,lane]),
            [course.cable.at,'zipline']
        ];
        hazardLists.set(course,list.sort((a,b) => a[0]-b[0]));
    }
    return hazardLists.get(course);
}

export function routeCue(course, distance, speed, player, turnIndex, turnQueued) {
    const {cable, turns} = course;
    const turn = turns[turnIndex];
    if (turn && turn[0] - distance <= turnWindow) {
        if (turnQueued) return ['ok','Turn ready'];
        return turn[1] > 0 ? ['right','Turn right'] : ['left','Turn left'];
    }
    if (player.riding) return ['ok','On zipline'];

    let ahead = Infinity, kind;
    for (const [at,type,lane] of hazardsFor(course)) {
        if (lane!==undefined && lane!==player.lane) continue;
        const delta = at - distance;
        if (delta < (type === 'gap' ? 1.5 - edgeGrace * speed : 0)) continue;
        // Steering towards the grip also dodges the last single-lane
        // obstacle. Don't ask for a slide just before a two-lane crossing.
        if (lane!==undefined && lane!==cable.lane && at<cable.at &&
            cable.at-at<=10 && cable.at-distance<=speed*1.55) continue;
        kind = type;
        ahead = delta;
        break;
    }
    if (ahead > speed * (kind==='zipline' ? 1.55 : 1.35)) return null;
    const seconds = ahead / speed;
    if (kind === 'zipline') {
        if (player.lane !== cable.lane) {
            const direction = player.lane < cable.lane ? 'right' : 'left';
            return [direction,'Zipline · ' + ['left','centre','right'][cable.lane+1] + ' lane'];
        }
        if (seconds > .59) return ['wait','Zipline ahead'];
    } else if (kind === 'gate') {
        if (player.duck) return null;
        return seconds <= .68 ? ['down','Slide!'] : ['wait','Low gate'];
    } else if (kind === 'gap') {
        if (seconds > jumpDuration - 1.5 / speed - .035) return ['wait','Gap ahead'];
    } else if (seconds > .62) {
        return ['wait',kind === 'hurdle' ? 'Log ahead' : 'Barrier ahead'];
    }
    if (player.y > 0) {
        const landing = (player.velocity + Math.sqrt(player.velocity**2 + 2 * gravity * player.y)) / gravity;
        const clearance = kind === 'gap' ? 1.5 / speed : .12;
        if (landing >= seconds + clearance || player.jumps >= 2) return null;
        return ['up','Jump again!'];
    }
    return ['up','Jump!'];
}
