import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GlitchPass } from "three/addons/postprocessing/GlitchPass.js";

// ==================== Glitch 效果設置 ====================
/**
 * Glitch 控制參數
 */
export const glitchSettings = {
  enabled: false, // 是否啟用 glitch
  duration: 0, // 當前 glitch 持續時間（注意：這會被 maxDuration 覆蓋）
  maxDuration: 0.3, // glitch 效果持續時間（秒）
  cooldown: 0, // 冷卻時間計數器
  cooldownTime: 0.3, // 冷卻時間（秒）- 避免過度頻繁觸發
};

// ==================== 後期處理管線 ====================
let composer = null;
let glitchPass = null;

/**
 * 初始化後期處理效果管線
 * @param {THREE.WebGLRenderer} renderer - Three.js 渲染器
 * @param {THREE.Scene} scene - Three.js 場景
 * @param {THREE.Camera} camera - Three.js 攝影機
 * @returns {EffectComposer} - 後期處理 composer 物件
 */
export function setupPostProcessing(renderer, scene, camera) {
  // 創建 EffectComposer（後期處理管線）
  composer = new EffectComposer(renderer);

  // 添加基本渲染通道（必須）
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // 添加 Glitch 效果通道
  glitchPass = new GlitchPass();
  glitchPass.enabled = false; // 預設關閉，只在碰撞時啟用
  composer.addPass(glitchPass);

  return composer;
}

/**
 * 取得 composer 實例（用於渲染和調整大小）
 * @returns {EffectComposer|null}
 */
export function getComposer() {
  return composer;
}

/**
 * 取得 glitchPass 實例（用於 GUI 控制）
 * @returns {GlitchPass|null}
 */
export function getGlitchPass() {
  return glitchPass;
}

// ==================== Glitch 效果觸發函數 ====================
/**
 * 觸發 Glitch 效果
 * 只有在冷卻時間結束後才會觸發
 *
 * 🔧 重要修復：每次觸發時重新創建 GlitchPass 避免狀態累積
 */
export function triggerGlitch() {
  // 檢查是否在冷卻中
  if (glitchSettings.cooldown > 0) {
    return; // 還在冷卻，不觸發
  }

  // 🔥 移除舊的 GlitchPass 並創建新的（避免效果衰減）
  if (glitchPass && composer) {
    composer.removePass(glitchPass);
    glitchPass.dispose && glitchPass.dispose();
  }

  // 創建全新的 GlitchPass
  glitchPass = new GlitchPass();
  glitchPass.enabled = true;
  composer.addPass(glitchPass);

  // 啟用 glitch 效果
  glitchSettings.enabled = true;
  glitchSettings.duration = glitchSettings.maxDuration;
  glitchSettings.cooldown = glitchSettings.cooldownTime;

  console.log("Glitch effect triggered! (Pass recreated)");
}

/**
 * 更新 Glitch 效果狀態
 * @param {number} delta - 時間增量
 */
export function updateGlitch(delta) {
  // 更新 glitch 持續時間
  if (glitchSettings.enabled) {
    glitchSettings.duration -= delta;

    if (glitchSettings.duration <= 0) {
      // glitch 時間結束，關閉效果
      if (glitchPass) {
        glitchPass.enabled = false;
      }
      glitchSettings.enabled = false;
      glitchSettings.duration = 0;
    }
  }

  // 更新冷卻時間
  if (glitchSettings.cooldown > 0) {
    glitchSettings.cooldown -= delta;
    if (glitchSettings.cooldown < 0) {
      glitchSettings.cooldown = 0;
    }
  }
}
