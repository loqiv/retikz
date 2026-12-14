---
description: 统一显式标识与自动生成标识冲突时的确定性数字后缀，调用方拥有占用范围及登记时机
keywords: Foundation、resolveUniqueId、ID、冲突避让、Layout、Tree、Chart
---

# ADR-099：统一自动标识的冲突避让

- 状态：Accepted
- 决策日期：2026-12-13
- 关联：[Foundation 基础契约](./023-foundation-package.md)

## 背景与目标

布局项、树节点和图表标记都可能需要在已有标识中选取一个未占用的字符串。三者的命名范围不同，但重复追加不同领域后缀并不表达领域语义。统一冲突规则，让调用方保留原有命名方式和显式标识优先级。

## 决策：只解析候选值，不分配或登记身份

`@retikz/foundation` 根入口新增以下纯函数：

```ts
export declare const resolveUniqueId: (baseId: string, occupied: ReadonlySet<string>) => string;
```

两个参数均必填。按字符串精确匹配；未占用时原样返回 `baseId`，否则返回首个未占用的 `baseId:n`，其中 `n` 是从 1 开始的十进制正整数。基础字符串整体保留，不解析已有后缀，不裁剪空白，也不校验领域格式。对合法输入，冲突不是错误。

唯一性只相对于本次传入的集合。函数不修改集合，也不保留调用历史；需要预留结果时由调用方登记。现有 `createIdAllocator` 仍按实例分配递增序号，不承担避让职责。

## 可观察行为

- Layout 保持 `item:<索引>` 及数字后缀；同一容器内仍优先保留全部显式键。
- Standard Tree 保持 `tree-node-<序号>`；冲突时改用 `:1`、`:2` 等，不再重复追加 `-`。匿名节点仍在局部命名空间内连接。
- Chart 只为被请求识别的匿名标记生成 `__chart.mark.<索引>`，冲突时改用相同数字后缀，不再重复追加 `.point`。保留扩展标记和已确定的标识。

不改写显式标识，不修复显式重复声明，不改变各领域已有诊断。旧的冲突拼写不保留别名。无新增 IR 字段或适配层语法，React 和 Vanilla 共用各领域编译结果。
