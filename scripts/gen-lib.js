/* swap-asset gen-lib — HTML 안에 주입되는 "코드로 모델 짓기" 도우미. window.__SWAP_G (생성기 안에서는 G).
 * 생성기(에이전트가 쓰는 JS)는 이 도구들로 THREE.Object3D 를 만들어 반환한다. 모델은 파일이 아니라 코드이므로 용량이 거의 늘지 않고, 같은 시드면 같은 모양이 나온다.
 * 색은 sRGB 16진수(0xRRGGBB)로 주면 된다(내부에서 선형으로 변환해 정점 색으로 저장).
 * 좌표 규칙: y 가 위. 차량은 길이를 z축(앞 = +z), 바퀴 메시 이름은 "Front Left Wheel"/"Rear Right Wheel" 처럼, 차체 메시 이름은 "Body".
 * 크기(단위)는 자유 — 런타임이 대상(나무 높이, 차 길이, 건물 박스)에 맞춰 늘린다. */
(function(){
  var G = window.__SWAP_G = {};

  /* ---- 난수·색 ---- */
  G.rng = function(seed){            // mulberry32: 같은 시드 → 같은 수열
    var a = seed >>> 0;
    return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  };
  G.range = function(r, a, b){ return a + (b - a) * r(); };
  G.int = function(r, a, b){ return Math.floor(a + (b - a + 1) * r()); };
  G.pick = function(r, arr){ return arr[Math.floor(r() * arr.length) % arr.length]; };
  G.clamp = function(v, a, b){ return Math.max(a, Math.min(b, v)); };
  G.shade = function(c, k){          // 밝기 배율(sRGB 값 기준)
    var f = function(v){ return G.clamp(Math.round(v * k), 0, 255); };
    return (f(c >> 16 & 255) << 16) | (f(c >> 8 & 255) << 8) | f(c & 255);
  };
  G.mix = function(a, b, t){         // 두 색 섞기(t=0 → a, 1 → b)
    var m = function(x, y){ return Math.round(x + (y - x) * t); };
    return (m(a >> 16 & 255, b >> 16 & 255) << 16) | (m(a >> 8 & 255, b >> 8 & 255) << 8) | m(a & 255, b & 255);
  };
  G.linear = function(c){ return new THREE.Color(c).convertSRGBToLinear(); };

  /* ---- 빌더: 도형을 모아 하나의 메시(정점 색, 플랫 셰이딩)로 합친다 ---- */
  function Builder(){ this.pos = []; this.nor = []; this.col = []; }
  Builder.prototype._add = function(geo, m, color){
    geo = geo.index ? geo.toNonIndexed() : geo;
    geo.applyMatrix4(m);
    var p = geo.attributes.position.array, n = geo.attributes.normal.array, c = G.linear(color);
    for (var i = 0; i < p.length; i += 3){
      this.pos.push(p[i], p[i + 1], p[i + 2]); this.nor.push(n[i], n[i + 1], n[i + 2]); this.col.push(c.r, c.g, c.b);
    }
    geo.dispose();
    return this;
  };
  function mat4(cx, cy, cz, rot, sx, sy, sz){
    var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot && rot[0] || 0, rot && rot[1] || 0, rot && rot[2] || 0));
    return new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(sx || 1, sy || 1, sz || 1));
  }
  /* 상자: 중심 (cx,cy,cz), 크기 w×h×d, rot=[rx,ry,rz] 라디안(선택) */
  Builder.prototype.box = function(cx, cy, cz, w, h, d, color, rot){ return this._add(new THREE.BoxGeometry(w, h, d), mat4(cx, cy, cz, rot), color); };
  /* 원기둥/원뿔: 위 반지름 rt, 아래 반지름 rb(0이면 뾰족), 높이 h, 둘레 분할 seg. 기본은 y축 방향 */
  Builder.prototype.cyl = function(cx, cy, cz, rt, rb, h, seg, color, rot){ return this._add(new THREE.CylinderGeometry(rt, rb, h, seg || 8), mat4(cx, cy, cz, rot), color); };
  /* 구(정이십면체): 반지름 r, detail 0=아주 각짐 1=조금 둥글, sy=세로 배율 */
  Builder.prototype.sphere = function(cx, cy, cz, r, color, detail, sy, rot){ return this._add(new THREE.IcosahedronGeometry(r, detail || 0), mat4(cx, cy, cz, rot, 1, sy || 1, 1), color); };
  Builder.prototype.tris = function(){ return this.pos.length / 9; };
  /* 하나의 THREE.Mesh 로 만든다. name 은 의미 있게("Body", "Front Left Wheel" 등) */
  Builder.prototype.build = function(name){
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    var mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, flatShading: true }));
    mesh.name = name || 'part';
    return mesh;
  };
  G.builder = function(){ return new Builder(); };
  G.group = function(name){ var g = new THREE.Group(); g.name = name || 'model'; for (var i = 1; i < arguments.length; i++) if (arguments[i]) g.add(arguments[i]); return g; };

  /* ---- 구조 도우미 ---- */

  /* 칸으로 나눈 벽. 칸을 비우면 창·구멍이 되고, 열마다 높이를 깎으면 들쭉날쭉한 윗단이 된다.
   * o: { x,y,z: 벽 중심(바닥), axis:'x'|'z'(벽이 뻗는 방향), len, h, t(두께), cols, rows,
   *      color | colorFn(c,r)→색(몇 가지 값만 돌려줘야 칸이 합쳐져 가벼움),
   *      solid(c,r)→false 면 비움, height(c)→그 열의 남은 행 수(윗단 깎기) } */
  G.wall = function(b, o){
    var cw = o.len / o.cols, rh = o.h / o.rows;
    for (var r = 0; r < o.rows; r++){
      var c = 0;
      while (c < o.cols){
        var ok = function(cc){ return (!o.height || r < o.height(cc)) && (!o.solid || o.solid(cc, r)); };
        if (!ok(c)){ c++; continue; }
        var col = o.colorFn ? o.colorFn(c, r) : o.color, c0 = c;
        while (c < o.cols && ok(c) && (!o.colorFn || o.colorFn(c, r) === col)) c++;   // 같은 색의 이어진 칸은 상자 하나로
        var span = (c - c0) * cw, along = -o.len / 2 + (c0 * cw) + span / 2, yy = o.y + r * rh + rh / 2;
        if (o.axis === 'z') b.box(o.x, yy, o.z + along, o.t, rh, span, col);
        else b.box(o.x + along, yy, o.z, span, rh, o.t, col);
      }
    }
    return b;
  };

  /* 잔해 흩뿌리기: 영역 안에 크기·기울기가 제각각인 덩어리 n 개. o: { cx,cz,w,d,n, min,max(크기), colors:[...], y(바닥 높이) } */
  G.scatter = function(b, r, o){
    for (var i = 0; i < o.n; i++){
      var s = G.range(r, o.min, o.max), sx = s * G.range(r, 0.6, 1.5), sz = s * G.range(r, 0.6, 1.5);
      b.box(o.cx + (r() - 0.5) * o.w, (o.y || 0) + s * 0.4, o.cz + (r() - 0.5) * o.d, sx, s * 0.8, sz, G.pick(r, o.colors), [r() * 0.5, r() * 6.28, r() * 0.5]);
    }
    return b;
  };

  /* 좌표 (x,z) 가 점들 중 가장 가까운 것에서 얼마나 먼지(없으면 큰 값) — 그을음/손상 정도 계산용 */
  G.nearest = function(pts, x, z){
    var best = 1e9;
    for (var i = 0; i < pts.length; i++){ var dx = pts[i][0] - x, dz = pts[i][1] - z; best = Math.min(best, Math.sqrt(dx * dx + dz * dz)); }
    return best;
  };
})();
