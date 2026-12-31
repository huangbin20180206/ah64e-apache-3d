// ============================================================
// 79-weather.js — 动态天气（Phase 13-M4）
// ============================================================
// 三态天气（72-uibind weather-row chip 驱动，S.weather 为状态源）：
//   none  无（默认）
//   sand  沙暴：能见度骤降（fog 密度 ×3.2 缓变）+ 狂风沙尘粒子池（InstancedMesh
//         单 draw，沿风向量高速漂移）+ 天空橙化（sky shader uSand）+ wind 样本
//         增益（A1 风声层）+ M3 体积光加成（70-app 按 S.weather 乘 1.8）
//   storm 夜雷暴：闪电随机调度（2.5~6.5s 间隔，sky shader uLflash 白闪+二次
//         小闪双脉冲），雷声按闪电距离 0.2~1.6km 延迟 0.6~4.7s（sfx3，越远越小越闷）
// 性能预算（约束 A2）：沙尘=1 个 InstancedMesh（1 draw）、雷暴=0 draw
//（纯 shader uniform），均不触发生成/销毁（对象池原则，visible 开关）。
// ============================================================

// Sprint 5 局内天气/时段渐变状态（黄昏→入夜 / 晴→沙暴）：t 0..1 进度、target 目标键
const S5_WX_TRANS = { t: 0, target: '', from: '', to: '', dur: 0, envTarget: '' };

