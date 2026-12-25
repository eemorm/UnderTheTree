'use strict';

const TreeScene = (() => {
  const { sin, cos, PI, min, max, abs, hypot } = Math;
  const turn = 2 * PI;
  const palette = [0xf2ead6, 0xb82d36, 0x1d354c, 0xc63839, 0x17695c, 0xd2a253, 0x781929, 0xc92c35, 0xcf303b, 0xc19652];
  const tissue = {60:[0xfff4df,0xe4d6ba],15:[0xab1626,0xe63b3c],37:[0xf9f7ef,0xe0dcd4],38:[0xc43324,0x99161d],
    39:[0x394d32,0x92342d],46:[0xdac68b,0x724873],51:[0x146247,0xe5e0cf],52:[0xb02329],53:[0xfff8ec,0xd6cfba]};
  const notes = new Set([4, 5, 25, 29, 43, 50, 56]);
  const rgb = (hex, shade = 1) => [hex >> 16, hex >> 8 & 255, hex & 255].map(v => min(1, v * shade / 255));
  const sub = (a,b) => a.map((x,i) => x-b[i]);
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const unit = v => { const length = hypot(...v) || 1; return v.map(x => x/length); };
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const random = (seed) => () => (seed = seed * 16807 % 2147483647) / 2147483647;

  // Every mesh is built once. The only per-mode geometry changes are mesh offsets and visibility.
  class MeshData {
    constructor() { this.vertices = []; this.bounds = [[Infinity,Infinity,Infinity],[-Infinity,-Infinity,-Infinity]]; }
    triangle(a,b,c,color,uv = [[0,0],[0,0],[0,0]], style = -1, id = 0, normals) {
      const normal = unit(cross(sub(b,a),sub(c,a)));
      [a,b,c].forEach((p,i) => {
        p.forEach((x,j) => {
          this.bounds[0][j] = min(this.bounds[0][j],x);
          this.bounds[1][j] = max(this.bounds[1][j],x);
        });
        this.vertices.push(...p,...(normals ? normals[i] : normal),...uv[i],...color,style,id);
      });
    }
    quad(a,b,c,d,color,uv = [[0,0],[0,0],[0,0],[0,0]],style = -1,id = 0) {
      this.triangle(a,b,c,color,uv.slice(0,3),style,id);
      this.triangle(a,c,d,color,[uv[0],uv[2],uv[3]],style,id);
    }
  }

  function paper(style,u,v) {
    const X = Math.floor(u/18), Y = Math.floor(v/19), alt = (X+Y)&1;
    const x = u-18*X-9, y = v-19*Y-9, t = abs(x), g = 0x39735a, r = 0xbf3c37, w = 0xfff6e1;
    if (style === 0) {
      if (alt) return y<5&&y>-6&&t<(y+6)*.39 ? g : palette[style];
      if (t<5&&y>-4&&y<6) return (y<2&&y>-2&&abs(t-2)<1.2)||(y>2&&t<1) ? w : X%3 ? r : g;
      if (t+abs(y+4)<6&&y<=-4) return 0x97574a;
    }
    if (style === 1 && abs(y-2*sin(x*.54)-1.7*sin(x*1.3))<.58) return w;
    if (style === 2) {
      if ((t<4&&abs(y)<5)||(t<6&&y>-5&&y<0)) return abs(y-2)<1||(t<1&&y<-3) ? w : alt ? r : g;
      if (t>6&&abs(y-6)<1) return w;
    }
    if (style === 3 && t<7&&abs(y)<8) return alt ? (y<6&&y>-6&&t<(y+6)*.46 ? g : w) : (x*x+y*y<21 ? r : w);
    if ((style === 4||style === 7)&&(t<.55||abs(y)<.55||abs(t-abs(y))<.65)&&x*x+y*y<(alt?7:36)) return w;
    if (style === 5) return x*x+y*y<25 ? 0xf9df99 : t>7 ? r : g;
    if (style === 6) return abs(t-5)<.7||abs(y-5)<.7 ? 0xe6bd64 : t<2||abs(y)<2 ? 0x251f24 : 0x941e2c;
    if (style === 8 && t<(y+7)*.38&&y<6) return alt ? g : w;
    if (style === 10) return abs(y-3*sin(x*.42))<.85 ? w : 0xd83631;
    return palette[style];
  }

  function paperTexture(gl) {
    const width = 256, tile = 80, height = tile*11;
    const data = new Uint8Array(width*height*4);
    for (let row=0; row<height; row++) {
      const style = Math.floor(row/tile);
      for (let x=0; x<width; x++) {
        // Wrapped borders keep linear filtering inside the same pattern.
        const color = paper(style,(x-.5)*108/(width-2),((row%tile)-.5)*38/(tile-2));
        data.set([color>>16,color>>8&255,color&255,255],(row*width+x)*4);
      }
    }
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,data);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    return texture;
  }

  function tube(mesh, points, radius, color, id = 0, sides = 6) {
    let previous;
    points.forEach((p,i) => {
      const axis = unit(sub(points[min(i+1,points.length-1)],points[max(0,i-1)]));
      const u = unit(cross(axis,abs(axis[1])>.9 ? [1,0,0] : [0,1,0]));
      const v = cross(axis,u);
      const ring = Array.from({length:sides},(_,j) => p.map((val,k) => val + radius*(u[k]*cos(turn*j/sides)+v[k]*sin(turn*j/sides))));
      if (previous) ring.forEach((a,j) => mesh.quad(previous[j],previous[(j+1)%sides],ring[(j+1)%sides],a,color,undefined,-1,id));
      previous = ring;
    });
  }

  function parcel(o) {
    const mesh = new MeshData();
    const {id,w,h,d,a,c} = o;
    const bag = tissue[id], soft = id === 3 || id === 4, bed = id === 1 || id === 2;
    const lean = o.lean ?? (id>=30 && id<=35 ? .12 : 0);
    const pickId = bed ? 0 : id;
    const style = id === 55 ? 10 : c<=9 ? c : -1;
    const paperColor = style<0 ? rgb(c) : [1,1,1];
    const rand = random(183+id*37);
    const point = (x,y,z) => {
      z -= lean*y;
      return [x*cos(a)-z*sin(a),y,x*sin(a)+z*cos(a)];
    };
    const edge = min(w*.15,d*.15,h*.23,soft?9:bag?1:1.7);
    const levels = soft ? [[0,8],[.14,4],[.48,0],[.79,3],[1,9]] :
      bag ? [[0,3],[.55,1],[1,0]] : [[0,edge],[edge/h,0],[1-edge/h,0],[1,edge]];
    let previous;
    for (const [fraction,cut] of levels) {
      const u = w/2-cut, v = d/2-cut, r = min(u*.3,v*.35,soft?9:bag?1:2);
      const ring = Array.from({length:16},(_,j) => {
        const corner = Math.floor(j/4), angle = corner*PI/2+(j%4)*PI/6;
        return [(corner===0||corner===3?1:-1)*(u-r)+r*cos(angle),
          h*fraction+(soft||bag ? fraction*(rand()-.5)*4 : 0),
          (corner<2?1:-1)*(v-r)+r*sin(angle)];
      });
      ring.forEach((p,j) => {
        const next = (j+1)%ring.length, q = ring[next];
        if (previous) {
          const face = [previous[j],previous[next],q,p];
          const uv = face.map(([x,y,z]) => [j>=4&&j<8||j>=12 ? z : x,-y]);
          // The bed opening is inset into the front so its depth stays stable during orbit.
          if (!bed || j!==3) mesh.quad(...face.map(v => point(...v)),paperColor,uv,style,pickId);
        }
        if (fraction === 1 || fraction === 0) {
          const center = [0,h*fraction+(soft&&fraction===1?4:0),0];
          const face = fraction===1 ? [p,q,center] : [q,p,center];
          mesh.triangle(...face.map(v => point(...v)),bag&&fraction===1 ? rgb(0x574435) : paperColor,
            face.map(([x,,z]) => [x,z]),bag&&fraction===1 ? -1 : style,pickId);
        }
      });
      previous = ring;
    }
    if (bed) {
      const opening = t => [w*.255*cos(t),h*(.43+.32*sin(t)),d/2];
      const border = t => {
        const x = cos(t), y = sin(t);
        const k = min((w/2-min(w*.3,d*.35,2))/max(.001,abs(x)),(h*(y>0?.57:.43))/max(.001,abs(y)));
        return [x*k,h*.43+y*k,d/2];
      };
      for (let j=0; j<48; j++) {
        const t = j*turn/48, next = (j+1)*turn/48;
        const face = [opening(t),opening(next),border(next),border(t)];
        mesh.quad(...face.map(v => point(...v)),paperColor,face.map(([x,y])=>[x,-y]),style);
        mesh.triangle(point(...opening(t)),point(...opening(next)),point(0,h*.37,d/2-14),
          rgb(j>26&&j<46 ? 0x93806c : 0x392e29));
      }
    }
    if (bag) {
      for (let j=0; j<bag.length*10; j++) {
        const x = (rand()-.5)*w*.82, z = (rand()-.5)*d*.8, lift = 4+rand()*14;
        const peak = point(x+(rand()-.5)*14,h+lift,z+(rand()-.5)*11);
        const left = point(x-7,h-1,z), fold = point(x+1,h+lift*.42,z+5);
        const right = point(x+7,h-1,z+1), color = bag[j%bag.length];
        mesh.triangle(left,peak,fold,rgb(color,.82),undefined,-1,id);
        mesh.triangle(fold,peak,right,rgb(color,1.07),undefined,-1,id);
      }
      for (const side of [-1,1]) {
        const points = Array.from({length:25},(_,j) => {
          const t = j*PI/24;
          return point(cos(t)*w*.26,h-4-sin(t)*w*.35,side*(d/2+2+sin(t)*4));
        });
        tube(mesh,points,1.15,rgb(id===37 ? 0x246142 : 0xb42127),id);
      }
    }
    if (notes.has(id)) {
      const y = h+(soft?6:1), l = min(w*.32,24);
      mesh.quad(point(-l/2,y,-6),point(l/2,y,-6),point(l/2,y+2,6),point(-l/2,y+2,6),rgb(0xffefd5),undefined,-1,id);
    }
    return mesh;
  }

  function ball(mesh, center, radius, color, style = -3, rows = 6, sides = 10) {
    const normal = (j,k) => [sin(PI*j/rows)*cos(turn*k/sides),cos(PI*j/rows),sin(PI*j/rows)*sin(turn*k/sides)];
    const face = (normals) => {
      const points = normals.map(n=>n.map((val,i)=>center[i]+val*radius));
      mesh.triangle(...points,color,undefined,style,0,normals);
    };
    for (let j=0; j<rows; j++) for (let k=0; k<sides; k++) {
      const a = normal(j,k), b = normal(j,k+1), c = normal(j+1,k+1), d = normal(j+1,k);
      if (j>0) face([a,b,d]);
      if (j<rows-1) face([b,c,d]);
    }
  }

  function makeTree() {
    const tree = new MeshData(), rand = random(782);
    const trunkPoint = (a,y,r) => [r*cos(a),y,r*sin(a)];
    // Offset weave on alternate rows of the wicker collar.
    for (let row=0; row<17; row++) for (let j=0; j<56; j++) {
      const a = (j+row%2*.5)*turn/56, b = a+turn/56, y = row*4.4;
      const r = 74-y*.21, color = rgb(0xa27347,.68+rand()*.33);
      tree.quad(trunkPoint(a,y,r),trunkPoint(b,y,r),trunkPoint(b,y+4.4,r-.9),trunkPoint(a,y+4.4,r-.9),color);
    }
    tube(tree,[[0,67,0],[0,163,0],[0,421,0]],11,rgb(0x64503a),0,12);
    for (let row=0; row<22; row++) {
      const y = 106+row*17.2, r = max(6,155-row*7.12);
      for (let j=0; j<24; j++) {
        const angle = j*turn/24+row*1.6, length = r*(.79+rand()*.23);
        const rise = y+rand()*17+(row<3?max(0,sin(angle))*26:0);
        const at = (t,s,h) => [length*t*cos(angle)-s*sin(angle),rise+29*(1-t)+h,length*t*sin(angle)+s*cos(angle)];
        for (let k=0; k<9; k++) {
          const t=k/9, width=((1-t)*20+4)*min(1,r/66);
          const pine = [0x184331,0x28533b,0x356044][(row+j+k)%3];
          tree.triangle(at(t,-width,0),at(t,width,0),at(t+.24,0,-7),rgb(pine,.69+rand()*.46));
          for (const side of [-1,1]) {
            const tip=at(t+.16,side*width*(1+rand()*.65),rand()*13-3);
            tree.triangle(at(t,0,3),tip,at(t+.12,0,-4),rgb(pine,.87+rand()*.34));
            tree.triangle(at(t+.05,side*width*.24,3),at(t+.19,side*width*.97,2),at(t+.24,side*width*.23,-1),rgb(0x416348,.8+rand()*.28));
          }
        }
        if (j%5===0 && row<19) {
          const radius = 4.3+rand()*3.5, center = at(1,0,-7);
          ball(tree,center,radius,rgb([0xba2734,0xdbac4d,0xf5e4c1][(row+j)%3]));
          const cap = center.map((v,i)=>i===1?v+radius:v);
          ball(tree,cap,radius*.27,rgb(0xc9ab6b),-1,3,6);
        }
      }
      if (row%3===1) for (let j=0; j<60; j++) {
        const a=j*turn/60, rr=r*(.69+.22*sin(a*7+row));
        ball(tree,[rr*cos(a),y+7*cos(a*6),rr*sin(a)],1.25,rgb(j%4===0?0xf6bb75:0xffe6ad),-4,3,5);
      }
    }
    return tree;
  }

  function boxBasket() {
    const mesh = new MeshData(), color = rgb(0x282927);
    for (const side of [-1,1]) {
      const along = Array.from({length:17},(_,i) => [92+(i-8)*6.7-side*6,20,194-(i-8)*1.75-side*23]);
      tube(mesh,along,1.8,color);
      tube(mesh,[[92+side*54,20,171-side*14],[92+side*54,20,217-side*14]],1.8,color);
      for (const [x,,z] of along) tube(mesh,[[x,1,z],[x,20,z]],.9,color,0,4);
      tube(mesh,along.map(([x,,z])=>[x,1,z]),1.8,color);
    }
    return mesh;
  }

  function addShadow(mesh,x,z,w,d,a,opacity) {
    const u = w*.68+12, v = d*.67+12;
    const point = (p,q) => [x+p*cos(a)-q*sin(a),0,z+p*sin(a)+q*cos(a)];
    mesh.quad(point(-u,-v),point(u,-v),point(u,v),point(-u,v),[opacity,0,0],
      [[-1,-1],[1,-1],[1,1],[-1,1]],-2);
  }

  const vertexSource = `
    attribute vec3 position, normal, color;
    attribute vec2 uv;
    attribute float style, objectId;
    uniform vec3 target, right, up, offset;
    uniform mediump vec3 front;
    uniform vec2 extent, crop, shift;
    varying mediump vec3 vNormal, vColor;
    varying mediump vec2 vUV;
    varying mediump float vStyle, vId;
    void main() {
      vec3 p = position + offset - target;
      vec2 xy = vec2(dot(p,right),dot(p,up)) / extent;
      gl_Position = vec4(xy*crop+shift,-dot(p,front)/2600.0,1.0);
      vNormal = normal;
      vColor = color;
      vUV = uv;
      vStyle = style;
      vId = objectId;
    }
  `;
  const fragmentSource = `
    precision mediump float;
    uniform sampler2D paper;
    uniform bool picking;
    uniform float selected, pixelsPerUnit;
    uniform mediump vec3 front;
    varying mediump vec3 vNormal, vColor;
    varying mediump vec2 vUV;
    varying mediump float vStyle, vId;
    void main() {
      if (picking) {
        gl_FragColor = vec4(vId/255.0,0.0,0.0,1.0);
        return;
      }
      if (vStyle < -1.5 && vStyle > -2.5) {
        float edge = max(abs(vUV.x)*0.88, abs(vUV.y));
        float alpha = vColor.r * (1.0-smoothstep(0.30,1.0,length(vUV*vec2(0.92,1.0)))) *
          (1.0-smoothstep(0.76,1.0,edge));
        gl_FragColor = vec4(0.25,0.22,0.15,alpha);
        return;
      }
      vec3 base = vColor;
      if (vStyle >= 0.0) {
        vec2 repeatUV = fract(vUV/vec2(108.0,38.0));
        vec2 atlas = vec2((repeatUV.x*254.0+1.0)/256.0,
          (floor(vStyle+0.5)*80.0+repeatUV.y*78.0+1.0)/880.0);
        base = texture2D(paper,atlas).rgb;
        vec2 smoothed = vec2(atlas.x, (floor(vStyle+0.5)*80.0+40.0)/880.0);
        base = mix(mix(base,texture2D(paper,smoothed).rgb,0.4),base,smoothstep(0.25,0.85,pixelsPerUnit));
      }
      vec3 n = normalize(vNormal);
      if (vStyle > -2.5 && !gl_FrontFacing) n = -n;
      vec3 key = normalize(vec3(-0.45,0.85,0.58));
      float light = 0.65 + 0.36*max(0.0,dot(n,key)) + 0.11*max(0.0,dot(n,vec3(0.85,0.15,-0.5)));
      vec3 lit = base*light;
      if (vStyle < -2.5) {
        float shine = pow(max(0.0,dot(n,normalize(key+front))),24.0);
        lit += vec3(1.0,0.87,0.69)*shine*0.52;
      }
      if (vStyle < -3.5) lit = base;
      if (vId > 0.5 && abs(vId-selected) < 0.5) {
        float rim = pow(1.0-abs(dot(n,front)),2.0);
        lit = mix(lit,vec3(1.0,0.66,0.22),0.20+rim*0.40);
      }
      gl_FragColor = vec4(lit,1.0);
    }
  `;

  function shader(gl,type,source) {
    const handle = gl.createShader(type);
    gl.shaderSource(handle,source);
    gl.compileShader(handle);
    if (!gl.getShaderParameter(handle,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(handle));
    return handle;
  }

  function create(canvas) {
    const gl = canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,premultipliedAlpha:true});
    if (!gl) throw new Error('WebGL is unavailable.');
    const program = gl.createProgram();
    const vs = shader(gl,gl.VERTEX_SHADER,vertexSource), fs = shader(gl,gl.FRAGMENT_SHADER,fragmentSource);
    gl.attachShader(program,vs);
    gl.attachShader(program,fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    gl.useProgram(program);
    const uniforms = Object.fromEntries([
      'target','right','up','front','offset','extent','crop','shift','picking','paper','selected','pixelsPerUnit'
    ].map(key=>[key,gl.getUniformLocation(program,key)]));
    const attributes = [['position',3],['normal',3],['uv',2],['color',3],['style',1],['objectId',1]];
    const texture = paperTexture(gl);

    const parcels = new Map(sceneData.parcels.map(o=>[o.id,parcel(o)]));
    const tree = makeTree(), basket = boxBasket(), shadows = new MeshData(), treeShadow = new MeshData();
    for (const o of sceneData.parcels) if (o.y===0) addShadow(shadows,o.x+4,o.z-4,o.w,o.d,o.a,.17);
    addShadow(treeShadow,5,0,200,165,0,.26);
    const meshes = [...parcels.values(),tree,basket,shadows,treeShadow];
    const vertices = new Float32Array(meshes.reduce((total,mesh)=>total+mesh.vertices.length,0));
    let cursor = 0;
    for (const mesh of meshes) {
      vertices.set(mesh.vertices,cursor);
      mesh.first = cursor/13;
      mesh.count = mesh.vertices.length/13;
      cursor += mesh.vertices.length;
      delete mesh.vertices;
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    let offset = 0;
    for (const [name,size] of attributes) {
      const location = gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location,size,gl.FLOAT,false,52,offset);
      offset += size*4;
    }

    const pickBuffer = () => ({fb:gl.createFramebuffer(),color:gl.createTexture(),depth:gl.createRenderbuffer()});
    const tapBuffer = pickBuffer(), pinBuffer = pickBuffer();
    let pixels;
    gl.disable(gl.DITHER);
    const zero = [0,0,0];
    const pickPixel = new Uint8Array(4);
    const origin = [0,0,0];
    const objects = sceneData.parcels.map(o => ({record:o,mesh:parcels.get(o.id),offset:[o.x,o.y,o.z]}));
    const byId = new Map(objects.map(o=>[o.record.id,o]));
    const room = objects.map(o=>({mesh:o.mesh,offset:o.offset}));
    room.push({mesh:basket,offset:origin});
    const spread = sceneData.giftIds.map((id,index)=>({
      mesh:parcels.get(id),offset:[(index%8-3.5)*154,0,(Math.floor(index/8)-3)*146]
    }));
    const stack = sceneData.stackIds.map(id=>byId.get(id));

    function sceneObjects(mode,id) {
      if (mode==='spread') return spread;
      if (mode==='solo') return [{mesh:parcels.get(id),offset:origin}];
      return mode==='stack' ? stack : room;
    }

    function frame(camera,items,options) {
      const {pick,treeVisible,roomVisible,selected,width,height,crop,shift} = options;
      gl.viewport(0,0,width,height);
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform3fv(uniforms.target,camera.target);
      gl.uniform3fv(uniforms.right,camera.right);
      gl.uniform3fv(uniforms.up,camera.up);
      gl.uniform3fv(uniforms.front,camera.front);
      gl.uniform2f(uniforms.extent,camera.width/(2*camera.scale),camera.height/(2*camera.scale));
      gl.uniform2fv(uniforms.crop,crop || [1,1]);
      gl.uniform2fv(uniforms.shift,shift || [0,0]);
      gl.uniform1i(uniforms.picking,pick ? 1 : 0);
      gl.uniform1f(uniforms.selected,selected);
      gl.uniform1f(uniforms.pixelsPerUnit,camera.scale);
      gl.bindTexture(gl.TEXTURE_2D,texture);
      const draw = (mesh,offset) => {
        if (!inView(mesh,offset,camera)) return;
        gl.uniform3fv(uniforms.offset,offset);
        gl.drawArrays(gl.TRIANGLES,mesh.first,mesh.count);
      };
      if (!pick && roomVisible) {
        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        draw(shadows,zero);
        if (treeVisible) draw(treeShadow,zero);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      }
      gl.enable(gl.DEPTH_TEST);
      for (const item of items) draw(item.mesh,item.offset);
      if (treeVisible) draw(tree,zero);
    }

    function inView(mesh,offset,camera) {
      const [low,high] = mesh.bounds;
      const dx = (low[0]+high[0])/2+offset[0]-camera.target[0];
      const dy = (low[1]+high[1])/2+offset[1]-camera.target[1];
      const dz = (low[2]+high[2])/2+offset[2]-camera.target[2];
      const ex = (high[0]-low[0])/2, ey = (high[1]-low[1])/2, ez = (high[2]-low[2])/2;
      const r = camera.right, u = camera.up;
      return abs(r[0]*dx+r[2]*dz) <= camera.width/(2*camera.scale)+abs(r[0])*ex+abs(r[2])*ez &&
        abs(u[0]*dx+u[1]*dy+u[2]*dz) <= camera.height/(2*camera.scale)+abs(u[0])*ex+abs(u[1])*ey+abs(u[2])*ez;
    }

    function bindPick(target,width,height) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,target.fb);
      if (target.width===width && target.height===height) return;
      target.width=width; target.height=height;
      gl.bindTexture(gl.TEXTURE_2D,target.color);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,target.color,0);
      gl.bindRenderbuffer(gl.RENDERBUFFER,target.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,width,height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,target.depth);
    }

    function render(camera,mode,treeVisible,selected) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      frame(camera,sceneObjects(mode,selected),{treeVisible,selected,roomVisible:mode==='room',
        width:canvas.width,height:canvas.height});
    }

    function pick(camera,mode,treeVisible,selected,x,y) {
      bindPick(tapBuffer,1,1);
      frame(camera,sceneObjects(mode,selected),{pick:true,treeVisible,selected,width:1,height:1,
        crop:[camera.width,camera.height],shift:[camera.width-2*x,2*y-camera.height]});
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pickPixel);
      return pickPixel[0];
    }

    function pinPositions(camera,mode,treeVisible,selected) {
      // A small ID image gives each marker a visible surface point, including partial occlusion.
      const scale = min(1,340/max(camera.width,camera.height));
      const width = max(1,Math.round(camera.width*scale)), height = max(1,Math.round(camera.height*scale));
      bindPick(pinBuffer,width,height);
      const items = sceneObjects(mode,selected);
      frame(camera,items,{pick:true,treeVisible,selected,width,height});
      if (!pixels || pixels.length!==width*height*4) pixels = new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const candidates = [];
      for (const {mesh,offset} of items) {
        const id = mesh.id;
        if (!id) continue;
        const o = byId.get(id).record;
        const center = sub([offset[0],offset[1]+o.h*.58,offset[2]],camera.target);
        candidates[id] = {id,cx:width/2+dot(center,camera.right)*camera.scale*width/camera.width,
          cy:height/2+dot(center,camera.up)*camera.scale*height/camera.height,score:Infinity};
      }
      for (let y=0,p=0; y<height; y++) for (let x=0; x<width; x++,p+=4) {
        const entry = candidates[pixels[p]];
        if (!entry) continue;
        const score = (x+.5-entry.cx)**2+(y+.5-entry.cy)**2;
        if (score<entry.score) Object.assign(entry,{score,x:(x+.5)*camera.width/width,y:camera.height-(y+.5)*camera.height/height});
      }
      return candidates.filter(p=>Number.isFinite(p.score));
    }
    for (const [id,mesh] of parcels) if (id>2) mesh.id=id;
    return {render,pick,pinPositions};
  }

  return {create};
})();
