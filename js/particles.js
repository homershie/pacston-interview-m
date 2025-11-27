import * as THREE from "three";

// ==================== 粒子系統設置 ====================
/**
 * 預設粒子設置參數
 *
 * 📝 參數說明：
 * - count: 粒子總數量（建議 3000-10000）
 * - radius: 粒子分佈的球體半徑（與模型大小相關）
 * - size: 單個粒子的視覺大小（0.01-0.2）
 * - color: 粒子顏色（十六進位色碼）
 * - rotationSpeed: 整體粒子場旋轉速度（0-1，0 表示不旋轉）
 * - waveAmplitude: 漂浮和波動的強度（0-2，0 表示靜止）
 * - waveFrequency: 波動的頻率（0-5，0 表示無波浪效果）
 */
export const defaultParticleSettings = {
  count: 5000, // 粒子數量
  radius: 12, // 分佈半徑
  size: 0.05, // 粒子大小
  color: "#d46cff", // 粒子顏色
  rotationSpeed: 0.05, // 旋轉速度（輕微旋轉）
  waveAmplitude: 0.5, // 波動振幅（中等漂浮強度）
  waveFrequency: 1.5, // 波動頻率（緩慢波動）
};

// ==================== 粒子系統創建 ====================
/**
 * 創建環繞模型的粒子場
 * @param {number} particleCount - 粒子數量（預設：5000）
 * @param {number} radius - 粒子分佈半徑（預設：8）
 * @param {number} particleSize - 單個粒子大小（預設：0.05）
 * @param {string} color - 粒子顏色（預設：'#d46cff'）
 * @returns {THREE.Points} - 粒子系統物件
 */
export function createParticleField(
  particleCount = 5000,
  radius = 8,
  particleSize = 0.05,
  color = "#d46cff"
) {
  // 創建 BufferGeometry 來存儲粒子位置
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(particleCount * 3); // x, y, z 各一個值
  const originalPositions = new Float32Array(particleCount * 3); // 🔥 保存原始位置（重要！）
  const velocities = new Float32Array(particleCount * 3); // 儲存每個粒子的隨機偏移參數
  const colors = new Float32Array(particleCount * 3); // 🎨 每個粒子的顏色 (r, g, b)

  // 取得基礎顏色的 HSL 值
  const baseColor = new THREE.Color(color);
  const hsl = {};
  baseColor.getHSL(hsl);

  // 為每個粒子生成隨機位置（球形分佈）
  for (let i = 0; i < particleCount; i++) {
    const i3 = i * 3;

    // 使用球座標生成均勻分佈的點
    const theta = Math.random() * Math.PI * 2; // 水平角度 (0 到 2π)
    const phi = Math.acos(Math.random() * 2 - 1); // 垂直角度 (0 到 π)
    const r = radius * Math.cbrt(Math.random()); // 半徑（立方根保證球體內均勻分佈）

    // 球座標轉笛卡爾座標
    const x = r * Math.sin(phi) * Math.cos(theta);
    const y = r * Math.sin(phi) * Math.sin(theta);
    const z = r * Math.cos(phi);

    // 設定當前位置
    positions[i3] = x;
    positions[i3 + 1] = y;
    positions[i3 + 2] = z;

    // 🔥 保存原始位置（不會改變）
    originalPositions[i3] = x;
    originalPositions[i3 + 1] = y;
    originalPositions[i3 + 2] = z;

    // 為每個粒子設定隨機偏移參數（用於漂浮效果）
    // 這些值會用於產生在原位置附近的擾動
    velocities[i3] = (Math.random() - 0.5) * Math.PI * 2; // x 軸相位偏移
    velocities[i3 + 1] = (Math.random() - 0.5) * Math.PI * 2; // y 軸相位偏移
    velocities[i3 + 2] = (Math.random() - 0.5) * Math.PI * 2; // z 軸相位偏移

    // 🎨 為每個粒子設定隨機顏色（色相 ±30 度）
    const hueOffset = (Math.random() - 0.5) * (30 / 180); // ±30度轉換為 ±30/360 的比例
    const particleHue = (hsl.h + hueOffset + 1) % 1; // 確保色相在 0-1 範圍內
    const particleColor = new THREE.Color().setHSL(particleHue, hsl.s, hsl.l);

    colors[i3] = particleColor.r;
    colors[i3 + 1] = particleColor.g;
    colors[i3 + 2] = particleColor.b;
  }

  // 將位置數據設為 geometry 的屬性
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute(
    "originalPosition",
    new THREE.BufferAttribute(originalPositions, 3)
  ); // 🔥 新增原始位置屬性
  geometry.setAttribute("velocity", new THREE.BufferAttribute(velocities, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3)); // 🎨 新增顏色屬性

  // 創建粒子材質
  const material = new THREE.PointsMaterial({
    size: particleSize, // 粒子大小
    vertexColors: true, // 🎨 啟用頂點顏色（每個粒子可以有不同顏色）
    transparent: true, // 啟用透明度
    opacity: 0.6, // 不透明度 (0-1)
    blending: THREE.AdditiveBlending, // 加法混合模式（粒子重疊會更亮）
    depthWrite: false, // 不寫入深度緩衝（避免遮擋問題）
    sizeAttenuation: true, // 粒子大小隨距離衰減
  });

  // 創建粒子系統
  const particles = new THREE.Points(geometry, material);

  return particles;
}

