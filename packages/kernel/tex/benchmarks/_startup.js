// 每个样本独占模块缓存和 MathJax 全局 handler 列表。原生 ESM 加载、进程启动与验算均不计时。
const { createMathJaxEngine } = await import('@retikz/tex');
if (process.argv[2] === 'warm') await createMathJaxEngine();
const start = performance.now();
const engine = await createMathJaxEngine();
const elapsed = performance.now() - start;
const svg = engine.convert('x', { display: false });
if (!svg.includes('<path') || svg.includes('data-mml-node="merror"')) throw new Error('MathJax 未生成有效字形');
process.stdout.write(String(elapsed));
