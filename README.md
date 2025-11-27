# Pacston Interview - Homer Shie

Three.js 3D 模型展示專案

## 線上展示

🌐 **GitHub Pages 部署版本**: https://homershie.github.io/pacston-interview-m/

> 推送到 `main` 分支後會自動部署到 GitHub Pages，無需本地安裝任何工具即可直接瀏覽。

## 本地開發

⚠️ **本專案使用 ES6 模組系統，必須透過 HTTP 伺服器運行，不能直接雙擊開啟 HTML 檔案。**

### 方法 1：使用批次檔（推薦，最簡單）

```bash
雙擊 start-server.bat
```

然後在瀏覽器開啟：http://localhost:8000/pacston-interview-homershie.html

### 方法 2：使用 Python

```bash
python -m http.server 8000
```

然後在瀏覽器開啟：http://localhost:8000/pacston-interview-homershie.html

### 方法 3：使用 Node.js

```bash
npx http-server -p 8000
```

然後在瀏覽器開啟：http://localhost:8000/pacston-interview-homershie.html

### 方法 4：使用 VS Code Live Server

1. 安裝 "Live Server" 擴充套件
2. 右鍵點擊 `pacston-interview-homershie.html`
3. 選擇 "Open with Live Server"

---

# 技術說明

## 架構

**模組化設計**

- 主程式 ([js/main.js](js/main.js))：場景初始化、光源設置、模型載入、動畫循環
- 粒子系統 ([js/particles.js](js/particles.js))：5000 個粒子的球形場域，支援動態旋轉與波動
- 後期處理 ([js/postProcessing.js](js/postProcessing.js))：Glitch 效果管線，hover 時觸發故障藝術風格

**渲染管線**

```
Scene → Backdrop Shader → Particle Field → Logo GLB → Post-Processing (Glitch)
```

- 自訂 ShaderMaterial 背景：徑向漸變（中央深藍 → 邊緣黑色）
- 粒子場：5000 個動態粒子環繞模型，使用 BufferGeometry + AdditiveBlending 提升效能
- 金屬模型：銀色金屬質感（metalness 0.95 / roughness 0.1）+ HDR 環境反射
- 後期處理：EffectComposer + GlitchPass 實現故障特效

**3 點打光法 + 互動光源**

