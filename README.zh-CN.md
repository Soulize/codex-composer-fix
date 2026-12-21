<div align="center">

# Codex Composer Fix

**使用独立 API 时，修复 ChatGPT 订阅额度耗尽导致的 Codex Desktop 输入框误锁。**

[![最新版本](https://img.shields.io/github/v/release/Soulize/codex-composer-fix)](https://github.com/Soulize/codex-composer-fix/releases/latest)
[![运行环境](https://img.shields.io/badge/runtime-Codex%20Script%20Loader-111827)](https://github.com/JHees/codex-script-loader)
[![运行模式](https://img.shields.io/badge/mode-renderer--only-7c3aed)](#工作原理)

[English](README.md) · **简体中文**

</div>

如果你在 Codex Desktop 中使用单独计费的自定义 API，可能遇到这样的情况：API 仍有可用额度，ChatGPT 订阅额度却已用尽，桌面端随之禁用了输入框。本插件通过 [Codex Script Loader](https://github.com/JHees/codex-script-loader) 在桌面端处理这一问题。

**仅在使用自定义 Provider 时启用。** 插件对整个渲染页面生效，不自动识别当前 Provider，可能隐藏真实的额度和消费上限提示。切回 ChatGPT 前请停用插件。服务端仍按各自的额度和计费规则处理请求。

## 安装

1. 通过 Codex Script Loader 启动 Codex Desktop。
2. 进入 **设置 → Script-Loader → 设置 → 从 GitHub 安装**，粘贴仓库地址。

   ```text
   https://github.com/Soulize/codex-composer-fix
   ```

3. 查看权限，安装并启用插件。已安装旧版 **Codex Custom Provider Composer Fix** 的用户可直接确认覆盖。

也可以从[最新发布页](https://github.com/Soulize/codex-composer-fix/releases/latest)下载 **codex-composer-fix-X.Y.Z.zip**，在 Loader 中选择本地 ZIP 安装。下载时请选择带版本号的插件包，跳过 GitHub 自动生成的 Source code 压缩包。

Loader 支持检查新版本，可按需开启自动更新。插件沿用原 ID `local.codex-custom-provider-composer-fix`，升级后保留原有设置。

## 工作原理

页面加载时，插件接入 `JSON.parse` 和 `Response.prototype.json`，处理 HTTP 查询返回的根对象，以及实时推送和重连补发中的 Electron 额度快照。当匹配对象的 `allowed` 为 `false` 时，插件将页面读取的状态设为可用，清除额度耗尽标记、升级提示和本地消费上限标记。

请求路由与认证仍由 Codex 管理。插件在渲染进程中运行，无需单独启动脚本。匹配规则依赖 Codex Desktop 的响应格式。

如果启用时输入框已经锁定，可等待下一次额度刷新，或通过 Loader 重启 Codex。停用时插件会恢复仍由它接管的解析函数。重新加载页面可清除先前修改的内存状态。

## 诊断日志

日志**默认关闭**。需要排查时，进入 **设置 → Script-Loader → Quota diagnostics**，勾选 **Enable diagnostic logging**。开关即时生效，重启后保留选择。

| 按钮 | 功能 |
| --- | --- |
| Refresh | 刷新事件列表 |
| Mark quota popup / Mark recovered | 标记弹窗出现或输入框恢复的时间 |
| Copy JSONL | 复制当前日志 |
| Clear | 清除已保存的历史记录 |

本地最多保留最近 480 条事件，包括选定的额度字段、时间、对象路径及筛选后的脚本位置。开启期间，诊断信息也会输出到控制台和 Loader 日志。关闭后停止采集，历史记录可手动清除。

## 权限

| 权限 | 用途 |
| --- | --- |
| `dom` | 展示诊断界面，开启日志时监听窗口消息 |
| `local-storage` | 保存日志开关及近期记录 |
| `settings` | 注册诊断设置页 |

## 致谢

实现参考了 [doer.ee 的文章](https://doer.ee/blog/ai/codex-desktop-locked-after-chatgpt-quota-with-a-custom-provider)和 [Codex Script Loader 插件规范](https://github.com/JHees/codex-script-loader/blob/main/docs/PLUGIN_SPEC.md)。本项目由社区独立维护，署名与使用条款见 [NOTICE](NOTICE.md) 和 [LICENSE](LICENSE)。

## 社区支持

感谢 [LINUX DO 社区](https://linux.do) 对开源分享的支持。