// ==================== 粒子動畫更新函數 ====================
/**
 * 更新粒子位置，創造旋轉和波動效果
 *
 * ✨ 新版本：粒子在原位置附近漂浮，不會擴散
 *
 * @param {THREE.Points} particles - 粒子系統物件
 * @param {number} delta - 時間增量
 * @param {number} time - 經過的總時間
 * @param {number} rotationSpeed - 整體旋轉速度（預設：0.0）
 * @param {number} waveAmplitude - 波動振幅（預設：0.0，建議 0.1-0.5）
 * @param {number} waveFrequency - 波動頻率（預設：0.0，建議 1.0-3.0）
 */
export function updateParticles(
  particles,
  delta,
  time,
  rotationSpeed = 0.0,
  waveAmplitude = 0.0,
  waveFrequency = 0.0
) {
  // ========== 整體旋轉粒子場 ==========
  particles.rotation.y += rotationSpeed * delta;

  // 取得屬性數組
  const positions = particles.geometry.attributes.position.array;
  const originalPositions =
    particles.geometry.attributes.originalPosition.array;
  const velocities = particles.geometry.attributes.velocity.array;

  // ========== 更新每個粒子的位置 ==========
  // 🔥 關鍵改變：以原始位置為基礎，添加偏移量，而不是累加
  for (let i = 0; i < positions.length; i += 3) {
    // 取得原始位置
    const origX = originalPositions[i];
    const origY = originalPositions[i + 1];
    const origZ = originalPositions[i + 2];

    // 計算漂浮偏移（使用 sin/cos 波形產生循環往復的運動）
    // 每個粒子有不同的相位偏移（velocities），所以不會同步移動
    const floatOffsetX =
      Math.sin(time * 0.5 + velocities[i]) * 0.1 * waveAmplitude;
    const floatOffsetY =
      Math.cos(time * 0.3 + velocities[i + 1]) * 0.15 * waveAmplitude;
    const floatOffsetZ =
      Math.sin(time * 0.4 + velocities[i + 2]) * 0.1 * waveAmplitude;

    // 計算波動效果（整體波浪式起伏）
    const wave = Math.sin(time * waveFrequency + origX) * waveAmplitude * 0.3;

    // 🔥 設定新位置 = 原始位置 + 偏移量（不是累加！）
    positions[i] = origX + floatOffsetX;
    positions[i + 1] = origY + floatOffsetY + wave;
    positions[i + 2] = origZ + floatOffsetZ;
  }

  // 標記需要更新
  particles.geometry.attributes.position.needsUpdate = true;
}