- **主光源** (Key Light): 從右前方照射，提供主要照明 [main.js:31-32](js/main.js#L31-L32)
- **輔助光** (Fill Light): 紅藍互補色從兩側照射，營造科技感勾邊 [main.js:35-39](js/main.js#L35-L39)
- **輪廓光** (Rim Light): 從後上下方照射，強化模型輪廓 [main.js:41-45](js/main.js#L41-L45)
- **重點光源** (Accent Light): PointLight 跟隨滑鼠位置，產生動態光影互動 [main.js:100-104](js/main.js#L100-L104)

**碰撞檢測優化**

- 使用不可見球形碰撞盒（半徑為模型 0.75 倍）取代直接檢測模型，避免 hover 判定不穩定 [main.js:322-332](js/main.js#L322-L332)
- 碰撞盒與模型旋轉同步，確保判定準確性 [main.js:655-658](js/main.js#L655-L658)

## 動畫邏輯

**時間控制與 FPS 穩定性**

- 使用 `THREE.Clock` 配合 `delta time`，確保動畫速度不受畫面更新率影響 [main.js:601](js/main.js#L601)
- 單一 `renderer.setAnimationLoop` 驅動所有動畫，避免多個 requestAnimationFrame 造成效能浪費 [main.js:718](js/main.js#L718)

**平滑速度過渡**

```javascript
// 指數補間公式，實現自然的加速/減速
smoothFactor = 1 - Math.exp(-transitionRate * delta);
currentSpeed = lerp(currentSpeed, targetSpeed, smoothFactor);
```

- 模型旋轉速度：基礎 1.0 rad/s → hover 時 5.0 rad/s [main.js:645-651](js/main.js#L645-L651)
- 粒子旋轉速度：基礎 0.05 rad/s → hover 時 0.4 rad/s (8 倍加速) [main.js:164-170](js/main.js#L164-L170)
- 光源位置：使用 `lerp(current, target, 0.08)` 實現平滑跟隨 [main.js:702-711](js/main.js#L702-L711)

**Raycaster 碰撞檢測**

```javascript
// 每幀更新滑鼠射線，檢測是否 hover 在碰撞盒上
raycaster.setFromCamera(pointer, camera);
const intersects = raycaster.intersectObject(hoverDetectionMesh);

if (intersects.length > 0) {
  targetRotationSpeed = hoverSpeed; // 加速旋轉
  triggerGlitch(); // 觸發故障特效（僅觸發一次）
}
```

**Glitch 效果觸發機制**

- hover 進入時觸發 Glitch，僅執行 0.3 秒 [postProcessing.js:87](js/postProcessing.js#L87)
- 冷卻時間 0.3 秒，避免頻繁觸發 [postProcessing.js:88](js/postProcessing.js#L88)
- 每次觸發時重新創建 GlitchPass，避免效果衰減 [postProcessing.js:75-83](js/postProcessing.js#L75-L83)

**粒子動畫邏輯**

- 整體旋轉：粒子場繞 Y 軸旋轉，速度與模型同步加速 [particles.js:141](js/particles.js#L141)
- 個別漂浮：每個粒子在原位置附近做 sin/cos 波形運動，產生有機感 [particles.js:159-164](js/particles.js#L159-L164)
- 波浪效果：整體粒子場產生波浪式起伏 [particles.js:167](js/particles.js#L167)

## 效能考量

**GPU 優化**

- **像素密度限制**: `setPixelRatio(Math.min(devicePixelRatio, 2))` 在 Retina 螢幕避免過度渲染 [main.js:119](js/main.js#L119)
- **模型面數**: < 6000 面，確保中低階顯示卡穩定運行
- **粒子系統**: BufferGeometry + AdditiveBlending，不寫入深度緩衝 (depthWrite: false) [particles.js:109](js/particles.js#L109)
- **環境貼圖**: PMREMGenerator 預處理 HDR，避免即時計算 [main.js:257-258](js/main.js#L257-L258)

**記憶體管理**

- Geometry 在視窗 resize 時正確釋放: `backdrop.geometry.dispose()` [main.js:206](js/main.js#L206)
- DRACOLoader 載入完成後釋放: `dracoLoader.dispose()` [main.js:336](js/main.js#L336)
- GlitchPass 重建時釋放舊實例: `glitchPass.dispose()` [postProcessing.js:77](js/postProcessing.js#L77)

**渲染優化**

- **單一動畫循環**: 避免多個 requestAnimationFrame 造成 layout thrashing
- **條件式渲染**: Glitch 效果僅在 hover 時短暫啟用，降低 GPU 負擔
- **後期處理**: 使用 EffectComposer 統一管理 Pass，避免多次渲染 [main.js:714](js/main.js#L714)
- **背景 Shader**: 單平面漸變取代複雜粒子背景，降低 fill-rate

**FPS 監控**

- Stats.js 面板即時顯示 FPS、渲染時間、記憶體使用量 [main.js:127-136](js/main.js#L127-L136)
- 方便開發時調整參數，確保穩定 60 FPS

## Library 與選用理由

### 核心渲染引擎

**Three.js r170** (via CDN: jsdelivr)

- 理由: 業界標準的 WebGL 封裝庫，API 穩定且文件完善
- 優勢: 提供完整的 3D 場景管理、材質系統、光源系統

### 模型載入

**GLTFLoader + DRACOLoader** ([three/addons/loaders/](https://threejs.org/docs/#examples/en/loaders/GLTFLoader))

- 理由: glTF 2.0 是現代 Web3D 標準格式，支援 PBR 材質
- 優勢: Draco 壓縮可減少 80-90% 檔案大小，提升載入速度
- 使用: 預載 Google CDN 的解碼器 [main.js:228](js/main.js#L228)

**RGBELoader** ([three/addons/loaders/RGBELoader.js](https://threejs.org/docs/#examples/en/loaders/RGBELoader))

- 理由: 載入 HDR 環境貼圖 (.hdr)，提供高動態範圍的環境光
- 優勢: 金屬材質反射更真實，細節更豐富 [main.js:263-276](js/main.js#L263-L276)

### 後期處理

**EffectComposer + GlitchPass** ([three/addons/postprocessing/](https://threejs.org/docs/#examples/en/postprocessing/EffectComposer))

- 理由: 實現故障藝術風格 (Glitch Art)，增強視覺衝擊力
- 優勢: 管線化處理多個後期效果，可擴展性強 [postProcessing.js:29-42](js/postProcessing.js#L29-L42)

### 開發工具

**Stats.js** ([three/addons/libs/stats.module.js](https://github.com/mrdoob/stats.js/))

- 理由: 即時監控 FPS、渲染時間、記憶體使用量
- 優勢: 輕量級 (<2KB)，方便開發時效能調校 [main.js:127-136](js/main.js#L127-L136)

**lil-gui** ([three/addons/libs/lil-gui.module.min.js](https://lil-gui.georgealways.com/))

- 理由: 提供視覺化控制面板，即時調整參數
- 優勢: dat.gui 的輕量替代品，支援顏色選擇器、滑桿、按鈕 [main.js:409-573](js/main.js#L409-L573)
- 用途: 調整光源強度、模型大小、粒子參數、Glitch 持續時間等

## 檔案結構

```
.
├── .github/
│   └── workflows/
│       └── deploy.yml                # GitHub Actions 自動部署配置
├── js/
│   ├── main.js                       # Three.js 主程式
│   ├── particles.js                  # 粒子系統
│   └── postProcessing.js             # 後製效果
├── index.html                        # 主要 HTML 檔案
├── m-model.glb                       # 3D 模型檔案
├── moon_lab_4k.hdr                   # HDR 環境貼圖
├── start-server.bat                  # 快速啟動伺服器腳本
└── README.md                         # 本檔案
```
