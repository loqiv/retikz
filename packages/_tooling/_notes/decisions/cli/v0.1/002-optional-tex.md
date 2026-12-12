---
description: CLI 显式启用可选的 TeX 公式排版，校验与导出使用同一能力。
keywords: CLI、公式、LaTeX、MathJax、--tex
---

# 002 · 可选公式排版

- 状态：Accepted

图形作者可以在同一份 Core 文本 IR 中混排正文和公式；不使用公式的用户不应为此安装或初始化排版引擎。

`validate` 与 `render` 接受可选布尔开关 `--tex`（默认关闭）。开启时通过 `@retikz/tex` 的 MathJax 数学配置将公式转换为 Scene 字形路径，SVG 和 PNG 不另行排版。包或引擎不能初始化时返回 `TEX_UNAVAILABLE`（退出码 4）；公式无效或分隔符不配对时返回输入诊断（退出码 3），不写降级图。未开启时沿用现有 Core 告警。其他子命令不接受该选项。

`doctor` 在成功回执的 data 中增加必填布尔字段 `tex`，表示相同引擎配置能否初始化。可查询 schema 的包目录不变。公式字段仍由 Core 定义；本决策不改变同步 Node API。
