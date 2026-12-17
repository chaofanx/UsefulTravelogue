# 好用旅记

[English](README.md) | 简体中文

![好用旅记封面横幅](./docs/images/hero.jpg)

好用旅记是一个多人旅行记账微信小程序，基于 [TDesign MiniProgram](https://tdesign.tencent.com/miniprogram) 组件库和 Skyline 渲染引擎开发。

## 相关仓库

- **小程序前端：** https://github.com/chaofanx/UsefulTravelogue
- **后端 API 服务：** https://github.com/chaofanx/UsefulTravelogueServer

## 功能

![好用旅记多人旅行记账场景示意](./docs/images/overview.jpg)

![好用旅记小程序端核心页面示意](./docs/images/miniapp.jpg)

- 多人协作记账（创建/管理旅行账本、邀请或加入成员、成员备注别名）
- 旅行账单管理（收入/支出、分类统计、多币种及人民币折算、环形图表）
- 行程管理（行程日期受账本旅行日期范围约束）
- 分账与结算（smart / traditional 两种模式、结算记录）
- 账本级权限校验与 Excel 导出（后端）
- 个人中心与意见反馈

## 开始

1. 克隆项目并安装依赖：
   ```bash
   git clone https://github.com/chaofanx/UsefulTravelogue.git
   cd UsefulTravelogue
   npm install
   ```

2. 配置环境：
   ```bash
   cp utils/env.example.js utils/env.js
   ```
   编辑 `utils/env.js`，将 `BASE_URL` 设置为后端 API 地址（需包含 `/api/v1` 前缀）。

3. 配置小程序项目：
   ```bash
   cp project.config.tpl.json project.config.json
   ```
   编辑 `project.config.json`，填入你的微信小程序 `appid`。

4. 构建 npm：
   - 在微信开发者工具中点击 **工具 -> 构建 npm**

5. 在微信开发者工具中打开项目，选择 Skyline 渲染模式运行。

## 项目结构

```
├── app.js / app.json / app.wxss   # 小程序入口与全局样式
├── pages/                         # 页面（首页、账本、账本详情、成员列表、个人中心、反馈、ticket）
├── components/                    # 公共组件（ring-chart、book-card、nav-bar、app-icon 等）
├── behaviors/                     # 公共 behaviors
├── utils/                         # API 封装、全局缓存、环境配置与工具函数
├── assets/                        # 静态资源
└── scripts/check-api-contract.mjs # 前后端 OpenAPI 契约检查脚本
```

## 技术栈

- 微信小程序 + Skyline 渲染引擎
- [TDesign MiniProgram](https://tdesign.tencent.com/miniprogram) 组件库
- 自定义 Canvas 环形图表组件

## License

MIT
