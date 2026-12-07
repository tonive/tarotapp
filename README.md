# Mystic Gesture Tarot · 3D 手势交互塔罗牌

纯前端 3D 手势交互塔罗牌网页应用，基于 **Three.js**（`UnrealBloomPass` 辉光 + 粒子系统）与 **Google MediaPipe HandLandmarker**（双手追踪），所有 AI 视觉推理与 3D 渲染均在本地浏览器完成，零后端依赖，支持 PC 横屏与手机竖屏，并内置无摄像头鼠标/触控降级模式。

## 核心手势
1. **洗牌 (`SHUFFLE`)**：单手攥拳（高速星尘漩涡旋转）或双手掌心相对（双掌间 8 字飞舞交错，随双掌开合缩放）。
2. **分牌 (`SPREAD`)**：单手全掌张开，22 张大阿卡纳展开为半圆形 3D 悬浮扇形牌阵。
3. **滑牌与控牌 (`SELECT_DRAG`)**：伸出食指与中指并拢左右滑牌，停顿 0.35 秒或微抬手指即可吸出目标牌隔空控牌（快滑可放回换牌）。
4. **解读 (`INTERPRET`)**：张开食指与中指比耶（✌️），冻结当前牌并 3D 翻转（随机正/逆位）、爆发星尘光爆，弹出完整 22 张大阿卡纳深度解读面板。

## 本地运行
```bash
npm install
npm run dev
```

## 部署到 GitHub Pages
仓库已内置 `.github/workflows/deploy.yml`：
1. 将代码推送到 GitHub 仓库的 `main` 分支。
2. 在仓库 **Settings → Pages → Build and deployment → Source** 中选择 **GitHub Actions**。
3. 等待 Actions 运行完成，即可通过 `https://<你的用户名>.github.io/<仓库名>/` 分享给朋友在 PC 或手机浏览器直接体验（GitHub Pages 默认提供 HTTPS，手机摄像头权限可直接生效）。
