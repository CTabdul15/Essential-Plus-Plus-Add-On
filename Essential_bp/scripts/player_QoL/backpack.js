import { BlockTypes, CommandPermissionLevel, CustomCommandParamType, EquipmentSlot, GameMode, ItemStack, StructureSaveMode, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const idKey = "es:backpackId";
const ownerKey = "es:backpackOwner";
const ownerNameKey = "es:backpackOwnerName";
const usedKeyPrefix = "es:bp_used:";
const sortModeKey = "es:backpackSortMode";
const containerFamily = "es_backpack_container";
const oldStorageTypeId = "es:gravestone_entity";
const sortButtonId = "es:backpack_button_sort";
const maxedButtonId = "es:backpack_button_maxed";
const filterButtonId = "es:backpack_button_filter";
const tiers = [
	{ key: "leather", typeId: "es:backpack_leather", name: "Leather Backpack", slots: 18 },
	{ key: "copper", typeId: "es:backpack_copper", name: "Copper Backpack", slots: 27, upgrade: { typeId: "es:backpack_upgrade_copper", name: "Copper Backpack Upgrade" } },
	{ key: "iron", typeId: "es:backpack_iron", name: "Iron Backpack", slots: 36, upgrade: { typeId: "es:backpack_upgrade_iron", name: "Iron Backpack Upgrade" } },
	{ key: "gold", typeId: "es:backpack_gold", name: "Gold Backpack", slots: 45, upgrade: { typeId: "es:backpack_upgrade_gold", name: "Gold Backpack Upgrade" } },
	{ key: "diamond", typeId: "es:backpack_diamond", name: "Diamond Backpack", slots: 54, upgrade: { typeId: "es:backpack_upgrade_diamond", name: "Diamond Backpack Upgrade" } },
	{ key: "netherite", typeId: "es:backpack_netherite", name: "Netherite Backpack", slots: 66, upgrade: { typeId: "es:backpack_upgrade_netherite", name: "Netherite Backpack Upgrade" } },
];
const sortModes = [
	{ key: "name", name: "Name (A-Z)", button: "es:backpack_button_mode_name" },
	{ key: "amount", name: "Amount", button: "es:backpack_button_mode_amount" },
	{ key: "category", name: "Category", button: "es:backpack_button_mode_category" },
];
const modeButtonIds = new Set(sortModes.map((mode) => mode.button));
const buttonIds = new Set([sortButtonId, maxedButtonId, filterButtonId, ...modeButtonIds]);
const buttonCount = 5;
const tierIndex = (typeId) => tiers.findIndex((tier) => tier.typeId === typeId);
const containerTypeId = (tier) => `es:backpack_container_${tier.key}`;
const containerTitle = (tier) => `es_bp_${tier.key}`;
const nameSyncTicks = 4;
const structureName = (id) => `es_bp:${id}`;
const isBackpack = (item) => Boolean(item) && tierIndex(item.typeId) >= 0;
const isButton = (item) => Boolean(item) && buttonIds.has(item.typeId);
const spotKey = (dimension, spot) => `${dimension.id}|${spot.x},${spot.y},${spot.z}`;
const isContainer = (entity) => entity.typeId.startsWith("es:backpack_container_") || (entity.typeId === oldStorageTypeId && typeof entity.getDynamicProperty(idKey) === "string");
const newId = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1679616).toString(36)}`;

function heldBackpack(player) {
	const inventory = player.getComponent("inventory")?.container;
	const slot = player.selectedSlotIndex;
	const item = inventory?.getItem(slot);
	if (!isBackpack(item)) return undefined;
	let id = item.getDynamicProperty(idKey);
	let owner = item.getDynamicProperty(ownerKey);
	if (typeof id !== "string" || typeof owner !== "string") {
		if (typeof id !== "string") {
			id = newId();
			item.setDynamicProperty(idKey, id);
		}
		if (typeof owner !== "string") {
			owner = player.id;
			item.setDynamicProperty(ownerKey, owner);
			item.setDynamicProperty(ownerNameKey, player.name);
		}
		inventory.setItem(slot, item);
	}
	return { id, tier: tiers[tierIndex(item.typeId)], slot, owner, ownerName: item.getDynamicProperty(ownerNameKey) ?? "someone else" };
}

function wornBackpack(player) {
	const item = player.getComponent("equippable")?.getEquipment(EquipmentSlot.Offhand);
	if (!isBackpack(item)) return undefined;
	const id = item.getDynamicProperty(idKey);
	if (typeof id !== "string") return undefined;
	return { id, tier: tiers[tierIndex(item.typeId)], owner: item.getDynamicProperty(ownerKey) };
}

function fits(inventory, item) {
	if (inventory.emptySlotsCount > 0) return true;
	for (let k = 0; k < inventory.size; k++) {
		const slotItem = inventory.getItem(k);
		if (slotItem && slotItem.amount < slotItem.maxAmount && slotItem.isStackableWith(item)) return true;
	}
	return false;
}

function insertItem(container, item, limit) {
	let rest = item;
	for (let k = 0; k < limit && rest; k++) {
		const slotItem = container.getItem(k);
		if (!slotItem || slotItem.amount >= slotItem.maxAmount || !slotItem.isStackableWith(rest)) continue;
		const move = Math.min(slotItem.maxAmount - slotItem.amount, rest.amount);
		slotItem.amount += move;
		container.setItem(k, slotItem);
		if (move >= rest.amount) rest = undefined;
		else rest.amount -= move;
	}
	for (let k = 0; k < limit && rest; k++) {
		if (container.getItem(k)) continue;
		container.setItem(k, rest);
		rest = undefined;
	}
	return rest;
}

function giveOrDrop(player, item) {
	const rest = player.getComponent("inventory").container.addItem(item);
	if (rest) player.dimension.spawnItem(rest, player.location);
}

function itemName(item) {
	return (item.nameTag ?? item.typeId.slice(item.typeId.indexOf(":") + 1)).replace(/§./g, "").toLowerCase();
}

function itemCategory(item) {
	const id = item.typeId;
	const tag = (name) => {
		try {
			return item.hasTag(name);
		} catch (e) {
			return false;
		}
	};
	const component = (name) => {
		try {
			return item.hasComponent(name);
		} catch (e) {
			return false;
		}
	};
	if (tag("minecraft:is_armor") || /_(helmet|chestplate|leggings|boots)$|elytra|horse_armor/.test(id)) return 1;
	if (tag("minecraft:is_tool") || tag("minecraft:is_sword") || component("minecraft:durability")) return 0;
	if (tag("minecraft:is_food") || component("minecraft:food")) return 2;
	try {
		if (BlockTypes.get(id)) return 3;
	} catch (e) { }
	return 4;
}

function sortContainer(container, limit, mode) {
	const merged = [];
	for (let k = 0; k < limit; k++) {
		const item = container.getItem(k);
		if (!item) continue;
		container.setItem(k, undefined);
		let rest = item;
		for (const stack of merged) {
			if (stack.amount >= stack.maxAmount || !stack.isStackableWith(rest)) continue;
			const move = Math.min(stack.maxAmount - stack.amount, rest.amount);
			stack.amount += move;
			if (move >= rest.amount) {
				rest = undefined;
				break;
			}
			rest.amount -= move;
		}
		if (rest) merged.push(rest);
	}
	const totals = new Map();
	for (const item of merged) totals.set(item.typeId, (totals.get(item.typeId) ?? 0) + item.amount);
	const byName = (a, b) => itemName(a).localeCompare(itemName(b)) || a.typeId.localeCompare(b.typeId) || b.amount - a.amount;
	if (mode === "amount") merged.sort((a, b) => totals.get(b.typeId) - totals.get(a.typeId) || byName(a, b));
	else if (mode === "category") merged.sort((a, b) => itemCategory(a) - itemCategory(b) || byName(a, b));
	else merged.sort(byName);
	merged.forEach((item, k) => container.setItem(k, item));
}

class BackpackModule extends Module {
	constructor() {
		super(
			"Backpacks",
			"Craftable backpacks with extra storage that can be upgraded.",
			"Craft a Leather Backpack (leather, string and a chest). Hold it and use it to open it. Use the buttons on the left to sort it, put a Backpack Upgrade into the upgrade slot to upgrade it, drop items into the trash slot to delete them when you put the backpack away and put an item into the filter slot to highlight every matching item. Put it in your offhand to wear it on your back. A backpack belongs to the first player who opens it.",
			false,
			"textures/items/backpack/backpack_leather",
		);
		this.settings = {
			lockToOwner: {
				type: "toggle",
				label: "Owner Only",
				tooltip: "Only the player who opened a backpack first can open it.",
			},
			autoPickup: {
				type: "toggle",
				label: "Pick Up Into Worn Backpack",
				tooltip: "When your inventory is full, items you walk over go into the backpack in your offhand.",
			},
		};
		this.isEnabled = true;
		this.lockToOwner = true;
		this.autoPickup = true;
		this.sessions = new Map();
		this.busyIds = new Set();
		this.pickupTries = new Map();
		this.reservedSpots = new Set();

		world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
			const { player, target } = event;
			if (target.typeId !== oldStorageTypeId && !target.typeId.startsWith("es:backpack_container_")) return;
			if (target.typeId === oldStorageTypeId && typeof target.getDynamicProperty(idKey) !== "string") return;
			if (this.sessions.get(player.id)?.entity?.id === target.id) return;
			event.cancel = true;
		});
		world.afterEvents.playerLeave.subscribe(({ playerId }) => {
			const session = this.sessions.get(playerId);
			if (session) this.stow(session);
		});
		world.beforeEvents.entityItemPickup.subscribe((event) => {
			const { entity: player, item } = event;
			if (!this.isEnabled || !this.autoPickup || player.typeId !== "minecraft:player") return;
			try {
				if (player.getGameMode() !== GameMode.Creative) return;
				const worn = this.pickupTarget(player);
				const stack = item.getComponent("item")?.itemStack;
				if (!worn || !stack || isBackpack(stack) || isButton(stack)) return;
				const inventory = player.getComponent("inventory")?.container;
				if (!inventory || fits(inventory, stack)) return;
				event.cancel = true;
				if (this.busyIds.has(worn.id)) return;
				const last = this.pickupTries.get(item.id);
				if (last !== undefined && system.currentTick - last < 40) return;
				if (this.pickupTries.size > 200) this.pickupTries.clear();
				this.pickupTries.set(item.id, system.currentTick);
				system.run(() => this.collectInto(player, worn, [item]));
			} catch (e) { }
		});
		world.afterEvents.entitySpawn.subscribe(({ entity }) => {
			try {
				if (entity.typeId === "minecraft:item" && isButton(entity.getComponent("item")?.itemStack)) entity.remove();
			} catch (e) { }
		});
	}

	onLoad() {
		system.runTimeout(() => this.cleanupContainers(), 40);
	}

	onUnload() {
		for (const session of [...this.sessions.values()]) this.stow(session);
	}

	tick() {
		for (const player of world.getAllPlayers()) {
			let held;
			try {
				held = heldBackpack(player);
			} catch (e) {
				continue;
			}
			const session = this.sessions.get(player.id);
			if (session && !session.loading && (!held || held.id !== session.id)) {
				this.stow(session);
				continue;
			}
			if (!session && held) {
				if (this.lockToOwner && held.owner !== player.id) {
					if (system.currentTick % 40 === 0) CTsAPI.utils.actionBar(player, `§cThis backpack belongs to §f${held.ownerName}§c.`);
					continue;
				}
				this.deploy(player, held);
				continue;
			}
			if (this.autoPickup && system.currentTick % 20 === 0) this.pickupIntoWorn(player);
			if (!session && system.currentTick % 20 === 0) this.removeStrayButtons(player);
			if (!session || session.loading || !session.entity?.isValid) continue;
			if (system.currentTick < (session.readyAt ?? 0)) continue;
			if (held.tier.key !== session.tier.key) this.changeTier(session, held.tier);
			this.follow(session);
			try {
				this.handleButtons(session);
			} catch (e) {
				console.error(`[Backpacks] ${e} ${e?.stack ?? ""}`);
			}
			if (system.currentTick % 10 === 0) this.ejectBackpacks(session);
		}
		if (system.currentTick % 200 === 0) this.cleanupContainers();
	}

	removeStrayButtons(player) {
		try {
			const cursor = player.getComponent("cursor_inventory");
			if (isButton(cursor?.item)) cursor.clear();
		} catch (e) { }
		const inventory = player.getComponent("inventory")?.container;
		if (!inventory) return;
		for (let k = 0; k < inventory.size; k++) {
			if (isButton(inventory.getItem(k))) inventory.setItem(k, undefined);
		}
	}

	takeButtonClicks(player) {
		const clicks = new Set();
		try {
			const cursor = player.getComponent("cursor_inventory");
			const item = cursor?.item;
			if (isButton(item)) {
				clicks.add(modeButtonIds.has(item.typeId) ? "mode" : item.typeId);
				cursor.clear();
			}
		} catch (e) { }
		const inventory = player.getComponent("inventory").container;
		for (let k = 0; k < inventory.size; k++) {
			const item = inventory.getItem(k);
			if (!isButton(item)) continue;
			inventory.setItem(k, undefined);
			clicks.add(modeButtonIds.has(item.typeId) ? "mode" : item.typeId);
		}
		return clicks;
	}

	handleButtons(session) {
		const { player, entity, tier } = session;
		const container = entity.getComponent("inventory").container;
		const base = tier.slots;
		if (container.size < base + buttonCount) return;
		const clicks = this.takeButtonClicks(player);
		for (const k of [base, base + 1]) {
			const item = container.getItem(k);
			if (!item || isButton(item)) continue;
			container.setItem(k, undefined);
			const rest = insertItem(container, item, base);
			if (rest) giveOrDrop(player, rest);
		}
		if (system.currentTick % 20 === 0) {
			for (let k = 0; k < base; k++) {
				if (isButton(container.getItem(k))) container.setItem(k, undefined);
			}
		}
		if (clicks.has("mode")) this.cycleSortMode(player);
		if (clicks.has(sortButtonId)) {
			const mode = sortModes[this.sortMode(player)];
			sortContainer(container, base, mode.key);
			CTsAPI.utils.playSound(player, "random.pop", { volume: 0.6, pitch: 1.3 });
			CTsAPI.utils.actionBar(player, `§aBackpack sorted §7(${mode.name})`);
		}
		if (clicks.has(maxedButtonId)) CTsAPI.utils.actionBar(player, "§6This backpack is already at the max level.");
		this.handleUpgradeSlot(session, container);
		if (!session.entity?.isValid || session.tier.key !== tier.key) return;
		this.refreshButtons(session, container);
	}

	sortMode(player) {
		const mode = player.getDynamicProperty(sortModeKey);
		return typeof mode === "number" && sortModes[mode] ? mode : 0;
	}

	cycleSortMode(player) {
		const mode = (this.sortMode(player) + 1) % sortModes.length;
		player.setDynamicProperty(sortModeKey, mode);
		CTsAPI.utils.playSound(player, "random.click", { volume: 0.6, pitch: 1.5 });
		CTsAPI.utils.actionBar(player, `§7Sort mode: §f${sortModes[mode].name}`);
	}

	refreshButtons(session, container) {
		const { player, tier } = session;
		const base = tier.slots;
		const next = tiers[tierIndex(tier.typeId) + 1];
		const mode = sortModes[this.sortMode(player)];
		const signature = `${tier.key}|${mode.key}`;
		const filter = container.getItem(base + 4);
		if (!filter || (isButton(filter) && filter.typeId !== filterButtonId)) {
			const placeholder = new ItemStack(filterButtonId, 1);
			placeholder.nameTag = "§r§aFilter";
			placeholder.setLore(["§7Put an item here to highlight", "§7every matching item in the backpack."]);
			container.setItem(base + 4, placeholder);
		}
		const expected = { [base]: mode.button, [base + 1]: sortButtonId };
		if (!next) expected[base + 2] = maxedButtonId;
		if (session.buttons === signature && Object.entries(expected).every(([slot, typeId]) => container.getItem(Number(slot))?.typeId === typeId)) return;
		session.buttons = signature;
		const modeItem = new ItemStack(mode.button, 1);
		modeItem.nameTag = "§r§bSort Mode";
		modeItem.setLore([...sortModes.map((entry) => (entry.key === mode.key ? `§f> ${entry.name}` : `§8  ${entry.name}`)), "", "§7Click to change the mode"]);
		container.setItem(base, modeItem);
		const sort = new ItemStack(sortButtonId, 1);
		sort.nameTag = "§r§eSort Backpack";
		sort.setLore([`§7Mode: §f${mode.name}`, "", "§7Click to sort"]);
		container.setItem(base + 1, sort);
		if (next) return;
		const maxed = new ItemStack(maxedButtonId, 1);
		maxed.nameTag = "§r§6Max Level";
		maxed.setLore([`§7This backpack has the most slots (${tier.slots}).`]);
		container.setItem(base + 2, maxed);
	}

	handleUpgradeSlot(session, container) {
		const { player, tier } = session;
		const slot = tier.slots + 2;
		const item = container.getItem(slot);
		if (!item || item.typeId === maxedButtonId) return;
		container.setItem(slot, undefined);
		if (isButton(item)) return;
		const next = tiers[tierIndex(tier.typeId) + 1];
		if (!next || item.typeId !== next.upgrade.typeId) {
			giveOrDrop(player, item);
			CTsAPI.utils.playSound(player, "note.bass", { volume: 0.6, pitch: 0.8 });
			if (!next) CTsAPI.utils.actionBar(player, "§6This backpack is already at the max level.");
			else CTsAPI.utils.actionBar(player, `§cThis backpack needs ${/^[AEIOU]/.test(next.upgrade.name) ? "an" : "a"} ${next.upgrade.name}.`);
			return;
		}
		if (item.amount > 1) {
			const rest = item.clone();
			rest.amount = item.amount - 1;
			giveOrDrop(player, rest);
		}
		if (!this.upgrade(session, next)) {
			const back = item.clone();
			back.amount = 1;
			giveOrDrop(player, back);
		}
	}

	pickupTarget(player) {
		const worn = wornBackpack(player);
		if (!worn) return undefined;
		if (this.lockToOwner && worn.owner !== player.id) return undefined;
		if ([...this.sessions.values()].some((session) => session.id === worn.id)) return undefined;
		return worn;
	}

	async pickupIntoWorn(player) {
		const mode = player.getGameMode();
		if (mode === GameMode.Creative || mode === GameMode.Spectator) return;
		const worn = this.pickupTarget(player);
		if (!worn || this.busyIds.has(worn.id)) return;
		const inventory = player.getComponent("inventory")?.container;
		if (!inventory || inventory.emptySlotsCount > 0) return;
		const items = player.dimension.getEntities({ type: "minecraft:item", location: player.location, maxDistance: 2 }).filter((entity) => {
			try {
				const stack = entity.getComponent("item")?.itemStack;
				return stack && !isBackpack(stack) && !isButton(stack) && !fits(inventory, stack);
			} catch (e) {
				return false;
			}
		});
		if (items.length) await this.collectInto(player, worn, items);
	}

	async collectInto(player, worn, items) {
		if (this.busyIds.has(worn.id) || !player.isValid) return;
		this.busyIds.add(worn.id);
		let entity;
		try {
			entity = await this.loadContainer(player, worn.id, worn.tier);
			if (!entity) return;
			const container = entity.getComponent("inventory").container;
			let moved = 0;
			for (const item of items) {
				if (!item.isValid) continue;
				const stack = item.getComponent("item")?.itemStack;
				if (!stack) continue;
				const rest = insertItem(container, stack.clone(), worn.tier.slots);
				if (rest?.amount === stack.amount) continue;
				const location = item.location;
				item.remove();
				if (rest) player.dimension.spawnItem(rest, location);
				moved += stack.amount - (rest?.amount ?? 0);
			}
			if (moved) {
				CTsAPI.utils.playSound(player, "random.pop", { volume: 0.4, pitch: 1.6 });
				CTsAPI.utils.actionBar(player, `§7+${moved} into your backpack`);
			}
		} catch (e) {
			console.warn(`[Backpacks] Auto pickup failed: ${e}`);
		} finally {
			if (entity?.isValid) await this.saveAndRemove(entity, worn.id);
			this.busyIds.delete(worn.id);
		}
	}

	markUsed(id) {
		try {
			world.setDynamicProperty(usedKeyPrefix + id, Date.now());
		} catch (e) { }
	}

	purge(days) {
		const limit = Date.now() - days * 86400000;
		const active = new Set([...this.sessions.values()].map((session) => session.id));
		let removed = 0;
		let tracked = 0;
		for (const name of world.structureManager.getWorldStructureIds()) {
			const match = /^(?:mystructure:)?es_bp:(.+)$/.exec(name);
			if (!match) continue;
			const id = match[1];
			if (active.has(id) || this.busyIds.has(id)) continue;
			const used = world.getDynamicProperty(usedKeyPrefix + id);
			if (typeof used !== "number") {
				this.markUsed(id);
				tracked++;
				continue;
			}
			if (used > limit) continue;
			try {
				world.structureManager.delete(name);
				world.setDynamicProperty(usedKeyPrefix + id, undefined);
				removed++;
			} catch (e) { }
		}
		return { removed, tracked };
	}

	entitiesAt(dimension, spot) {
		const center = { x: spot.x + 0.5, y: spot.y + 0.5, z: spot.z + 0.5 };
		return dimension
			.getEntities({ location: center, maxDistance: 2 })
			.filter((entity) => entity.typeId !== "minecraft:player" && Math.floor(entity.location.x) === spot.x && Math.floor(entity.location.y) === spot.y && Math.floor(entity.location.z) === spot.z);
	}

	freeSpot(dimension, x, z) {
		const bx = Math.floor(x);
		const bz = Math.floor(z);
		const top = dimension.heightRange.max - 3;
		for (let y = top; y > top - 48; y--) {
			const spot = { x: bx, y, z: bz };
			if (this.reservedSpots.has(spotKey(dimension, spot))) continue;
			try {
				if (this.entitiesAt(dimension, spot).length) continue;
			} catch (e) {
				continue;
			}
			return spot;
		}
		return undefined;
	}

	activeEntityIds() {
		return new Set([...this.sessions.values()].map((session) => session.entity?.id).filter(Boolean));
	}

	loadedContainers(id) {
		const active = this.activeEntityIds();
		const found = [];
		for (const dimensionId of ["overworld", "nether", "the_end"]) {
			try {
				const dimension = world.getDimension(dimensionId);
				for (const entity of [...dimension.getEntities({ families: [containerFamily] }), ...dimension.getEntities({ type: oldStorageTypeId })]) {
					if (!active.has(entity.id) && entity.getDynamicProperty(idKey) === id) found.push(entity);
				}
			} catch (e) { }
		}
		return found;
	}

	follow(session) {
		const { player, entity } = session;
		const head = player.getHeadLocation();
		const view = player.getViewDirection();
		entity.teleport({ x: head.x + view.x * 1.1, y: head.y + view.y * 1.1 - 0.25, z: head.z + view.z * 1.1 }, { dimension: player.dimension });
	}

	async deploy(player, held) {
		if (this.busyIds.has(held.id)) return;
		const session = { player, id: held.id, tier: held.tier, entity: undefined, loading: true };
		this.sessions.set(player.id, session);
		this.busyIds.add(held.id);
		try {
			session.entity = await this.loadContainer(player, held.id, held.tier);
			if (!session.entity) {
				CTsAPI.utils.actionBar(player, "§cThe backpack could not be loaded right now. §7Its items are safe.");
				this.sessions.delete(player.id);
				this.busyIds.delete(held.id);
				return;
			}
			session.loading = false;
			session.readyAt = system.currentTick + nameSyncTicks;
			this.markUsed(held.id);
		} catch (e) {
			console.error(`[Backpacks] ${e} ${e?.stack ?? ""}`);
			this.sessions.delete(player.id);
			this.busyIds.delete(held.id);
		}
	}

	async loadContainer(player, id, tier) {
		const dimension = player.dimension;
		let entity;
		const loaded = this.loadedContainers(id);
		if (loaded.length) {
			entity = loaded[0];
			for (const extra of loaded.slice(1)) extra.remove();
		} else if (world.structureManager.get(structureName(id))) {
			const spot = this.freeSpot(dimension, player.location.x, player.location.z);
			if (!spot) return undefined;
			const key = spotKey(dimension, spot);
			this.reservedSpots.add(key);
			try {
				world.structureManager.place(structureName(id), dimension, spot, { includeBlocks: false, includeEntities: true });
				for (let i = 0; i < 40 && !entity; i++) {
					await system.waitTicks(1);
					entity = this.entitiesAt(dimension, spot).find((other) => isContainer(other) && other.getDynamicProperty(idKey) === id);
				}
				this.removeExtras(dimension, spot, entity);
			} finally {
				this.reservedSpots.delete(key);
			}
			if (!entity) return undefined;
		} else {
			const spot = this.freeSpot(dimension, player.location.x, player.location.z) ?? { x: Math.floor(player.location.x), y: Math.floor(player.location.y), z: Math.floor(player.location.z) };
			entity = dimension.spawnEntity(containerTypeId(tier), { x: spot.x + 0.5, y: spot.y, z: spot.z + 0.5 });
			entity.setDynamicProperty(idKey, id);
		}
		if (entity.typeId !== containerTypeId(tier) || entity.getComponent("inventory").container.size < tier.slots + buttonCount) entity = this.convert(entity, id, tier, player);
		this.prepare(entity, id, tier);
		return entity;
	}

	removeExtras(dimension, spot, keep) {
		for (const other of this.entitiesAt(dimension, spot)) {
			if (other.id === keep?.id) continue;
			try {
				if (other.typeId === "minecraft:item") {
					other.remove();
					continue;
				}
				if (!isContainer(other)) continue;
				const otherId = other.getDynamicProperty(idKey);
				if (otherId === keep?.getDynamicProperty(idKey) || world.structureManager.get(structureName(otherId))) other.remove();
			} catch (e) { }
		}
	}

	prepare(entity, id, tier) {
		const title = containerTitle(tier);
		entity.nameTag = "";
		system.run(() => {
			if (entity.isValid) entity.nameTag = title;
		});
		entity.setDynamicProperty(idKey, id);
		try {
			entity.addEffect("invisibility", 20000000, { amplifier: 0, showParticles: false });
		} catch (e) { }
	}

	convert(entity, id, tier, player) {
		const from = entity.getComponent("inventory").container;
		const target = entity.dimension.spawnEntity(containerTypeId(tier), entity.location);
		const to = target.getComponent("inventory").container;
		for (let k = 0; k < from.size; k++) {
			const item = from.getItem(k);
			if (!item) continue;
			from.setItem(k, undefined);
			if (isButton(item)) continue;
			const rest = insertItem(to, item, tier.slots);
			if (!rest) continue;
			if (player?.isValid) giveOrDrop(player, rest);
			else entity.dimension.spawnItem(rest, entity.location);
		}
		entity.remove();
		this.prepare(target, id, tier);
		return target;
	}

	changeTier(session, tier) {
		session.entity = this.convert(session.entity, session.id, tier, session.player);
		session.tier = tier;
		session.buttons = undefined;
		session.readyAt = system.currentTick + nameSyncTicks;
	}

	ejectBackpacks(session) {
		const container = session.entity.getComponent("inventory").container;
		for (let k = 0; k < container.size; k++) {
			const item = container.getItem(k);
			if (!isBackpack(item)) continue;
			container.setItem(k, undefined);
			giveOrDrop(session.player, item);
			CTsAPI.utils.actionBar(session.player, "§cBackpacks can't be put into backpacks.");
		}
	}

	stow(session) {
		this.sessions.delete(session.player.id);
		this.markUsed(session.id);
		const entity = session.entity;
		if (!entity?.isValid) {
			this.busyIds.delete(session.id);
			return;
		}
		try {
			if (session.player.isValid) {
				this.ejectBackpacks(session);
				this.removeStrayButtons(session.player);
			}
		} catch (e) { }
		try {
			entity.getComponent("inventory").container.setItem(session.tier.slots + 3, undefined);
		} catch (e) { }
		this.saveAndRemove(entity, session.id).finally(() => this.busyIds.delete(session.id));
	}

	async saveAndRemove(entity, id) {
		const dimension = entity.dimension;
		const spot = this.freeSpot(dimension, entity.location.x, entity.location.z);
		if (!spot) return;
		const key = spotKey(dimension, spot);
		this.reservedSpots.add(key);
		try {
			entity.teleport({ x: spot.x + 0.5, y: spot.y, z: spot.z + 0.5 });
			await system.waitTicks(2);
			if (!entity.isValid) return;
			const here = this.entitiesAt(dimension, spot);
			if (here.length !== 1 || here[0].id !== entity.id) return;
			try {
				world.structureManager.delete(structureName(id));
			} catch (e) { }
			world.structureManager.createFromWorld(structureName(id), dimension, spot, spot, {
				includeBlocks: false,
				includeEntities: true,
				saveMode: StructureSaveMode.World,
			});
			entity.remove();
		} catch (e) {
			console.error(`[Backpacks] Failed to save backpack ${id}: ${e}`);
		} finally {
			this.reservedSpots.delete(key);
		}
	}

	cleanupContainers() {
		const active = this.activeEntityIds();
		const dimensions = new Set(world.getAllPlayers().map((player) => player.dimension.id));
		const seen = new Set();
		for (const dimensionId of dimensions) {
			try {
				const dimension = world.getDimension(dimensionId);
				const found = [...dimension.getEntities({ families: [containerFamily] }), ...dimension.getEntities({ type: oldStorageTypeId })];
				for (const entity of found) {
					const id = entity.getDynamicProperty(idKey);
					if (typeof id !== "string" || active.has(entity.id) || this.busyIds.has(id)) continue;
					if (seen.has(id)) {
						entity.remove();
						continue;
					}
					seen.add(id);
				}
				for (const entity of found) {
					if (!entity.isValid) continue;
					const id = entity.getDynamicProperty(idKey);
					if (typeof id !== "string" || active.has(entity.id) || this.busyIds.has(id)) continue;
					this.busyIds.add(id);
					this.saveAndRemove(entity, id).finally(() => this.busyIds.delete(id));
				}
			} catch (e) { }
		}
	}

	upgrade(session, next) {
		const { player } = session;
		const held = heldBackpack(player);
		if (!held || held.id !== session.id) return false;
		const inventory = player.getComponent("inventory").container;
		const old = inventory.getItem(held.slot);
		const upgraded = new ItemStack(next.typeId, 1);
		upgraded.setDynamicProperty(idKey, held.id);
		if (old.nameTag) upgraded.nameTag = old.nameTag;
		const lore = old.getLore();
		if (lore.length) upgraded.setLore(lore);
		inventory.setItem(held.slot, upgraded);
		this.changeTier(session, next);
		CTsAPI.utils.playSound(player, "random.levelup", { volume: 0.6, pitch: 1.2 });
		CTsAPI.msg.sendSuccessMessage(player, `§7Your backpack was upgraded to a §b${next.name}§7 (${next.slots} slots). Use it again to open it.`);
		return true;
	}
}

const backpackModule = new BackpackModule();
moduleManager.registerModule(backpackModule);

system.beforeEvents.startup.subscribe(({ itemComponentRegistry, customCommandRegistry }) => {
	itemComponentRegistry.registerCustomComponent("es:backpack", {});
	customCommandRegistry.registerCommand(
		{
			name: "es:backpackpurge",
			description: "Deletes the saved contents of backpacks nobody opened for the given number of days.",
			permissionLevel: CommandPermissionLevel.Admin,
			cheatsRequired: false,
			mandatoryParameters: [{ name: "days", type: CustomCommandParamType.Integer }],
		},
		(origin, days) => {
			system.run(() => {
				const player = origin.sourceEntity?.typeId === "minecraft:player" ? origin.sourceEntity : undefined;
				const tell = (text) => (player ? player.sendMessage(text) : console.warn(text.replace(/§./g, "")));
				if (!Number.isInteger(days) || days < 1) return tell("§cThe number of days must be 1 or more.");
				const { removed, tracked } = backpackModule.purge(days);
				tell(`§7Deleted the contents of §f${removed} §7unused ${removed === 1 ? "backpack" : "backpacks"}.`);
				if (tracked) tell(`§7${tracked} older ${tracked === 1 ? "backpack has" : "backpacks have"} no last-used date yet and will count from today.`);
			});
		},
	);
});
