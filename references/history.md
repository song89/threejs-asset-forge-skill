# threejs-asset-forge 개발·실사용 기록 (참고용; 옛 이름: swap-asset)

SKILL.md 가 "어떻게 하는지"라면, 이 문서는 "왜 그렇게 하게 됐는지"와 실제로 부딪힌 사례다. 새 에셋·새 HTML을 다룰 때 비슷한 상황이 있었는지 찾아보는 용도.

## 설계 결정 (사용자와 합의)
- 현 구조(Three.js + 순수 JS/HTML)를 유지하고, 절차적 생성 메쉬 자리에 무료 glTF(.glb) 에셋(Kenney / Poly Pizza / Quaternius 등)을 `THREE.GLTFLoader` 로 끼워 넣는다.
- 제약: **초보도 쉽게**, **로컬 설치 최소화**, "파일 하나 받아서 바로 여는" 배포 방식 유지 → glb 를 base64 로 HTML에 인라인.
- Web Unity(WebGL 빌드)는 에디터 설치·다중 파일(wasm/data)·용량 증가로 **기각**.
- 기본 입력은 "파일을 프로젝트에 넣고 ○○로 바꿔줘". 에셋 사이트 주소를 주면 에이전트가 직접 받아서 넣는 방식도 지원(Sketchfab 등 로그인·토큰이 필요한 곳은 자동 다운로드 불가).
- 포맷 변환은 **assimpjs(WASM)** 로 처리해 항상 glb 로 통일. Blender 헤드리스는 "설치 없음" 조건과 충돌해 기본 경로에서는 제외 — assimpjs 가 못 읽는 `.blend` 와 가공(분리·텍스처 축소·피벗)이 필요할 때만 PC에 Blender 가 있으면 보조로 사용.
- 라이선스는 기계가 보증할 수 없으므로 스킬이 출처를 묻고 `--credit` 으로 HTML 주석에 기록. 프로젝트는 **교육용(비배포)** 전제.
- ~~말로 생성은 v3 이후~~ → **2026-12-09 구현**(아래 "말로 생성"). 기본은 에이전트가 코드로 직접 짓기, 외부 AI 3D 서비스는 직접 연동하지 않고 선택 경로(받은 glb 를 `--asset`)로만 둠.

## 첫 대상 HTML (프로필 `worldmap_sim`) 기술 스택
- 자율주행 검증 시뮬레이터("World Map Driving Sim", 약 671KB). 단일 HTML, Three.js r128 이 파일 안에 인라인(minified)되어 인터넷 없이 단독 실행.
- 렌더링: `MeshStandardMaterial`(PBR), PCF 소프트 섀도우, ACES Filmic 톤매핑, `PMREMGenerator` 환경광, 커스텀 `ShaderMaterial` 하늘, `InstancedMesh` 나무 대량 배치(약 700그루+). 건물·도로·보도 텍스처는 `CanvasTexture` 로 절차 생성. 건물은 구역마다 `BoxGeometry` 박스(폭·깊이 28~46m, 높이 8~110m).
- 시뮬레이션: 순수 바닐라 JS, `mulberry32` 시드 PRNG(SEED 20241128)로 재현 가능. 충돌·LiDAR 는 `world.buildings` 수치(박스 좌표)로 계산 → 건물을 모델로 바꿔도 박스는 숨기기만 하고 수치는 유지.
- 이 HTML에서 "20초쯤 신호위반 1건 → 불합격"이 뜨는 것은 시뮬레이터 시나리오 동작이며 에셋 교체와 무관해 보임(원본에서 직접 대조는 안 함).

