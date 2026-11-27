# 开发与发布

## 源码结构

| 路径 | 用途 |
|---|---|
| `skills/review-mode/SKILL.md` | 技能入口、运行规则和版本号 |
| `skills/review-mode/references/` | 教学与批改、章末大测、课程日志、交互规则 |
| `skills/review-mode/assets/` | 题组 HTML 模板和示例数据 |
| `skills/review-mode/scripts/` | 题组渲染与章节检查点 |
| `skills/review-mode/agents/` | Codex 技能显示信息 |
| `tests/smoke.mjs` | 日志冲突、旧章补测隔离、考试载荷和浏览器交互回归 |
| `examples/fictional-course/` | 虚构课程接续案例 |

修改教学规则时，从入口和对应参考文件入手，同步更新受影响的使用说明。交互有变化时核对日常练习与考试的载荷边界。修改章节记录时验证旧记录仍能读取，以及补测旧章是否保留了当前教学停点。主线日志格式和技能版本独立管理。

## 本地验证

使用 Node.js 20 或更新版本，从仓库根目录运行：

```sh
node --test tests/smoke.mjs
```

设置环境变量 `REVIEW_MODE_TEST_BROWSER` 为 Chrome 或 Edge 可执行文件路径后再次运行。该测试会在浏览器打开本地题组，检查提交、折叠和拟交答卷。修改跨聊天行为时，还需在 Codex 的新聊天检查资料读取、保存结果与接续。测试和示例使用虚构资料。

## 打包与发布

1. 同步 `SKILL.md` 的版本号、[完整说明](复习模式-完整说明.md)及 [变更记录](../CHANGELOG.md)，再运行本地验证。
2. 将完整技能目录打包。以 PowerShell 下打包 1.1.1 为例：

   ```powershell
   Compress-Archive -LiteralPath 'skills/review-mode' -DestinationPath 'review-mode-1.1.1.zip'
   ```

3. 解压验证根目录为 `review-mode/`、包内文件与技能源码一致。课程资料、真实答卷、`.review/` 和个人交接记录留在各自课程项目。
4. 提交源码，发布与技能版本对应的 Git 标签及 GitHub Release，把安装 ZIP 作为发布附件。发布后通过下载入口取得 ZIP，并核对文件哈希。
