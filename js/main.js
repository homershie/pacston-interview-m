import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import Stats from "three/addons/libs/stats.module.js";
import { GUI } from "three/addons/libs/lil-gui.module.min.js";
import {
  createParticleField,
  updateParticles,
  defaultParticleSettings,
} from "./particles.js";
import {
  setupPostProcessing,
  getComposer,
  triggerGlitch,
  updateGlitch,
  glitchSettings,
} from "./postProcessing.js";

const sizes = {
  width: window.innerWidth,
  height: window.innerHeight,
};

function initScene() {
  const scene = new THREE.Scene();

  // 環境光
  const ambientLight = new THREE.AmbientLight(0x7300ff, 1.0);

  // 主光源 (Key Light) - 從右前方照射
  const keyLight = new THREE.DirectionalLight(0x8d8dff, 1.0);
  keyLight.position.set(7, 0, 5);
  keyLight.target.position.set(0, 2, 0);

  // 輔助光 (Fill Light) - 紅藍互補色從兩側照射
  const assistLight1 = new THREE.DirectionalLight(0xff6b6b, 10.0);
  assistLight1.position.set(-5, 1, -5);
  const assistLight2 = new THREE.DirectionalLight(0x0d86ff, 10.0);
  assistLight2.position.set(5, 1, -5);

  // 輪廓光 (Rim Light) - 從後上下方照射強化輪廓
  const rimLight = new THREE.DirectionalLight(0xd46cff, 20.0);
  rimLight.position.set(0, 5, -5);
  const rimLight2 = new THREE.DirectionalLight(0xd46cff, 20.0);
  rimLight2.position.set(0, -5, -5);

  scene.add(
    ambientLight,
    keyLight,
    keyLight.target,
    assistLight1,
    assistLight2,
    rimLight,
    rimLight2
  );
  return scene;
}

