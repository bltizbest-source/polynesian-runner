import * as T from './vendor/three.module.min.js';

// Draw directly in the head's cylindrical UV space. The centre of the
// face is x=0, with 512 units from the crown to the chin.
export function facePaint(){
    const canvas=document.createElement('canvas');
    canvas.width=1024;canvas.height=512;
    const g=canvas.getContext('2d');
    g.translate(512,0);
    const path=(color,d)=>{g.fillStyle=color;g.fill(new Path2D(d))};
    function oval(color,x,y,w,h){
        g.fillStyle=color;
        g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill();
    }
    function shade(color,x,y,w,h){
        g.save();g.translate(x,y);g.scale(w,h);
        const fade=g.createRadialGradient(0,0,0,0,0,1);
        fade.addColorStop(0,color);fade.addColorStop(1,color.slice(0,7)+'00');
        oval(fade,0,0,1,1);g.restore();
    }
    g.fillStyle='#ba704c';g.fillRect(-512,0,1024,512);
    shade('#ea995f',0,265,235,248);
    shade('#ffb67caa',0,138,133,85);
    shade('#833a31aa',0,418,93,23);
    shade('#ffb36baa',0,446,63,23);
    for(const side of [-1,1]){
        g.save();g.scale(side,1);
        shade('#7f3c32cc',74,219,96,69);
        shade('#a53b3199',102,294,78,56);
        shade('#ffb577bb',94,275,59,21);
        shade('#54272888',195,250,34,160);
        // Cheek, lid crease, sclera and iris.
        path('#b4573e','M31 246 Q76 277 115 236 Q84 280 31 246');
        path('#75332c','M21 241 Q55 194 127 225 Q64 206 21 241');
        path('#fff5db','M27 244 Q64 208 117 232 Q81 267 27 244');
        g.save();
        g.clip(new Path2D('M27 244 Q64 208 117 232 Q81 267 27 244'));
        oval('#36171a',64,237,23,23);
        oval('#9e481e',64,239,19,18);
        oval('#ea9839',64,246,16,10);
        oval('#210f17',64,234,15,18);
        path('#50253655','M20 212H130V234Q63 219 20 252Z');
        oval('#fffde6',64+side*7,232,5,5);
        oval('#f9bb76',64-side*6,245,2,2);
        g.restore();
        path('#34151d','M23 247 Q56 204 123 227 L112 236 Q72 211 23 247');
        path('#783529','M31 245 Q68 263 112 235 Q80 266 31 245');
        // A strong brow narrows at the temple, with one arch raised.
        g.save();g.translate(0,side===1?-7:0);
        path('#2c1820','M11 186 Q25 195 74 174 Q113 154 143 208 Q109 181 85 195 C53 204 15 225 11 186');
        path('#533038','M23 194 Q36 194 79 175 Q105 166 119 185 Q97 173 78 182 Q35 199 23 194');
        g.restore();
        shade('#963a2aaa',30,312,24,30);
        path('#602522','M17 332 Q31 317 45 327 Q34 326 24 335Z');
        g.restore();
    }
    shade('#ffbf80c9',0,295,24,30);
    shade('#ffd492',-4,309,17,6);
    // Slightly asymmetric grin and a narrow lower lip.
    path('#af482e','M-82 376 Q-43 380 -12 374 L1 377 L15 373 Q60 377 83 359 Q37 447 -82 376');
    path('#421922','M-86 370 Q-17 394 85 358 Q56 404 6 405 Q-55 406 -86 370');
    path('#fff1da','M-70 376 Q-10 392 73 365 Q16 411 -70 376');
    path('#ee8654','M-27 408 Q6 413 37 402 Q17 419 -27 408');
    shade('#71312d',84,362,10,11);
    const map=new T.CanvasTexture(canvas);
    map.anisotropy=4;map.colorSpace=T.SRGBColorSpace;
    return map;
}
