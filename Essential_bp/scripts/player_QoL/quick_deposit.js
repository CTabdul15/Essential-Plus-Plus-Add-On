import { CommandPermissionLevel, ItemLockMode, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";
import { canAccessBlock } from "../multiplayer/chest_lock.js";

const storageParts = ["chest", "barrel", "shulker_box"];
const isStorage = (block) => Boolean(block) && block.typeId !== "minecraft:ender_chest" && storageParts.some((part) => block.typeId.includes(part));

function containerOf(block, player) {
	if (!isStorage(block) || (player && !canAccessBlock(player, block))) return undefined;
	try {
		return block.getComponent("inventory")?.container;
	} catch (e) {
		return undefined;
	}
}

function insertInto(container, item) {
	let rest = item;
	for (let k = 0; k < container.size && rest; k++) {
		const slotItem = container.getItem(k);
		if (!slotItem || slotItem.amount >= slotItem.maxAmount || !slotItem.isStackableWith(rest)) continue;
		const move = Math.min(slotItem.maxAmount - slotItem.amount, rest.amount);
		slotItem.amount += move;
		container.setItem(k, slotItem);
		if (move >= rest.amount) rest = undefined;
		else rest.amount -= move;
	}
	for (let k = 0; k < container.size && rest; k++) {
		if (container.getItem(k)) continue;
		container.setItem(k, rest);
		rest = undefined;
	}
	return rest;
}

class QuickDepositModule extends Module {
	constructor() {
		super(
			"Quick Deposit",
			"Puts your items into nearby chests that already have the same items.",
			"Sneak and use a chest, barrel or shulker box with an empty hand (or use /es:deposit) to move every item from your inventory into nearby storage that already holds that item.",
			false,
			"textures/blocks/chest_front",
		);
		this.settings = {
			radius: {
				type: "slider",
				label: "Radius (blocks)",
				min: 1,
				max: 12,
				step: 1,
				tooltip: "How far around you chests are filled.",
			},
			includeHotbar: {
				type: "toggle",
				label: "Include Hotbar",
				tooltip: "Also deposits the items in your hotbar.",
			},
			depositAll: {
				type: "toggle",
				label: "Deposit Everything",
				tooltip: "Items that no nearby chest has yet go into the closest chest with free space.",
			},
		};
		this.isEnabled = true;
		this.radius = 6;
		this.includeHotbar = false;
		this.depositAll = false;
		this.interactPriority = 90;
		this.busy = new Set();
	}

	onPlayerInteract(event) {
		const { player, block, itemStack } = event;
		if (event.cancel) return;
		if (!player.isSneaking || itemStack || !isStorage(block)) return;
		event.cancel = true;
		system.run(() => this.deposit(player));
	}

	deposit(player) {
		if (this.busy.has(player.id)) return;
		this.busy.add(player.id);
		const module = this;
		system.runJob(
			(function* () {
				try {
					const containers = [];
					yield* module.findContainers(player, containers);
					if (player.isValid) module.moveItems(player, containers);
				} catch (e) {
					console.warn(`[Quick Deposit] ${e}`);
				} finally {
					module.busy.delete(player.id);
				}
			})(),
		);
	}

	*findContainers(player, containers) {
		const dimension = player.dimension;
		const center = { x: Math.floor(player.location.x), y: Math.floor(player.location.y), z: Math.floor(player.location.z) };
		const radius = this.radius;
		for (let dx = -radius; dx <= radius; dx++) {
			for (let dz = -radius; dz <= radius; dz++) {
				for (let dy = -radius; dy <= radius; dy++) {
					let block;
					try {
						block = dimension.getBlock({ x: center.x + dx, y: center.y + dy, z: center.z + dz });
					} catch (e) {
						continue;
					}
					const container = containerOf(block, player);
					if (container) containers.push({ container, distance: dx * dx + dy * dy + dz * dz });
				}
				yield;
			}
		}
		containers.sort((a, b) => a.distance - b.distance);
	}

	moveItems(player, found) {
		if (!found.length) return CTsAPI.utils.actionBar(player, "§cNo chests nearby.");
		const inventory = player.getComponent("inventory").container;
		const contents = found.map(({ container }) => {
			const types = new Set();
			for (let k = 0; k < container.size; k++) {
				const item = container.getItem(k);
				if (item) types.add(item.typeId);
			}
			return { container, types };
		});
		let moved = 0;
		const used = new Set();
		for (let slot = this.includeHotbar ? 0 : 9; slot < inventory.size; slot++) {
			const item = inventory.getItem(slot);
			if (!item || item.lockMode !== ItemLockMode.none) continue;
			const amount = item.amount;
			let rest = item.clone();
			for (const target of contents) {
				if (!target.types.has(item.typeId)) continue;
				const before = rest.amount;
				rest = insertInto(target.container, rest);
				if (!rest || rest.amount < before) used.add(target);
				if (!rest) break;
			}
			if (rest && this.depositAll) {
				for (const target of contents) {
					const before = rest.amount;
					rest = insertInto(target.container, rest);
					if (!rest || rest.amount < before) {
						used.add(target);
						target.types.add(item.typeId);
					}
					if (!rest) break;
				}
			}
			if (rest?.amount === amount) continue;
			moved += amount - (rest?.amount ?? 0);
			inventory.setItem(slot, rest);
		}
		if (!moved) return CTsAPI.utils.actionBar(player, this.depositAll ? "§7Nothing to deposit: the nearby chests are full." : "§7Nothing to deposit: no nearby chest has any of your items.");
		CTsAPI.utils.playSound(player, "random.pop", { volume: 0.7, pitch: 0.9 });
		CTsAPI.utils.actionBar(player, `§aDeposited §f${moved} §aitems into §f${used.size} §a${used.size === 1 ? "container" : "containers"}.`);
	}
}

const quickDepositModule = new QuickDepositModule();
moduleManager.registerModule(quickDepositModule);

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "es:deposit",
			description: "Puts your items into nearby chests that already have the same items.",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!quickDepositModule.isEnabled) return CTsAPI.msg.sendErrorMessage(player, "§cThe Quick Deposit module is currently disabled.");
				quickDepositModule.deposit(player);
			});
		},
	);
});
