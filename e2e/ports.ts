// 端到端测试用的端口；被占用时用 AXONO_E2E_PORT=<n> 换一组（n 和 n+1）
const base = Number(process.env.AXONO_E2E_PORT ?? 4191);
export const NOVA_PORT = base;
export const CAR_PORT = base + 1;