function createBackdrop(targetScene, camera) {
  // 根據相機視角計算背景尺寸，確保填滿整個螢幕
  const distance = Math.abs(camera.position.z - -2);
  const vFOV = THREE.MathUtils.degToRad(camera.fov);
  const height = 2 * Math.tan(vFOV / 2) * distance;
  const width = height * camera.aspect;

  const geometry = new THREE.PlaneGeometry(width, height);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      colorCenter: { value: new THREE.Color("#0F0F60") },
      colorEdge: { value: new THREE.Color("#00000F") },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 colorCenter;
      uniform vec3 colorEdge;
      void main() {
        float dist = distance(vUv, vec2(0.5));
        vec3 color = mix(colorCenter, colorEdge, smoothstep(0.0, 0.5, dist));
        gl_FragColor = vec4(color, 1.0);
      }
    `,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(geometry, material);
  plane.position.z = -2;
  plane.renderOrder = -1;
  targetScene.add(plane);

  return plane;
}

function createAccentLight() {
  const light = new THREE.PointLight(0xff6b6b, 5.0, 20, 1);
  light.position.set(-2, 2, 1);
  return light;
}

function initCamera() {
  const camera = new THREE.PerspectiveCamera(
    45,
    sizes.width / sizes.height,
    0.1,
    1000
  );
  camera.position.z = 20;
  return camera;
}

function initRenderer() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(sizes.width, sizes.height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  document.body.appendChild(renderer.domElement);
  return renderer;
}

function initStats() {
  const stats = new Stats();
  stats.showPanel(0);
  stats.dom.style.position = "absolute";
  stats.dom.style.top = "16px";
  stats.dom.style.right = "16px";
  stats.dom.style.left = "auto";
  document.body.appendChild(stats.dom);
  return stats;
}

console.log("Three.js version:", THREE.REVISION);

const scene = initScene();
const accentLight = createAccentLight();
scene.add(accentLight);

const camera = initCamera();
const renderer = initRenderer();
const stats = initStats();

// ==================== 創建粒子系統 ====================
const particleSettings = { ...defaultParticleSettings };

let particleField = createParticleField(
  particleSettings.count,
  particleSettings.radius,
  particleSettings.size,
  particleSettings.color
);
scene.add(particleField);

// ==================== 粒子旋轉速度控制 ====================
/**
 * 粒子旋轉速度控制參數
 * 與模型旋轉速度同步，實現懸停時同時加速效果
 */
const particleRotationControl = {
  baseSpeed: particleSettings.rotationSpeed, // 基礎旋轉速度（與預設值同步）
  hoverSpeed: particleSettings.rotationSpeed * 8, // 懸停時的旋轉速度（提升 8 倍）
  currentSpeed: particleSettings.rotationSpeed, // 當前實際旋轉速度
  targetSpeed: particleSettings.rotationSpeed, // 目標旋轉速度
  transitionRate: 3.0, // 速度漸變速率（與模型同步）
};

// ==================== 後期處理設置 ====================
const composer = setupPostProcessing(renderer, scene, camera);

// 在 camera 初始化後創建背景
const backdrop = createBackdrop(scene, camera);

console.log("Scene, camera, and renderer initialized");
console.log("Initial sizes:", sizes.width, "x", sizes.height);
console.log("Camera aspect:", camera.aspect);

const pointer = new THREE.Vector2();
const pointerForLight = new THREE.Vector2();
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();

function handleResize() {
  sizes.width = window.innerWidth;
  sizes.height = window.innerHeight;

  camera.aspect = sizes.width / sizes.height;
  camera.updateProjectionMatrix();
  renderer.setSize(sizes.width, sizes.height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  // 更新後期處理 composer 尺寸
  composer.setSize(sizes.width, sizes.height);

  // 更新背景尺寸以適應新的螢幕比例
  if (backdrop) {
    const distance = Math.abs(camera.position.z - backdrop.position.z);
    const vFOV = THREE.MathUtils.degToRad(camera.fov);
    const height = 2 * Math.tan(vFOV / 2) * distance;
    const width = height * camera.aspect;

    backdrop.geometry.dispose(); // 釋放舊的 geometry
    backdrop.geometry = new THREE.PlaneGeometry(width, height);
  }

  console.log(
    "Resized to:",
    sizes.width,
    "x",
    sizes.height,
    "| aspect:",
    camera.aspect
  );
}

window.addEventListener("resize", handleResize);

// 初始化後立即調用一次確保尺寸正確
handleResize();

// 載入模型
const loader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath("https://www.gstatic.com/draco/v1/decoders/");
loader.setDRACOLoader(dracoLoader);

// ==================== 模型控制參數 ====================
const modelControlSettings = {
  scale: 1.0, // 模型大小
  rotationSpeed: 1.0, // 基礎旋轉速度 (rad/s)
  hoverSpeed: 5.0, // 懸停旋轉速度 (rad/s)
  transitionRate: 3.0, // 漸變速率（平滑過渡係數）
};

let logoMesh;
let hoverDetectionMesh; // 用於檢測滑鼠懸停的不可見碰撞盒
let currentRotationSpeed = modelControlSettings.rotationSpeed;
let targetRotationSpeed = modelControlSettings.rotationSpeed;
let pointerInsideCanvas = false;

// HDRI 環境控制參數
const hdriSettings = {
  intensity: 0.2,
  blur: 0,
  tintColor: "#7300ff",
  tintStrength: 0.65,
};

// 創建 HDRI 環境貼圖
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();

const rgbeLoader = new RGBELoader();

// 載入 HDRI 環境貼圖
rgbeLoader.load(
  "./moon_lab_4k.hdr",
  (texture) => {
    const envMap = pmremGenerator.fromEquirectangular(texture).texture;
    scene.environment = envMap; // 設定場景環境光
    // scene.background = envMap; // 如果想要 HDR 背景可以取消註解

    texture.dispose();
    console.log("HDRI environment map loaded successfully");

    // 載入模型
    loadModel(envMap);
  },
  undefined,
  (error) => {
    console.error("HDRI load failed:", error);
    // 如果 HDR 載入失敗，使用簡單環境
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x1a1a2e);
    const envMap = pmremGenerator.fromScene(envScene).texture;
    loadModel(envMap);
  }
);

function loadModel(envMap) {
  loader.load(
    "./m-model.glb",
    (gltf) => {
      logoMesh = gltf.scene;

      // 遍歷模型設定銀色金屬材質
      logoMesh.traverse((child) => {
        if (child.isMesh) {
          if (child.material) {
            // 銀色金屬質感設定
            child.material.color.set(0xffffff); // 白色基底
            child.material.metalness = 0.95; // 高金屬度
            child.material.roughness = 0.1; // 非常光滑
            child.material.envMap = envMap; // 環境反射
            child.material.envMapIntensity = hdriSettings.intensity; // 使用設定的強度
            child.material.needsUpdate = true;
          }
        }
      });

      // 設置模型初始大小
      logoMesh.scale.setScalar(modelControlSettings.scale);

      scene.add(logoMesh);

      // 創建不可見的碰撞盒，擴大懸停檢測範圍
      const box = new THREE.Box3().setFromObject(logoMesh);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());

      // 創建一個比實際模型大 1.5 倍的球體作為碰撞盒
      const expandedRadius = Math.max(size.x, size.y, size.z) * 0.75;
      const hoverGeometry = new THREE.SphereGeometry(expandedRadius, 16, 16);
      const hoverMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0, // 完全透明
        visible: false, // 不渲染
      });
      hoverDetectionMesh = new THREE.Mesh(hoverGeometry, hoverMaterial);
      hoverDetectionMesh.position.copy(center);
      scene.add(hoverDetectionMesh);

      console.log("Model loaded successfully with metallic material");
      console.log("Hover detection radius:", expandedRadius);
      dracoLoader.dispose();

      // 模型載入完成後，初始化 GUI
      initGUI();
    },
    (progress) => {
      console.log(
        "Loading progress:",
        ((progress.loaded / progress.total) * 100).toFixed(2) + "%"
      );
    },
    (error) => {
      console.error("GLTF load failed:", error);
    }
  );
}

// 更新 HDRI 環境設定
function updateHDRISettings() {
  if (!logoMesh) return;

  // 更新所有材質的環境強度和色調
  logoMesh.traverse((child) => {
    if (child.isMesh && child.material) {
      // 更新環境貼圖強度
      child.material.envMapIntensity = hdriSettings.intensity;

      // 色調疊加：調整材質基礎顏色
      const tintColor = new THREE.Color(hdriSettings.tintColor);
      const baseColor = new THREE.Color(0xffffff);
      child.material.color.lerpColors(
        baseColor,
        tintColor,
        hdriSettings.tintStrength
      );

      child.material.needsUpdate = true;
    }
  });

  // 模糊度處理：調整材質粗糙度來模擬環境貼圖模糊
  if (hdriSettings.blur > 0) {
    logoMesh.traverse((child) => {
      if (child.isMesh && child.material) {
        // 保存原始粗糙度（如果還沒保存）
        if (child.material.userData.originalRoughness === undefined) {
          child.material.userData.originalRoughness = child.material.roughness;
        }
        // 根據模糊度調整粗糙度
        child.material.roughness = THREE.MathUtils.lerp(
          child.material.userData.originalRoughness,
          1.0,
          hdriSettings.blur
        );
        child.material.needsUpdate = true;
      }
    });
  } else if (logoMesh) {
    // 恢復原始粗糙度
    logoMesh.traverse((child) => {
      if (
        child.isMesh &&
        child.material &&
        child.material.userData.originalRoughness !== undefined
      ) {
        child.material.roughness = child.material.userData.originalRoughness;
        child.material.needsUpdate = true;
      }
    });
  }
}

// 初始化 GUI 控制面板
function initGUI() {
  const gui = new GUI();
  gui.title("場景特效控制");

  // ==================== HDRI 環境設定 ====================
  const hdriFolder = gui.addFolder("環境貼圖設定");

  // Intensity 控制
  hdriFolder
    .add(hdriSettings, "intensity", 0, 3, 0.01)
    .name("強度 (Intensity)")
    .onChange(updateHDRISettings);

  // Blur 控制
  hdriFolder
    .add(hdriSettings, "blur", 0, 1, 0.01)
    .name("模糊 (Blur)")
    .onChange(updateHDRISettings);

  // Color Tint 控制
  hdriFolder
    .addColor(hdriSettings, "tintColor")
    .name("色調顏色 (Tint Color)")
    .onChange(updateHDRISettings);

  hdriFolder
    .add(hdriSettings, "tintStrength", 0, 1, 0.01)
    .name("色調強度 (Tint Strength)")
    .onChange(updateHDRISettings);

  hdriFolder.close();

  // ==================== 模型控制設定 ====================
  const modelFolder = gui.addFolder("模型控制");

  modelFolder
    .add(modelControlSettings, "scale", 0.1, 3, 0.1)
    .name("模型大小 (Scale)")
    .onChange(() => {
      if (logoMesh) {
        logoMesh.scale.setScalar(modelControlSettings.scale);
        // 更新碰撞盒大小
        if (hoverDetectionMesh) {
          const box = new THREE.Box3().setFromObject(logoMesh);
          const size = box.getSize(new THREE.Vector3());
          const expandedRadius = Math.max(size.x, size.y, size.z) * 0.75;
          hoverDetectionMesh.geometry.dispose();
          hoverDetectionMesh.geometry = new THREE.SphereGeometry(
            expandedRadius,
            16,
            16
          );
        }
      }
    });

  modelFolder
    .add(modelControlSettings, "rotationSpeed", 0, 5, 0.1)
    .name("旋轉速度 (Rotation Speed)")
    .onChange(() => {
      // 當基礎旋轉速度改變時，若當前不在懸停狀態則更新目標速度
      if (!isHovering) {
        targetRotationSpeed = modelControlSettings.rotationSpeed;
      }
    });

  modelFolder
    .add(modelControlSettings, "hoverSpeed", 0, 15, 0.5)
    .name("懸停速度 (Hover Speed)");

  modelFolder
    .add(modelControlSettings, "transitionRate", 0.1, 10, 0.1)
    .name("漸變速率 (Transition Rate)");

  modelFolder.close();

  // ==================== 粒子系統設定 ====================
  const particleFolder = gui.addFolder("粒子場設定");

  particleFolder
    .add(particleRotationControl, "baseSpeed", 0, 1, 0.01)
    .name("基礎旋轉速度 (Base Speed)")
    .onChange(() => {
      // 同步更新 particleSettings
      particleSettings.rotationSpeed = particleRotationControl.baseSpeed;
      // 若當前不在懸停狀態，更新目標速度
      if (!isHovering) {
        particleRotationControl.targetSpeed = particleRotationControl.baseSpeed;
      }
    });

  particleFolder
    .add(particleRotationControl, "hoverSpeed", 0, 3, 0.1)
    .name("懸停旋轉速度 (Hover Speed)");

  particleFolder
    .add(particleRotationControl, "transitionRate", 0.1, 10, 0.1)
    .name("旋轉漸變速率 (Transition Rate)");

  particleFolder
    .add(particleSettings, "waveAmplitude", 0, 2, 0.1)
    .name("波動振幅 (Wave Amplitude)");

  particleFolder
    .add(particleSettings, "waveFrequency", 0, 5, 0.1)
    .name("波動頻率 (Wave Frequency)");

  particleFolder
    .addColor(particleSettings, "color")
    .name("粒子顏色 (Color)")
    .onChange(() => {
      // 更新粒子顏色
      particleField.material.color.set(particleSettings.color);
    });

  particleFolder
    .add(particleSettings, "size", 0.01, 0.2, 0.01)
    .name("粒子大小 (Size)")
    .onChange(() => {
      // 更新粒子大小
      particleField.material.size = particleSettings.size;
    });

  particleFolder.close();

  // ==================== Glitch 效果設定 ====================
  const glitchFolder = gui.addFolder("Glitch 效果設定");

  glitchFolder
    .add(glitchSettings, "maxDuration", 0.3, 3, 0.1)
    .name("效果持續時間 (秒)")
    .onChange(() => {
      console.log(
        "Glitch duration set to:",
        glitchSettings.maxDuration,
        "seconds"
      );
    });

  glitchFolder
    .add(glitchSettings, "cooldownTime", 0, 2, 0.1)
    .name("冷卻時間 (秒)")
    .onChange(() => {
      console.log(
        "Cooldown time set to:",
        glitchSettings.cooldownTime,
        "seconds"
      );
    });

  // 添加測試按鈕
  const testGlitchButton = {
    trigger: function () {
      triggerGlitch();
    },
  };
  glitchFolder.add(testGlitchButton, "trigger").name("🔧手動觸發測試");

  glitchFolder.close();

  console.log("GUI initialized");

  // 初始化時立即套用設定
  updateHDRISettings();
}

function updatePointer(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  pointerForLight.x = THREE.MathUtils.clamp(pointer.x, -1, 1);
  pointerForLight.y = THREE.MathUtils.clamp(pointer.y, -1, 1);
}

renderer.domElement.addEventListener("pointerenter", (event) => {
  pointerInsideCanvas = true;
  updatePointer(event);
});
renderer.domElement.addEventListener("pointerleave", () => {
  pointerInsideCanvas = false;
  targetRotationSpeed = modelControlSettings.rotationSpeed;
  pointer.set(2, 2);
  pointerForLight.set(0, 0);
});
renderer.domElement.addEventListener("pointermove", updatePointer);

// ==================== 動畫循環 ====================
let isHovering = false; // 追蹤當前是否懸停在模型上

function animate() {
  stats.begin();
  const delta = clock.getDelta();
  const time = clock.getElapsedTime();

  // ========== 模型旋轉與碰撞檢測 ==========
  if (logoMesh) {
    if (pointerInsideCanvas) {
      raycaster.setFromCamera(pointer, camera);
      // 使用不可見的碰撞盒來檢測，而不是直接檢測模型
      const intersects = hoverDetectionMesh
        ? raycaster.intersectObject(hoverDetectionMesh, false)
        : raycaster.intersectObject(logoMesh, true);

      // 根據是否碰撞來改變游標狀態和旋轉速度
      if (intersects.length > 0) {
        // 🔥 模型加速
        targetRotationSpeed = modelControlSettings.hoverSpeed;
        // 🔥 粒子同步加速
        particleRotationControl.targetSpeed =
          particleRotationControl.hoverSpeed;
        renderer.domElement.style.cursor = "wait"; // 改成 loading 狀態

        // ========== 滑鼠進入碰撞盒時觸發 Glitch ==========
        // 只在從未懸停變為懸停時觸發（避免持續觸發）
        if (!isHovering) {
          triggerGlitch();
          isHovering = true;
        }
      } else {
        // 模型恢復基礎速度
        targetRotationSpeed = modelControlSettings.rotationSpeed;
        // 粒子同步恢復基礎速度
        particleRotationControl.targetSpeed = particleRotationControl.baseSpeed;
        renderer.domElement.style.cursor = "default"; // 恢復預設
        isHovering = false; // 重置懸停狀態
      }
    } else {
      // 滑鼠離開畫布，恢復基礎速度
      targetRotationSpeed = modelControlSettings.rotationSpeed;
      particleRotationControl.targetSpeed = particleRotationControl.baseSpeed;
      renderer.domElement.style.cursor = "default"; // 恢復預設
      isHovering = false;
    }

    // 平滑過渡旋轉速度
    const smoothFactor =
      1 - Math.exp(-modelControlSettings.transitionRate * delta);
    currentRotationSpeed = THREE.MathUtils.lerp(
      currentRotationSpeed,
      targetRotationSpeed,
      smoothFactor
    );

    logoMesh.rotation.y += currentRotationSpeed * delta;

    // 讓碰撞盒跟隨模型旋轉
    if (hoverDetectionMesh) {
      hoverDetectionMesh.rotation.y = logoMesh.rotation.y;
    }
  }

  // ========== 更新粒子旋轉速度（平滑過渡） ==========
  // 使用與模型相同的 EASE 算法實現平滑過渡
  const particleSmoothFactor =
    1 - Math.exp(-particleRotationControl.transitionRate * delta);
  particleRotationControl.currentSpeed = THREE.MathUtils.lerp(
    particleRotationControl.currentSpeed,
    particleRotationControl.targetSpeed,
    particleSmoothFactor
  );

  // ========== 更新粒子動畫 ==========
  if (particleField) {
    updateParticles(
      particleField,
      delta,
      time,
      particleRotationControl.currentSpeed, // 使用平滑過渡後的速度
      particleSettings.waveAmplitude,
      particleSettings.waveFrequency
    );
  }

  // ========== 更新 Glitch 效果 ==========
  updateGlitch(delta);

  // ========== 更新 Accent Light 位置 ==========
  const targetLightX = THREE.MathUtils.mapLinear(
    pointerForLight.x,
    -1,
    1,
    -3,
    3
  );
  const targetLightY = THREE.MathUtils.mapLinear(
    pointerForLight.y,
    -1,
    1,
    -1,
    3
  );

  accentLight.position.x = THREE.MathUtils.lerp(
    accentLight.position.x,
    targetLightX,
    0.08
  );
  accentLight.position.y = THREE.MathUtils.lerp(
    accentLight.position.y,
    targetLightY,
    0.08
  );

  // ========== 渲染場景（使用後期處理） ==========
  composer.render(); // 使用 composer 而不是 renderer.render()
  stats.end();
}

renderer.setAnimationLoop(animate);
