import { system, world } from "@minecraft/server";
import { padBytes } from "./text.js";

export const dvPrefix = "esdv:";
export const dvFields = [
	["hi", 56],
	["ht", 12],
	["ci", 56],
	["ct", 12],
	["li", 56],
	["lt", 12],
	["bi", 56],
	["bt", 12],
	["oi", 56],
	["ot", 12],
	["of", 4],
	["mt", 12],
	["at", 12],
	["oc", 4],
	["ox", 4],
	["hx", 4],
	["cx", 4],
	["lx", 4],
	["bx", 4],
];

export const toastPrefix = "estt:";
export const toastFields = [
	["icon", 56],
	["l1", 64],
	["l2", 96],
	["st", 4],
	["bg", 40],
];

export function buildBlock(prefix, fields, values) {
	return prefix + fields.map(([name, width]) => padBytes(values[name] ?? "", width)).join("");
}

const queues = new Map();
const resetListeners = [];

export function sendHud(player, channel, title, options, after) {
	let queue = queues.get(player.id);
	if (!queue) queues.set(player.id, (queue = { player, items: new Map() }));
	queue.player = player;
	queue.items.set(channel, { title, options, after });
}

export function onHudReset(listener) {
	resetListeners.push(listener);
}

function flush() {
	for (const [id, queue] of queues) {
		const player = queue.player;
		if (!player?.isValid) {
			queues.delete(id);
			continue;
		}
		const [channel, item] = queue.items.entries().next().value ?? [];
		if (!channel) {
			queues.delete(id);
			continue;
		}
		queue.items.delete(channel);
		try {
			if (item.options) player.onScreenDisplay.setTitle(item.title, item.options);
			else player.onScreenDisplay.setTitle(item.title);
			item.after?.();
		} catch (e) {}
	}
}

system.runInterval(flush, 1);

function scheduleReset(player) {
	for (const delay of [20, 100]) {
		system.runTimeout(() => {
			if (!player.isValid) return;
			for (const listener of resetListeners) {
				try {
					listener(player);
				} catch (e) {
					console.warn(`[Essential++] HUD reset: ${e}`);
				}
			}
		}, delay);
	}
}

world.afterEvents.playerSpawn.subscribe(({ player }) => scheduleReset(player));
world.afterEvents.playerDimensionChange.subscribe(({ player }) => scheduleReset(player));
world.afterEvents.playerLeave.subscribe(({ playerId }) => queues.delete(playerId));
system.run(() => {
	for (const player of world.getAllPlayers()) scheduleReset(player);
});

const toasts = new Map();

const slideIn = ["a", "b", "c", ""];
const slideOut = ["c", "b", "a"];
const stepTicks = 2;
const holdTicks = 90;

export function showToast(player, toast) {
	let state = toasts.get(player.id);
	if (!state) toasts.set(player.id, (state = { player, list: [], current: undefined, frames: [], next: 0 }));
	state.player = player;
	state.list.push(toast);
}

function toastFrame(toast, step) {
	return buildBlock(toastPrefix, toastFields, { icon: toast.icon ?? "", l1: toast.title, l2: toast.text ?? "", st: step, bg: toast.background ?? "textures/cui/tile_gold" });
}

system.runInterval(() => {
	const now = system.currentTick;
	for (const [id, state] of toasts) {
		if (!state.player?.isValid) {
			toasts.delete(id);
			continue;
		}
		if (now < state.next) continue;
		if (!state.frames.length) {
			const toast = state.list.shift();
			if (!toast) {
				if (state.current) sendHud(state.player, "toast", buildBlock(toastPrefix, toastFields, {}));
				toasts.delete(id);
				continue;
			}
			state.current = toast;
			state.frames = [
				...slideIn.map((step, k) => ({ step, wait: k === slideIn.length - 1 ? holdTicks : stepTicks })),
				...slideOut.map((step) => ({ step, wait: stepTicks })),
			];
		}
		const frame = state.frames.shift();
		sendHud(state.player, "toast", toastFrame(state.current, frame.step));
		state.next = now + frame.wait;
	}
}, 1);