## 실사용 기록
- **나무 FBX(출처 미상, 교육용)**: 736그루 교체 성공. 외부 텍스처(`textures/*.png`)를 못 찾아 색만 적용돼 흰 덩어리로 보임 → ① swap.mjs 가 모델 폴더에서 외부 텍스처를 찾아 glb 에 data URI 로 포함, 없으면 색만으로 교체(전엔 로딩 실패로 기존 나무가 남았음) ② 런타임 **자동 채색 폴백**(텍스처·정점색이 없으면 높이 하위 30% 갈색, 위쪽 초록).
- **나무 .blend(교육용)**: assimpjs 는 .blend 미지원 → PC에 Blender 가 있을 때만 `blender -b` 로 glb 내보내기하는 경로 추가.
- **차량 팩(glb 11종 + `Texture/Color.png`)**: 도로용만 골라 car 5종(Hatchback/Classic/Muscle/Sport/Pick Up) + van 1종(N Van). 제외: Police, Military, Monster Truck, Air Plane. 이 팩은 길이=z축, 앞=+z, 바퀴 노드(`FL/FR/BL/BR Tire`)가 중심 정렬된 별도 메시. → `--asset` 여러 번(모델 섞기), 바퀴 이름으로 앞쪽 자동 판별, 바퀴 노드 회전(`userData.spin` + 훅), 구버전 훅 자동 업그레이드(`legacy`). **훅 중복 방지 marker 가 런타임/주입 코드의 글자와 겹치면 훅이 안 심기는 버그**가 두 번 있었음(런타임·fx.js 주석에 `__SWAP.*`/`__FX.*` 문자열 금지).
- **공유 이슈**: 교체된 HTML을 공유했더니 받은 사람은 새 차·나무가 안 보였다고 함. **원인 미확정**. 유력 후보: three r128 GLTFLoader 가 텍스처를 `ImageBitmapLoader`(fetch blob:)로 읽는데 파일 직접 열기/Safari 등에서 실패 → 런타임이 조용히 기본 모델로 되돌림. 대응: ① parse 동안 `createImageBitmap` 을 숨겨 `<img>` 경로 사용 ② 텍스처 실패 시 색만으로 재시도 ③ 최종 실패 시 화면 왼쪽 아래에 이유 안내. Node 에서 ② 경로만 확인, 실제 브라우저/받은 사람 환경에서는 미확인. **공유 시 체크:** 원본이 아닌 `_swapped*.html` 을 보냈는지, 메신저/메일 미리보기가 아니라 **내려받아 Chrome/Edge 로 열었는지**, 파일이 잘리지 않았는지.
- **Fab "Cartoon City Free"(ithappy, 무료, Fab 스탠다드)**: Playwright 로 열어 다운로드 → **EULA 동의창은 사용자가 직접 동의**. GLB(176MB zip) 안 `Separate_assets_glb.zip` 에서 건물 4종만 꺼내고 나머지 대용량은 삭제. `building` 대상 추가: 프로필 훅 1줄(`world.buildings.push` 직후) + `runtime.js` `buildingHook`(박스의 폭·깊이·높이에 맞춰 늘리고 높이/폭 비율이 비슷한 모델 선택, 박스는 `visible=false`). 한계: 옥상 에어컨/안테나는 기존 박스용이라 남음, 야간 창 발광(emissive) 미적용.
- **Fab "Modern City Environment"(무료, 스탠다드)**: FBX 189MB 를 받아 Blender 로 분석 → **부적합**. 도시 장면 통째(770만 삼각형), 자동차 없음, "나무" 덩어리는 대부분 가로등·쓰레기통, 건물은 창·에어컨 등 3천 조각으로 흩어져 온전한 건물은 2개(3.7만·10만 삼각형)뿐, 나머지 슬롯은 비어 있음. 추가 파일 `city.zip`(1.5GB)은 미확인. → **교훈: 받기 전에 개별 모델 묶음인지 통짜 장면인지 확인.**
- **Fab "City Buildings"(Tiko, 무료, CC-BY 4.0)**: 단일 GLB(81MB)지만 건물 7채가 개별 메시(총 2,648 삼각형)이고 용량은 PNG 텍스처 31장(~85MB) 때문 → `convert.py --split --max-px 1024` 로 건물별 glb(각 0.5~1MB). 건물이 3~4배 높은 탑 모양 위주라 낮은 건물 칸도 같은 모델이 늘어나 보일 수 있음.
- **Fab "Vehicle Variety Pack Volume 2"**: **언리얼 엔진 포맷만**(FBX/GLB 없음, "내 라이브러리에 추가"만 가능) → 변환 불가로 받지 않고 중단.
- **Fab "Cars for Arcade Demolition Racing Games"(무료, 스탠다드, 10종)**: Fab 의 "변환된 GLB"는 **차 1대만** 들어 있어 FBX zip(Car 1~10)을 받아 Blender 변환. **바퀴가 차체 좌표에 구워져(피벗=차 중심)** 그대로 돌리면 차 중심을 축으로 돌아 `--wheel-pivot` 으로 피벗을 바퀴 중심으로. 텍스처 512px JPEG(차당 0.5~0.9MB). 눈으로 보고 큰 뒷날개 레이스카(5·6·8)를 빼고 7종만 car 풀에. 바퀴 이름 패턴(`Front Left Wheel`/`Rear Right Wheel`)을 `runtime.js` 가 인식하도록 확장.
- **Fab "HighPoly Tree Model"(Next Spring, 무료, CC-BY 4.0)**: 설명은 "1그루 50만 삼각형"이지만 실제 FBX 는 1.5만 삼각형(줄기 1.9천 + 잎 1.3만, 잎은 삼각형 낱장 1만여 개), UV 는 라이트맵용 1개뿐이라 텍스처가 맞을지 불확실 → `thin_leaves.py` 로 잎을 솎아 키우고 정점 색으로 재채색, 변형 3종. 5개 중 1개/2.1배(약 4.5천 삼각형)는 이 HTML 에서 프레임이 많이 떨어져 **10개 중 1개/3배(약 3.2천)** 로 재생성.
- **그래픽 향상(`enhance.mjs`)**: 블룸 + AO + 조명 보정. 겪은 문제: ① 훅 마커가 `fx.js` 주석과 겹침 ② 합성기 렌더타깃이 선형이라 반투명 오버레이(카메라 시야각)가 어두운 부채꼴 → 렌더타깃 sRGB ③ SSAO 가 전체를 새까맣게: `SSAOPass` 가 자기 렌더타깃(선형·비멀티샘플)에 장면을 다시 그리고 깊이는 16비트 → 그 타깃 sRGB·멀티샘플, vendor 깊이 24비트(`UnsignedIntType`) 수정, AO 켜지면 중복 RenderPass 비활성화.
- **경로 일반화**: 스크립트는 원래 자기 위치(`import.meta.url`)·넘겨받은 경로만 써서 문제 없었고, SKILL.md 가 특정 스킬 설치 경로, `html/`, `assets/` 를 고정 가정하던 게 문제 → 경로 규칙 + `--scan` 추가. 공백 경로·상위 폴더·절대/상대 혼합에서 `--scan`/dry-run/교체/enhance 성공 확인. 에이전트가 제공하는 스킬 폴더 변수 치환은 환경마다 달라 확인하지 못했고, `SKILL.md` 가 있는 폴더를 직접 쓰도록 안내해 둠.

