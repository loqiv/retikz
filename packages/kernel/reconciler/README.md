# @retikz/reconciler

统一执行完整与增量编译，组合 Core 原子阶段，按需保留 Weave 缓存，并协调单个输出目标的原子提交。

## Install

```bash
pnpm add @retikz/reconciler @retikz/core
```

## Usage

```ts
import type { IRScene } from '@retikz/core';
import { SceneReconciler } from '@retikz/reconciler';

const ir: IRScene = { type: 'scene', version: 1, children: [] };
const reconciler = new SceneReconciler({}, { shouldCaptureArtifacts: true });
try {
  const { scene, artifacts } = reconciler.mount(ir).compilation.result;
  console.log(scene, artifacts);
} finally {
  reconciler.dispose();
}
```

所有完整与增量编译都通过 `SceneReconciler`。一次性调用创建临时实例，取得 `mount(source).compilation` 后在 `finally` 中释放（若需无状态快捷函数 `compileToScene`，另行安装 `@retikz/vanilla`）。`artifacts` 默认省略，需在执行选项中显式开启 `shouldCaptureArtifacts: true`。`mode` 默认取 `ReconcilerMode.Full`，不保留 Weave，支持 `mount` / `replace` / `updateTarget`，拒绝批次更新和 `updateStrategy`。显式选择 `ReconcilerMode.Incremental` 才保留 Weave 并支持批次。`replace` 接收完整输入；`update` 接收 `WeaveBatch`，可修改作者基础元素，也可通过 `update` 补丁替换已有作者 `IRComposite` 的完整 `input` 与相对路径 `bindings`（省略 `bindings` 会清空该复合组件已有的运行时输入绑定；作者复合组件的直接插入或删除仍通过 `replace` 完成）。生成子树不可直接寻址。省略输出目标时不访问 DOM，Render 可通过 `ReconcilerCommitTarget` 对接。
