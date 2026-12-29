# 第三方代码声明（THIRD-PARTY NOTICES）

本项目的发布产物 `dist/index.html` 内联了下列第三方开源代码。它们按各自的 MIT 许可证发布，
MIT 许可证要求在软件副本中保留版权声明与许可声明，因此本文件随 `dist/` 一并发布
（`node build.mjs` 自动复制，缺失时构建失败）。

本项目自身代码的许可证见 [`LICENSE`](LICENSE)（ISC）。3D 模型、图片、音效与 AI 生成素材的来源
与许可见 [`CREDITS.md`](CREDITS.md)；第三方素材不继承本项目代码许可证。

| 组件 | 版本 | 仓库位置 | 产物中的位置 | 许可 |
|---|---|---|---|---|
| three.js | r160 | `src/three.module.min.js` | 内联（`const THREE = {...}`） | MIT · Copyright © 2010-2023 three.js authors |
| GLTFLoader（three.js examples/jsm/loaders） | 仓库副本未标版本（推断与 r160 配套） | `vendor/GLTFLoader.js` | 内联（去掉 import/export） | MIT · Copyright © 2010-2023 three.js authors |
| BufferGeometryUtils（three.js examples/jsm/utils） | 仓库副本未标版本（推断与 r160 配套） | `vendor/BufferGeometryUtils.js` | 内联（去掉 import/export） | MIT · Copyright © 2010-2023 three.js authors |
| meshoptimizer 解码器（meshopt_decoder.js，内嵌 wasm） | 1.3 | `vendor/meshopt_decoder.js` | 内联 | MIT · Copyright © 2016-2026 Arseny Kapoulkine |

更新以上任一组件时，同步修改本表的版本号与版权年份。

---

## three.js（含 GLTFLoader、BufferGeometryUtils）

```
The MIT License

Copyright © 2010-2023 three.js authors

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

## meshoptimizer

```
MIT License

Copyright (c) 2016-2026 Arseny Kapoulkine

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