- **말로 생성(코드로 모델 짓기) + 스킬 이름 변경**: 사용자 요청이 "부서진 건물" 같은 *예시*가 아니라 어떤 요청이든 말로 오브젝트를 만들어 교체하는 **범용 기능**. 결정: ① 기본은 에이전트가 코드로 직접 짓기(외부 AI 서비스는 키·비용·라이선스 이유로 선택 경로만) ② **Blender 는 없다고 가정** → 생성은 결과 HTML 에 이미 들어 있는 three.js 로 런타임에 수행(생성기 코드를 HTML 에 넣음, glb 파일 없음) ③ glb 내보내기는 이번 범위 밖 ④ 이름을 `threejs-asset-forge`(변환·생성·교체 포괄)로. 구현: `scripts/gen-lib.js`(시드 난수·빌더·벽/잔해 도우미), 런타임 `genModel`(`S.assets[t][i]` 가 `{gen:true,code,seed,params}` 면 실행), `swap.mjs --gen/--variants/--seed/--param/--prompt`(문법 검사·glb 와 혼용 가능), 미리보기 `?swapPreview=<대상>`, 템플릿 `generators/{building,tree,car}.js`. 시험: 건물(damage 0.6) 4~6종 2.3~4.3천 삼각형, 나무 round/pine, 차 sedan/pickup/suv… 시뮬레이터에서 반영 확인(콘솔 오류 없음), glb+생성 혼용·enhance·잘못된 생성기(문법 오류는 CLI 에서 차단, 실행 오류는 기본 모델 유지+안내) 확인. 용량: 생성 3대상 합쳐도 HTML 0.9MB(기존 glb 15MB). 겪은 문제: ① 파이썬 문자열의 `\b` 가 백스페이스 제어문자로 들어가 정규식이 깨짐(셸/도구 이스케이프 주의 — 제어문자 검사 `grep $'\b'`) ② 미리보기가 모델 원본 객체를 옮겨 시뮬레이터의 크기 맞춤과 충돌 → 복제본 사용. 한계: 각진 로우폴리, 건물 외 곡면 오브젝트는 약함. 미확인: 생성 차량의 바퀴 회전을 가까이서 눈으로 확인하지 못함, 생성기 코드 보안은 "에이전트가 쓴 코드를 검토" 원칙에 의존.

## 측정 (헤드리스 소프트웨어 렌더링 — 절대값은 참고용, 실제 GPU 미측정)
- 원본 57fps → 나무 4.5천 삼각형판(`_swapped_5`) 19fps. 경량 나무 적용판: 화면 효과 꺼짐 18.3 / 블룸 17.7 / 블룸+AO 10.7fps.
- 차량 도색 반영은 파란 해치백(ego)만 눈으로 확인, 다른 차의 색 변화는 못 봄. AO 효과는 은은함(접촉부). 바퀴 회전은 가까이서 화면으로 확인 못 함(Node 검증은 이전 팩에서 함).

## 작업 환경에서 배운 것
- 임시 폴더에 `inspect.py` 같은 파이썬 표준 모듈 이름의 파일을 두면 그 폴더에서 `python -m http.server` 가 깨진다.
- 임시 서버는 `run_in_background` 로 띄우고 끝나면 포트로 찾아 종료한다. Playwright 가 `file://` 을 막으면 임시 서버가 필요하다. Playwright 스크린샷 저장 경로는 작업 폴더 안만 허용된다.
- 셸 heredoc 에 한국어·따옴표가 많으면 파싱이 깨질 수 있어 파일은 쓰기 도구로 만든다.

## 미해결 / 다음 단계 후보
- 미지원 대상: 보행자(관절 애니메이션), 가로등, 신호등. 도로·보도 에셋 교체(Cartoon City 팩에 도로·보도·가로등·신호등 모델이 있음).
- 용량: glb base64 로 +33%. 메시 압축/텍스처 축소(gltf-transform 등) 자동화는 후보. HTML 이 15MB 를 넘으면 공유가 불편.
- 실제 Kenney/Quaternius CC0 에셋으로 시험, 에셋 사이트(Kenney/Poly Pizza 등)에서 Playwright 다운로드 절차 추가 검증, v3(말로 생성 + 프리뷰).
