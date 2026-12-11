import { Block, BlockTypes, ItemStack, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const elevatorId = "es:elevator";
const facadeId = "es:facade";
const hiddenState = "es:hidden";
const facadeKey = "es:facade_block";
const paidKey = "es:facade_paid";
const homeKey = "es:facade_home";
const homeOf = (entity) => {
	const raw = entity.getDynamicProperty(homeKey);
	if (typeof raw !== "string") return undefined;
	const [x, y, z] = raw.split(",").map(Number);
	return { x, y, z };
};

/** Blocks a player can stand in or walk through (no full collision). */
const thinBlock = /(carpet|slab|torch|sign|button|lever|pressure_plate|rail|flower|sapling|grass|fern|vine|ladder|snow_layer|banner|redstone_wire|repeater|comparator|tripwire|string|mushroom|candle|(?<!sea_)lantern|chain$|pane|bars|cobweb|azalea|dripleaf|coral|kelp|seagrass|lichen|sculk_vein|light_block|structure_void|daylight_detector|trapdoor|bed|head|skull|pot|frame|moss_carpet|petals|leaf_litter|roots|sprouts|bush|dead_bush|wheat|carrots|potatoes|beetroot|melon_stem|pumpkin_stem|nether_wart|sweet_berry|cave_vines|hanging_roots|pointed_dripstone|amethyst_bud|amethyst_cluster|campfire|scaffolding|end_rod|lightning_rod)/;
/**
 * 
 * @param {Block} block 
 * @returns 
 */
function passable(block) {
	if (!block) return false;
	if (block.isAir || block.isLiquid) return true;
	try {
		if (typeof block.isSolid === "boolean") return !block.isSolid;
	} catch (e) { }
	return thinBlock.test(block.typeId);
}

/** Blocks that aren't a full cube, or that show as a flat icon when held, can't be used as a disguise. */
const notFullBlock = /(slab|stairs|wall|fence|door|trapdoor|pane|bars|carpet|button|pressure_plate|torch|sign|banner|candle|(?<!sea_)lantern|chain$|rail|ladder|vine|lichen|flower|tulip|orchid|allium|bluet|daisy|poppy|dandelion|cornflower|lily|rose|peony|lilac|sunflower|petals|sapling|propagule|fern|grass$|short_grass|tall_grass|dead_bush|bush|seagrass|kelp|coral|sea_pickle|mushroom$|fungus|roots|sprouts|azalea$|dripleaf|spore_blossom|hanging|cobweb|string|tripwire|lever|repeater|comparator|redstone$|redstone_torch|redstone_wire|daylight_detector|bed$|_bed|head|skull|pot$|flower_pot|cake|anvil|chest|shulker_box|hopper|cauldron|brewing_stand|enchanting_table|end_portal_frame|lectern|grindstone|stonecutter|bell|campfire|conduit|dragon_egg|cactus|bamboo|sugar_cane|reeds|nether_wart|wheat|carrots|potatoes|beetroot|cocoa|berry|cave_vines|weeping|twisting|pointed_dripstone|amethyst_bud|amethyst_cluster|scaffolding|snow_layer|end_rod|lightning_rod|frame|mangrove_roots|chorus|turtle_egg|sniffer_egg|frog_spawn|sculk_sensor|sculk_shrieker|sculk_vein|heavy_core|decorated_pot|big_dripleaf|small_dripleaf|resin_clump|leaf_litter|firefly_bush|cactus_flower|eyeblossom|web)/;

/** Turns the "Custom Disguise Blocks" setting into a list of block IDs and "namespace:*" entries. */
function parseList(text) {
	return String(text ?? "")
		.split(/[,\s]+/)
		.map((entry) => entry.trim().toLowerCase())
		.filter(Boolean);
}

/** "marble" matches marble from any add-on, "mymod:marble" only that one, "mymod:*" (or "mymod:") every block of mymod. */
function listed(typeId, list) {
	return list.some((entry) => {
		if (entry.endsWith(":*") || entry.endsWith(":")) return typeId.startsWith(entry.replace(/\*$/, ""));
		if (entry.includes(":")) return typeId === entry;
		return typeId.slice(typeId.indexOf(":") + 1) === entry;
	});
}

const isBlockItem = (item, custom = []) => {
	if (!item || item.typeId === elevatorId) return false;
	if (!listed(item.typeId, custom)) {
		if (!item.typeId.startsWith("minecraft:") || notFullBlock.test(item.typeId)) return false;
	}
	try {
		return Boolean(BlockTypes.get(item.typeId));
	} catch (e) {
		return false;
	}
};

class ElevatorModule extends Module {
	constructor() {
		super(
			"Elevators",
			"Craftable Elevator blocks: jump to go up, sneak to go down.",
			"Place Elevator blocks above each other. Stand on one and jump to go to the next Elevator above, or sneak to go to the next one below. Thin blocks like carpets or slabs on top are fine. Sneak and use an Elevator while holding a block to disguise it as that block, sneak and use it with an empty hand to remove the disguise.",
			false,
			"textures/blocks/elevator/elevator_top",
		);
		this.settings = {
			range: {
				type: "slider",
				label: "Max Distance (blocks)",
				min: 3,
				max: 64,
				step: 1,
				tooltip: "How far apart two Elevators can be.",
			},
			useUpBlock: {
				type: "toggle",
				label: "Disguise Uses Up the Block",
				tooltip: "Takes the held block when you disguise an Elevator and gives it back when the disguise is removed. When off, the block stays in your hand.",
			},
			customBlocks: {
				type: "textField",
				label: "Custom Disguise Blocks",
				placeholder: "marble, othermod:*",
				tooltip: "Blocks from other add-ons (or vanilla blocks the filter blocks) that can be used as a disguise. Separate them with commas, like marble (the add-on name in front is optional), or use addon:* for every block of an add-on. Vanilla full blocks always work.",
			},
		};
		this.isEnabled = true;
		this.range = 32;
		this.customBlocks = "";
		this.useUpBlock = false;
		this.interactPriority = 50;
		this.state = new Map();

		world.afterEvents.playerLeave.subscribe(({ playerId }) => this.state.delete(playerId));
		world.afterEvents.playerBreakBlock.subscribe(({ block, brokenBlockPermutation, player }) => {
			if (brokenBlockPermutation.type.id !== elevatorId) return;
			this.removeFacade(block.dimension, block.location, true);
		});
		world.afterEvents.blockExplode.subscribe(({ block, explodedBlockPermutation }) => {
			if (explodedBlockPermutation.type.id === elevatorId) this.removeFacade(block.dimension, block.location, true);
		});
		world.afterEvents.pistonActivate.subscribe(({ block, piston }) => {
			try {
				this.onPiston(block, piston);
			} catch (e) {
				console.warn(`[Elevators] ${e}`);
			}
		});
	}

	/** A piston can't move the disguise with the block, so moving a disguised Elevator removes its disguise. */
	onPiston(pistonBlock, piston) {
		const dimension = pistonBlock.dimension;
		const moved = piston.getAttachedBlocksLocations().filter((location) => this.facadeAt(dimension, location));
		if (!moved.length) return;
		for (const location of moved) this.removeFacade(dimension, location, true);
		system.runTimeout(() => {
			for (const location of moved) this.revealAround(dimension, location);
		}, 4);
	}

	revealAround(dimension, location) {
		for (let dx = -2; dx <= 2; dx++) {
			for (let dy = -2; dy <= 2; dy++) {
				for (let dz = -2; dz <= 2; dz++) {
					try {
						const block = dimension.getBlock({ x: location.x + dx, y: location.y + dy, z: location.z + dz });
						if (block?.typeId !== elevatorId || block.permutation.getState(hiddenState) !== true || this.facadeAt(dimension, block.location)) continue;
						block.setPermutation(block.permutation.withState(hiddenState, false));
					} catch (e) { }
				}
			}
		}
	}

	tick() {
		if (system.currentTick % 5 === 0) this.cleanupFacades();
		for (const player of world.getAllPlayers()) {
			let state = this.state.get(player.id);
			if (!state) {
				state = { jumping: false, sneaking: false, onElevator: undefined, lastOn: -100, cooldown: 0 };
				this.state.set(player.id, state);
			}
			try {
				this.update(player, state);
			} catch (e) { }
		}
	}

	/** Removes disguises whose Elevator is gone (also when another module broke the block). */
	cleanupFacades() {
		const dimensions = new Set(world.getAllPlayers().map((player) => player.dimension.id));
		for (const id of dimensions) {
			const dimension = world.getDimension(id);
			for (const entity of dimension.getEntities({ type: facadeId })) {
				try {
					const { x, y, z } = entity.location;
					const location = homeOf(entity) ?? { x: Math.floor(x), y: Math.floor(y + 0.1), z: Math.floor(z) };
					const block = dimension.getBlock(location);
					// Not loaded yet: check again later instead of removing the disguise.
					if (!block) continue;
					const drifted = Math.abs(x - (location.x + 0.5)) > 0.3 || Math.abs(z - (location.z + 0.5)) > 0.3 || Math.abs(y - (location.y - 0.0625)) > 0.3;
					if (block.typeId === elevatorId && !drifted) continue;
					const typeId = entity.getDynamicProperty(facadeKey);
					const paid = entity.getDynamicProperty(paidKey) === true;
					entity.remove();
					if (paid && typeof typeId === "string") dimension.spawnItem(new ItemStack(typeId, 1), { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 });
					if (block.typeId === elevatorId) block.setPermutation(block.permutation.withState(hiddenState, false));
					this.revealAround(dimension, location);
				} catch (e) { }
			}
		}
	}

	/** The Elevator the player stands on: right below the feet, or below a thin block like a carpet. */
	elevatorBelow(player) {
		const { x, y, z } = player.location;
		const feet = { x: Math.floor(x), y: Math.floor(y - 0.05), z: Math.floor(z) };
		const block = player.dimension.getBlock(feet);
		if (block?.typeId === elevatorId) return block;
		if (block && !block.isAir && passable(block)) {
			const below = block.below();
			if (below?.typeId === elevatorId) return below;
		}
		const inside = player.dimension.getBlock({ x: feet.x, y: Math.floor(y), z: feet.z });
		if (inside && inside.typeId !== elevatorId && !inside.isAir && passable(inside)) {
			const below = inside.below();
			if (below?.typeId === elevatorId) return below;
		}
		return undefined;
	}

	update(player, state) {
		const jumping = player.isJumping;
		const sneaking = player.isSneaking;
		const jumpStarted = jumping && !state.jumping;
		const sneakStarted = sneaking && !state.sneaking;
		state.jumping = jumping;
		state.sneaking = sneaking;
		if (player.isOnGround) {
			const elevator = this.elevatorBelow(player);
			state.onElevator = elevator?.location;
			if (elevator) state.lastOn = system.currentTick;
		}
		if (state.cooldown > system.currentTick || !state.onElevator) return;
		if (jumpStarted && system.currentTick - state.lastOn <= 4) this.travel(player, state, 1);
		else if (sneakStarted && player.isOnGround) this.travel(player, state, -1);
	}

	travel(player, state, direction) {
		const dimension = player.dimension;
		const { x, y, z } = state.onElevator;
		const { min, max } = dimension.heightRange;
		for (let step = 1; step <= this.range; step++) {
			const ty = y + direction * step;
			if (ty < min || ty > max - 3) break;
			let block;
			try {
				block = dimension.getBlock({ x, y: ty, z });
			} catch (e) {
				break;
			}
			if (block?.typeId !== elevatorId) continue;
			const first = block.above(1);
			if (!passable(first) || !passable(block.above(2))) continue;
			state.cooldown = system.currentTick + 8;
			state.onElevator = block.location;
			state.lastOn = system.currentTick;
			const standY = ty + 1 + (first && !first.isAir && !first.isLiquid ? 0.2 : 0);
			player.teleport({ x: x + 0.5, y: standY, z: z + 0.5 }, { dimension, keepVelocity: false });
			dimension.playSound("mob.endermen.portal", { x: x + 0.5, y: ty + 1, z: z + 0.5 }, { volume: 0.4, pitch: direction > 0 ? 1.6 : 1.2 });
			return;
		}
		state.cooldown = system.currentTick + 10;
		CTsAPI.utils.actionBar(player, `§7No Elevator ${direction > 0 ? "above" : "below"} within ${this.range} blocks.`);
	}

	onPlayerInteract(event) {
		const { player, block, itemStack, isFirstEvent } = event;
		if (event.cancel || block?.typeId !== elevatorId || !player.isSneaking) return;
		const hidden = block.permutation.getState(hiddenState) === true;
		if (!isBlockItem(itemStack, parseList(this.customBlocks)) && !(hidden && !itemStack)) return;
		event.cancel = true;
		if (isFirstEvent === false) return;
		const location = { ...block.location };
		const dimension = block.dimension;
		const disguise = itemStack?.typeId;
		system.run(() => {
			try {
				if (disguise) this.disguise(player, dimension, location, disguise);
				else this.removeFacade(dimension, location, true, player);
			} catch (e) {
				console.warn(`[Elevators] ${e}`);
			}
		});
	}

	/** The disguise of the Elevator at a location, found by the spot it was made for (it may have been pushed a bit). */
	facadeAt(dimension, location) {
		const x = Math.floor(location.x);
		const y = Math.floor(location.y);
		const z = Math.floor(location.z);
		return dimension.getEntities({ type: facadeId, location: { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, maxDistance: 3 }).find((entity) => {
			const home = homeOf(entity);
			if (home) return home.x === x && home.y === y && home.z === z;
			return Math.floor(entity.location.x) === x && Math.floor(entity.location.y + 0.1) === y && Math.floor(entity.location.z) === z;
		});
	}

	disguise(player, dimension, location, typeId) {
		const block = dimension.getBlock(location);
		if (block?.typeId !== elevatorId) return;
		const inventory = player.getComponent("inventory").container;
		const held = inventory.getItem(player.selectedSlotIndex);
		if (held?.typeId !== typeId) return;
		const paid = this.useUpBlock;
		if (paid) {
			if (held.amount > 1) {
				held.amount -= 1;
				inventory.setItem(player.selectedSlotIndex, held);
			} else inventory.setItem(player.selectedSlotIndex, undefined);
		}
		this.removeFacade(dimension, location, true, player);
		const entity = dimension.spawnEntity(facadeId, { x: location.x + 0.5, y: location.y - 0.0625, z: location.z + 0.5 });
		entity.setRotation({ x: 0, y: 0 });
		entity.setDynamicProperty(facadeKey, typeId);
		entity.setDynamicProperty(homeKey, `${location.x},${location.y},${location.z}`);
		if (paid) entity.setDynamicProperty(paidKey, true);
		entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${typeId}`);
		block.setPermutation(block.permutation.withState(hiddenState, true));
		dimension.playSound("dig.stone", { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 }, { volume: 0.8 });
		CTsAPI.utils.actionBar(player, "§7Elevator disguised. §8Sneak and use it with an empty hand to undo.");
	}

	/** Removes the disguise of an Elevator and gives the disguise block back if it was used up. */
	removeFacade(dimension, location, giveBack, player) {
		const entity = this.facadeAt(dimension, location);
		if (!entity) return;
		const typeId = entity.getDynamicProperty(facadeKey);
		if (entity.getDynamicProperty(paidKey) !== true) giveBack = false;
		entity.remove();
		const block = dimension.getBlock(location);
		if (block?.typeId === elevatorId) block.setPermutation(block.permutation.withState(hiddenState, false));
		if (!giveBack || typeof typeId !== "string") return;
		const item = new ItemStack(typeId, 1);
		const rest = player?.isValid ? player.getComponent("inventory")?.container?.addItem(item) : item;
		if (rest) dimension.spawnItem(rest, { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 });
	}
}

moduleManager.registerModule(new ElevatorModule());
