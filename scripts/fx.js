/* swap-asset fx — HTML 안에 주입되는 그래픽 향상 런타임: 블룸 + 앰비언트 오클루전(AO) + 조명 보정.
 * 시뮬레이터에는 한 줄 훅(init / render / resize / env)만 심는다.
 * 실패하면(WebGL2 아님, 셰이더 오류 등) 원래 렌더링(renderer.render)으로 되돌아간다.
 * 단계: 0=끔, 1=블룸, 2=블룸+AO.  주소에 ?fx=off|bloom|full 로 고정하거나, G 키로 순환한다.
 * 기본(auto)은 2단계로 시작해 프레임이 느리면(22fps 미만) 자동으로 한 단계씩 낮춘다. */
(function(){
  var F = window.__FX = { level: 2, ctx: null };
  var NAMES = ['끔', '블룸', '블룸 + AO'], KEYS = ['off', 'bloom', 'full'];
  var auto = true;
  try {
    var q = new URLSearchParams(location.search).get('fx');
    if (KEYS.indexOf(q) >= 0){ F.level = KEYS.indexOf(q); auto = false; }
  } catch (e) {}

  var composer = null, bloom = null, ssao = null, base = null, fail = false, day = 1, W = 0, H = 0;
  var frames = 0, acc = 0, prev = 0, windows = 0;

  function say(msg){ try { if (typeof window.toast === 'function') window.toast(msg); } catch (e) {} console.log('[swap-asset fx]', msg); }

  function px(){ var pr = F.ctx.renderer.getPixelRatio(); return { w: Math.max(2, Math.round(W * pr)), h: Math.max(2, Math.round(H * pr)) }; }

  function build(){
    var c = F.ctx, r = c.renderer, s = px();
    if (!W){ var v = r.getSize(new THREE.Vector2()); W = v.x; H = v.y; s = px(); }
    // 안티앨리어싱 유지: 멀티샘플 렌더타깃(WebGL2). 합성기에 직접 넘기면 크기는 픽셀 단위로 관리된다.
    var rt = new THREE.WebGLMultisampleRenderTarget(s.w, s.h, { format: THREE.RGBAFormat });
    rt.texture.encoding = THREE.sRGBEncoding;   // 재질 셰이더가 sRGB 로 내보내게 해서, 반투명 합성이 원래 렌더링과 똑같이 일어나게 한다
    composer = new THREE.EffectComposer(r, rt);
    base = new THREE.RenderPass(c.scene, c.camera);
    composer.addPass(base);
    ssao = new THREE.SSAOPass(c.scene, c.camera, s.w, s.h);
    // SSAOPass 는 장면을 자기 렌더타깃에 한 번 더 그린다 → 기본 렌더타깃과 같게 sRGB + 멀티샘플로 맞춘다(안 맞추면 어둡고 계단이 생긴다)
    var bt = new THREE.WebGLMultisampleRenderTarget(s.w, s.h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
    bt.texture.encoding = THREE.sRGBEncoding;
    ssao.beautyRenderTarget.dispose(); ssao.beautyRenderTarget = bt;
    ssao.kernelRadius = 3.0; ssao.minDistance = 0.00004; ssao.maxDistance = 0.0012;
    composer.addPass(ssao);
    bloom = new THREE.UnrealBloomPass(new THREE.Vector2(s.w, s.h), 0.3, 0.55, 0.9);
    composer.addPass(bloom);
    composer.addPass(new THREE.ShaderPass(THREE.CopyShader));   // 값은 이미 sRGB → 그대로 화면에 복사
    syncPasses();
  }

  function syncPasses(){
    if (!composer) return;
    ssao.enabled = F.level >= 2;
    base.enabled = !ssao.enabled;      // AO 가 켜지면 SSAOPass 가 장면을 직접 그리므로 기본 렌더 패스는 끈다(중복 렌더 방지)
    bloom.enabled = F.level >= 1;
  }

  function tune(){
    // 낮엔 약하게, 밤엔 가로등·전조등이 번지도록
    var n = 1 - day;
    bloom.strength = 0.14 + 0.55 * n;
    bloom.threshold = 0.96 - 0.34 * n;
  }

  F.init = function(ctx){
    F.ctx = ctx;
    try {   // 그림자 해상도 상향(GPU가 받쳐주면)
      if (ctx.renderer.capabilities.maxTextureSize >= 8192) ctx.sun.shadow.mapSize.set(4096, 4096);
    } catch (e) {}
  };

  /* 시뮬레이터의 applyEnv() 끝에서 호출: 그림자 쪽이 새까맣지 않게 보조광을 조금 보강 */
  F.env = function(o){
    day = o && typeof o.day === 'number' ? o.day : 1;
    var c = F.ctx; if (!c) return;
    c.hemi.intensity += 0.07 * day;
    c.sun.intensity *= 1.05;
  };

  F.resize = function(w, h){
    W = w; H = h;
    if (composer){ var s = px(); composer.setSize(s.w, s.h); }
  };

  function track(){
    var now = performance.now();
    if (prev){ var dt = now - prev; if (dt < 500){ acc += dt; frames++; } }
    prev = now;
    if (!auto || frames < 90) return;
    var fps = frames * 1000 / acc; frames = 0; acc = 0; windows++;
    if (windows < 2) return;                         // 첫 구간은 셰이더 컴파일로 느리므로 무시
    if (F.level > 0 && fps < (F.level === 2 ? 22 : 15)){
      F.level--; syncPasses();
      say('화면이 느려 효과를 낮췄어요: ' + NAMES[F.level] + ' (G 키로 바꿀 수 있어요)');
    }
  }

  F.passes = function(){ return { ssao: ssao, bloom: bloom }; };   // 조정/디버그용

  F.render = function(r, scene, camera){
    if (!F.ctx || F.level === 0 || fail){ r.render(scene, camera); return; }
    try {
      if (!composer) build();
      tune();
      composer.render();
      track();
    } catch (e) {
      fail = true; console.warn('[swap-asset fx] 후처리를 쓸 수 없어 기본 렌더링으로 돌아갑니다:', e);
      r.setRenderTarget(null); r.render(scene, camera);
    }
  };

  addEventListener('keydown', function(e){
    if (e.code !== 'KeyG' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    auto = false; F.level = (F.level + 1) % 3; syncPasses();
    say('그래픽 효과: ' + NAMES[F.level]);
  });
})();
