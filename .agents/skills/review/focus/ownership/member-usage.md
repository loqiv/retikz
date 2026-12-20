# 成员引用与公开 API 收敛

单包或局部审查默认不执行；**全域审查**（[全部 packages](../../scope/all-packages.md)）与 **RC 发布前检查**（[rc 流程](../../../flow/version/rc.md)、[发布准备](../../../flow/publish/preparation.md)）将其纳入默认检查计划。执行前仍须取得用户对统计范围和 LLM 审阅粒度的明确确认；不接入自动 CI 或自动发布脚本。

```bash
pnpm review:members --package @retikz/core --output notes/reports/core-member-usage.json
pnpm review:members --package packages/kernel/core --output notes/reports/core-member-usage.json
pnpm review:members --all --output notes/reports/all-member-usage.json
```

- `--package` 与 `--all` 必须二选一；单包只筛选报告成员，仍扫描全部包及生产 app 的 TypeScript 源码作为消费者。无 `--output` 时输出 JSON；报告留在 ignored `notes/reports/`
- 公开面以 `package.json` 的显式 `exports` 为准，根入口与子入口同等审阅；没有根映射的合法子路径包不要求 `src/index.ts`。先核对 `publicEntries`、`missingEntries` 与 `unclassifiedExports`，通配符、条件分支差异和非源码目标须补查，不按目录存在推断公开 API
- 查看 `scannedFiles`、`unresolvedModules`、语法诊断和局限后再读统计。排除 tests、evals、benchmarks、docs 及对应测试文件；类型引用计入有效引用，声明不计，import / 转导出与自引用单列
- 对 `publicExports` 中每个根入口或子入口导出，按 `subpath` 分组，由 LLM 阅读声明、公共签名和消费链，判断是否直接服务包使命、是否值得向用户公开；仓内零引用不是删除依据。同一符号可从多个入口公开，导出的对象、类、类型所暴露成员仍需人工补查
- 对内部成员，以有效引用位置核实真实消费者；零引用只作为候选。细读动态访问、回调注册、结构类型隐式使用、对象展开及循环互引，不能将静态引用次数等同于运行可达性
- 收敛或删除零静态引用的公开导出 / `*Schema` 前，须额外核对各包 `skills/*/manifest.json`（如 CLI 运行期 `module[component.schema]` 动态映射）以及被脚本排除的 `apps/docs/{src,scripts}`（含 `api-reference` / `schema-reference` 契约、`reachableSchemas`、`generated.*.mdx` 中的类型定义片段及受影响文档的 `check:static` 源码链接），并在收尾通过声明构建与 `test:publish-artifacts` 验证 `.d.ts` 闭环
- 报告分别列出公开 API 保留 / 收敛建议、内部冗余候选、收敛后需同步调整分级 JSDoc 的符号清单、证据及未覆盖范围；未解析模块或特殊包配置影响的成员不得标为“确定无引用”。删除、改导出、按[注释与 JSDoc](../../../standard/organization/declarations.md#注释与-jsdoc)同步收口降级符号的 JSDoc 与后续实现另按任务规模确认，不由脚本自动修改
