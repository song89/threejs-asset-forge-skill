# 서드파티 고지 (Third-Party Notices)

이 저장소는 아래 오픈소스를 포함하거나 사용합니다. 각 소프트웨어의 라이선스는 해당 저작권자의 것이며, 이 저장소의 MIT 라이선스(`LICENSE`)와 별개입니다.

## 1. three.js 예제 코드 — MIT License (저장소에 포함)

`vendor/` 아래 파일은 [three.js](https://github.com/mrdoob/three.js) **r128**(npm `three@0.128.0`)의 `examples/js/` 비모듈 빌드를 그대로 가져온 것입니다(일부 수정은 아래 표 참고). 원본 파일에는 라이선스 문구가 들어 있지 않아 여기에 전문을 두고, 같은 전문을 `vendor/THREE_LICENSE.txt` 로도 보관합니다(결과 HTML 에 삽입할 때 이 파일을 씁니다).

| 파일 | 출처 경로 (`examples/js/` 기준) | 수정 |
|---|---|---|
| `vendor/GLTFLoader.r128.js` | `loaders/GLTFLoader.js` | 없음 |
| `vendor/postfx/EffectComposer.js` | `postprocessing/EffectComposer.js` | 없음 |
| `vendor/postfx/RenderPass.js` | `postprocessing/RenderPass.js` | 없음 |
| `vendor/postfx/ShaderPass.js` | `postprocessing/ShaderPass.js` | 없음 |
| `vendor/postfx/MaskPass.js` | `postprocessing/MaskPass.js` | 없음 |
| `vendor/postfx/UnrealBloomPass.js` | `postprocessing/UnrealBloomPass.js` | 없음 |
| `vendor/postfx/SSAOPass.js` | `postprocessing/SSAOPass.js` | **1줄 수정**: 깊이 텍스처 타입 `THREE.UnsignedShortType` → `THREE.UnsignedIntType` (16비트 깊이에서 화면 전체가 어두워지는 문제 방지) |
| `vendor/postfx/CopyShader.js` | `shaders/CopyShader.js` | 없음 |
| `vendor/postfx/LuminosityHighPassShader.js` | `shaders/LuminosityHighPassShader.js` | 없음 |
| `vendor/postfx/SSAOShader.js` | `shaders/SSAOShader.js` | 없음 |
| `vendor/postfx/GammaCorrectionShader.js` | `shaders/GammaCorrectionShader.js` | 없음 |
| `vendor/postfx/SimplexNoise.js` | `math/SimplexNoise.js` | 없음 |

```
The MIT License

Copyright © 2010-2021 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### SimplexNoise 참고
`vendor/postfx/SimplexNoise.js` 는 three.js 가 포함한 파일로, 원 출처는 파일 머리말에 적힌 대로 Stefan Gustavson 의 Java 구현을 Sean McCullough 가 이식한 것입니다(four-dimensional noise 추가). three.js 저장소의 일부로 MIT 라이선스 하에 배포됩니다.

### 결과 HTML 에 포함되는 코드
`swap.mjs` / `enhance.mjs` 는 위 파일(GLTFLoader, 후처리 코드)을 **사용자가 만든 결과 HTML 안에 그대로 삽입**합니다. 삽입되는 블록 맨 앞에 `vendor/THREE_LICENSE.txt` 의 three.js MIT 라이선스 전문을 주석으로 함께 넣으므로, 결과 HTML 을 다른 사람에게 전달할 때도 라이선스 조건(저작권·허가 고지 유지)이 지켜집니다.

## 2. assimpjs — MIT License (저장소에 포함하지 않음, 첫 실행 때 `npm install` 로 설치)

- 패키지: [assimpjs](https://github.com/kovacsv/assimpjs) `^0.0.10`, Copyright (c) 2021 Viktor Kovacs, MIT License.
- 이 저장소에는 포함되지 않으며 `package.json` 의 의존성으로만 선언됩니다. 설치된 패키지 안에 라이선스 파일(`node_modules/assimpjs/LICENSE.md`)이 함께 들어 있습니다.
- assimpjs 는 [Open Asset Import Library (Assimp)](https://github.com/assimp/assimp) 를 WebAssembly 로 빌드한 것이며, Assimp 는 BSD 3-Clause 라이선스입니다. 해당 고지는 설치된 assimpjs 패키지를 참고하세요.

## 3. 포함되지 않는 것 (참고)

- **3D 에셋:** 사용자가 변환하는 에셋(Fab, Kenney, Poly Pizza 등)은 이 저장소에 포함되지 않으며(`.gitignore`), 각 제작자의 라이선스를 따릅니다. 결과 HTML 에 에셋이 들어가므로 배포 전에 에셋 라이선스(표기 의무 등)를 확인하세요.
- **Blender:** 선택 사항으로 사용자의 PC에 설치된 것을 실행만 합니다(`scripts/blender/*.py` 는 Blender 의 Python API 사용). Blender 는 저장소에 포함되지 않습니다.
- **Playwright 등 브라우저 도구:** 에이전트 환경이 제공하는 것으로, 저장소에 포함되지 않습니다.