class WeatherFX {
  constructor(renderer, W, audio, quality) {
    this.renderer = renderer;
    this.W = W;
    this.audio = audio;
    this.mode = 'none';
    this._sand = 0;            // 沙暴强度 0..1（缓变）
    this._fogBase = null;      // 首次进入时锁定的场地基准雾密度（fogBase.d，遥测用）
    // D5：粒子材质色的环境明度系数（上次应用的 k；null = 尚未按灯光缩放）
    this._lightBase = null;
    this._lightK = null;
    W.weatherFogMul = 1;       // 雾密度乘数——WashFX 是雾密度唯一写入者（brownout
                               // 逐帧叠加），天气只维护这个乘数，不直接写 scene.fog
    // —— 沙尘粒子池（相机周围 60u 盒内漂移的细长条，风向驱动）——
    const N = 280;
    this._dustN = N;
    this._dustActive = 0;
    this._dustTime = 0;
    const geo = new THREE.PlaneGeometry(0.12, 1.1);
    this._dustMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xd8a24a).multiplyScalar(0.72),   // 沙色（线性域调暗）
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,               // 沙尘自带雾感，不再吃场地雾（避免叠雾发灰）
    });
    this.dust = new THREE.InstancedMesh(geo, this._dustMat, N);
    this.dust.count = 0;
    this.dust.frustumCulled = false;
    this.dust.visible = false;
    this.dust.matrixAutoUpdate = false;
    this._d = new Float32Array(16 * N);   // 预分配实例矩阵
    this._dp = new Float32Array(3 * N);   // 位置
    this._dv = new Float32Array(3 * N);   // 速度
    this._dl = new Float32Array(N);       // 寿命倒计时
    for (let i = 0; i < N; i++) {
      this._spawn(i, true);
      this._dl[i] = rnd() * 2;
    }
    W.scene.add(this.dust);
    // —— Sprint 5 暴雨雨丝池（InstancedMesh 单 draw，仅 rain 态可见；确定性初始化不推进 rnd 序列） ——
    const RN = 360;
    this._rainN = RN;
    this._rainQ = RN;          // v7-fix：按画质档的活跃雨丝数（≤ RN，setQuality 设定）
    this._rainActive = 0;
    this._rainTime = 0;
    const rgeo = new THREE.PlaneGeometry(0.03, 1.35);
    this._rainMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xbfd6ea).multiplyScalar(0.62),
      transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    this.rain = new THREE.InstancedMesh(rgeo, this._rainMat, RN);
    this.rain.count = 0;
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.rain.matrixAutoUpdate = false;
    this._rd = this.rain.instanceMatrix.array; // 直接写入 GPU 实例缓冲，避免每帧再复制一份 Float32Array
    this._rdView = this._rd;   // v7-fix：活跃前缀视图（切档时重建一次，逐帧不分配）
    this._rp = new Float32Array(3 * RN);
    this._rl = new Float32Array(RN);
    for (let i = 0; i < RN; i++) {
      // 确定性散布：避免动用全局 rnd()（test_weather_quality_budget 锁定初始化 280×8 次）
      const h1 = Math.sin(i * 12.9898 + 4.1414) * 43758.5453, h2 = Math.sin(i * 78.233 + 9.151) * 43758.5453;
      this._rp[3 * i] = ((h1 - Math.floor(h1)) * 2 - 1) * 22;
      this._rp[3 * i + 1] = 2 + (h2 - Math.floor(h2)) * 22;
      this._rp[3 * i + 2] = ((h1 * 3.7 - Math.floor(h1 * 3.7)) * 2 - 1) * 22;
      this._rl[i] = 0.8 + (h2 - Math.floor(h2)) * 0.8;
    }
    W.scene.add(this.rain);
    // —— 雷暴调度 ——
    this._nextFlash = 3.0;
    this._flashT = 0;          // 当前闪脉冲剩余（>0 = 亮起）
    this._flash2 = 0;          // 二次小闪计时
    this._thunderD = 0;        // 雷声延迟倒计时
    this._lBoost = 0;          // 闪电对场景 hemi/fill 瞬时增亮量（退场/灭闪时精准减回）
    this.flashCount = 0;       // 遥测：闪电触发次数
    this.setQuality(quality);
  }

  _spawn(i, init) {
    const half = 30;
    const x = (rnd() * 2 - 1) * half;
    const y = (rnd() * 2 - 1) * 8 + 4;
    const z = (rnd() * 2 - 1) * half;
    this._dp[3 * i] = x; this._dp[3 * i + 1] = y; this._dp[3 * i + 2] = z;
    const sp = 6 + rnd() * 8;              // 狂风 6~14 u/s
    const a = rnd() * TAU;
    this._dv[3 * i] = Math.sin(a) * sp;
    this._dv[3 * i + 1] = (rnd() - 0.4) * 2.5;   // 轻微上浮
    this._dv[3 * i + 2] = Math.cos(a) * sp;
    this._dl[i] = 1.5 + rnd() * 2.5;
  }

  // 与统一质量表同源；固定容量，只有活跃前缀参与动画和后续 GL 上传。
  setQuality(q) {
    const eff = qualityPreset(q).effects;
    this._setRainQuality(eff);
    const next = Math.round(this._dustN * eff);
    if (next === this._dustActive) return;
    if (next > this._dustActive) {
      // 先补完整有限矩阵，再扩大 count，避免升档首帧闪到原点。
      this._writeDust(this._dustActive, next, this._dustTime);
    }
    // 降档也覆盖尚未被渲染器消费的范围，避免同帧先升后降仍上传高档前缀。
    this._uploadDust(next);
    this._dustActive = next;
    this.dust.count = next;
  }

  // v7-fix：雨丝池同沙尘一样按 effects 缩放（0.75 档 360→198）。固定容量、零分配；
  // 升档时新启用的雨丝寿命清零，下一帧在相机周围重生（不会从旧散布位置闪现）。
  _setRainQuality(eff) {
    const next = Math.max(1, Math.min(this._rainN, Math.round(this._rainN * eff)));
    if (next === this._rainQ) return;
    for (let i = this._rainQ; i < next; i++) this._rl[i] = 0;
    this._rainQ = next;
    this._rdView = next === this._rainN ? this._rd : this._rd.subarray(0, next * 16);
    if (this._rainActive) {
      // 雨天中切档：count 立即收窄；升档的新实例等下一帧 _updateRain 写好有限矩阵后再计入
      if (next < this._rainActive) { this.rain.count = next; this._rainActive = next; }
    }
  }

  _uploadDust(count) {
    const attr = this.dust.instanceMatrix;
    attr.array.set(this._d.subarray(0, count * 16));
    // 首次 bufferData 分配完整容量；后续 bufferSubData 只上传活跃前缀。
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * 16);
    attr.needsUpdate = true;
  }

  // 天气状态切换（唯一入口；chip/键盘/测试都走这里）
  setWeather(key) {
    if (S5_WX_TRANS.target) {
      S5_WX_TRANS.target = ''; S5_WX_TRANS.t = 0; S5_WX_TRANS._done = null;
    }
    if (key === this.mode) return;
    // Sprint 5：rain 暴雨（雨丝粒子 + 雾 ×2.2）/ snow 雪原（低能见度 + 轻风）
    this.mode = key === 'sand' ? 'sand' : key === 'storm' ? 'storm' : key === 'rain' ? 'rain' : key === 'snow' ? 'snow' : 'none';
    if (this.mode === 'none') {
      // 沙暴关闭：雾乘数回 1（WashFX 下一帧自然回基准）；风增益归零；沙尘隐藏
      this.W.weatherFogMul = 1;
      if (this.audio) this.audio.setWind(0);
      this.dust.visible = false;
      this.rain.visible = false;
      this._clearLightningBoost();
    } else if (this.mode === 'sand') {
      if (this.audio) this.audio.setWind(1);
      this.dust.visible = true;
      this.rain.visible = false;
      this._nextFlash = 1e9;               // 沙暴不闪
      this._flashT = 0;
      this._clearLightningBoost();
    } else if (this.mode === 'rain') {
      if (this.audio) this.audio.setWind(0.6);
      this.dust.visible = false;
      this.rain.visible = true;
      this._nextFlash = 1e9;               // 暴雨无闪电（雷暴档才有）
      this._flashT = 0;
      this._clearLightningBoost();
    } else if (this.mode === 'snow') {
      if (this.audio) this.audio.setWind(0.35);
      this.dust.visible = false;
      this.rain.visible = false;
      this._nextFlash = 1e9;
      this._flashT = 0;
      this._clearLightningBoost();
    } else {
      // 雷暴：从 3s 起首次闪电，风沙不参与
      if (this.audio) this.audio.setWind(0);
      this.dust.visible = false;
      this.rain.visible = false;
      this._nextFlash = 2.5 + rnd() * 2.0;
    }
  }

  // 局内渐变当前只支持 none↔sand（已有连续强度通道）；其它天气安全返回 false。
  // 调用 setWeatherFx 手动切换会取消未完成的渐变，避免计时结束后被旧目标覆盖。
  beginTransition(toKey, dur, onDone) {
    if (!['none', 'sand'].includes(this.mode) || !['none', 'sand'].includes(toKey) || toKey === this.mode) return false;
    S5_WX_TRANS.from = this.mode; S5_WX_TRANS.to = toKey; S5_WX_TRANS.dur = Math.max(0.1, dur || 0);
    S5_WX_TRANS.t = 0; S5_WX_TRANS.target = toKey; S5_WX_TRANS._done = onDone || null;
    return true;
  }

  _clearLightningBoost() {
    if (!this._lBoost || !this.W) { this._lBoost = 0; return; }
    if (this.W.hemi) this.W.hemi.intensity = Math.max(0, this.W.hemi.intensity - this._lBoost);
    if (this.W.fill) this.W.fill.intensity = Math.max(0, this.W.fill.intensity - this._lBoost * 0.9);
    this._lBoost = 0;
  }

  // D5：粒子（沙尘/雨丝）不自发光而是受环境光影响——按环境明度缩放材质色，
  // 夜间/雷暴变暗、白天保持原亮度；k 变化不足阈值时跳过，避免逐帧写材质。
  _syncParticleLight() {
    const W = this.W;
    if (!W || !W.sun || !W.hemi) return;
    if (this._lightBase == null) {
      // 首次：记录基准色（构造期 0xd8a24a×0.72 / 0xbfd6ea×0.62）
      this._lightBase = {
        dust: this._dustMat.color.clone(),
        rain: this._rainMat.color.clone(),
      };
    }
    const k = clamp(W.sun.intensity / 3.3 + W.hemi.intensity * 0.3, 0.18, 1.2);
    if (this._lightK != null && Math.abs(k - this._lightK) < 0.01) return;
    this._lightK = k;
    this._dustMat.color.copy(this._lightBase.dust).multiplyScalar(k);
    this._rainMat.color.copy(this._lightBase.rain).multiplyScalar(k);
  }

  // 每帧驱动：沙暴强度缓变 → 雾乘数 / 沙尘动画 / 天空橙化；雷暴调度 → 闪电+雷声
  update(dt, time) {
    // v8-g4：dt 只收有限非负数——NaN 进入渐变计时会让 S5_WX_TRANS.t 永久 NaN，
    // 天气卡在半程既不完成也不回落
    if (!(typeof dt === 'number' && Number.isFinite(dt) && dt > 0)) dt = 0;
    const W = this.W;
    if (!W.skyMat) return;
    this._syncParticleLight();
    const u = W.skyMat.uniforms;
    // v6-g4：风向量每帧只取一次（windVec 每次返回新数组），沙尘/雨丝共用
    // 天气强度：沙暴渐变按调用时长线性推进；直接切换仍沿用原来的阻尼过渡。
    const tr = S5_WX_TRANS.target;
    const transActive = !!(tr && this.mode === S5_WX_TRANS.from);
    if (transActive) {
      S5_WX_TRANS.t = Math.min(1, S5_WX_TRANS.t + dt / S5_WX_TRANS.dur);
      const a = S5_WX_TRANS.from === 'sand' ? 1 : 0;
      const b = S5_WX_TRANS.to === 'sand' ? 1 : 0;
      this._sand = lerp(a, b, S5_WX_TRANS.t);
      this.dust.visible = this._sand > 0.001;
      if (this.audio) this.audio.setWind(this._sand);
      if (S5_WX_TRANS.t >= 1) {
        const to = S5_WX_TRANS.to, cb = S5_WX_TRANS._done;
        S5_WX_TRANS.target = ''; S5_WX_TRANS.t = 0; S5_WX_TRANS._done = null;
        this.setWeather(to);
        this._sand = to === 'sand' ? 1 : 0;
        if (typeof cb === 'function') { try { cb(); } catch (_) {} }
      }
    } else {
      S5_WX_TRANS.target = ''; S5_WX_TRANS.t = 0; S5_WX_TRANS._done = null;
      const target = this.mode === 'sand' ? 1 : 0;
      if (this._sand !== target) {
        this._sand = lerp(this._sand, target, damp(0.10, dt));
        if (Math.abs(this._sand - target) < 0.005) this._sand = target;
      }
    }
    // 首次进入沙暴时锁定基准雾密度（遥测用；雾写入统一由 WashFX 按乘数合成）
    if (this._sand > 0 && this._fogBase == null && W.fogBase && W.fogBase.d > 0) {
      this._fogBase = W.fogBase.d;
    }
    // 雾乘数：沙暴 1→3.2 缓变；暴雨固定 2.2；雪原 1.8
    if (this.mode === 'rain') W.weatherFogMul = 1 + 1.2;
    else if (this.mode === 'snow') W.weatherFogMul = 1 + 0.8;
    else W.weatherFogMul = 1 + 2.2 * this._sand;
    // 雪原强度缓变（uSnow 0→1）与沙暴对称；雷暴/暴雨清零
    const snowTarget = this.mode === 'snow' ? 1 : 0;
    this._snow = this._snow == null ? 0 : lerp(this._snow, snowTarget, damp(0.10, dt));
    if (Math.abs(this._snow - snowTarget) < 0.005) this._snow = snowTarget;
    if (u.uSnow && u.uSnow.value !== undefined) u.uSnow.value = this._snow || 0;
    if (transActive || this.mode === 'sand') {
      u.uSand.value = this.mode === 'sand' || transActive ? this._sand : 0;
      this._dustMat.opacity = transActive || this.mode === 'sand' ? 0.42 * this._sand : 0;
      if (transActive || this.mode === 'sand') {
        this.dust.visible = this._sand > 0.001;
        const wv = windVec(time);
        this._updateDust(dt, time, wv[0], wv[1]);
      }
    } else {
      u.uSand.value = 0;
      this._dustMat.opacity = 0;
    }
    if (this.mode === 'rain') { const wv = windVec(time); this._updateRain(dt, time, wv[0], wv[1]); }
    // 雷暴调度
    if (this.mode === 'storm') {
      this._nextFlash -= dt;
      if (this._nextFlash <= 0 && this._flashT <= 0) {
        this._flashT = 0.16;               // 主闪脉冲
        this._flash2 = 0.07;               // 0.07s 后二次小闪
        // sfx3 雷距：闪电在 0.2~1.6 公里外 → 雷声按声速晚 0.6~4.7 秒到，越远越小越闷（上一声没响完就不覆盖）
        if (this._thunderD <= 0) { this._thunderKm = 0.2 + rnd() * 1.4; this._thunderD = this._thunderKm / 0.343; }
        this.flashCount++;
        this._nextFlash = 2.5 + rnd() * 4.0;
      }
      if (this._flashT > 0) {
        this._flashT -= dt;
        if (this._flashT <= 0 && this._flash2 > 0) {
          this._flash2 -= dt;
          if (this._flash2 <= 0) { this._flashT = 0.10; this._flash2 = 0; }  // 二次小闪
        }
      }
      const lv = this._flashT > 0 ? clamp(this._flashT * 6.0, 0, 1) : 0;
      u.uLflash.value = lv;
      // 闪电瞬时冷白照亮地面与机身，增量追踪确保零环境预设基准漂移
      const wantBoost = lv * 0.95;
      if (Math.abs(wantBoost - (this._lBoost || 0)) > 1e-4) {
        this._clearLightningBoost();
        if (wantBoost > 0.005) {
          if (W.hemi) W.hemi.intensity += wantBoost;
          if (W.fill) W.fill.intensity += wantBoost * 0.9;
          this._lBoost = wantBoost;
        }
      }
      // 雷声延迟到期触发（audio 未启动/静音时 playSfx 内部守卫，安全）
      if (this._thunderD > 0) {
        this._thunderD -= dt;
        if (this._thunderD <= 0) {
          if (this.audio && this.audio.playSfxFar) this.audio.playSfxFar('thunder', 1.6, this._thunderKm * 1000);
          else if (this.audio) this.audio.playSfx('thunder', 0.7 + rnd() * 0.6);
          this._thunderD = 0;
        }
      }
    } else {
      u.uLflash.value = 0;
      this._clearLightningBoost();
    }
  }

  // Sprint 5 雨丝：相机周围盒内竖直下落 + 风向斜移，出界/落地回卷（固定池，零分配）
  _updateRain(dt, time, wx, wz) {
    const cam = this.W.camera.position;
    if (wx === undefined) [wx, wz] = windVec(time);
    const wl = Math.hypot(wx, wz) || 1;
    const k = 3.0 / wl;
    const N = this._rainQ;     // v7-fix：只模拟/上传当前画质档的活跃前缀
    this._rainTime = time;
    for (let i = 0; i < N; i++) {
      this._rl[i] -= dt;
      this._rp[3 * i] += wx * k * dt;
      this._rp[3 * i + 1] -= 24 * dt;      // 雨丝下落 24 u/s
      this._rp[3 * i + 2] += wz * k * dt;
      if (this._rl[i] <= 0 || this._rp[3 * i + 1] < -2) {
        const h1 = Math.sin((i + Math.floor(time * 60)) * 12.9898) * 43758.5453;
        const h2 = Math.sin((i * 3 + Math.floor(time * 37)) * 78.233) * 43758.5453;
        this._rp[3 * i] = cam.x + ((h1 - Math.floor(h1)) * 2 - 1) * 22;
        this._rp[3 * i + 1] = cam.y + 8 + (h2 - Math.floor(h2)) * 18;
        this._rp[3 * i + 2] = cam.z + ((h1 * 3.1 - Math.floor(h1 * 3.1)) * 2 - 1) * 22;
        this._rl[i] = 0.8 + (h2 - Math.floor(h2)) * 0.8;
      }
    }
    // 写矩阵（v6-g4 修正）：局部 Y（雨丝长 1.35）→ 沿下落速度方向的单位轴（随风斜落）；
    // 局部 X（宽 0.03）→ 水平面内垂直于该轴与视线的宽度轴（柱面公告板，从任何水平视角
    // 都能看到完整雨丝）；局部 Z → 两者叉积。旧实现把两列写反，雨丝竖直高度只剩 ~0.04u。
    const fx = wx * k, fy = -24, fz = wz * k;
    const fl = Math.hypot(fx, fy, fz) || 1;
    const ax = -fx / fl, ay = -fy / fl, az = -fz / fl;   // 长轴（指向上方来雨方向）
    for (let i = 0; i < N; i++) {
      const m = i * 16;
      const px = this._rp[3 * i], py = this._rp[3 * i + 1], pz = this._rp[3 * i + 2];
      const vx = px - cam.x, vy = py - cam.y, vz = pz - cam.z;
      // 宽度轴 = 长轴 × 视线（归一）；视线与长轴近平行时退化为水平横风向
      let bx = ay * vz - az * vy, by = az * vx - ax * vz, bz = ax * vy - ay * vx;
      let bl = Math.hypot(bx, by, bz);
      if (bl < 1e-5) { bx = 1; by = 0; bz = 0; bl = 1; }
      bx /= bl; by /= bl; bz /= bl;
      this._rd[m] = bx; this._rd[m + 1] = by; this._rd[m + 2] = bz; this._rd[m + 3] = 0;
      this._rd[m + 4] = ax; this._rd[m + 5] = ay; this._rd[m + 6] = az; this._rd[m + 7] = 0;
      this._rd[m + 8] = by * az - bz * ay; this._rd[m + 9] = bz * ax - bx * az; this._rd[m + 10] = bx * ay - by * ax; this._rd[m + 11] = 0;
      this._rd[m + 12] = px;
      this._rd[m + 13] = py;
      this._rd[m + 14] = pz;
      this._rd[m + 15] = 1;
    }
    const attr = this.rain.instanceMatrix;
    // _rd 就是 attr.array，矩阵已经写入实例缓冲；这里只提交活跃前缀的上传范围。
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, N * 16);
    attr.needsUpdate = true;
    this.rain.count = N;
    this._rainActive = N;
  }

  // 沙尘粒子：相机周围盒内高速漂移，出界回卷（风速方向由 windVec 强放大，
  // 与草浪/水沫/粒子同源风向——天气是环境风的极端形态而非独立风场）
  _updateDust(dt, time, wx, wz) {
    if (wx === undefined) [wx, wz] = windVec(time);
    const wl = Math.hypot(wx, wz) || 1;
    const gustBreath = 1 + 0.18 * Math.sin(time * 0.45) * Math.cos(time * 0.19);
    const k = (6.0 * gustBreath) / wl;                     // 放大到狂风（~6× 平均风速）并叠加阵风呼吸
    const N = this._dustActive;
    this._dustTime = time;
    for (let i = 0; i < N; i++) {
      this._dl[i] -= dt;
      this._dp[3 * i] += (wx * k + this._dv[3 * i]) * dt;
      this._dp[3 * i + 1] += this._dv[3 * i + 1] * dt;
      this._dp[3 * i + 2] += (wz * k + this._dv[3 * i + 2]) * dt;
      if (this._dl[i] <= 0) this._spawn(i, false);
    }
    this._writeDust(0, N, time, wx, wz);
    this._uploadDust(N);
  }

  // 矩阵生成不推进寿命或随机源；逐帧和升档初始化共用。
  _writeDust(start, end, time, wx, wz) {
    const cam = this.W.camera.position;
    if (wx === undefined) [wx, wz] = windVec(time);
    const k = 6.0 / (Math.hypot(wx, wz) || 1);
    for (let i = start; i < end; i++) {
      // 世界位置 = 相机 + 盒内偏移（尘随镜头，永在视野内）
      const m = i * 16;
      this._d[m + 12] = cam.x + this._dp[3 * i];
      this._d[m + 13] = this._dp[3 * i + 1];
      this._d[m + 14] = cam.z + this._dp[3 * i + 2];
      this._d[m + 15] = 1;
      // 细竖翅片沿风向：平面 Y（长轴 1.1）映射到风向水平方向、X（短轴 0.12）
      // 映射到竖直（翅片厚度）、法向映射到垂直于风向的水平方向——从任何水平
      // 视角看都是完整的竖向尘条（若做成水平贴片，侧视会完全隐身成零像素）
      const ang = Math.atan2(wx * k + this._dv[3 * i], wz * k + this._dv[3 * i + 2]);
      const c = Math.cos(ang), s = Math.sin(ang);
      const scale = 1.0 + this._dl[i] * 1.4;   // 越到寿命尾越长（被风吹散的拉丝）
      this._d[m] = 0; this._d[m + 1] = 0.12 * scale; this._d[m + 2] = 0;
      this._d[m + 4] = c * 1.1; this._d[m + 5] = 0; this._d[m + 6] = s * 1.1;
      this._d[m + 8] = s; this._d[m + 9] = 0; this._d[m + 10] = -c;
    }
  }

  // 只读遥测（测试/调试出口）
  state() {
    const W = this.W;
    const u = W && W.skyMat ? W.skyMat.uniforms : null;
    return {
      mode: this.mode,
      sand: +this._sand.toFixed(3),
      uSand: u ? +u.uSand.value.toFixed(3) : 0,
      uLflash: u ? +u.uLflash.value.toFixed(3) : 0,
      fogDensity: W && W.scene && W.scene.fog ? +W.scene.fog.density.toFixed(4) : 0,
      fogBase: this._fogBase != null ? +this._fogBase.toFixed(4) : null,
      dustVisible: !!this.dust.visible,
      dustActive: this._dustActive,
      dustAllocated: this._dustN,
      flashCount: this.flashCount,
      thunder: this.audio ? (this.audio.state().thunder || 0) : 0,
      windLevel: this.audio ? (this.audio.state().windLevel || 0) : 0,
      rainVisible: !!this.rain.visible,
      rainActive: this._rainActive,
      fogMul: +((W && W.weatherFogMul) || 1).toFixed(2),
      weatherT: +(S5_WX_TRANS.t || 0).toFixed(2),
      transTarget: S5_WX_TRANS.target || '',
      snow: +((this._snow || 0)).toFixed(3),
    };
  }
}

// 经 HOST 注册工厂——70-app（低编号）不得反向引用 79 的构造器（拓扑检查
// 硬规则），但可经宿主槽位取用（与 HOST.bindUI/HOST.tourState 同款模式）。
// 拼接序 79 在 70 之后求值，finish()（boot 异步回调内）执行时工厂已就位。
HOST.makeWeather = (renderer, W, audio, quality) => new WeatherFX(renderer, W, audio, quality);
