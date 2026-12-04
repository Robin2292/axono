import type { Page } from "@playwright/test";

import { CAR_PORT, NOVA_PORT } from "./ports";

export const NOVA = `http://127.0.0.1:${NOVA_PORT}/`;
export const CAR = `http://127.0.0.1:${CAR_PORT}/`;
export const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
/** 地址里的状态 */
export const route = async (page: Page) => JSON.parse(decodeURIComponent(new URL(page.url()).hash.slice(1)));
