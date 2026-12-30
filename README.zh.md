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

## 与 TripMap 联动（可选）

需部署支持 TripMap 联动接口的新版后端。在小程序中创建或选择旅行开始、结束日期与 [TripMap](https://github.com/chaofanx/TripMap) 行程一致的账本，然后由账本创建者进入 **账本设置 → 关联 TripMap**，点击 **扫码关联** 扫描 TripMap 对应行程显示的关联二维码，核对行程名称、旅行日期及授权范围后确认，再返回 TripMap 网页完成关联并发起同步。无法扫码时可生成 10 分钟内有效的一次性授权码，复制到网页完成关联。

- 第一阶段只单向同步 TripMap 的行程地点、地址、坐标、日期、时段、具体时间与排序，不传输备注、预订、图片或财务数据（消费、预算、分账等）。
- 重复同步更新已导入行程；手工添加的行程不受影响。TripMap 移除地点时不自动删除账本行程，避免影响已关联账单。
- 在小程序返回行程页面即可刷新；导入行程标记为 TripMap，后续同步可能覆盖小程序端对这些行程的编辑。
- 创建者可在联动页撤销未使用的授权码、待完成的扫码授权或解除关系，已同步内容和账单仍保留。只扫描自己信任的 TripMap 关联二维码，切勿分享关联凭据。

本地回归测试：`node --test tests/tripmap-integration.test.mjs`（使用模拟微信运行环境和 API）。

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
