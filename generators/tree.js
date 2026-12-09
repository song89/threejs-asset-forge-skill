// 나무 생성기 (범용 로우폴리): params.kind 로 모양을 고른다.
//   round(활엽, 기본) · pine(침엽) · autumn(단풍) · dead(잎 없는 고사목)    params.height(상대 높이, 기본 1)
// 계약: 이 파일은 함수 본문이다. 인자 (THREE, G, rnd, params, index) 를 쓰고 THREE.Object3D 를 return 한다.
var kind = params.kind || G.pick(rnd, ['round', 'round', 'pine']);
var k = params.height ? +params.height : 1;
var b = G.builder();
var bark = G.pick(rnd, [0x5b4330, 0x66503a, 0x4d3a2a]);
var trunkH = (kind === 'pine' ? 2.2 : 3.0) * k;

b.cyl(0, trunkH / 2, 0, 0.16 * k, 0.28 * k, trunkH, 6, bark);                      // 줄기(아래가 굵음)

if (kind === 'pine'){                                                                // 침엽: 아래로 갈수록 넓은 원뿔 4단
  var greens = [0x2f5d3a, 0x376b43, 0x2a5336];
  for (var i = 0; i < 4; i++){
    var r = (2.4 - i * 0.5) * k, h = 1.9 * k;
    b.cyl(0, trunkH * 0.8 + i * 1.1 * k + h / 2, 0, 0.05, r, h, 7, G.pick(rnd, greens));
  }
} else if (kind === 'dead'){                                                         // 고사목: 가지만
  for (var j = 0; j < 5; j++){
    var a = rnd() * 6.28, lenB = G.range(rnd, 1.2, 2.4) * k, y0 = trunkH * G.range(rnd, 0.6, 1.0);
    b.cyl(Math.cos(a) * lenB * 0.3, y0 + lenB * 0.35, Math.sin(a) * lenB * 0.3, 0.04 * k, 0.1 * k, lenB, 5, bark, [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9]);
  }
} else {                                                                             // 활엽/단풍: 구 덩어리 3~5개
  var pal = kind === 'autumn' ? [0xc9742a, 0xd6a23a, 0xa8452a, 0xb8862e] : [0x3f7d3a, 0x4a8f3f, 0x33702f, 0x57993f];
  var n = G.int(rnd, 3, 5);
  for (var m = 0; m < n; m++){
    var ang = rnd() * 6.28, rr = m === 0 ? 0 : G.range(rnd, 0.7, 1.3) * k;
    b.sphere(Math.cos(ang) * rr, trunkH + G.range(rnd, 0.9, 2.1) * k, Math.sin(ang) * rr, G.range(rnd, 1.1, 1.7) * k, G.pick(rnd, pal), 1, 0.9);
  }
}
return G.group('Tree', b.build('Tree'));
