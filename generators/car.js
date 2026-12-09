// 자동차 생성기 (범용 로우폴리): params.kind = sedan(기본) | hatch | suv | pickup | van
// 규칙: 길이는 z축(앞 = +z), 차체 메시 이름 "Body"(시뮬레이터가 도색 색을 입힘 → 밝은 회색으로 두면 색이 잘 나옴),
//       바퀴는 별도 메시 "Front Left Wheel" 등(피벗=바퀴 중심, 축은 x) → 굴러가고 앞쪽 방향이 자동 판별된다.
// 계약: 이 파일은 함수 본문이다. 인자 (THREE, G, rnd, params, index) 를 쓰고 THREE.Object3D 를 return 한다.
var kind = params.kind || G.pick(rnd, ['sedan', 'hatch', 'suv', 'pickup', 'sedan']);
var T = {   // L 길이, W 폭, ch 차체 높이, cab 캐빈{len, h, z(뒤로 오프셋)}
  sedan:  { L: 4.5, W: 1.85, ch: 0.62, cab: { len: 2.3, h: 0.62, z: -0.25 } },
  hatch:  { L: 3.9, W: 1.75, ch: 0.62, cab: { len: 2.5, h: 0.7, z: -0.3 } },
  suv:    { L: 4.7, W: 1.95, ch: 0.8, cab: { len: 3.0, h: 0.72, z: -0.35 } },
  pickup: { L: 5.2, W: 1.95, ch: 0.78, cab: { len: 1.7, h: 0.7, z: 0.75 } },
  van:    { L: 5.3, W: 2.0, ch: 0.9, cab: { len: 4.4, h: 1.0, z: -0.3 } }
}[kind] || null;
if (!T) T = { L: 4.5, W: 1.85, ch: 0.62, cab: { len: 2.3, h: 0.62, z: -0.25 } };
var L = T.L, W = T.W, y0 = 0.38, ch = T.ch, cab = T.cab;
var paint = 0xdedede;           // 밝은 회색: 시뮬레이터 도색 색이 곱해져 색이 드러남
var glass = 0x1d2733, dark = 0x232323, steel = 0x8a8f96;

var body = G.builder();
body.box(0, y0 + ch / 2, 0, W, ch, L, paint);                                          // 하부 차체
body.box(0, y0 + ch + cab.h / 2, cab.z, W * 0.86, cab.h, cab.len, G.shade(paint, 0.96));   // 캐빈
if (kind === 'pickup'){                                                                  // 적재함(열린 상자)
  var bz = -L / 2 + 1.05, bh = 0.5;
  body.box(0, y0 + ch + bh / 2 - 0.05, bz, W - 0.1, 0.1, 2.0, G.shade(paint, 0.7));
  body.box(-W / 2 + 0.08, y0 + ch + bh / 2, bz, 0.1, bh, 2.0, paint); body.box(W / 2 - 0.08, y0 + ch + bh / 2, bz, 0.1, bh, 2.0, paint);
  body.box(0, y0 + ch + bh / 2, -L / 2 + 0.06, W - 0.1, bh, 0.1, paint);
}

var detail = G.builder();
var gw = W * 0.86 + 0.02, cy = y0 + ch + cab.h * 0.55;
detail.box(0, cy, cab.z, gw, cab.h * 0.5, cab.len * 0.78, glass);                      // 측면·전후면 유리를 한 상자로
detail.box(0, y0 + ch + cab.h * 0.5, cab.z + cab.len / 2 + 0.02, W * 0.8, cab.h * 0.7, 0.05, glass, [-0.35, 0, 0]);   // 앞유리 경사
detail.box(0, y0 + ch + cab.h * 0.5, cab.z - cab.len / 2 - 0.02, W * 0.8, cab.h * 0.7, 0.05, glass, [0.3, 0, 0]);     // 뒷유리 경사
detail.box(0, y0 + 0.28, L / 2 + 0.04, W * 0.98, 0.26, 0.2, dark);                       // 앞 범퍼
detail.box(0, y0 + 0.28, -L / 2 - 0.04, W * 0.98, 0.26, 0.2, dark);                      // 뒤 범퍼
detail.box(0, y0 + ch * 0.62, L / 2 + 0.02, W * 0.5, 0.2, 0.06, dark);                   // 그릴
[-1, 1].forEach(function(s){
  detail.box(s * (W / 2 - 0.25), y0 + ch * 0.72, L / 2 + 0.03, 0.34, 0.16, 0.06, 0xffe9a8);   // 헤드라이트
  detail.box(s * (W / 2 - 0.22), y0 + ch * 0.72, -L / 2 - 0.03, 0.32, 0.14, 0.06, 0xc0262b);  // 테일라이트
});

var parts = [body.build('Body'), detail.build('Detail')];
var names = [['Front Left Wheel', 1, 1], ['Front Right Wheel', -1, 1], ['Rear Left Wheel', 1, -1], ['Rear Right Wheel', -1, -1]];
var wr = kind === 'van' || kind === 'suv' || kind === 'pickup' ? 0.42 : 0.36;
names.forEach(function(n){
  var wb = G.builder();
  wb.cyl(0, 0, 0, wr, wr, 0.28, 10, 0x1a1a1a, [0, 0, Math.PI / 2]);                        // 타이어(축=x)
  wb.cyl(n[1] * 0.02, 0, 0, wr * 0.55, wr * 0.55, 0.3, 8, steel, [0, 0, Math.PI / 2]);      // 휠
  var m = wb.build(n[0]);
  m.position.set(n[1] * (W / 2 - 0.12), wr, n[2] * (L / 2 - wr - 0.35));
  parts.push(m);
});
var g = G.group.apply(null, ['Car'].concat(parts));
return g;
