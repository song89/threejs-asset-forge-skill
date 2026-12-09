/* swap-asset runtime — HTML 안에 주입되어 브라우저에서 실행된다.
 * 데이터(window.__SWAP.assets[대상] = [glb base64, ...] / cfg)는 swap.mjs가 별도 <script>로 주입한다.
 * 시뮬레이터 쪽에는 한 줄짜리 훅(carHook / treeHook / userData.spin)만 호출하게 해 둔다.
 * 실패하면 아무것도 바꾸지 않고(기존 절차 생성 모델 유지) 콘솔에 경고만 남긴다.
 * 한 대상에 모델이 여러 개면 섞어서 쓴다(차량: 색 기준 결정적 선택, 나무: 그루마다 번갈아). */
(function(){
  var S = window.__SWAP = { assets:{}, cfg:{}, models:{}, loading:{}, carHook:null, treeHook:null, buildingHook:null };

  function b64ToBuf(b){
    var s = atob(b), n = s.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = s.charCodeAt(i);
    return u.buffer;
  }

  /* 화면 왼쪽 아래에 잠깐 뜨는 안내. 에셋을 못 불러와 기본 모델로 보일 때만 사용(공유받은 사람도 이유를 알 수 있게). */
  var notified = false;
  function notify(msg){
    console.warn('[swap-asset]', msg);
    if (notified || typeof document === 'undefined' || !document.body) return; notified = true;
    var d = document.createElement('div');
    d.textContent = '3D 에셋을 불러오지 못해 기본 모델로 표시 중입니다 (' + msg + ')';
    d.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:99999;max-width:70vw;padding:8px 12px;border-radius:8px;background:rgba(20,24,32,.92);color:#ffd7a0;font:12px/1.4 sans-serif';
    document.body.appendChild(d); setTimeout(function(){ d.remove(); }, 12000);
  }
  var warn = function(e){ notify(String((e && e.message) || e)); };

  /* glb 안의 텍스처 참조를 제거한 복사본(이미지 디코딩이 실패하는 환경에서 색만으로라도 표시하기 위함) */
  function stripTextures(buf){
    var dv = new DataView(buf), jl = dv.getUint32(12, true);
    var j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
    delete j.images; delete j.textures; delete j.samplers;
    (j.materials || []).forEach(function(m){
      if (m.pbrMetallicRoughness){ delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
      delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture;
    });
    var js = new TextEncoder().encode(JSON.stringify(j)), pad = (4 - js.length % 4) % 4;
    var rest = new Uint8Array(buf, 20 + jl), out = new Uint8Array(20 + js.length + pad + rest.length);
    out.set(new Uint8Array(buf, 0, 20), 0); out.set(js, 20); out.fill(0x20, 20 + js.length, 20 + js.length + pad); out.set(rest, 20 + js.length + pad);
    var o = new DataView(out.buffer); o.setUint32(12, js.length + pad, true); o.setUint32(8, out.length, true);
    return out.buffer;
  }

  /* three r128 GLTFLoader 는 텍스처를 ImageBitmapLoader(fetch(blob:))로 읽는데, 파일을 직접 열었을 때/Safari 등에서 실패하기 쉽다.
   * parse() 동안만 createImageBitmap 을 숨겨 일반 <img> 로딩 경로를 쓰게 한다. */
  function parseGlb(buf, ok, fail){
    var cib = window.createImageBitmap;
    try { window.createImageBitmap = undefined; new THREE.GLTFLoader().parse(buf, '', ok, fail); }
    catch (e){ fail(e); }
    finally { window.createImageBitmap = cib; }
  }

  /* 코드로 생성한 모델: S.assets[t][i] 가 {gen:true, name, code, seed, params} 이면 code(생성기 본문)를 실행해 Object3D 를 얻는다.
   * 생성기 인자: (THREE, G(도우미), rnd(시드 난수), params, index). 실패하면 기본 모델이 남고 이유가 화면에 안내된다. */
  function genModel(e, i){
    var obj;
    try {
      var fn = new Function('THREE', 'G', 'rnd', 'params', 'index', e.code);
      obj = fn(THREE, window.__SWAP_G, window.__SWAP_G.rng((e.seed | 0) + i * 7919), e.params || {}, i);
    } catch (x){ throw new Error('생성기 ' + (e.name || i) + ' 오류: ' + (x && x.message || x)); }
    if (!obj || !obj.isObject3D) throw new Error('생성기 ' + (e.name || i) + ' 가 THREE.Object3D 를 반환하지 않았습니다');
    return obj;
  }

  function getModel(t, i){
    var key = t + '#' + i;
    if (S.loading[key]) return S.loading[key];
    var entry = S.assets[t][i];
    if (entry && typeof entry === 'object' && entry.gen)
      return S.loading[key] = new Promise(function(res, rej){ try { res(genModel(entry, i)); } catch (x){ rej(x); } });
    return S.loading[key] = new Promise(function(res, rej){
      var buf = b64ToBuf(entry);
      parseGlb(buf, function(g){ res(g.scene); }, function(e1){
        console.warn('[swap-asset] 텍스처 로딩 실패, 색만으로 다시 시도합니다:', e1);
        try { parseGlb(stripTextures(buf), function(g){ res(g.scene); }, rej); } catch (e2){ rej(e2); }
      });
    });
  }

  var WHEEL_RE = /(tire|tyre|wheel)/i;
  var FRONT_RE = /(^|[\s_])(F[LR]|front[\s_]*(left|right)?)[\s_]*(tire|tyre|wheel)/i, REAR_RE = /(^|[\s_])([BR][LR]|(rear|back)[\s_]*(left|right)?)[\s_]*(tire|tyre|wheel)/i;

  /* 모델을 [중심 x/z = 0, 바닥 y = 0] 로 옮기고 지정 크기로 맞춘다.
   * by='height' → 높이를 size(m)로, by='length' → 긴 변(x축)을 size로.
   * 차량: 긴 변을 x축으로 돌리고, 앞바퀴(F*) / 뒷바퀴(B*,R*) 노드 위치로 앞쪽이 +x 가 되게 맞춘다. */
  function normalize(model, by, size, c){
    var outer = new THREE.Group(), wrap = new THREE.Group();
    outer.add(wrap); wrap.add(model);
    var v = new THREE.Vector3();
    var box = function(){ outer.updateMatrixWorld(true); return new THREE.Box3().setFromObject(outer); };
    var sz = box().getSize(v);
    var base = 0, userRot = (c.rotY || 0) * Math.PI / 180, aligned = false;
    if (by === 'length' && sz.z > sz.x){ base = Math.PI / 2; aligned = true; }
    wrap.rotation.y = base;
    if (by === 'length'){
      outer.updateMatrixWorld(true);
      var fr = [], bk = [];
      model.traverse(function(n){ var nm = n.name || ''; if (FRONT_RE.test(nm)) fr.push(n); else if (REAR_RE.test(nm)) bk.push(n); });
      var mx = function(a){ var s = 0; a.forEach(function(n){ s += n.getWorldPosition(new THREE.Vector3()).x; }); return s / a.length; };
      if (fr.length && bk.length && mx(fr) < mx(bk)) base += Math.PI;      // 앞이 -x 쪽이면 180° 회전
    }
    wrap.rotation.y = base + userRot;
    sz = box().getSize(v);
    var k = size / (by === 'height' ? sz.y : sz.x);
    if (!isFinite(k) || k <= 0) throw new Error('모델 크기를 계산할 수 없습니다');
    wrap.scale.setScalar(k);
    var b = box(), ctr = b.getCenter(new THREE.Vector3());
    wrap.position.set(-ctr.x, -b.min.y, -ctr.z);
    // 바퀴 굴리기 부호: 모델 앞(+z)이 시뮬레이터 앞(+x)과 같은 쪽이면 +1, 반대면 -1. 축이 어긋나면(직접 회전 등) 굴리지 않음.
    var spinOK = aligned && Math.abs(Math.sin(userRot)) < 1e-3;
    outer.userData.spinSign = Math.sin(base) >= 0 ? 1 : -1;
    outer.userData.spinOK = spinOK;
    return outer;
  }

  function prep(t, i){
    var key = t + '#' + i;
    if (S.models[key]) return S.models[key];
    var c = S.cfg[t] || {};
    return S.models[key] = getModel(t, i).then(function(m){
      var o = normalize(m, c.by || 'height', c.size || 1, c);
      o.traverse(function(x){ if (x.isMesh){ x.castShadow = true; x.receiveShadow = true; } });
      return o;
    });
  }

  function pickTarget(kind){
    for (var t in S.cfg){
      if (S.assets[t] && S.assets[t].length && S.cfg[t].kinds && S.cfg[t].kinds.indexOf(kind) >= 0) return t;
    }
    return null;
  }

  /* 차량: buildCar 안에서 기본 차체(body)·바퀴가 만들어진 직후 호출된다. */
  S.carHook = function(p){
    var t = pickTarget(p.kind); if (!t) return;
    var n = S.assets[t].length;
    var i = n > 1 ? (Math.imul((p.color | 0) + p.kind.length, 2654435761 | 0) >>> 0) % n : 0;   // 같은 색 → 같은 모델(재현 가능)
    var old = p.body.children.slice();
    p.g.children.forEach(function(ch){ if (ch !== p.body) old.push(ch); });
    prep(t, i).then(function(base){
      var m = base.clone(true);
      m.scale.setScalar(p.len);          // 길이 1로 정규화해 둔 모델 → 차량 길이에 맞춤
      p.body.add(m);
      old.forEach(function(o){ o.visible = false; });
      if ((S.cfg[t] || {}).paint !== false){   // 차체(Body) 메시만 시뮬레이터가 정한 도색 색을 입힌다(같은 모델도 색이 달라 보이게)
        var tint = new THREE.Color(1, 1, 1).lerp(new THREE.Color(p.color).convertSRGBToLinear(), 0.55);
        m.traverse(function(x){
          if (!x.isMesh || !/body/i.test(x.name || '')) return;
          var arr = Array.isArray(x.material), ms = arr ? x.material : [x.material];
          var out = ms.map(function(mt){ if (!mt || !mt.color) return mt; var c = mt.clone(); c.color.multiply(tint); return c; });
          x.material = arr ? out : out[0];
        });
      }
      if (base.userData.spinOK){         // 바퀴 노드가 따로 있으면 시뮬레이터의 바퀴 회전값(wheelRot)으로 굴린다
        var tires = [], sign = base.userData.spinSign;
        m.traverse(function(x){ if (x !== m && WHEEL_RE.test(x.name || '') && x.isMesh) tires.push(x); });
        if (tires.length) p.g.userData.spin = function(a){ for (var q = 0; q < tires.length; q++) tires[q].rotation.x = sign * a; };
      }
    }).catch(warn);
  };

  /* 건물: 모델을 [중심 x/z = 0, 바닥 y = 0] 로 옮겨 두고 원래 크기(userData.size)를 기억한다.
   * 건물마다 폭·깊이·높이에 맞춰 늘려 쓰므로, 높이/폭 비율이 가장 비슷한 모델을 고른다. */
  function normalizeBox(model){
    var outer = new THREE.Group(); outer.add(model);
    outer.updateMatrixWorld(true);
    var b = new THREE.Box3().setFromObject(outer), ctr = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
    if (!(sz.x > 0 && sz.y > 0 && sz.z > 0)) throw new Error('건물 모델 크기를 계산할 수 없습니다');
    model.position.set(-ctr.x, -b.min.y, -ctr.z);
    outer.userData.size = sz;
    outer.userData.aspect = sz.y / Math.max(sz.x, sz.z);
    return outer;
  }

  S.buildingHook = function(p){
    var n = (S.assets.building || []).length; if (!n) return;
    var jobs = [];
    for (var i = 0; i < n; i++) jobs.push(S.models['building#' + i] || (S.models['building#' + i] = getModel('building', i).then(function(m){
      var o = normalizeBox(m);
      o.traverse(function(x){ if (x.isMesh){ x.castShadow = true; x.receiveShadow = true; } });
      return o;
    })));
    Promise.all(jobs).then(function(bases){
      var want = Math.log(p.h / Math.max(p.w, p.d)), best = [], bd = Infinity;
      bases.forEach(function(b, k){
        var d = Math.abs(Math.log(b.userData.aspect) - want);
        if (d < bd - 0.15){ bd = d; best = [k]; } else if (d <= bd + 0.15){ best.push(k); if (d < bd) bd = d; }
      });
      var base = bases[best[Math.abs(Math.floor(p.x * 7 + p.z * 13)) % best.length]];   // 비슷하면 위치로 번갈아 (재현 가능)
      var m = base.clone(true), s = base.userData.size;
      m.scale.set(p.w / s.x, p.h / s.y, p.d / s.z);
      m.position.set(p.x, 0.18, p.z);
      var parent = p.mesh.parent; if (!parent) return;
      parent.add(m);
      p.mesh.visible = false;               // 기존 박스는 숨김(좌표/충돌 수치는 그대로)
    }).catch(warn);
  };

  /* 미리보기: 주소 뒤에 ?swapPreview=<대상> (예: building) 을 붙이면, 시뮬레이터 위에 그 대상의 모델(파일/생성)을 한 줄로 세워 보여 준다.
   * 생성한 모델이 어떻게 생겼는지 빠르게 확인하는 용도(삼각형 수는 콘솔에 출력). */
  S.lineup = function(t){
    var n = (S.assets[t] || []).length;
    if (!n){ console.warn('[swap-asset] 미리볼 모델이 없습니다:', t); return; }
    var jobs = []; for (var i = 0; i < n; i++) jobs.push(getModel(t, i));
    Promise.all(jobs).then(function(models){
      var W = Math.min(1400, innerWidth), H = Math.min(720, innerHeight);
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      cv.style.cssText = 'position:fixed;left:0;top:0;width:' + W + 'px;height:' + H + 'px;z-index:2147483647;background:#c9d6e3';
      document.body.appendChild(cv);
      var r = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); r.outputEncoding = THREE.sRGBEncoding; r.setSize(W, H, false);
      var sc = new THREE.Scene(); sc.background = new THREE.Color(0xc9d6e3);
      sc.add(new THREE.HemisphereLight(0xffffff, 0x778899, 0.9));
      var dl = new THREE.DirectionalLight(0xffffff, 1.2); dl.position.set(6, 10, 8); sc.add(dl);
      var cols = Math.min(n, 4), rows = Math.ceil(n / cols), cell = 6;
      models.forEach(function(orig, k){
        var m = orig.clone(true);            // 원본은 시뮬레이터가 크기 맞춤에 쓰므로 복제본으로 배치(원본을 옮기면 서로 꼬인다)
        var b = new THREE.Box3().setFromObject(m), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
        var g = new THREE.Group(); m.position.set(-c.x, -b.min.y, -c.z); g.add(m);
        g.scale.setScalar(cell * 0.85 / Math.max(s.x, s.y, s.z));
        g.position.set((k % cols - (cols - 1) / 2) * cell, 0, (Math.floor(k / cols) - (rows - 1) / 2) * cell); g.rotation.y = -0.7; sc.add(g);
        var tris = 0; m.traverse(function(x){ if (x.isMesh) tris += (x.geometry.index ? x.geometry.index.count : x.geometry.attributes.position.count) / 3; });
        console.log('[swap-asset] ' + t + '#' + k + ' 삼각형 ' + Math.round(tris));
      });
      var cam = new THREE.PerspectiveCamera(32, W / H, 0.1, 500);
      var halfW = cols * cell * 0.56, dist = Math.max(halfW / (Math.tan(16 * Math.PI / 180) * (W / H)), rows * cell * 1.6);   // 한 줄이 화면 폭에 꽉 차게
      cam.position.set(0, dist * 0.42, dist); cam.lookAt(0, cell * 0.3, 0);
      r.render(sc, cam);
      window.__SWAP_LINEUP_DONE = true;
    }).catch(warn);
  };
  try {
    var pq = new URLSearchParams(location.search).get('swapPreview');
    if (pq) addEventListener('load', function(){ setTimeout(function(){ S.lineup(pq); }, 1200); });
  } catch (e) {}

  /* 나무: InstancedMesh 두 개(줄기/수관)의 인스턴스 행렬을 새 모델에 물려준다. 모델이 여러 개면 번갈아 배치. */
  S.treeHook = function(a){
    var n = (S.assets.tree || []).length; if (!n) return;
    var jobs = []; for (var i = 0; i < n; i++) jobs.push(prep('tree', i));
    Promise.all(jobs).then(function(bases){
      var parent = a.trunkM.parent; if (!parent) return;
      var cnt = a.trunkM.count, src = a.trunkM.instanceMatrix.array, made = [];
      var autoColor = (S.cfg.tree || {}).autoColor !== false;
      bases.forEach(function(base, k){
        var idxs = []; for (var q = k; q < cnt; q += n) idxs.push(q);
        if (!idxs.length) return;
        base.updateMatrixWorld(true);
        base.traverse(function(o){
          if (!o.isMesh) return;
          var g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
          var mat = o.material, tinted = false;
          // 텍스처도 정점 색도 없는(=이미지 누락 등으로 흰색/회색이 되는) 나무는 높이로 줄기(갈색)/수관(초록) 자동 채색
          if (autoColor && !Array.isArray(mat) && !mat.map && !g.attributes.color && g.attributes.position){
            g.computeBoundingBox();
            var y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0, pos = g.attributes.position;
            var trunk = new THREE.Color(0x5b4330).convertSRGBToLinear(), leaf = new THREE.Color(0x4f8f3a).convertSRGBToLinear();
            var cols = new Float32Array(pos.count * 3);
            for (var i2 = 0; i2 < pos.count; i2++){
              var c = (pos.getY(i2) - y0) < h * 0.3 ? trunk : leaf;
              cols[i2*3] = c.r; cols[i2*3+1] = c.g; cols[i2*3+2] = c.b;
            }
            g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
            mat = mat.clone(); mat.color.set(0xffffff); mat.vertexColors = true; mat.needsUpdate = true;
            tinted = true;
          }
          var im = new THREE.InstancedMesh(g, mat, idxs.length);
          var tc = new THREE.Color(), white = new THREE.Color(1, 1, 1);
          for (var j = 0; j < idxs.length; j++){
            im.instanceMatrix.array.set(src.subarray(idxs[j] * 16, idxs[j] * 16 + 16), j * 16);
            if (tinted && a.crownM.instanceColor){   // 기존 나무처럼 그루마다 초록 농도를 조금씩 다르게
              a.crownM.getColorAt(idxs[j], tc); tc.lerp(white, 0.5); im.setColorAt(j, tc);
            }
          }
          im.instanceMatrix.needsUpdate = true;
          im.castShadow = im.receiveShadow = true; im.frustumCulled = false;
          made.push(im);
        });
      });
      if (!made.length) return;
      parent.remove(a.trunkM); parent.remove(a.crownM);
      made.forEach(function(m){ parent.add(m); });
    }).catch(warn);
  };
})();
