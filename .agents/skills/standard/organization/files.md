# 文件与局部声明的归属

- 默认按语义单文件组织强相关声明，仅内容较多且职责或依赖确需分离时拆技术分类文件；拆分后 `types.ts` 放导出或 owner 内共享类型，`constants.ts` 放稳定常量与 const object enum，`utils.ts` 只放没有更窄职责的纯 helper
- 避免为单一短小函数或零散逻辑拆出过碎文件：承担独立阶段职责、公共契约、需隔离外部依赖，或受 `react(only-export-components)` 约束需拆分 Context/Hook（`.ts`）与 Provider 组件（`.tsx`）的小文件可保留；其余零散逻辑优先并入强相关的语义文件，仅无更窄归属且依赖干净的纯 helper 收拢到 `utils.ts`，不新建 `helpers.ts`，也不将无关装配或状态混入 `utils.ts`
- 仅由一个函数消费且与其流程强关联的私有 helper 放入消费者函数体内；同一消费者的多次调用和 helper 自递归不算多个消费者。具有独立算法、明确阶段职责或稳定回调身份的函数保留边界；移动时保持状态初始化、捕获值和执行时序
- 仅由一个函数使用的私有常量放在该函数内，靠近使用处
- `index.ts` barrel 只做 re-export，严禁编写运行时实现、adapter 逻辑或状态常量
- 模块内部可变注册表与缓存（如 `WeakMap`、`Map`）默认私有，仅导出受控查询或操作 helper，不直接裸导出可变容器
