// 건물 생성기 (범용): 층·창이 있는 건물을 짓고, params.damage 로 손상 정도를 조절한다.
//   damage 0 = 멀쩡한 건물, 0.5 = 구멍·무너진 모서리, 1 = 거의 폐허.   (전쟁/지진/화재/노후 등 "부서진" 요청에 쓴다)
// 계약: 이 파일은 함수 본문이다. 인자 (THREE, G, rnd, params, index) 를 쓰고 THREE.Object3D 를 return 한다.
// 값: params.damage(0~1, 기본 0.6) · params.soot(그을음 0~1, 기본 = damage) · params.floors(층 수, 기본 4~12 무작위)
//     params.color(벽 바탕색 0xRRGGBB, 기본 무작위)
var dmg = G.clamp(params.damage !== undefined ? +params.damage : 0.6, 0, 1);
var soot = G.clamp(params.soot !== undefined ? +params.soot : dmg, 0, 1);
var F = params.floors ? +params.floors : G.int(rnd, 4, 12);
var W = G.range(rnd, 18, 30), D = G.range(rnd, 14, 26);
var rpf = 2, rowH = 1.7, cell = 2.4;                       // 층당 행 수, 행 높이, 칸 폭
var rows = F * rpf, H = rows * rowH;
var colsW = Math.max(5, Math.round(W / cell)), colsD = Math.max(5, Math.round(D / cell));
var t = 0.7;                                               // 벽 두께
var base = params.color !== undefined ? +params.color : G.pick(rnd, [0xb9ae9c, 0xa9a095, 0xc4b8a4, 0x9d9488, 0xb0a08a]);
var charred = 0x2d2a28, rust = 0x5a3b2e;

// 무너진 모서리(0..3)와 그 영향 범위, 구멍들
var corner = G.int(rnd, 0, 3);                             // 비트0: x 쪽(+/-), 비트1: z 쪽(+/-)
var cx = (corner & 1) ? 1 : -1, cz = (corner & 2) ? 1 : -1;
var holes = [[], [], [], []];                              // 벽별 [열, 행, 반지름(칸)]
var nHoles = Math.round(dmg * 9);
for (var i = 0; i < nHoles; i++){
  var wi = G.int(rnd, 0, 3), colsN = wi < 2 ? colsW : colsD;
  holes[wi].push([G.range(rnd, 1, colsN - 2), G.range(rnd, rpf, rows - 1), G.range(rnd, 1.3, 3.4)]);
}

function wallSpec(wi){        // 0:앞(-z) 1:뒤(+z) 2:왼(-x) 3:오른(+x)
  if (wi === 0) return { x: 0, z: -D / 2, axis: 'x', len: W, cols: colsW, end: cx > 0 ? colsW - 1 : 0, near: cz < 0 };
  if (wi === 1) return { x: 0, z: D / 2, axis: 'x', len: W, cols: colsW, end: cx > 0 ? colsW - 1 : 0, near: cz > 0 };
  if (wi === 2) return { x: -W / 2, z: 0, axis: 'z', len: D, cols: colsD, end: cz > 0 ? colsD - 1 : 0, near: cx < 0 };
  return { x: W / 2, z: 0, axis: 'z', len: D, cols: colsD, end: cz > 0 ? colsD - 1 : 0, near: cx > 0 };
}

