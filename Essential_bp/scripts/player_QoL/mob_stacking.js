import { EntityTypes, system, TextPrimitive, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const stackKey = "es:stack";
const passiveMobs = ["minecraft:cow", "minecraft:pig", "minecraft:sheep", "minecraft:chicken", "minecraft:rabbit", "minecraft:mooshroom", "minecraft:goat", "minecraft:turtle", "minecraft:armadillo", "minecraft:sulfur_cube"];
const hostileFamily = "monster";
const hostileExtras = ["minecraft:iron_golem"];
const hostileExcluded = ["minecraft:ender_dragon", "minecraft:wither", "minecraft:elder_guardian", "minecraft:warden", "minecraft:creaking", "minecraft:shulker", "minecraft:evoker", "minecraft:vindicator", "minecraft:pillager", "minecraft:illusioner", "minecraft:ravager", "minecraft:vex"];
const variantComponents = ["minecraft:variant", "minecraft:mark_variant", "minecraft:color", "minecraft:skin_id"];
/** Mobs whose size is their variant. The copy must be spawned with the same size, or killing one would dupe mobs. */
const sizeEvents = {
	"minecraft:slime": { 1: "spawn_small", 2: "spawn_medium", 4: "spawn_large" },
	"minecraft:magma_cube": { 1: "spawn_small", 2: "spawn_medium", 4: "spawn_large" },
	"minecraft:sulfur_cube": { 1: "minecraft:spawn_small", 2: "minecraft:spawn_medium" },
};
const variantOf = (entity) => {
	try {
		return entity.getComponent("minecraft:variant")?.value;
	} catch (e) {
		return undefined;
	}
};

/** Entity properties that change how a mob looks or acts, so mobs with different values are not merged. */
const knownProperties = ["minecraft:sulfur_cube_archetype", "minecraft:climate_variant", "minecraft:sound_variant"];
/** Never stacked, even when listed: players, bosses and things that are not real mobs. */
const neverStack = new Set(["minecraft:player", "minecraft:ender_dragon", "minecraft:wither", "minecraft:warden", "minecraft:elder_guardian", "minecraft:villager", "minecraft:villager_v2", "minecraft:wandering_trader", "minecraft:armor_stand", "minecraft:item", "minecraft:xp_orb", "minecraft:npc"]);

/**
 * Turns the "Extra Mobs" setting into entity IDs. "sulfur_cube" matches that mob from any add-on,
 * "othermod:sulfur_cube" only that one, "othermod:*" (or "othermod:") every mob of an add-on.
 */
function parseMobList(text) {
	const entries = String(text ?? "")
		.split(/[,\s]+/)
		.map((entry) => entry.trim().toLowerCase())
		.filter(Boolean);
	if (!entries.length) return [];
	const all = EntityTypes.getAll().map((type) => type.id);
	const ids = new Set();
	for (const entry of entries) {
		if (entry.endsWith(":*") || entry.endsWith(":")) {
			const prefix = entry.replace(/\*$/, "");
			for (const id of all) if (id.startsWith(prefix)) ids.add(id);
		} else if (entry.includes(":")) ids.add(entry);
		else for (const id of all) if (id.slice(id.indexOf(":") + 1) === entry) ids.add(id);
	}
	for (const id of neverStack) ids.delete(id);
	return [...ids];
}

const countOf = (entity) => {
	const value = entity.getDynamicProperty(stackKey);
	return typeof value === "number" && value > 1 ? value : 1;
};

function signature(entity) {
	const parts = [entity.typeId];
	for (const id of variantComponents) {
		try {
			const component = entity.getComponent(id);
			if (component) parts.push(`${id}=${component.value}`);
		} catch (e) { }
	}
	for (const id of ["minecraft:is_sheared", "minecraft:is_saddled", "minecraft:is_chested"]) {
		try {
			if (entity.getComponent(id)) parts.push(id);
		} catch (e) { }
	}
	for (const id of knownProperties) {
		try {
			const value = entity.getProperty(id);
			if (value !== undefined) parts.push(`${id}=${value}`);
		} catch (e) { }
	}
	return parts.join("|");
}

function canStack(entity) {
	if (!entity.isValid || entity.nameTag) return false;
	try {
		if (entity.getComponent("minecraft:is_baby")) return false;
		if (entity.getComponent("minecraft:is_tamed")) return false;
		if (entity.getComponent("minecraft:leashable")?.isLeashed) return false;
		if (entity.getComponent("minecraft:rideable")?.getRiders().length) return false;
		// A Sulfur Cube holding a block can't be copied with its block, so it stays on its own.
		const archetype = entity.getProperty("minecraft:sulfur_cube_archetype");
		if (archetype !== undefined && archetype !== "none") return false;
	} catch (e) { }
	return true;
}

class MobStackingModule extends Module {
	constructor() {
		super(
			"Mob Stacking",
			"Merges nearby mobs and dropped items of the same kind to reduce lag.",
			"Animals of the same kind (and any mobs you add under Extra Mobs) that stand close together become one mob with a counter above it. Killing it only kills one, the rest stay. Dropped items of the same kind are merged into one stack.",
			false,
			"textures/items/lead",
		);
		this.settings = {
			stackAnimals: { type: "toggle", label: "Stack Animals", tooltip: "Stacks cows, pigs, sheep, chickens and other farm animals." },
			stackHostile: { type: "toggle", label: "Stack Hostile Mobs", tooltip: "Stacks zombies, skeletons, creepers and other mob farm mobs." },
			stackItems: { type: "toggle", label: "Merge Dropped Items", tooltip: "Merges dropped items of the same kind that lie close together." },
			extraMobs: { type: "textField", label: "Extra Mobs", placeholder: "sulfur_cube, othermod:*", tooltip: "More mobs to stack, separated by commas, like sulfur_cube (also mobs from other add-ons). Use addon:* for every mob of an add-on. Players, villagers and bosses are never stacked." },
			radius: { type: "slider", label: "Stack Radius (blocks)", min: 1, max: 8, step: 1, tooltip: "How close mobs and items must be to be merged." },
			maxStack: { type: "slider", label: "Max Mobs per Stack", min: 2, max: 100, step: 1, tooltip: "The most mobs that can be merged into one." },
		};
		this.isEnabled = false;
		this.stackAnimals = true;
		this.stackHostile = false;
		this.stackItems = true;
		this.extraMobs = "";
		this.radius = 4;
		this.maxStack = 32;
		this.labels = new Map();

		world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
			if (!this.isEnabled) return;
			try {
				this.splitOff(deadEntity);
			} catch (e) { }
		});
		world.beforeEvents.entityRemove.subscribe(({ removedEntity }) => {
			const label = this.labels.get(removedEntity.id);
			if (!label) return;
			this.labels.delete(removedEntity.id);
			system.run(() => {
				try {
					label.remove();
				} catch (e) { }
			});
		});
	}

	onUnload() {
		for (const label of this.labels.values()) {
			try {
				label.remove();
			} catch (e) { }
		}
		this.labels.clear();
		const module = this;
		system.runJob(
			(function* () {
				for (const entity of module.stackedEntities()) {
					module.unstack(entity);
					yield;
				}
			})(),
		);
	}

	tick() {
		if (system.currentTick % 100 !== 0) return;
		const module = this;
		system.runJob(
			(function* () {
				for (const dimension of module.activeDimensions()) {
					if (module.stackItems) yield* module.mergeItems(dimension);
					const types = new Set([...(module.stackAnimals ? passiveMobs : []), ...(module.stackHostile ? hostileExtras : []), ...parseMobList(module.extraMobs)]);
					for (const type of types) yield* module.stackType(dimension, { type });
					if (module.stackHostile) yield* module.stackType(dimension, { families: [hostileFamily], excludeTypes: [...hostileExcluded, ...types] }, true);
				}
			})(),
		);
	}

	activeDimensions() {
		return [...new Set(world.getAllPlayers().map((player) => player.dimension.id))].map((id) => world.getDimension(id));
	}

	stackedEntities() {
		const found = [];
		for (const id of ["overworld", "nether", "the_end"]) {
			try {
				for (const entity of world.getDimension(id).getEntities({})) if (countOf(entity) > 1) found.push(entity);
			} catch (e) { }
		}
		return found;
	}

	*stackType(dimension, query, vanillaOnly = false) {
		let entities;
		try {
			entities = dimension.getEntities(query).filter((entity) => (!vanillaOnly || entity.typeId.startsWith("minecraft:")) && canStack(entity));
		} catch (e) {
			return;
		}
		const used = new Set();
		for (const entity of entities) {
			if (used.has(entity.id) || !entity.isValid) continue;
			let count = countOf(entity);
			const key = signature(entity);
			if (count < this.maxStack) {
				for (const other of entities) {
					if (count >= this.maxStack) break;
					if (other.id === entity.id || used.has(other.id) || !other.isValid) continue;
					const a = entity.location;
					const b = other.location;
					if (Math.abs(a.x - b.x) > this.radius || Math.abs(a.y - b.y) > this.radius || Math.abs(a.z - b.z) > this.radius) continue;
					const otherCount = countOf(other);
					if (count + otherCount > this.maxStack || signature(other) !== key) continue;
					count += otherCount;
					used.add(other.id);
					try {
						other.remove();
					} catch (e) { }
				}
			}
			used.add(entity.id);
			if (count > 1) entity.setDynamicProperty(stackKey, count);
			this.showCount(entity, count);
			yield;
		}
	}

	*mergeItems(dimension) {
		let items;
		try {
			items = dimension.getEntities({ type: "minecraft:item" });
		} catch (e) {
			return;
		}
		const used = new Set();
		for (const entity of items) {
			if (used.has(entity.id) || !entity.isValid) continue;
			used.add(entity.id);
			let stack;
			try {
				stack = entity.getComponent("item")?.itemStack;
			} catch (e) {
				continue;
			}
			if (!stack || stack.maxAmount <= 1 || stack.amount >= stack.maxAmount) continue;
			const merged = stack.clone();
			const removed = [];
			for (const other of items) {
				if (merged.amount >= merged.maxAmount) break;
				if (used.has(other.id) || !other.isValid) continue;
				const a = entity.location;
				const b = other.location;
				if (Math.abs(a.x - b.x) > this.radius || Math.abs(a.y - b.y) > this.radius || Math.abs(a.z - b.z) > this.radius) continue;
				let otherStack;
				try {
					otherStack = other.getComponent("item")?.itemStack;
				} catch (e) {
					continue;
				}
				if (!otherStack || !otherStack.isStackableWith(merged) || merged.amount + otherStack.amount > merged.maxAmount) continue;
				merged.amount += otherStack.amount;
				used.add(other.id);
				removed.push(other);
			}
			if (!removed.length) continue;
			try {
				const location = entity.location;
				for (const other of [entity, ...removed]) other.remove();
				dimension.spawnItem(merged, location);
			} catch (e) { }
			yield;
		}
	}

	showCount(entity, count) {
		const label = this.labels.get(entity.id);
		const text = `§7x§f${count}`;
		if (count <= 1) {
			if (label) {
				try {
					label.remove();
				} catch (e) { }
				this.labels.delete(entity.id);
			}
			return;
		}
		if (label) {
			try {
				label.setText(text);
				return;
			} catch (e) {
				this.labels.delete(entity.id);
			}
		}
		const manager = world.primitiveShapesManager;
		if (manager.getShapes().length >= manager.maxShapes) return;
		try {
			const offset = { x: 0, y: entity.getHeadLocation().y - entity.location.y + 0.9, z: 0 };
			const shape = new TextPrimitive(offset, text);
			shape.attachedTo = entity;
			shape.scale = 0.75;
			shape.depthTest = true;
			shape.backgroundColorOverride = { red: 0, green: 0, blue: 0, alpha: 0.25 };
			shape.maximumRenderDistance = 16;
			manager.addText(shape, entity.dimension);
			this.labels.set(entity.id, shape);
		} catch (e) { }
	}

	spawnCopy(entity, count) {
		// Variants can't be changed by scripts, so the copy is spawned with the right size event
		// and spawned again until it has the same variant (colors, sizes, patterns).
		const variant = variantOf(entity);
		const sizes = sizeEvents[entity.typeId];
		const options = sizes?.[variant] ? { spawnEvent: sizes[variant] } : undefined;
		let copy;
		for (let attempt = 0; attempt < 12; attempt++) {
			if (copy?.isValid) copy.remove();
			copy = entity.dimension.spawnEntity(entity.typeId, entity.location, options);
			if (variant === undefined || variantOf(copy) === variant) break;
		}
		if (sizes && variantOf(copy) !== variant) {
			copy.remove();
			throw new Error(`Could not copy the size of ${entity.typeId}`);
		}
		try {
			copy.setRotation(entity.getRotation());
		} catch (e) { }
		for (const id of knownProperties) {
			try {
				const value = entity.getProperty(id);
				if (value !== undefined && copy.getProperty(id) !== value) copy.setProperty(id, value);
			} catch (e) { }
		}
		const has = (target, id) => {
			try {
				return Boolean(target.getComponent(id));
			} catch (e) {
				return false;
			}
		};
		const trigger = (event) => {
			try {
				copy.triggerEvent(event);
			} catch (e) { }
		};
		if (has(copy, "minecraft:is_baby")) trigger("minecraft:ageable_grow_up");
		if (has(entity, "minecraft:is_sheared") && !has(copy, "minecraft:is_sheared")) trigger("minecraft:on_sheared");
		if (has(entity, "minecraft:is_saddled") && !has(copy, "minecraft:is_saddled")) trigger("minecraft:on_saddled");
		if (count > 1) copy.setDynamicProperty(stackKey, count);
		return copy;
	}

	splitOff(entity) {
		const count = countOf(entity);
		if (count <= 1) return;
		let copy;
		try {
			copy = this.spawnCopy(entity, count - 1);
		} catch (e) {
			return;
		}
		this.showCount(copy, count - 1);
	}

	unstack(entity) {
		const count = countOf(entity);
		if (!entity.isValid || count <= 1) return;
		entity.setDynamicProperty(stackKey, undefined);
		for (let k = 1; k < count; k++) {
			try {
				this.spawnCopy(entity, 1);
			} catch (e) {
				break;
			}
		}
	}
}

moduleManager.registerModule(new MobStackingModule());
