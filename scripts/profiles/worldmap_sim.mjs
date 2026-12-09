// worldmap_sim.html 용 프로필: 어떤 오브젝트를 바꿀 수 있고, 코드의 어디에 훅을 심는지 정의한다.
// 새 HTML을 지원하려면 이 파일을 복사해 detect / targets / patches 만 고치면 된다.

export default {
  name: 'worldmap_sim',

  // 이 HTML이 이 프로필 대상인지 판별
  detect: (html) =>
    html.includes('function buildCar(kind,color,ego)') &&
    html.includes('const trunkM=new THREE.InstancedMesh'),

  // 교체 가능한 대상. aliases = 사용자가 말할 법한 이름 (소문자 비교)
  targets: {
    tree: {
      aliases: ['tree', '나무', '가로수'],
      by: 'height', size: 7,              // 기본 나무 높이 약 7m (옵션 --height 로 변경)
      desc: '도로변·공원 나무 (InstancedMesh 전체)',
    },
    car: {
      aliases: ['car', 'sedan', 'suv', '자동차', '차', '승용차'],
      by: 'length', size: 1, kinds: ['sedan', 'suv'],   // 길이는 차량 len에 맞춰 런타임에 스케일
      desc: '승용차(세단·SUV). 자율주행 ego 차량 포함',
    },
    van: {
      aliases: ['van', '밴', '승합차'],
      by: 'length', size: 1, kinds: ['van'],
      desc: '밴',
    },
    bus: {
      aliases: ['bus', '버스'],
      by: 'length', size: 1, kinds: ['bus'],
      desc: '버스',
    },
    building: {
      aliases: ['building', 'buildings', '건물', '빌딩'],
      by: 'box', size: 1,                 // 건물마다 폭·깊이·높이에 맞춰 런타임에서 늘려 맞춤
      desc: '블록마다 서 있는 건물(박스). 충돌·LiDAR 계산은 기존 박스 수치를 그대로 씀',
    },
  },

  // 코드에 한 줄 훅을 심는 위치. marker가 이미 있으면 다시 넣지 않는다(재실행 안전).
  patches: [
    {
      marker: '__SWAP.carHook({kind,color,len,g,body})',
      legacy: 'window.__SWAP&&__SWAP.carHook&&__SWAP.carHook({kind,len,g,body});',   // 이전 버전 훅 → 최신으로 교체
      find: '// 전조등 빛 (밤)',
      replace: 'window.__SWAP&&__SWAP.carHook&&__SWAP.carHook({kind,color,len,g,body});\n  // 전조등 빛 (밤)',
      replaceLegacy: 'window.__SWAP&&__SWAP.carHook&&__SWAP.carHook({kind,color,len,g,body});',
    },
    {
      marker: 'c.mesh.userData.spin',   // 런타임 코드와 겹치지 않는 글자여야 함
      find: 'for(const w of c.parts.wheels)w.rotation.z=-c.wheelRot;',
      replace: 'for(const w of c.parts.wheels)w.rotation.z=-c.wheelRot;if(c.mesh.userData.spin)c.mesh.userData.spin(c.wheelRot);',
    },
    {
      marker: '__SWAP.treeHook',
      find: '[trunkM,crownM].forEach(m=>{m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false;scene.add(m)});',
      replace: '[trunkM,crownM].forEach(m=>{m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false;scene.add(m)});\n  window.__SWAP&&__SWAP.treeHook&&__SWAP.treeHook({trunkM,crownM});',
    },
    {
      marker: '__SWAP.buildingHook',
      find: 'world.buildings.push({x0:bx-w/2,x1:bx+w/2,z0:bz-d/2,z1:bz+d/2,cx:bx,cz:bz,r:Math.hypot(w,d)/2,h});',
      replace: 'world.buildings.push({x0:bx-w/2,x1:bx+w/2,z0:bz-d/2,z1:bz+d/2,cx:bx,cz:bz,r:Math.hypot(w,d)/2,h});\n      window.__SWAP&&__SWAP.buildingHook&&__SWAP.buildingHook({mesh:m,x:bx,z:bz,w,d,h});',
    },
  ],

  // 그래픽 향상(enhance.mjs): 후처리(블룸·AO)·조명 보정 훅 위치. 렌더러/씬/조명 변수가 메인 스크립트 안에 있어 한 줄 훅으로 넘긴다.
  fx: {
    patches: [
      {
        marker: '__FX.init',
        find: 'scene.fog=new THREE.FogExp2(0x9fc4e8,0.0017);',
        replace: 'scene.fog=new THREE.FogExp2(0x9fc4e8,0.0017);\nwindow.__FX&&__FX.init&&__FX.init({renderer,scene,camera,sun,moon,hemi});',
      },
      {
        marker: '__FX.env',
        find: 'renderer.toneMappingExposure=lerp(1.25,.92,day);',
        replace: 'renderer.toneMappingExposure=lerp(1.25,.92,day);\n  window.__FX&&__FX.env&&__FX.env({day});',
      },
      {
        marker: '__FX.resize',
        find: 'ovc.width=w*PR;ovc.height=h*PR;}',
        replace: 'ovc.width=w*PR;ovc.height=h*PR;window.__FX&&__FX.resize&&__FX.resize(w,h);}',
      },
      {
        marker: '__FX.render',
        find: 'renderer.render(scene,camera);drawOverlay();',
        replace: '(window.__FX&&__FX.render?__FX.render(renderer,scene,camera):renderer.render(scene,camera));drawOverlay();',
      },
    ],
  },

  // 런타임/데이터 <script> 를 넣을 위치: 이 정규식에 처음 걸리는 <script> 바로 앞
  mainScriptRe: /<script>\s*['"]use strict['"]/,

  unsupported: ['보행자(관절 애니메이션 구조라 v1 미지원)', '가로등', '신호등'],
};