var b = G.builder();
var holePts = [];             // 월드 좌표(그을음·잔해 계산용)
for (var w = 0; w < 4; w++){
  (function(wi){
    var s = wallSpec(wi), hs = holes[wi];
    var span = s.cols * 0.7;                                // 무너진 모서리의 영향 폭(칸)
    var height = function(c){                               // 열마다 남은 높이(행): 모서리 쪽일수록, 들쭉날쭉하게 깎임
      var nz = (Math.sin(c * 12.9898 + wi * 78.233 + corner) * 43758.5453) % 1; nz = Math.abs(nz);
      var p = s.near ? G.clamp(1 - Math.abs(c - s.end) / span, 0, 1) : 0;
      var cut = dmg * (p * rows * 0.75 + nz * rowH * 2.2 * (0.4 + p));
      return Math.max(rpf, Math.round(rows - cut));
    };
    var solid = function(c, r){
      if (r % rpf === 1 && r >= rpf && c % 2 === 1 && c > 0 && c < s.cols - 1) return false;                   // 창
      if (wi === 0 && r < rpf && (c === Math.floor(s.cols / 2) || c === Math.floor(s.cols / 2) - 1)) return false;   // 현관
      for (var k = 0; k < hs.length; k++){ var dx = c - hs[k][0], dy = (r - hs[k][1]) * 0.9; if (dx * dx + dy * dy < hs[k][2] * hs[k][2]) return false; }
      return true;
    };
    var colorFn = function(c, r){                           // 구멍·윗단 가까울수록 그을림(3단계만 → 칸이 합쳐져 가벼움)
      var d = 99;
      for (var k = 0; k < hs.length; k++) d = Math.min(d, Math.sqrt(Math.pow(c - hs[k][0], 2) + Math.pow((r - hs[k][1]) * 0.9, 2)) - hs[k][2]);
      var top = height(c) - r;
      var lvl = (d < 1.4 || top <= 1) ? 2 : (d < 3.6 || top <= 4) ? 1 : 0;
      return G.mix(base, charred, [0, 0.5, 0.9][lvl] * soot);
    };
    G.wall(b, { x: s.x, y: 0, z: s.z, axis: s.axis, len: s.len, h: H, t: t, cols: s.cols, rows: rows, colorFn: colorFn, solid: solid, height: height });
    hs.forEach(function(h){                                 // 구멍 위치를 월드 좌표로
      var along = -s.len / 2 + h[0] * (s.len / s.cols);
      holePts.push(s.axis === 'x' ? [s.x + along, s.z] : [s.x, s.z + along]);
    });
  })(w);
}

// 바닥(기초) · 층 슬래브 · 지붕: 4분할 슬래브, 무너진 모서리 쪽 조각은 위층일수록 빠지거나 기울어 내려앉음
var sw = W - 2 * t, sd = D - 2 * t;
b.box(0, -0.2, 0, W + 1.2, 0.5, D + 1.2, G.shade(base, 0.8));
for (var f = 1; f <= F; f++){
  var y = f * rpf * rowH, isRoof = f === F, high = f / F;
  for (var q = 0; q < 4; q++){
    var qx = (q & 1) ? 1 : -1, qz = (q & 2) ? 1 : -1, isCorner = qx === cx && qz === cz;
    if (isCorner && high > 0.3 && rnd() < 0.2 + dmg * 0.85) continue;                        // 모서리 쪽 슬래브 붕괴
    var tilt = (!isCorner && rnd() < dmg * 0.25) ? [0, 0, (rnd() - 0.5) * 0.5] : (isCorner ? [(rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4] : null);
    if (isRoof && dmg > 0.85 && rnd() < 0.5) continue;
    b.box(qx * sw / 4, y - (tilt ? 0.3 : 0), qz * sd / 4, sw / 2, 0.35, sd / 2, G.shade(base, 0.85), tilt || undefined);
    if (isCorner && dmg > 0.3){                                                              // 철근 돌출
      for (var k = 0; k < 3 + Math.round(dmg * 3); k++)
        b.cyl(qx * (sw / 2 - rnd() * sw * 0.3), y + 0.4, qz * (sd / 2 - rnd() * sd * 0.2), 0.05, 0.05, G.range(rnd, 0.8, 2.2), 5, rust, [(rnd() - 0.5) * 0.8, 0, (rnd() - 0.5) * 0.8]);
    }
  }
}

// 잔해: 무너진 모서리 바깥쪽과 건물 안쪽 바닥
var rub = [G.shade(base, 0.9), G.shade(base, 0.7), charred, G.shade(base, 1.1)];
G.scatter(b, rnd, { cx: cx * (W / 2 + 1.5), cz: cz * (D / 2 + 1.5), w: W * 0.6, d: D * 0.6, n: Math.round(8 + dmg * 50), min: 0.8, max: 3.0, colors: rub, y: 0 });
G.scatter(b, rnd, { cx: 0, cz: 0, w: sw * 0.8, d: sd * 0.8, n: Math.round(dmg * 16), min: 0.6, max: 1.8, colors: rub, y: 0.1 });

return G.group('Building', b.build('Building'));
